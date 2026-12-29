"""Regras de geração e as chances de cada prêmio."""

import random
import unittest

import estrategia as E
from dados import MODOS

MEGA, LOTOFACIL, QUINA = MODOS["megasena"], MODOS["lotofacil"], MODOS["quina"]


def resultados_falsos(cfg, n=400, semente=1):
    rng = random.Random(semente)
    nums = list(range(cfg["de"], cfg["ate"] + 1))
    return {i: sorted(rng.sample(nums, cfg["sorteio"])) for i in range(1, n + 1)}


class TestChances(unittest.TestCase):
    """Os valores "1 em X" têm que bater com a tabela publicada pela Caixa."""

    def um_em(self, cfg, acertos):
        return round(1 / E.chance_faixa(cfg, acertos, exata=True))

    def test_mega_sena(self):
        self.assertEqual(self.um_em(MEGA, 6), 50_063_860)
        self.assertEqual(self.um_em(MEGA, 5), 154_518)
        self.assertEqual(self.um_em(MEGA, 4), 2_332)

    def test_lotofacil(self):
        esperado = {15: 3_268_760, 14: 21_792, 13: 692, 12: 60, 11: 11}
        for acertos, valor in esperado.items():
            self.assertEqual(self.um_em(LOTOFACIL, acertos), valor)

    def test_quina(self):
        self.assertEqual(self.um_em(QUINA, 5), 24_040_016)
        self.assertEqual(self.um_em(QUINA, 3), 866)
        self.assertEqual(self.um_em(QUINA, 2), 36)

    def test_probabilidades_somam_um(self):
        for cfg in (MEGA, LOTOFACIL, QUINA):
            total = sum(E.chance_faixa(cfg, a) for a in range(cfg["sorteio"] + 1))
            self.assertAlmostEqual(total, 1.0)


class TestGeracao(unittest.TestCase):

    def test_jogos_validos_unicos_e_nunca_sorteados(self):
        for modo, cfg in (("megasena", MEGA), ("lotofacil", LOTOFACIL), ("quina", QUINA)):
            res = resultados_falsos(cfg)
            for estilo in E.ESTILOS:
                jogos = E.gerar_jogos(modo, 15, res, {}, estilo)
                self.assertEqual(len(jogos), 15)
                self.assertEqual(len(set(jogos)), 15, "jogo repetido")
                sorteados = {tuple(d) for d in res.values()}
                for j in jogos:
                    self.assertEqual(len(set(j)), cfg["aposta"])
                    self.assertTrue(all(cfg["de"] <= d <= cfg["ate"] for d in j))
                    self.assertNotIn(tuple(j), sorteados)

    def test_nao_repete_jogo_ja_gerado(self):
        res = resultados_falsos(QUINA)
        primeiros = E.gerar_bolao("quina", 20, res, {})
        gerados = {"quina": [{"dezenas": list(j)} for j in primeiros]}
        segundos = E.gerar_bolao("quina", 20, res, gerados)
        self.assertFalse(set(primeiros) & set(segundos))

    def test_numeros_fixos_em_todos_os_jogos(self):
        res = resultados_falsos(MEGA)
        jogos = E.gerar_bolao("megasena", 10, res, {}, fixos=[7, 13])
        self.assertTrue(all({7, 13} <= set(j) for j in jogos))

    def test_para_quando_acabam_as_opcoes(self):
        # 5 fixos na Mega: só existem 55 jogos possíveis
        self.assertEqual(E.jogos_possiveis(MEGA, 5), 55)
        jogos = E.gerar_bolao("megasena", 80, {}, {}, fixos=[1, 2, 3, 4, 5])
        self.assertEqual(len(jogos), 55)

    def test_espalhar_repete_menos_numeros(self):
        res = resultados_falsos(MEGA)
        jogos = E.gerar_bolao("megasena", 10, res, {}, estilo="aleatorio", espalhar=True)
        pares = [len(set(a) & set(b)) for i, a in enumerate(jogos) for b in jogos[i + 1:]]
        self.assertLessEqual(max(pares), 2)

    def test_cobertura_ganha_dos_jogos_ao_acaso(self):
        cfg = MODOS["lotofacil"]
        jogos = E.gerar_cobertura("lotofacil", 8, {}, {}, fixos=(1, 2), sorteios=2000, candidatos=60)
        self.assertEqual(len(set(jogos)), 8)
        for j in jogos:
            self.assertEqual(len(set(j)), 15)
            self.assertTrue({1, 2} <= set(j) <= set(range(1, 26)))
        livres = E.gerar_cobertura("lotofacil", 8, {}, {}, sorteios=2000, candidatos=60)
        av = E.avaliar_bolao(livres, cfg)
        self.assertGreater(av["chance"], av["chance_acaso"] + 0.03)

    def test_estilos_respeitam_os_numeros_fixos(self):
        for modo, cfg in (("megasena", MEGA), ("lotofacil", LOTOFACIL), ("quina", QUINA)):
            self.assertIn(modo, E.EXPLICA_ESTILO)
            self.assertIn(modo, E.COMPARA_ESTILO)
            for estilo in E.ESTILOS:
                jogos = E.gerar_jogos(modo, 5, resultados_falsos(cfg), {}, estilo, fixos=[3, 9])
                self.assertEqual(len(jogos), 5)
                self.assertTrue(all({3, 9} <= set(j) for j in jogos))

    def test_ler_fixos(self):
        self.assertEqual(E.ler_fixos("07 13, 22", MEGA), [7, 13, 22])
        self.assertEqual(E.ler_fixos("", MEGA), [])
        for ruim in ("61", "07 07", "abc", "1 2 3 4 5 6"):
            with self.assertRaises(ValueError):
                E.ler_fixos(ruim, MEGA)

    def test_resumo_historico_mostra_0x(self):
        texto = E.resumo_historico([1, 2, 3, 4, 5, 6], {1: [10, 11, 12, 13, 14, 15]}, MEGA)
        self.assertIn("SENA: 0x", texto)
        self.assertNotIn("nunca", texto)


