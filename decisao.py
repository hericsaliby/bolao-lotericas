"""Ferramentas de decisão: quanto volta cada R$ 1, Mega da Virada e simulador de orçamento.

Nada aqui tenta prever números (os sorteios são aleatórios: ver docs/METODOLOGIA.md).
O que dá para prever é o comportamento dos apostadores e, com ele, quanto um
jogo rende em média e com quanta gente o prêmio é dividido.
"""

import math
import random
import statistics as st
from datetime import datetime

import estrategia as E

# Imposto de renda sobre prêmios de loteria: 30% sobre a parte acima do limite de
# isenção (Lei 14.790/2023). Valor de referência; confira a regra vigente.
IR_ALIQUOTA = 0.30
IR_ISENCAO = 2428.80

# Faixas com valor fixo (não dividem entre ganhadores)
FAIXAS_FIXAS = {"lotofacil": E.FAIXAS_FIXAS["Lotofácil"]}

# Concursos por semana (padrão do simulador; dá para mudar na tela)
CONCURSOS_SEMANA = {"megasena": 3, "lotofacil": 6, "quina": 6}

VIRADA_RAZAO = 20  # Mega da Virada: arrecadação 20x maior que a dos vizinhos


def liquido(premio):
    """Prêmio depois do imposto de renda."""
    return premio - IR_ALIQUOTA * max(0.0, premio - IR_ISENCAO)


# ---------- Mega da Virada ----------

def eh_virada(modo, info_proximo):
    """O próximo concurso da Mega é o da Virada? (31/12 ou, como em 2025 e 2026, 01/01)"""
    if modo != "megasena" or not info_proximo:
        return False
    try:
        d = datetime.strptime(info_proximo.get("data") or "", "%d/%m/%Y")
    except ValueError:
        return False
    return (d.day, d.month) in ((31, 12), (1, 1))


