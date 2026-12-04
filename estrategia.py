"""Como os jogos são escolhidos e avaliados.

Verdade importante: todo jogo tem a mesma chance de ser sorteado. O que dá para
melhorar é QUANTO se recebe ao ganhar (fugindo dos números que o público mais
aposta, o prêmio é dividido com menos gente) e a distribuição dos jogos do bolão
(jogos que repetem menos números entre si cobrem mais combinações).
"""

import math
import secrets
import textwrap
from fractions import Fraction
from math import comb, floor, log10

from dados import MODOS

ULTIMOS_N = 50  # concursos recentes usados nas estatísticas de quentes/frios

ESTILOS = {
    "populares": "Evitar números populares (recomendado)",
    "aleatorio": "Totalmente aleatório",
}
# "Priorizar números quentes" foi retirado na v1.1.0: os testes mostram que não tem fundamento


# ---------- básicos ----------

def numeros_de(cfg):
    return range(cfg["de"], cfg["ate"] + 1)


def ja_saiu(jogo, sorteados, cfg):
    """True se esse jogo já teria acertado o prêmio máximo em algum sorteio."""
    if cfg["aposta"] == cfg["sorteio"]:
        return tuple(jogo) in sorteados
    s = set(jogo)  # Lotomania: 50 marcados contêm os 20 de algum sorteio?
    return any(s.issuperset(d) for d in sorteados)


def frequencia_recente(resultados, cfg, n=ULTIMOS_N):
    freq = {d: 0 for d in numeros_de(cfg)}
    for num in sorted(resultados)[-n:]:
        for d in resultados[num]:
            freq[d] += 1
    return freq


def _sorteio_com_peso(rng, pesos, k):
    """Escolhe k números diferentes; peso maior = mais chance de entrar."""
    restantes = dict(pesos)
    escolhidos = []
    for _ in range(k):
        alvo = rng.uniform(0, sum(restantes.values()))
        acumulado = 0
        for numero, peso in restantes.items():
            acumulado += peso
            if acumulado >= alvo:
                break
        escolhidos.append(numero)
        del restantes[numero]
    return escolhidos


def tem_sequencia(jogo, tamanho=3):
    """Ex.: 21-22-23. Sequências são muito apostadas (gente marca em linha)."""
    seguidos = 1
    for a, b in zip(jogo, jogo[1:]):
        seguidos = seguidos + 1 if b == a + 1 else 1
        if seguidos >= tamanho:
            return True
    return False


# ---------- quais números o público prefere ----------