class TestAcumulos(unittest.TestCase):
    """Sorteios com números populares têm mais ganhadores e acumulam menos."""

    def dados(self):
        rng = random.Random(7)
        resultados, premios = {}, {}
        for n in range(1, 1500):
            dz = sorted(rng.sample(range(1, 61), 6))
            populares = sum(d <= 10 for d in dz)
            sena = 1 if rng.random() < 0.05 * (2.5 ** populares) else 0
            quadra = int(5000 * (1.3 ** populares) * rng.uniform(0.9, 1.1))
            arrec = 1e8 * (10 if n == 700 else 1)  # 700 = concurso especial (10x a arrecadação)
            resultados[n] = dz
            premios[n] = {"arrecadado": arrec,
                          "faixas": {"6": [sena, 1e6], "4": [quadra, 900.0]}}
        return resultados, premios

    def test_estudo(self):
        resultados, premios = self.dados()
        estudo = E.estudo_acumulos(resultados, premios, MEGA)
        self.assertEqual(estudo["concursos"], 1498)  # o especial fica de fora
        self.assertGreater(estudo["taxa"], 0.5)
        # números populares (1..10) acumulam menos que os outros
        pop = sum(estudo["por_numero"][d] for d in range(1, 11)) / 10
        resto = sum(estudo["por_numero"][d] for d in range(11, 61)) / 50
        self.assertLess(pop, resto)
        self.assertIn("MAIS ACUMULAM", E.texto_acumulos(estudo, MEGA))

    def test_chance_de_levar_sozinho(self):
        resultados, premios = self.dados()
        modelo = E.ModeloPopularidade(resultados, premios, MEGA)
        estudo = E.estudo_acumulos(resultados, premios, MEGA)
        raro = E.avaliar_bolao([[41, 45, 50, 52, 55, 58]], MEGA, modelo, estudo)
        popular = E.avaliar_bolao([[1, 2, 3, 4, 5, 6]], MEGA, modelo, estudo)
        self.assertGreater(raro["sozinho"], popular["sozinho"])
        self.assertTrue(0 < popular["sozinho"] < 1)

    def test_ultimo_acumulo(self):
        resultados, premios = self.dados()
        modelo = E.ModeloPopularidade(resultados, premios, MEGA)
        estudo = E.estudo_acumulos(resultados, premios, MEGA)
        ult = E.estudo_ultimo_acumulo(resultados, premios, MEGA, modelo, estudo)
        acumulados = [n for n, _, g in E.concursos_normais(resultados, premios, MEGA) if g == 0]
        self.assertEqual(ult["concurso"], acumulados[-1])
        self.assertGreaterEqual(ult["seguidos"], 1)
        self.assertTrue(0 < ult["chance_acumular"] < 1)
        texto = E.texto_ultimo_acumulo(ult, MEGA, "03/12/2026",
                                       E.repeticao_apos_acumulo(resultados, premios, MEGA))
        self.assertIn(f"Concurso {ult['concurso']} (03/12/2026)", texto)
        self.assertIn("Mito", texto)

    def test_repeticao_apos_acumulo_igual_ao_acaso(self):
        resultados, premios = self.dados()
        apos_acum, apos_ganh, teoria = E.repeticao_apos_acumulo(resultados, premios, MEGA)
        self.assertAlmostEqual(teoria, 0.6)
        self.assertAlmostEqual(apos_acum, teoria, delta=0.15)

    def test_nome_principal(self):
        self.assertEqual(E.nome_principal(MEGA), "a sena")
        self.assertEqual(E.nome_principal(LOTOFACIL), "os 15 pontos")