def concursos_virada(resultados, premios):
    """[(concurso, ganhadores da sena, arrecadação)] das Megas da Virada."""
    ks = [n for n in sorted(resultados) if (premios.get(n) or {}).get("arrecadado")]
    arrec = {n: premios[n]["arrecadado"] for n in ks}
    saida = []
    for i, n in enumerate(ks):
        viz = sorted(arrec[k] for k in ks[max(0, i - 15):i + 16])
        if arrec[n] >= VIRADA_RAZAO * viz[len(viz) // 2] and "6" in premios[n].get("faixas", {}):
            saida.append((n, premios[n]["faixas"]["6"][0], arrec[n]))
    return saida


# ---------- quantos ganhadores esperar ----------

def _bilhetes(p, cfg):
    """Jogos simples vendidos em um concurso, estimados pela faixa mais comum."""
    return p["faixas"].get(str(cfg["ref"]), [0])[0] / E.chance_faixa(cfg, cfg["ref"])


def previsao_vendas(resultados, premios, cfg):
    """O que é preciso para estimar os ganhadores do prêmio principal no próximo concurso.

    Mais apostas = mais gente para dividir. Vendas do próximo concurso: se acumulou, as do
    último × o crescimento típico; se saiu ganhador, a mediana de depois de um ganhador.
    'fator' transforma vendas (R$) em ganhadores esperados. Inclui a razão entre os
    ganhadores reais e os teóricos: muita gente repete os mesmos jogos.
    """
    normais = [n for n, _, _ in E.concursos_normais(resultados, premios, cfg)]
    if len(normais) < 100:
        return None
    topo, p1 = str(cfg["sorteio"]), E.chance_faixa(cfg, cfg["sorteio"])
    ganhou = lambda n: premios[n]["faixas"][topo][0]
    venda = lambda n: premios[n]["arrecadado"]
    ult = normais[-400:]
    pares = [(a, b) for a, b in zip(ult, ult[1:]) if b == a + 1]
    sobe = [venda(b) / venda(a) for a, b in pares if not ganhou(a)]
    depois = [venda(b) for a, b in pares if ganhou(a)]
    if not sobe or not depois:
        return None
    reais = sum(ganhou(n) for n in normais[-1000:])
    teoria = sum(_bilhetes(premios[n], cfg) for n in normais[-1000:]) * p1
    virada = concursos_virada(resultados, premios)[-4:] if cfg["nome"] == "Mega-Sena" else []
    razao = lambda r, t: r / t if r and t else 1.0
    return {
        "crescimento": st.median(sobe), "apos_ganhador": st.median(depois),
        "fator": razao(reais, teoria) * p1 / cfg["preco"],
        "ultimo": normais[-1], "venda_ultimo": venda(normais[-1]),
        "acumulou": ganhou(normais[-1]) == 0,
        # Virada: vendas da última; razão medida junto com os concursos normais
        "lam_virada": (razao(reais + sum(g for _, g, _ in virada),
                             teoria + sum(_bilhetes(premios[n], cfg) for n, _, _ in virada) * p1)
                       * virada[-1][2] / cfg["preco"] * p1) if virada else None,
    }


def ganhadores_esperados(vendas):
    v = vendas["venda_ultimo"] * vendas["crescimento"] if vendas["acumulou"] else vendas["apos_ganhador"]
    return v * vendas["fator"]


# ---------- valor esperado ----------

def _fatia_media_liquida(premio, lam):
    """E[liquido(premio / (1 + K))], K ~ Poisson(lam) outros ganhadores."""
    total, pk = 0.0, math.exp(-lam)
    for k in range(0, 200):
        total += pk * liquido(premio / (1 + k))
        pk *= lam / (k + 1)
        if pk < 1e-12 and k > lam:
            break
    return total


def valores_tipicos(premios, concursos, cfg, modo):
    """{faixa: valor típico por ganhador} nas faixas abaixo do prêmio principal."""
    vals = {}
    for a in cfg["faixas"]:
        if a in (0, cfg["sorteio"]):
            continue
        v = [premios[n]["faixas"][str(a)][1] for n in concursos
             if premios.get(n, {}).get("faixas", {}).get(str(a), [0, 0])[1]]
        if v:
            vals[a] = st.median(v)
    return vals


def valor_esperado(cfg, modo, premio_principal, lam, valores, F=1.0, rel=1.0, com_ir=True):
    """Quanto um jogo simples devolve em média, em R$.

    lam: ganhadores esperados do prêmio principal em um sorteio comum.
    F: popularidade do jogo (1 = jogo comum); rel: prêmio relativo nas faixas
    divididas (um número só, ou {faixa: valor}).
    """
    fixas = FAIXAS_FIXAS.get(modo, set())
    imposto = liquido if com_ir else (lambda x: x)
    principal = E.chance_faixa(cfg, cfg["sorteio"])
    if com_ir:
        ev_principal = principal * _fatia_media_liquida(premio_principal, lam * F)
    else:
        x = lam * F
        ev_principal = principal * premio_principal * ((1 - math.exp(-x)) / x if x > 0 else 1)
    partes = {cfg["sorteio"]: ev_principal}
    for a, v in valores.items():
        valor = v if a in fixas else v * (rel.get(a, 1.0) if isinstance(rel, dict) else rel)
        partes[a] = E.chance_faixa(cfg, a) * imposto(valor)
    total = sum(partes.values())
    return {"total": total, "por_real": total / cfg["preco"], "partes": partes}


def premio_para_empatar(cfg, modo, lam, valores, F=1.0, rel=1.0):
    """Prêmio principal estimado a partir do qual o jogo devolve, em média, o que custa."""
    baixo, alto = 1e5, 1e11
    if valor_esperado(cfg, modo, alto, lam, valores, F, rel)["total"] < cfg["preco"]:
        return None  # nem com prêmio enorme empata (divisão engole o ganho)
    for _ in range(80):
        meio = (baixo * alto) ** 0.5
        if valor_esperado(cfg, modo, meio, lam, valores, F, rel)["total"] < cfg["preco"]:
            baixo = meio
        else:
            alto = meio
    return alto


def contexto(modo, cfg, resultados, premios, info_proximo, virada=None):
    """Parâmetros do próximo concurso: prêmio, ganhadores esperados e valores das faixas."""
    if virada is None:
        virada = eh_virada(modo, info_proximo)
    normais = [n for n, _, _ in E.concursos_normais(resultados, premios, cfg)][-100:]
    premio = (info_proximo or {}).get("valor") or 0.0
    referencia = None
    vendas = previsao_vendas(resultados, premios, cfg)
    if virada:
        vs = concursos_virada(resultados, premios)[-4:]
        if not vs:
            return None
        lam = (vendas or {}).get("lam_virada") or sum(g for _, g, _ in vs) / len(vs)
        valores = valores_tipicos(premios, [n for n, _, _ in vs], cfg, modo)
        if not eh_virada(modo, info_proximo):
            # a Caixa só divulga a estimativa da Virada perto de 31/12: usa a última Virada
            n_ult = vs[-1][0]
            g, v = premios[n_ult]["faixas"]["6"]
            premio = g * v if g else premio
            referencia = n_ult
    else:
        est = E.estudo_acumulos(resultados, premios, cfg)
        if not est:
            return None
        lam = ganhadores_esperados(vendas) if vendas else est["ganhadores_por_concurso"]
        valores = valores_tipicos(premios, normais, cfg, modo)
    return {"virada": virada, "lam": lam, "valores": valores, "premio": premio,
            "vendas": vendas,
            "premio_referencia": referencia}  # concurso usado como referência, se houver


# ---------- simulador de orçamento ----------

def _poisson(rng, media):
    if media > 50:
        return max(0, round(rng.gauss(media, media ** 0.5)))
    limite, k, p = math.exp(-media), 0, 1.0
    while True:
        p *= rng.random()
        if p <= limite:
            return k
        k += 1


def simular_orcamento(cfg, modo, jogos_por_concurso, concursos, historico, sims=5000, semente=None):
    """Simula o resultado do bolão ao longo de vários concursos.

    historico: {faixa: [valores por ganhador observados]}, incluindo o prêmio principal.
    Cada jogo é tratado como independente (vale para o total esperado; a variação real
    de um bolão espalhado é um pouco menor).
    """
    rng = random.Random(semente)
    n_jogos = jogos_por_concurso * concursos
    gasto = n_jogos * cfg["preco"]
    faixas = sorted((a for a in historico if historico[a]), reverse=True)
    probs = {a: E.chance_faixa(cfg, a) for a in faixas}
    recebidos, algum, mil, principal = [], 0, 0, 0
    for _ in range(sims):
        total, maior = 0.0, 0.0
        for a in faixas:
            c = _poisson(rng, n_jogos * probs[a])
            if not c:
                continue
            vals = historico[a]
            if c <= 30:
                pago = [liquido(rng.choice(vals)) for _ in range(c)]
                total += sum(pago)
                maior = max(maior, max(pago))
            else:
                media = st.mean(liquido(v) for v in vals)
                total += c * media
                maior = max(maior, max(liquido(v) for v in vals[:50]))
            if a == cfg["sorteio"]:
                principal += 1
        recebidos.append(total)
        algum += total > 0
        mil += maior >= 1000
    recebidos.sort()
    return {"gasto": gasto, "jogos": n_jogos, "media": st.mean(recebidos),
            "mediana": recebidos[len(recebidos) // 2],
            "p_recupera": sum(r >= gasto for r in recebidos) / sims,
            "p_algum": algum / sims, "p_mil": mil / sims,
            "p_principal": 1 - (1 - probs.get(cfg["sorteio"], 0)) ** n_jogos,
            "p90": recebidos[int(sims * 0.9)]}


def historico_premios(premios, resultados, cfg, ultimos=300):
    """{faixa: valores por ganhador} dos concursos normais recentes (inclui o principal)."""
    normais = [n for n, _, _ in E.concursos_normais(resultados, premios, cfg)][-ultimos:]
    hist = {}
    for a in cfg["faixas"]:
        if a == 0:
            continue
        hist[a] = [premios[n]["faixas"][str(a)][1] for n in normais
                   if premios[n]["faixas"].get(str(a), [0, 0])[0] > 0
                   and premios[n]["faixas"][str(a)][1] > 0]
    return hist
