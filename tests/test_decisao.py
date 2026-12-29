"""Valor esperado, Mega da Virada e simulador de orçamento."""

import math
import unittest

import decisao as X
from dados import MODOS

MEGA, LOTOFACIL = MODOS["megasena"], MODOS["lotofacil"]


class TestImposto(unittest.TestCase):

    def test_liquido(self):
        self.assertEqual(X.liquido(1000), 1000)  # abaixo do limite: sem imposto
        self.assertAlmostEqual(X.liquido(X.IR_ISENCAO + 1000), X.IR_ISENCAO + 700)


class TestValorEsperado(unittest.TestCase):

    def test_sem_imposto_bate_com_a_conta_exata(self):
        # Mega: 1 ganhador esperado = 0 (lam ~ 0) => recebe o prêmio inteiro
        ev = X.valor_esperado(MEGA, "megasena", 50_063_860, 1e-9, {}, com_ir=False)
        self.assertAlmostEqual(ev["total"], 1.0, places=6)

    def test_divisao_reduz_o_retorno(self):
        sozinho = X.valor_esperado(MEGA, "megasena", 1e8, 0.01, {})["total"]
        dividido = X.valor_esperado(MEGA, "megasena", 1e8, 6.0, {})["total"]
        self.assertGreater(sozinho, dividido)

    def test_jogo_pouco_apostado_rende_mais(self):
        valores = {5: 40000.0, 4: 900.0}
        comum = X.valor_esperado(MEGA, "megasena", 6e8, 6.0, valores)["total"]
        raro = X.valor_esperado(MEGA, "megasena", 6e8, 6.0, valores, F=0.6, rel=1.5)["total"]
        self.assertGreater(raro, comum)

    def test_faixas_fixas_da_lotofacil_nao_dividem(self):
        v = {11: 7.0, 12: 14.0, 13: 35.0, 14: 1800.0}
        a = X.valor_esperado(LOTOFACIL, "lotofacil", 5e6, 2.0, v, rel=1.0)["partes"][11]
        b = X.valor_esperado(LOTOFACIL, "lotofacil", 5e6, 2.0, v, rel=2.0)["partes"][11]
        self.assertEqual(a, b)

    def test_premio_para_empatar(self):
        emp = X.premio_para_empatar(MEGA, "megasena", 0.15, {5: 40000.0, 4: 900.0})
        ev = X.valor_esperado(MEGA, "megasena", emp, 0.15, {5: 40000.0, 4: 900.0})["total"]
        self.assertAlmostEqual(ev, MEGA["preco"], places=2)


class TestGanhadoresEsperados(unittest.TestCase):

    def test_mais_vendas_mais_ganhadores(self):
        v = {"venda_ultimo": 5e7, "crescimento": 1.2, "apos_ganhador": 3e7, "fator": 1e-9}
        self.assertAlmostEqual(X.ganhadores_esperados({**v, "acumulou": True}), 0.06)
        self.assertAlmostEqual(X.ganhadores_esperados({**v, "acumulou": False}), 0.03)


class TestVirada(unittest.TestCase):

    def test_data_da_virada(self):
        self.assertTrue(X.eh_virada("megasena", {"data": "31/12/2026"}))
        self.assertTrue(X.eh_virada("megasena", {"data": "01/01/2027"}))
        self.assertFalse(X.eh_virada("megasena", {"data": "30/12/2026"}))
        self.assertFalse(X.eh_virada("quina", {"data": "31/12/2026"}))

    def test_identifica_concurso_virada(self):
        resultados, premios = {}, {}
        for n in range(1, 120):
            arrec = 2e9 if n == 60 else 1e8
            resultados[n] = [1, 2, 3, 4, 5, 6]
            premios[n] = {"arrecadado": arrec, "faixas": {"6": [7 if n == 60 else 0, 1e8]}}
        self.assertEqual(X.concursos_virada(resultados, premios), [(60, 7, 2e9)])


class TestSimulador(unittest.TestCase):

    def test_gasto_e_probabilidades(self):
        hist = {6: [5e7], 5: [40000.0] * 10, 4: [900.0] * 10}
        s = X.simular_orcamento(MEGA, "megasena", 10, 100, hist, sims=2000, semente=1)
        self.assertEqual(s["gasto"], 10 * 100 * MEGA["preco"])
        # chance de pelo menos uma quadra+ em 1000 jogos ~ 1 - (1 - 1/2332)^1000 ~ 35%
        esperado = 1 - (1 - 1 / 2332) ** 1000
        self.assertAlmostEqual(s["p_algum"], esperado, delta=0.04)
        self.assertAlmostEqual(s["p_principal"], 1 - (1 - 1 / 50_063_860) ** 1000)


if __name__ == "__main__":
    unittest.main()