class TestModeloPopularidade(unittest.TestCase):
    """Com dados simulados em que 1..10 são 'populares', o modelo tem que achá-los."""

    def test_encontra_os_numeros_populares(self):
        rng = random.Random(3)
        resultados, premios = {}, {}
        for n in range(1, 900):
            dz = sorted(rng.sample(range(1, 61), 6))
            populares = sum(d <= 10 for d in dz)
            ganhadores = int(5000 * (1.3 ** populares) * rng.uniform(0.9, 1.1))
            resultados[n] = dz
            premios[n] = {"arrecadado": 1e8, "faixas": {"4": [ganhadores, 900.0]}}
        modelo = E.ModeloPopularidade(resultados, premios, MEGA)
        acertou = set(modelo.ranking()[:10]) & set(range(1, 11))
        self.assertGreaterEqual(len(acertou), 9)
        jogo_popular, jogo_raro = [1, 2, 3, 4, 5, 6], [41, 45, 50, 52, 55, 58]
        self.assertGreater(modelo.premio_relativo(jogo_raro), modelo.premio_relativo(jogo_popular))

    def modelo_com_pesos(self):
        m = E.ModeloPopularidade({}, {}, MEGA)
        m.pesos = {d: 0.2 if d <= 30 else -0.2 for d in range(1, 61)}
        m._preparar()
        m._calibrar([], {})
        return m

    def test_jogo_comum_vale_um(self):
        m = self.modelo_com_pesos()
        m.pesos = {d: 0.0 for d in m.pesos}
        m._preparar()
        m._calibrar([], {})
        self.assertAlmostEqual(m.divisao([1, 2, 3, 4, 5, 6]), 1.0, places=6)
        for v in m.premios_relativos([1, 2, 3, 4, 5, 6]).values():
            self.assertAlmostEqual(v, 1.0, places=6)

    def test_so_os_numeros_acertados_contam_na_faixa(self):
        # na quadra só 4 dos 6 números do jogo saíram: o efeito é menor que na quina
        r = self.modelo_com_pesos().premios_relativos([31, 35, 40, 45, 50, 55])
        self.assertGreater(r[4], 1.0)
        self.assertGreater(r[5], r[4])

    def test_media_dos_jogos_ao_acaso_fica_perto_de_um(self):
        m = self.modelo_com_pesos()
        rng = random.Random(1)
        fs = [m.divisao(rng.sample(range(1, 61), 6)) for _ in range(4000)]
        self.assertAlmostEqual(sum(fs) / len(fs), 1.0, delta=0.05)


if __name__ == "__main__":
    unittest.main()
