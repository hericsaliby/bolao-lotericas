# Metodologia e resultados

Este documento explica as decisões do programa e os testes feitos com os dados
oficiais da Caixa. Números calculados em 23/10/2026.

## 1. Dados

- **Fonte:** planilha oficial de resultados da Caixa (botão *Download de resultados*
  de cada loteria), com todos os concursos: dezenas sorteadas, ganhadores e prêmio
  de cada faixa e valor arrecadado.
- **Volume:** Mega-Sena 3.073 concursos, Lotofácil 3.811 e Quina 7.149.
- **Conferência:** os 17.020 concursos foram comparados com uma segunda fonte
  pública. **0 diferenças** em dezenas e em número de ganhadores.
- **Detalhes técnicos:** a planilha `.xlsx` é lida sem bibliotecas externas (ela tem
  células numéricas com "-", que quebram leitores comuns). O endereço do serviço da
  Caixa é lido da própria página, porque a Caixa mudou de servidor
  (`servicebus2` → `servicebus3`) e o endereço antigo passou a responder 404. O último
  concurso vem da consulta oficial, e o programa tenta de novo quando a Caixa
  limita o número de pedidos (HTTP 429).

## 2. "Números quentes" não preveem nada

Hipótese testada: os 6 números que mais saíram nos últimos 50 concursos acertam
mais no concurso seguinte?

| Estratégia (Mega-Sena, 2.972 concursos) | Acertos médios por jogo |
|---|---|
| 6 números mais quentes | 0,639 |
| 6 números ao acaso | 0,601 |
| 6 números mais frios | 0,568 |
| Teoria (6 × 6/60) | 0,600 |

A diferença inicial **não se sustenta**:
- Nos concursos recentes (2.001 a 3.072) cai para 0,625, dentro da variação normal.
- Com janela de 10 concursos, os "quentes" acertam **menos** que o acaso (0,583).
- Com janela de 300 concursos, ficam iguais ao acaso (0,601).

**Conclusão:** cada sorteio é independente. O programa mostra quentes e frios
apenas como curiosidade e avisa que eles não aumentam a chance.

## 3. O que funciona: fugir dos números que o público mais aposta

O prêmio é **dividido** entre os ganhadores. A chance de ganhar não muda, mas o
**valor recebido** depende de quantas pessoas apostaram nos mesmos números.

### Evidência direta (Mega-Sena, 2.003 concursos)

Ganhadores de quadra por real arrecadado, comparados com os concursos vizinhos
(1,0 = normal):

| Números até 31 no sorteio | Ganhadores |
|---|---|
| 0 de 6 | 0,71 |
| 1 de 6 | 0,74 |
| 2 de 6 | 0,88 |
| 3 de 6 | 1,00 |
| 4 de 6 | 1,12 |
| 5 de 6 | 1,42 |
| 6 de 6 | 1,69 |

O público aposta muito em datas de aniversário (1 a 31). Exemplo real: o concurso
3.073 (04 13 23 28 41 58) teve 13.143 ganhadores de quadra, 1,36x o normal, e a
quadra pagou **R$ 510,55**. No concurso anterior, com números menos populares,
ela pagou **R$ 954,26**.

### Modelo de popularidade por número

Para cada concurso:

```
y = log(ganhadores da faixa mais comum / valor arrecadado)
    − mediana de y nos 20 concursos de cada lado    (tira o efeito de preço e da época)
```

Depois, uma regressão aditiva com regularização (ajustada por *backfitting*)
estima o "peso" de cada número: `y ≈ Σ peso(número sorteado)`. O modelo usa os
1.800 concursos mais recentes e a faixa com mais ganhadores (quadra na Mega,
11 pontos na Lotofácil, duque na Quina).

**Validação fora da amostra**, treinando nos concursos antigos e testando nos 300
mais recentes:

| Loteria | Correlação prevista × real | Ganhadores: 20% mais populares × 20% menos |
|---|---|---|
| Mega-Sena | **0,84** | 1,46x × 0,73x (≈ 2x de diferença) |
| Quina | **0,96** | 1,22x × 0,83x (≈ 1,5x) |
| Lotofácil | 0,81 | 1,09x × 0,93x (≈ 15%) |

Na Lotofácil o padrão é bem medido, mas o efeito no prêmio é pequeno: em 15 de 25
números todo mundo acaba marcando quase os mesmos números.

### Resultado no bolão

