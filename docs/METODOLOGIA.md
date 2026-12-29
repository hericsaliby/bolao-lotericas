# Metodologia e resultados

Este documento explica as decisões do programa e os testes feitos com os dados
oficiais da Caixa. Números calculados em 23/10/2026; a revisão de 29/12/2026 (seção 8)
corrigiu quanto a popularidade muda os prêmios e quantos ganhadores esperar.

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

Bolão de 10 jogos com a receita da v1.2.0 (na Mega, a atual rende um pouco mais: ver seção 4): nas faixas
com muitos ganhadores, o prêmio esperado por ganhador é **~1,3x** (quadra) e **~1,4x**
(quina) o de um jogo comum na Mega-Sena, e **~1,1x a 1,2x** na Quina (a versão anterior
dizia 1,5x e 1,25x: ver seção 8). No prêmio principal, onde quase sempre há 0 ou 1 ganhador, o efeito aparece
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

### Um estilo só (v1.3.0)

Até a v1.2.0 a pessoa combinava três controles (evitar populares, espalhar e Mega da
Virada). Medindo todas as combinações, uma receita por loteria basta (10 jogos; "rigor" é
a fração de candidatos que segue para a escolha do menos popular):

| Loteria | Receita do Recomendado | Algum prêmio | Surpresinha | Prêmio por ganhador |
|---|---|---|---|---|
| Mega-Sena | foge muito dos populares (rigor 0,60) | 0,43% | 0,43% | quadra +39%, quina +51% |
| Quina | espalha e foge dos populares (rigor 0,10) | 27% | 25% | terno +16%, quadra +24% |
| Lotofácil | cobertura | 77% | 67% | 14 pontos +3% |

- Na Mega, fugir mais não tira chance. Com 16 jogos na Virada, a volta de cada R$ 1 foi de
  R$ 0,70 (rigor 0,35) para R$ 0,74; com 50 jogos, de R$ 0,65 para R$ 0,72.
- Na Quina, rigor maior rende só ~2% a mais e, com 33 jogos, derruba a chance de 66% para 61%.
- Na Lotofácil, trocar cobertura por popularidade rende ~1,5% a mais e derruba a chance de
  77% para 59%. Não compensa.
- Fugir dos populares sem espalhar é a pior combinação para a chance (Lotofácil: 52%).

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
Independência) ficam de fora, porque têm regras e volume de apostas próprios. São
identificados pela arrecadação 6x maior que a dos vizinhos; concursos normais muito
acumulados (2x a 4x) continuam na conta.

### Quanto acumula

| Loteria | Concursos normais | Acumulou (todos) | Acumulou (últimos 300) | Maior sequência |
|---|---|---|---|---|
| Mega-Sena | 2.005 | 79% | 86% | 22 seguidos |
| Quina | 5.105 | 78% | 88% | 28 seguidos |
| Lotofácil | 3.402 | 14% | 26% | 3 seguidos |

### Quais sorteios acumulam

Se o público aposta mais em certos números, um sorteio com esses números tem mais
gente acertando e acumula menos. Os dados confirmam:

| Números até 31 no sorteio | Mega-Sena acumulou | Quina acumulou |
|---|---|---|
| 0 | 69% (16 sorteios) | 81% |
| 1 | 87% | 82% |
| 2 | 85% | 78% |
| 3 | 78% | 74% |
| 4 | 77% | 72% |
| 5 | 73% | 35% (31 sorteios) |
| 6 | **47%** (34 sorteios) | — |

**Os números que mais acumulam** são os menos apostados, e vice-versa:

| | Mais acumulam | Menos acumulam |
|---|---|---|
| Mega-Sena | 41, 50, 47, 52, 44 (84–86%) | 01, 12, 13, 06, 08 (71–74%) |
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
| Mega-Sena | 82,8% | 75,0% | +7,8 pp (4,3 erros-padrão) | −0,68 |
| Quina | 82,3% | 73,5% | +8,7 pp (7,6 erros-padrão) | −0,68 |
| Lotofácil | 16,3% | 11,0% | +5,3 pp (4,5 erros-padrão) | −0,49 |

Por quintil de popularidade (do menos ao mais apostado), a Mega-Sena acumulou
86%, 82%, 80%, 77% e 70%; a Quina, 84%, 80%, 80%, 76% e 69%.

**Conclusão:** acúmulo não é sorte do número. Ele mede quantas pessoas apostaram
nos números sorteados. Um modelo feito só com as faixas menores previu quais
sorteios do prêmio principal acumulariam, o que confirma o modelo de popularidade
por um caminho independente.

### O que isso significa se o bolão ganhar o prêmio principal

Nos últimos 300 concursos houve, em média, 0,16 ganhador da sena por concurso na
Mega-Sena, 0,14 da quina na Quina e cerca de 2 dos 15 pontos na Lotofácil. Supondo
os outros ganhadores como um processo de Poisson ajustado pela popularidade do jogo:

