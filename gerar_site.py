"""Gera os dados da versão web (site/dados/*.json) a partir dos resultados da Caixa.

Uso:
    python gerar_site.py            # baixa o que falta da Caixa e gera os dados
    python gerar_site.py --offline  # só usa os arquivos já baixados

O site (pasta site/) lê esses arquivos e faz o resto no celular: gera os jogos,
confere as apostas e calcula o retorno do bolão. Rodado pelo GitHub Actions
várias vezes por dia (.github/workflows/site.yml).
"""

import json
import re
import sys
import textwrap
from datetime import datetime, timedelta, timezone
from pathlib import Path

# no site o texto se ajusta à largura da tela: sem quebras fixas de linha
textwrap.fill = lambda texto, *a, **k: texto

import dados as DD  # noqa: E402
import decisao as D  # noqa: E402
import estrategia as E  # noqa: E402
from atualizacao import VERSAO  # noqa: E402
from dados import MODOS  # noqa: E402

SAIDA = Path(__file__).resolve().parent / "site" / "dados"
BRASILIA = timezone(timedelta(hours=-3))


def _ctx_json(ctx, cfg, modo):
    if not ctx:
        return None
    saida = {"virada": ctx["virada"], "lam": ctx["lam"], "premio": ctx["premio"],
             "premio_referencia": ctx["premio_referencia"], "vendas": ctx["vendas"],
             "valores": {str(a): v for a, v in ctx["valores"].items()}}
    if ctx["premio"]:
        saida["ev_por_real"] = D.valor_esperado(cfg, modo, ctx["premio"], ctx["lam"],
                                                ctx["valores"])["por_real"]
        saida["empate"] = D.premio_para_empatar(cfg, modo, ctx["lam"], ctx["valores"])
    return saida


def gerar_modo(modo, baixar=True):
    cfg = MODOS[modo]
    if baixar:
        resultados, premios, info, online, fonte = DD.atualizar_resultados(modo)
    else:
        resultados, premios = DD.carregar_resultados(modo), DD.carregar_premios(modo)
        info, online, fonte = DD.carregar_proximos().get(modo), False, "arquivos salvos"
    if not resultados:
        raise RuntimeError(f"{cfg['nome']}: sem resultados")

    modelo = E.ModeloPopularidade(resultados, premios, cfg)
    acumulos = E.estudo_acumulos(resultados, premios, cfg)
    ultimo = E.estudo_ultimo_acumulo(resultados, premios, cfg, modelo, acumulos)
    data_ultimo = (info or {}).get("data_ultimo") if ultimo and (info or {}).get(
        "ultimo") == ultimo["concurso"] else None
    textos = {
        "populares": E.texto_populares(modelo),
        "acumulos": E.texto_acumulos(acumulos, cfg),
        "ultimo_acumulo": E.texto_ultimo_acumulo(
            ultimo, cfg, data_ultimo, E.repeticao_apos_acumulo(resultados, premios, cfg)),
        "quentes_frios": E.texto_quentes_frios(resultados, cfg, quantos=5),
    }
    ctx = {"normal": _ctx_json(D.contexto(modo, cfg, resultados, premios, info, virada=False),
                               cfg, modo)}
    if modo == "megasena":
        ctx["virada"] = _ctx_json(D.contexto(modo, cfg, resultados, premios, info, virada=True),
                                  cfg, modo)

    hist = D.historico_premios(premios, resultados, cfg)
    recentes = sorted(premios)[-150:]
    return {
        "modo": modo,
        "cfg": {k: cfg[k] for k in ("nome", "preco", "aposta", "max_aposta", "sorteio",
                                    "de", "ate", "cor")}
               | {"faixas": {str(a): n for a, n in cfg["faixas"].items()},
                  "fixas": sorted(D.FAIXAS_FIXAS.get(modo, ())),
                  "concursos_semana": D.CONCURSOS_SEMANA[modo]},
        "info": info,
        "online": online,
        "fonte": fonte,
        "resultados": [[n, resultados[n]] for n in sorted(resultados)],
        "modelo": None if not modelo.pesos else {
            "pesos": {str(d): round(p, 7) for d, p in modelo.pesos.items()},
            "media": modelo.media,
            "desvio": modelo.desvio,
            "calib": {str(a): v for a, v in modelo.calib.items()},  # peso em cada faixa
            "abaixo": modelo.abaixo,
            "kappa": modelo.kappa,
            "ranking": modelo.ranking(),
            "concursos": modelo.concursos_usados,
        },
        "ctx": ctx,
        "premios_recentes": {str(n): premios[n].get("faixas", {}) for n in recentes},
        "historico": {str(a): [round(v, 2) for v in vals] for a, vals in hist.items()},
        "textos": textos,
    }


def main():
    baixar = "--offline" not in sys.argv
    SAIDA.mkdir(parents=True, exist_ok=True)
    # versão do app.js: o site usa para saber se a página guardada no celular está velha
    pagina = (SAIDA.parent / "index.html").read_text(encoding="utf-8")
    geral = {"versao": VERSAO, "modos": list(MODOS),
             "site": re.search(r"app\.js\?v=(\w+)", pagina).group(1),
             "ir": {"aliquota": D.IR_ALIQUOTA, "isencao": D.IR_ISENCAO},
             "gerado_em": datetime.now(BRASILIA).strftime("%d/%m/%Y %H:%M")}
    falhas = 0
    proximos = DD.carregar_proximos()
    for modo in MODOS:
        try:
            d = gerar_modo(modo, baixar)
        except Exception as e:  # mantém o arquivo anterior desta loteria
            print(f"{modo}: ERRO {e}")
            falhas += 1
            continue
        arq = SAIDA / f"{modo}.json"
        if d["online"] and d["info"]:
            proximos[modo] = d["info"]
            d["atualizado_em"] = geral["gerado_em"]
        else:  # Caixa fora do alcance: vale a data da última busca que deu certo
            try:
                d["atualizado_em"] = json.loads(arq.read_text(encoding="utf-8")).get("atualizado_em")
            except (OSError, ValueError):
                d["atualizado_em"] = None
        arq.write_text(json.dumps(d, ensure_ascii=False,
                                                       separators=(",", ":")), encoding="utf-8")
        print(f"{modo}: {len(d['resultados'])} concursos, fonte: {d['fonte'] or '—'}")
    if baixar:
        DD.salvar_proximos(proximos)
    (SAIDA / "geral.json").write_text(json.dumps(geral, ensure_ascii=False), encoding="utf-8")
    if falhas == len(MODOS):
        sys.exit(1)


if __name__ == "__main__":
    main()