class ModeloPopularidade:
    """Estima quanto cada número é apostado pelo público.

    Ideia: em cada concurso, a Caixa publica quantas pessoas acertaram a faixa mais
    comum (ex.: quadra na Mega) e quanto foi arrecadado. Quando saem números muito
    apostados, há mais ganhadores que o normal. Uma regressão simples separa o
    "peso" de cada número. Conferido em concursos que o modelo não viu.
    """

    CONCURSOS = 1800

    def __init__(self, resultados, premios, cfg):
        self.cfg = cfg
        self.pesos = None
        linhas = self._linhas(resultados, premios)
        if len(linhas) < 200:
            return
        self.concursos_usados = len(linhas)
        self.pesos = self._ajustar(linhas)
        # normaliza: um jogo sorteado ao acaso vale 1,0 em média
        rng = secrets.SystemRandom()
        amostra = [rng.sample(numeros_de(cfg), cfg["aposta"]) for _ in range(3000)]
        self._norma = sum(math.exp(self._soma(j)) for j in amostra) / len(amostra)

    def _linhas(self, resultados, premios):
        ref = str(self.cfg["ref"])
        brutas = []
        for n in sorted(resultados):
            p = premios.get(n) or {}
            f, arrec = p.get("faixas", {}).get(ref), p.get("arrecadado")
            if f and f[0] > 0 and arrec:
                brutas.append((resultados[n], math.log(f[0] / arrec)))
        brutas = brutas[-self.CONCURSOS:]
        # tira a tendência (preço da aposta muda com o tempo): compara com os vizinhos
        ys = [y for _, y in brutas]
        linhas = []
        for i, (dz, y) in enumerate(brutas):
            viz = sorted(ys[max(0, i - 20):i + 21])
            linhas.append((dz, y - viz[len(viz) // 2]))
        return linhas

    def _ajustar(self, linhas, lam=10.0, voltas=40):
        nums = list(numeros_de(self.cfg))
        b = {d: 0.0 for d in nums}
        prev = [0.0] * len(linhas)
        onde = {d: [] for d in nums}
        for i, (dz, _) in enumerate(linhas):
            for d in dz:
                onde[d].append(i)
        for _ in range(voltas):
            for d in nums:
                s = sum(linhas[i][1] - prev[i] + b[d] for i in onde[d])
                novo = s / (len(onde[d]) + lam)
                for i in onde[d]:
                    prev[i] += novo - b[d]
                b[d] = novo
        return b

    def _soma(self, jogo):
        k = self.cfg["sorteio"] / self.cfg["aposta"]  # Lotomania: só 20 dos 50 contam
        return k * sum(self.pesos[d] for d in jogo)

    def divisao(self, jogo):
        """Quantas pessoas dividiriam o prêmio, comparado a um jogo comum (1,0)."""
        if not self.pesos:
            return 1.0
        return math.exp(self._soma(jogo)) / self._norma

    def premio_relativo(self, jogo):
        """Quanto o prêmio renderia comparado a um jogo comum (2,0 = o dobro)."""
        return 1 / self.divisao(jogo)

    def ranking(self):
        """Números do mais apostado para o menos apostado."""
        return sorted(self.pesos, key=lambda d: -self.pesos[d]) if self.pesos else []


# ---------- geração do bolão ----------

def gerar_bolao(modo, quantidade, resultados, gerados, estilo="populares",
                espalhar=True, modelo=None, fixos=(), rigor=0.10):
    """Gera jogos novos (nunca sorteados, nunca gerados antes).

    estilo: 'populares' prefere números pouco apostados; 'quentes' prefere os que
    mais saíram nos últimos concursos; 'aleatorio' não prefere nada.
    espalhar: cada jogo novo repete o mínimo possível de números dos anteriores.
    rigor: fração dos candidatos que menos repetem números e que segue para a escolha
    do menos popular. Maior = foge mais dos populares (Mega da Virada usa 0,35).
    """
    cfg = MODOS[modo]
    rng = secrets.SystemRandom()
    sorteados = {tuple(d) for d in resultados.values()}
    usados = {tuple(j["dezenas"]) for j in gerados.get(modo, [])}
    fixos = tuple(sorted(set(fixos or ())))
    livres = [d for d in numeros_de(cfg) if d not in fixos]
    faltam = cfg["aposta"] - len(fixos)  # quantos o programa escolhe em cada jogo
    usar_modelo = estilo == "populares" and modelo is not None and modelo.pesos
    # sequência que já vem dos números da pessoa não é motivo para recusar o jogo
    filtrar_seq = estilo == "populares" and cfg["aposta"] <= 6 and not tem_sequencia(fixos)

    pesos = None
    if estilo == "quentes" and resultados:
        freq = frequencia_recente(resultados, cfg)
        pesos = {d: 1 + freq[d] ** 2 for d in livres}
    elif usar_modelo:
        # candidatos já puxados para os números pouco apostados
        escala = 4.0 / (max(modelo.pesos.values()) - min(modelo.pesos.values()) or 1)
        topo = max(modelo.pesos.values())
        pesos = {d: math.exp(-escala * (modelo.pesos[d] - topo)) for d in livres}

    tentativas = 600 if cfg["aposta"] <= 15 else 250
    escolhidos, conjuntos = [], []
    rodadas_sem_novo = 0
    while len(escolhidos) < quantidade and rodadas_sem_novo < 8:
        cands = set()
        for i in range(tentativas):
            if pesos and i % 2 == 0:  # metade puxada pelo estilo, metade livre
                resto = _sorteio_com_peso(rng, pesos, faltam)
            else:
                resto = rng.sample(livres, faltam)
            c = tuple(sorted(fixos + tuple(resto)))
            if c in usados:
                continue
            if filtrar_seq and tem_sequencia(c):
                continue
            cands.add(c)
        cands = [c for c in cands if not ja_saiu(c, sorteados, cfg)]
        if not cands:
            rodadas_sem_novo += 1  # com muitos números fixos as opções acabam
            continue
        rodadas_sem_novo = 0

        if espalhar and conjuntos:
            # os fixos estão em todos os jogos; espalha só a parte livre
            repet = {c: sum(len(s.intersection(c)) ** 2 for s in conjuntos) for c in cands}
            corte = sorted(repet.values())[max(0, int(len(cands) * rigor) - 1)]
            cands = [c for c in cands if repet[c] <= corte]
        if usar_modelo:
            cands.sort(key=modelo.divisao)
        elif estilo == "quentes":
            freq = frequencia_recente(resultados, cfg)
            cands.sort(key=lambda c: -sum(freq[d] for d in c))
        else:
            rng.shuffle(cands)

        c = cands[0]
        escolhidos.append(c)
        conjuntos.append(set(c) - set(fixos))
        usados.add(c)
    return escolhidos


def ler_fixos(texto, cfg):
    """'07 13, 22' -> [7, 13, 22]. Levanta ValueError com explicação para a pessoa."""
    partes = texto.replace(",", " ").replace(";", " ").replace("-", " ").split()
    if not partes:
        return []
    try:
        nums = [int(p) for p in partes]
    except ValueError:
        raise ValueError("Em \"Meus números\" só pode ter números separados por espaço.")
    if len(set(nums)) != len(nums):
        raise ValueError("Em \"Meus números\" tem número repetido.")
    fora = [n for n in nums if not cfg["de"] <= n <= cfg["ate"]]
    if fora:
        raise ValueError(f"Na {cfg['nome']} os números vão de {cfg['de']:02d} a "
                         f"{cfg['ate']:02d}. Fora disso: {', '.join(map(str, fora))}.")
    if len(nums) >= cfg["aposta"]:
        raise ValueError(f"Na {cfg['nome']} dá para fixar até {cfg['aposta'] - 1} números "
                         f"(o jogo tem {cfg['aposta']}); o programa completa o resto.")
    return sorted(nums)


def jogos_possiveis(cfg, n_fixos):
    """Quantos jogos diferentes existem com n_fixos números fixos."""
    total = cfg["ate"] - cfg["de"] + 1
    return comb(total - n_fixos, cfg["aposta"] - n_fixos)


# ---------- avaliação ----------

def menor_faixa(cfg):
    return min(a for a in cfg["faixas"] if a > 0)


def chance_pelo_menos_um(jogos, cfg, sorteios):
    """Fração dos sorteios simulados em que o bolão teria pelo menos um prêmio."""
    alvo = menor_faixa(cfg)
    conjuntos = [set(j) for j in jogos]
    ganhou = 0
    for s in sorteios:
        if any(len(c.intersection(s)) >= alvo for c in conjuntos):
            ganhou += 1
    return ganhou / len(sorteios)


def avaliar_bolao(jogos, cfg, modelo=None, acumulos=None):
    """Números para o resumo do bolão, comparando com jogos feitos ao acaso.

    acumulos: resultado de estudo_acumulos(); com ele, calcula a chance de levar
    o prêmio principal sozinho.
    """
    rng = secrets.SystemRandom()
    nums = list(numeros_de(cfg))
    n, total = len(jogos), len(nums)
    alvo = menor_faixa(cfg)
    # chance de 1 jogo ganhar algo (menor faixa ou mais), exata
    p1 = sum(chance_faixa(cfg, a) for a in range(alvo, cfg["sorteio"] + 1))
    # jogos ao acaso são independentes dado o sorteio: conta exata
    chance_acaso = 1 - (1 - p1) ** n
    # o bolão gerado: simulação (mais sorteios quando a chance é pequena)
    n_sim = int(min(250000, max(20000, 3_000_000 // max(1, n * cfg["aposta"] // 6))))
    sorteios = [rng.sample(nums, cfg["sorteio"]) for _ in range(n_sim)]
    chance = chance_pelo_menos_um(jogos, cfg, sorteios)
    erro = math.sqrt(max(chance * (1 - chance), 1e-12) / n_sim)
    pares = [len(set(a) & set(b)) for i, a in enumerate(jogos) for b in jogos[i + 1:]]
    r = {
        "jogos": n,
        "distintos": len(set().union(*map(set, jogos))) if jogos else 0,
        # quantos números diferentes jogos ao acaso usariam, em média
        "distintos_acaso": round(total * (1 - (1 - cfg["aposta"] / total) ** n)),
        "total_numeros": total,
        "maior_repeticao": max(pares, default=0),
        "chance": chance,
        "chance_acaso": chance_acaso,
        "diferenca_real": abs(chance - chance_acaso) > 2.5 * erro,
        "faixa": cfg["faixas"][alvo],
    }
    if modelo is not None and modelo.pesos:
        r["premio_medio"] = sum(modelo.premio_relativo(j) for j in jogos) / len(jogos)
        if acumulos and jogos:
            lam = acumulos["ganhadores_por_concurso"]
            r["sozinho"] = sum(math.exp(-lam * modelo.divisao(j)) for j in jogos) / len(jogos)
            r["sozinho_comum"] = math.exp(-lam)
    return r


# ---------- acúmulos ----------

def concursos_normais(resultados, premios, cfg):
    """[(concurso, dezenas, ganhadores do prêmio principal)], sem concursos especiais.

    Especial (Mega da Virada, Quina de São João, Lotofácil da Independência) =
    arrecadação 6x maior que a dos concursos vizinhos: regras e volume próprios.
    (Concursos normais muito acumulados ficam entre 2x e 4x e continuam na conta.)
    """
    principal = str(cfg["sorteio"])
    linhas = []
    for n in sorted(resultados):
        p = premios.get(n) or {}
        f, arrec = p.get("faixas", {}), p.get("arrecadado")
        if principal in f and arrec:
            linhas.append((n, resultados[n], f[principal][0], arrec))
    arrecs = [l[3] for l in linhas]
    normais = []
    for i, (n, dz, ganh, arrec) in enumerate(linhas):
        viz = sorted(arrecs[max(0, i - 15):i + 16])
        if arrec <= 6 * viz[len(viz) // 2]:
            normais.append((n, dz, ganh))
    return normais


def estudo_acumulos(resultados, premios, cfg, recentes=300):
    """Quanto o prêmio principal acumula e quais números aparecem nos acúmulos."""
    normais = concursos_normais(resultados, premios, cfg)
    if len(normais) < 100:
        return None
    acum = [g == 0 for _, _, g in normais]
    seguidos = maior = 0
    for a in acum:
        seguidos = seguidos + 1 if a else 0
        maior = max(maior, seguidos)
    atual = 0
    for a in reversed(acum):
        if not a:
            break
        atual += 1
    por_numero = {}
    for d in numeros_de(cfg):
        v = [a for (_, dz, _), a in zip(normais, acum) if d in dz]
        por_numero[d] = sum(v) / len(v) if v else 0.0
    ult = normais[-recentes:]
    return {
        "concursos": len(normais),
        "taxa": sum(acum) / len(acum),
        "taxa_recente": sum(g == 0 for _, _, g in ult) / len(ult),
        "maior_sequencia": maior,
        "acumulado_ha": atual,  # concursos normais seguidos sem ganhador, até o último
        "ganhadores_por_concurso": sum(g for _, _, g in ult) / len(ult),
        "por_numero": por_numero,
    }


def estudo_ultimo_acumulo(resultados, premios, cfg, modelo, estudo):
    """Raio-x do concurso normal mais recente em que ninguém acertou o prêmio principal."""
    normais = concursos_normais(resultados, premios, cfg)
    acumulados = [x for x in normais if x[2] == 0]
    if not acumulados or not estudo or modelo is None or not modelo.pesos:
        return None
    n, dz, _ = acumulados[-1]
    posicao = {d: i + 1 for i, d in enumerate(modelo.ranking())}
    seguidos = 0
    for x in reversed([x for x in normais if x[0] <= n]):
        if x[2] != 0:
            break
        seguidos += 1
    # ganhadores das faixas menores, comparados com os concursos vizinhos
    faixas = []
    p = premios.get(n) or {}
    for a in sorted((int(k) for k in p.get("faixas", {})), reverse=True):
        if a in (0, cfg["sorteio"]) or not p.get("arrecadado"):
            continue
        g, valor = p["faixas"][str(a)]
        viz = [premios[k]["faixas"][str(a)][0] / premios[k]["arrecadado"]
               for k in range(n - 20, n + 21)
               if k != n and k in premios and premios[k].get("arrecadado")
               and premios[k].get("faixas", {}).get(str(a), [0])[0] > 0]
        if viz and g:
            faixas.append((a, g, valor, g / p["arrecadado"] / sorted(viz)[len(viz) // 2]))
    F = modelo.divisao(dz)
    lam = estudo["ganhadores_por_concurso"]
    return {"concurso": n, "dezenas": dz, "posicao": posicao, "total": len(posicao),
            "popularidade": F, "chance_acumular": math.exp(-lam * F),
            "chance_acumular_comum": math.exp(-lam), "seguidos": seguidos, "faixas": faixas}


def repeticao_apos_acumulo(resultados, premios, cfg):
    """Quantos números se repetem no concurso seguinte: após acúmulo x após ganhador."""
    acum = {n: g == 0 for n, _, g in concursos_normais(resultados, premios, cfg)}
    apos = {True: [], False: []}
    for n, a in acum.items():
        if n + 1 in resultados:
            apos[a].append(len(set(resultados[n]) & set(resultados[n + 1])))
    teoria = cfg["sorteio"] ** 2 / (cfg["ate"] - cfg["de"] + 1)
    media = {k: (sum(v) / len(v) if v else None) for k, v in apos.items()}
    return media[True], media[False], teoria


def texto_ultimo_acumulo(ult, cfg, data=None, repeticao=None):
    if not ult:
        return "Ainda não há dados suficientes."
    nome = nome_principal(cfg)
    dez = "  ".join(f"{d:02d}" for d in ult["dezenas"])
    linhas = [f"Concurso {ult['concurso']}" + (f" ({data})" if data else "") + f": {dez}",
              f"Era o {ult['seguidos']}º acúmulo seguido."]
    if cfg["ate"] > 31:
        linhas.append(f"Números até 31 (datas): {sum(d <= 31 for d in ult['dezenas'])} de {cfg['sorteio']}.")
    vx = lambda x: f"{x:.2f}".replace(".", ",") + "x"
    linhas.append(f"Posição de cada número entre os mais apostados pelo público (de {ult['total']}):")
    itens = [f"{d:02d}: {ult['posicao'][d]}º" for d in ult["dezenas"]]
    for i in range(0, len(itens), 6):
        linhas.append("  " + "   ".join(itens[i:i + 6]))
    F = ult["popularidade"]
    linhas.append(f"Popularidade da combinação: {vx(F)} a de um jogo comum.")
    for a, g, valor, razao in ult["faixas"][:3]:
        valor_txt = f"{valor:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
        linhas.append(f"  {cfg['faixas'].get(a, f'{a} pontos')}: {g:,} ganhadores".replace(",", ".")
                      + f" ({vx(razao)} o normal), R$ {valor_txt} cada")
    linhas.append(f"Chance de acumular com essas dezenas: {ult['chance_acumular']:.0%} "
                  f"(sorteio comum: {ult['chance_acumular_comum']:.0%}).")
    if F >= 1.1:
        linhas.append(f"Leitura: números populares, muita gente acertou as faixas menores. "
                      f"Ninguém acertou {nome} por acaso: mesmo assim acumular era o mais provável.")
    elif F <= 0.9:
        linhas.append(f"Leitura: números pouco apostados, poucos ganhadores nas faixas menores. "
                      f"É o acúmulo típico: pouca gente tinha esses números.")
    else:
        linhas.append("Leitura: combinação comum. Acumulou pelo acaso normal do sorteio.")
    if repeticao and repeticao[0] is not None:
        apos_acum, apos_ganh, teoria = repeticao
        num = lambda x: f"{x:.2f}".replace(".", ",")
        linhas.append("")
        linhas.append(f"Mito: \"os números de um sorteio acumulado voltam no próximo\". Na história, "
                      f"o concurso seguinte repetiu em média {num(apos_acum)} número(s) após acúmulo "
                      f"e {num(apos_ganh)} após ganhador; o acaso daria {num(teoria)}. Não voltam mais.")
    # parágrafos longos quebrados para caber na janela
    return "\n".join(l if len(l) <= 84 else textwrap.fill(l, 84) for l in linhas)


def nome_principal(cfg):
    """'a sena', 'a quina', 'os 15 pontos'."""
    nome = cfg["faixas"][cfg["sorteio"]]
    return f"os {nome}" if nome.endswith("pontos") else f"a {nome.lower()}"


def texto_acumulos(estudo, cfg, quantos=10):
    if not estudo:
        return "Ainda não há dados de prêmios suficientes para esta loteria."
    principal = nome_principal(cfg)
    o = sorted(estudo["por_numero"], key=lambda d: -estudo["por_numero"][d])

    def fmt(lista):
        return "\n".join(f"  {d:02d}: acumulou em {estudo['por_numero'][d]:.0%} dos sorteios em que saiu"
                         for d in lista)

    atual = estudo["acumulado_ha"]
    situacao = (f"Está acumulada há {atual} concurso{'s' if atual != 1 else ''}."
                if atual else "Saiu ganhador no último concurso normal.")
    taxas = estudo["por_numero"].values()
    if max(taxas) - min(taxas) < 0.06:
        # diferença do tamanho da variação normal (caso da Lotofácil)
        rotulo_mais, rotulo_menos = "MAIS ACUMULAM", "MENOS ACUMULAM"
        nota = ("Aqui a diferença entre números é pequena, do tamanho da variação normal: "
                "o efeito só aparece olhando o jogo inteiro (ver docs/METODOLOGIA.md).")
    else:
        rotulo_mais = "MAIS ACUMULAM (números pouco apostados: quando saem, pouca gente acerta)"
        rotulo_menos = "MENOS ACUMULAM (números muito apostados: quando saem, mais gente acerta)"
        nota = ("Acumular não é sorte do número: mostra quantas pessoas apostaram nele. "
                "Detalhes em docs/METODOLOGIA.md.")
    return (f"Ninguém acertou {principal} em {estudo['taxa']:.0%} dos {estudo['concursos']} "
            f"concursos normais ({estudo['taxa_recente']:.0%} nos últimos 300).\n"
            f"Maior sequência de acúmulos: {estudo['maior_sequencia']} concursos. {situacao}\n\n"
            f"{rotulo_mais}:\n{fmt(o[:quantos])}\n\n"
            f"{rotulo_menos}:\n{fmt(o[-quantos:][::-1])}\n\n{textwrap.fill(nota, 84)}")


# ---------- histórico e chances ----------

def contar_acertos(jogo, resultados):
    """{acertos: (vezes, último concurso)} em toda a história."""
    s = set(jogo)
    contagem = {}
    for num, dezenas in resultados.items():
        a = len(s.intersection(dezenas))
        vezes, ultimo = contagem.get(a, (0, 0))
        contagem[a] = (vezes + 1, max(ultimo, num))
    return contagem


def resumo_historico(jogo, resultados, cfg, recuo="           "):
    contagem = contar_acertos(jogo, resultados)
    partes = []
    for acertos, nome in cfg["faixas"].items():
        if acertos == 0:
            continue
        vezes, ultimo = contagem.get(acertos, (0, 0))
        partes.append(f"{nome}: {vezes}x" + (f" (último: conc. {ultimo})" if vezes else ""))
    return ("\n" + recuo).join(partes)


def chance_faixa(cfg, acertos, exata=False):
    total = cfg["ate"] - cfg["de"] + 1
    p = Fraction(comb(cfg["aposta"], acertos)
                 * comb(total - cfg["aposta"], cfg["sorteio"] - acertos),
                 comb(total, cfg["sorteio"]))
    return p if exata else float(p)


def porcentagem(p):
    pct = p * 100
    if pct <= 0:
        return "0%"
    casas = 2 if pct >= 0.01 else 1 - floor(log10(pct))
    return f"{pct:.{casas}f}".replace(".", ",") + "%"


def texto_chances(cfg):
    linhas = []
    for acertos, nome in cfg["faixas"].items():
        p = chance_faixa(cfg, acertos, exata=True)
        um_em = f"{round(1 / p):,}".replace(",", ".")  # igual à tabela da Caixa
        linhas.append(f"  {nome}: 1 em {um_em}  ({porcentagem(float(p))})")
    return "\n".join(linhas)


def texto_quentes_frios(resultados, cfg, n=ULTIMOS_N, quantos=10):
    freq = frequencia_recente(resultados, cfg, n)
    ordem = sorted(freq.items(), key=lambda x: (-x[1], x[0]))
    concursos = min(n, len(resultados))
    esperado = cfg["sorteio"] / len(freq) * 100

    def fmt(lista):
        return "\n".join(f"  {d:02d}: saiu {v}x  ({v / concursos * 100:.0f}% dos concursos)"
                         for d, v in lista)

    return (f"Nos últimos {concursos} concursos (o normal seria cada número sair em "
            f"{esperado:.0f}% deles):\n\n"
            f"MAIS SAÍRAM (quentes):\n{fmt(ordem[:quantos])}\n\n"
            f"MENOS SAÍRAM (frios):\n{fmt(ordem[-quantos:][::-1])}")


def texto_populares(modelo, quantos=10):
    r = modelo.ranking()
    if not r:
        return "Ainda não há dados de prêmios suficientes para esta loteria."

    def fmt(lista):
        return "  " + "  ".join(f"{d:02d}" for d in lista)

    return (f"MAIS APOSTADOS pelo público:\n{fmt(r[:quantos])}\n\n"
            f"MENOS APOSTADOS pelo público:\n{fmt(r[-quantos:][::-1])}\n\n"
            f"(medido em {modelo.concursos_usados} concursos, pelo número de ganhadores)")