Bolão de 10 jogos com "evitar números populares" e "espalhar" ligados: nas faixas
com muitos ganhadores (quadra e quina da Mega, terno e quadra da Quina), o prêmio
esperado por ganhador é **~1,5x** o de um jogo comum na Mega-Sena e **~1,25x** na
Quina. No prêmio principal, onde quase sempre há 0 ou 1 ganhador, o efeito aparece
de outro jeito: mais chance de levar sozinho (ver seção 6).

## 4. Espalhar os jogos do bolão

Os jogos são escolhidos um a um. Entre centenas de candidatos, ficam os 10% que
menos repetem números dos jogos já escolhidos (soma dos quadrados das
interseções); entre esses, vence o de menor popularidade. Isso não muda a chance
de cada jogo, mas reduz a dependência entre eles e aumenta a chance de **pelo
menos um** prêmio no bolão:

| Bolão de 10 jogos | Jogos ao acaso | Gerados pelo programa |
|---|---|---|
| Lotofácil (11+ pontos) | ~67% | ~73% |
| Quina (duque ou mais) | ~25,7% | ~27% |
| Mega-Sena (quadra ou mais) | 0,43% | 0,43% (sem diferença) |

Para jogos ao acaso, a referência é exata: `1 − (1 − p)^n`. Para o bolão gerado,
são simulados até 250 mil sorteios, e o programa só mostra diferença quando ela
passa de 2,5 erros-padrão.

Cuidado observado nos testes: "evitar populares" **sem** espalhar concentra os
jogos nos mesmos números (na Lotofácil, a chance de algum prêmio cai para 29%).
Por isso as duas opções vêm ligadas.

## 5. Quantos jogos fazer (simulação de 150 mil sorteios)

| Lotofácil (R$ 3,50) | Algum prêmio | 13+ pontos |
|---|---|---|
| 5 jogos (R$ 17,50) | 46% | 0,8% |
| 10 jogos (R$ 35) | 72% | 1,6% |
| 20 jogos (R$ 70) | 93% | 3,0% |

Em média, os prêmios menores devolvem 10% a 30% do valor apostado, conforme a
loteria. O restante é a chance do prêmio principal. O programa trata loteria como
diversão, não como investimento.

## 6. Estudo dos acúmulos (dados até o concurso de 03/12/2026)

"Acumulou" = ninguém acertou o prêmio principal (sena, quina ou 15 pontos).
Concursos especiais (Mega da Virada, Quina de São João, Lotofácil da
Independência) ficam de fora, porque têm regras e volume de apostas próprios.

### Quanto acumula

| Loteria | Concursos normais | Acumulou (todos) | Acumulou (últimos 300) | Maior sequência |
|---|---|---|---|---|
| Mega-Sena | 1.975 | 79% | 86% | 22 seguidos |
| Quina | 5.105 | 78% | 88% | 28 seguidos |
| Lotofácil | 3.399 | 14% | 26% | 4 seguidos |

### Quais sorteios acumulam

Se o público aposta mais em certos números, um sorteio com esses números tem mais
gente acertando e acumula menos. Os dados confirmam:

| Números até 31 no sorteio | Mega-Sena acumulou | Quina acumulou |
|---|---|---|
| 0 | 69% (16 sorteios) | 81% |
| 1 | 87% | 82% |
| 2 | 86% | 78% |
| 3 | 79% | 74% |
| 4 | 77% | 72% |
| 5 | 72% | 35% (31 sorteios) |
| 6 | **48%** (33 sorteios) | — |

**Os números que mais acumulam** são os menos apostados, e vice-versa:

| | Mais acumulam | Menos acumulam |
|---|---|---|
| Mega-Sena | 41, 52, 50, 47, 44 (85–86%) | 01, 12, 13, 08, 25 (71–74%) |
| Quina | 70, 42, 41, 71, 61 (83–87%) | 10, 07, 04, 13, 05 (69–73%) |

Na Lotofácil a diferença entre números isolados (12% a 16%) é do tamanho da
variação normal, mas o efeito aparece quando se olha o jogo inteiro (abaixo).

### Teste rigoroso

Para não confundir com mudanças de época (preço da aposta, número de apostadores),
os sorteios foram comparados **dentro de blocos de 100 concursos**, e a popularidade
de cada sorteio foi medida por um modelo treinado em **outros** concursos
(validação cruzada: concursos pares avaliam os ímpares e vice-versa).

| Loteria | Sorteios pouco apostados acumularam | Muito apostados | Diferença | Correlação por número |
|---|---|---|---|---|
| Mega-Sena | 83,1% | 75,6% | +7,5 pp (4,1 erros-padrão) | −0,68 |
| Quina | 82,2% | 73,6% | +8,7 pp (7,5 erros-padrão) | −0,68 |
| Lotofácil | 16,3% | 11,1% | +5,2 pp (4,4 erros-padrão) | −0,49 |