| Se o bolão acertar o prêmio principal | Leva sozinho | Fatia média do prêmio |
|---|---|---|
| Mega-Sena, jogo só com datas (1 a 31) | 80% | 89,4% |
| Mega-Sena, jogo ao acaso | 86% | 92,7% |
| **Mega-Sena, jogo gerado pelo programa** | **90%** | **94,8%** |
| Quina, jogo só com datas | 84% | 91,7% |
| Quina, jogo ao acaso | 87% | 93,4% |
| **Quina, jogo gerado pelo programa** | **90%** | **94,7%** |
| Lotofácil, ao acaso × programa | 14% × 15% | 43% × 45% |

Leitura honesta: no prêmio principal da Mega e da Quina quase ninguém divide, então
o ganho do programa é ter **mais chance de levar sozinho** (90% contra 80% de quem
joga datas), e não um prêmio bem maior. O ganho de ~1,3x vale para as faixas com milhares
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

## 7. Revisão estatística e ferramentas de decisão (v1.1.0)

### Os sorteios são aleatórios? (testes com todos os concursos)

| Teste | Mega-Sena | Quina | Lotofácil |
|---|---|---|---|
| Frequência igual para todos os números (qui-quadrado) | p = 0,02 | p = 0,10 | p = 0,49 |
| Números repetidos do concurso anterior (acaso: 0,60 / 0,31 / 9,00) | 0,58 | 0,31 | 8,97 |
| Memória na soma das dezenas (autocorrelação) | −0,02 | −0,02 | −0,01 |
| "Mais frequentes até hoje" acertam no seguinte (acaso: igual à linha 2) | 0,603 | 0,317 | 9,03 |

O desvio de frequência na Mega (p = 0,02) não ajuda a prever: a estratégia que
aposta nos mais frequentes acerta exatamente como o acaso. **Conclusão:** não existe
sinal para um modelo aprender sobre os números. O machine learning do programa
prevê o comportamento dos apostadores, não o sorteio. Por isso a opção "Priorizar
números quentes" foi retirada e quentes e frios passaram a ser só curiosidade.

### O modelo de popularidade deixa algo de fora?

Resíduos do modelo (ganhadores reais ÷ previstos) agrupados por padrões que o
público costuma usar, nos 1.800 concursos recentes:

| Padrão no sorteio | Mega-Sena | Quina |
|---|---|---|
| Repete números do concurso anterior (0 / 1 / 2) | 1,01 / 0,99 / 1,00 | 1,00 / 1,00 / 1,01 |
| Números consecutivos (0 / 1 / 2) | 1,02 / 0,97 / 0,95 | 1,00 / 1,00 / 1,00 |
| Vários com o mesmo final, múltiplos de 5, mesma dezena | 0,98 a 1,03 | 0,99 a 1,01 |

Todos dentro de ±5%: o modelo aditivo número a número já captura a preferência do
público nessas faixas.

### Quanto volta cada R$ 1 (valor esperado)

`retorno = Σ P(faixa) × prêmio líquido da faixa`, com o prêmio principal dividido por
`1 + K`, `K ~ Poisson(λ × popularidade do jogo)` outros ganhadores, e imposto de renda
de 30% sobre a parte acima do limite de isenção. Em 04/12/2026, com as estimativas da
Caixa:

| Loteria | Prêmio estimado | Volta por R$ 1 (jogo comum) | Bolão do programa | Empata com prêmio de |
|---|---|---|---|---|
| Mega-Sena | R$ 130 mi | R$ 0,37 | R$ 0,43 | R$ 421 mi |
| Lotofácil | R$ 5 mi | R$ 0,41 | R$ 0,42 | R$ 27 mi |
| Quina | R$ 3,3 mi | R$ 0,16 | R$ 0,20 | R$ 95 mi |

### Mega da Virada

As Viradas (arrecadação 20x maior que a dos vizinhos) tiveram 2, 2, 5, 5, 8 e 6
ganhadores da sena entre 2020 e 2025. Com ~6 ganhadores esperados, a divisão domina:

| Se o bolão acertar a sena na Virada | Fatia média do prêmio |
|---|---|
| Só datas (1 a 31) | ~6% |
| Jogo ao acaso | ~13% |
| **Bolão do programa (modo Virada, fuga mais rigorosa)** | **~24%** |

É onde o programa mais faz diferença. Com um prêmio do tamanho da última Virada
(R$ 1,09 bilhão), cada R$ 1 do bolão do programa volta **~R$ 0,92**, contra
**R$ 0,54** de um jogo comum: é a aposta de melhor retorno do ano, embora ainda
devolva menos do que custa.

### Simulador de orçamento

Monte Carlo com os prêmios reais (por ganhador, líquidos) dos últimos 300 concursos.
Exemplo: Mega-Sena, 10 jogos, 3 concursos por semana, 1 ano (R$ 9.360): metade dos
anos termina sem nenhum prêmio, 27% têm um prêmio de R$ 1.000 ou mais e ~1% recupera
o gasto. O custo esperado do ano é de ~R$ 5.900.