Por quintil de popularidade (do menos ao mais apostado), a Mega-Sena acumulou
86%, 83%, 81%, 78% e 70%; a Quina, 83%, 81%, 80%, 76% e 70%.

**Conclusão:** acúmulo não é sorte do número. Ele mede quantas pessoas apostaram
nos números sorteados. Um modelo feito só com as faixas menores previu quais
sorteios do prêmio principal acumulariam, o que confirma o modelo de popularidade
por um caminho independente.

### O que isso significa se o bolão ganhar o prêmio principal

Nos últimos 300 concursos houve, em média, 0,15 ganhador da sena por concurso na
Mega-Sena, 0,14 da quina na Quina e cerca de 2 dos 15 pontos na Lotofácil. Supondo
os outros ganhadores como um processo de Poisson ajustado pela popularidade do jogo:

| Se o bolão acertar o prêmio principal | Leva sozinho | Fatia média do prêmio |
|---|---|---|
| Mega-Sena, jogo só com datas (1 a 31) | 80% | 89,5% |
| Mega-Sena, jogo ao acaso | 86% | 92,8% |
| **Mega-Sena, jogo gerado pelo programa** | **90%** | **95,0%** |
| Quina, jogo só com datas | 84% | 91,7% |
| Quina, jogo ao acaso | 87% | 93,4% |
| **Quina, jogo gerado pelo programa** | **90%** | **94,7%** |
| Lotofácil, ao acaso × programa | 14% × 15% | 43% × 45% |

Leitura honesta: no prêmio principal da Mega e da Quina quase ninguém divide, então
o ganho do programa é ter **mais chance de levar sozinho** (90% contra 80% de quem
joga datas), e não um prêmio 1,5x maior. O "1,5x" vale para as faixas com milhares
de ganhadores, como a quadra.

### Raio-x do último acúmulo

O programa analisa sozinho o concurso mais recente que acumulou (em *Estatísticas*).
Exemplo com os acúmulos de 03/12/2026:

| | Mega-Sena 3.094 | Quina 7.177 | Lotofácil 3.845 |
|---|---|---|---|
| Dezenas | 01 09 17 22 28 53 | 34 49 50 59 71 | 15 dezenas comuns |
| Números até 31 | 5 de 6 | 0 de 5 | — |
| Popularidade da combinação | 1,25x (popular) | 0,82x (pouco apostada) | 1,04x (comum) |
| Faixa logo abaixo | quina: 98 ganhadores, 1,49x o normal | quadra: 13 ganhadores, 0,42x o normal | 14 pontos: 0,94x o normal |
| Chance de acumular | 83% (comum: 86%) | 89% (comum: 87%) | 13% (comum: 14%) |
| Leitura | Acumulou mesmo sendo popular: na sena, acumular é o normal | Acúmulo típico: pouca gente tinha esses números | Acaso normal |

Os dois casos da Mega e da Quina mostram os dois lados: o modelo explica bem as
faixas menores (a quina da Mega teve 1,5x mais ganhadores; a quadra da Quina, menos
da metade), mas no prêmio principal acumular é o resultado mais comum em qualquer
sorteio, popular ou não.

### Mito: "os números de um sorteio acumulado voltam no próximo"

Quantos números do concurso se repetem no concurso seguinte:

| | Depois de acumular | Depois de ter ganhador | Acaso (teoria) |
|---|---|---|---|
| Mega-Sena | 0,57 (1.566 casos) | 0,65 (408) | 0,60 |
| Quina | 0,32 (3.977) | 0,28 (1.127) | 0,31 |
| Lotofácil | 8,99 (464) | 8,97 (2.934) | 9,00 |

As diferenças estão dentro da variação normal. Um acúmulo não faz os números
voltarem: o sorteio seguinte é independente.

## 7. Limitações

- A popularidade é medida nas faixas menores (quadra, duque, 11 pontos). O estudo
  dos acúmulos (seção 6) confirma que ela também vale para o prêmio principal.
- As preferências do público mudam com o tempo, por isso o modelo usa só os
  concursos recentes e é recalculado a cada atualização.
- As chances seguem a tabela da Caixa, que arredonda para o inteiro mais próximo.
  Única diferença: na quadra da Quina, a conta dá 64.106,7, que arredonda para
  64.107, e a Caixa publica 64.106.