## 8. Revisão de 29/12/2026

### Algum método prevê o sorteio?

Cada método escolhe os números de cada concurso usando só os sorteios anteriores
([estudos/previsao.py](../estudos/previsao.py)). Acertos médios por jogo:

| Método | Mega-Sena (2.499) | Lotofácil (3.265) | Quina (6.597) |
|---|---|---|---|
| Quentes (50 concursos) | 0,617 | 9,003 | 0,308 |
| Frios (50 concursos) | 0,574 | 8,972 | 0,302 |
| Mais atrasados | 0,575 | 9,027 | 0,308 |
| Mais sorteados na história | 0,605 | 9,023 | 0,318 |
| Repetir o último sorteio | 0,583 | 8,977 | 0,310 |
| Cadeia de Markov | 0,601 | 9,018 | 0,308 |
| Aprendizado de máquina (regressão logística) | 0,635 | 9,020 | 0,318 |
| **Acaso (teoria)** | **0,600** | **9,000** | **0,3125** |
| Variação normal com tantos testes | 0,556 a 0,644 | 8,934 a 9,066 | 0,292 a 0,333 |

O maior desvio é o do aprendizado de máquina na Mega (2,5 erros-padrão). Com ~30 testes,
um desvio desses aparece por sorte em cerca de 1 a cada 4 vezes. Investigado: as
probabilidades que ele dá aos números são **piores** que a uniforme (verossimilhança
menor), e ele fez 0 ou 1 quadra em 2.499 concursos, quando o acaso faria 1,1. Não serve
para escolher números.

### A popularidade pesa diferente em cada faixa

Havia dois erros na conta dos prêmios:

1. O modelo é medido na quadra e era usado igual em todas as faixas. Para dividir a sena,
   os outros precisam ter os 6 números iguais, então o efeito lá é mais forte.
2. Na quadra, a conta usava os 6 números do jogo. Mas quem faz quadra acertou só 4 deles;
   os outros 2 sorteados são de fora. O ganho era exagerado.

Agora cada faixa tem a sua curva (`log(ganhadores) = θ·s + c·s²`, regressão de Poisson
com `s` medido em concursos fora do treino). O prêmio principal, com poucos ganhadores,
parte da faixa logo abaixo e só se afasta dela conforme os dados. Conferência com os
**prêmios reais** de 500 concursos que o modelo não viu
([estudos/validar_premios.py](../estudos/validar_premios.py)): quanto jogos impopulares
receberam, comparados a jogos ao acaso.

| Faixa | Real | Modelo novo | Modelo antigo |
|---|---|---|---|
| Mega-Sena, quadra | 1,26x | 1,28x | 1,73x |
| Mega-Sena, quina | 1,29x | 1,36x | 1,73x |
| Quina, duque | 1,10x | 1,09x | 1,27x |
| Quina, terno | 1,22x | 1,19x | 1,27x |
| Quina, quadra | 1,34x | 1,28x | 1,27x |
| Lotofácil, 14 pontos | 1,29x | 1,12x | 1,14x |

### Quantos ganhadores esperar

Antes, a média dos concursos recentes. Agora, as vendas previstas para o próximo
concurso: se acumulou, as do último × o crescimento típico; se saiu ganhador, a mediana
de depois de um ganhador. Na Virada, as vendas da última dão ~8 ganhadores da sena (a
média usada antes dava 6). Com o prêmio de R$ 1 bilhão, cada R$ 1 volta ~R$ 0,40 em um
jogo comum e ~R$ 0,70 a 0,76 no bolão do programa.

### Cobertura na Lotofácil

Os jogos são escolhidos para que, juntos, saiam premiados no maior número possível de
8.000 sorteios simulados, e depois melhorados trocando um número por vez. A chance de
cada jogo não muda, nem o retorno médio: cai a chance de o bolão sair sem nada.

| Jogos | Ao acaso | Antes | Agora |
|---|---|---|---|
| 5 | 43% | 46% | 49% |
| 10 | 67% | 73% | 77% |
| 20 | 89% | 93% | 96% |

Na Quina e na Mega o mesmo método não trouxe ganho sem perder na divisão do prêmio, e o
app continua com o método anterior.

## 9. Limitações

- A popularidade é medida nas faixas menores (quadra, duque, 11 pontos). O estudo
  dos acúmulos (seção 6) confirma que ela também vale para o prêmio principal.
- As preferências do público mudam com o tempo, por isso o modelo usa só os
  concursos recentes e é recalculado a cada atualização.
- O número esperado de ganhadores (λ) vem das vendas previstas, que erram em média de 8%
  (Quina) a 17% (Mega).
- O imposto usa 30% sobre a parte acima de R$ 2.428,80 (referência; confira a regra).
- As chances seguem a tabela da Caixa, que arredonda para o inteiro mais próximo.
  Única diferença: na quadra da Quina, a conta dá 64.106,7, que arredonda para
  64.107, e a Caixa publica 64.106.
