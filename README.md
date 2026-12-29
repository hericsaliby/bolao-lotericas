# Gerador do Bolão — Mega-Sena, Lotofácil e Quina

[![testes](https://github.com/hericsaliby/bolao-lotericas/actions/workflows/testes.yml/badge.svg)](https://github.com/hericsaliby/bolao-lotericas/actions/workflows/testes.yml)
![Python](https://img.shields.io/badge/Python-3.10%2B-3776AB?logo=python&logoColor=white)
![Windows](https://img.shields.io/badge/Windows-.exe-0078D6)
[![site](https://github.com/hericsaliby/bolao-lotericas/actions/workflows/site.yml/badge.svg)](https://github.com/hericsaliby/bolao-lotericas/actions/workflows/site.yml)
![Licença MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-green)

App (celular e Windows) que usa os **dados públicos da Caixa** para montar o bolão do escritório:
a mesma chance de ganhar, mas **menos gente dividindo o prêmio quando ganhar**, conferência
automática dos resultados e nada de jogo repetido.

![Tela principal](docs/img/tela-principal.png)

## 📱 Usar no celular

**[Abrir o Gerador do Bolão](https://hericsaliby.github.io/bolao-lotericas/)**: funciona em qualquer celular ou computador,
sem instalar nada. No celular, use *Adicionar à tela inicial* para ficar com ícone de app.
Os dados da Caixa são atualizados sozinhos várias vezes ao dia. Carrinho e apostas ficam
guardados no próprio aparelho.

## ⬇️ Programa para Windows

**[Baixar a versão mais nova (Windows)](https://github.com/hericsaliby/bolao-lotericas/raw/main/download/Gerador-Bolao.zip)**

1. Extraia o zip e abra o **Gerador Bolao.exe**. Não precisa instalar nada.
2. Se o Windows mostrar *"O Windows protegeu o computador"*: *Mais informações* > *Executar assim mesmo*.
3. Quando sair versão nova, o próprio programa mostra uma faixa amarela no topo.

## A ideia em números

Todo jogo tem a mesma chance de ser sorteado, mas o prêmio é **dividido** entre os
ganhadores. Analisando 17 mil concursos da Caixa:

- **O público aposta em datas** (1 a 31). Na Mega-Sena, sorteios só com números até
  31 tiveram **1,69x** mais ganhadores que o normal; sorteios sem nenhum, **0,71x**.
- **Um modelo estatístico** estima o quanto cada número é apostado. Validado em 300
  concursos que ele não viu: correlação de **0,84** na Mega-Sena e **0,96** na Quina.
- **Resultado:** quando acertam, os jogos gerados rendem em média **~1,3x** (quadra) a
  **~1,4x** (quina) o prêmio de um jogo comum na Mega-Sena. Conferido com os prêmios
  reais de 500 concursos que o modelo não viu.
- **Mega da Virada:** pelas vendas, ~8 ganhadores da sena. Se o bolão acertar, a fatia
  média com jogos do programa é de ~24%, contra ~13% de um jogo comum e ~6% de quem
  joga datas.
- **Nenhum modelo prevê os números:** testes de frequência, repetição e memória entre
  concursos confirmam que os sorteios são sorte pura. O app prevê o comportamento dos
  apostadores, não o sorteio.
- **Estudo dos acúmulos:** sorteios com números pouco apostados acumulam mais
  (Mega-Sena: 83% contra 76%). Se o bolão acertar a sena com um jogo do programa, a
  chance de levar sozinho é de **90%**, contra 80% de quem joga só datas.
- **Prever não funciona:** quentes, frios, atrasados, cadeia de Markov e aprendizado de
  máquina foram testados em mais de 12 mil concursos. Nenhum acerta mais que o acaso
  além do que a sorte explica ([estudos/](estudos)).

Método, tabelas e limitações: **[docs/METODOLOGIA.md](docs/METODOLOGIA.md)**.

## Funcionalidades

| | |
|---|---|
| **Gerar jogos** | Nunca repetidos; evitar números populares (recomendado) ou totalmente aleatório |
| **Mega da Virada** | Modo próprio, que foge dos populares com mais rigor (a Virada tem vários ganhadores) |
| **Quanto volta cada R$ 1** | Valor esperado de cada loteria no próximo concurso, já com imposto, e o prêmio que faria a aposta empatar |
| **Orçamento** | Simulação de Monte Carlo: quanto o bolão gasta e recebe em um ano, com os prêmios reais |
| **Espalhar o bolão** | Os jogos repetem o mínimo de números entre si: mais chance de o grupo levar algum prêmio. No site, a Lotofácil escolhe os jogos por cobertura (10 jogos: ~77%, contra ~67% ao acaso) |
| **Meus números** | Fixe os números de que gosta (digitando ou num volante na tela); o programa completa o resto |
| **Carrinho** | Marque os jogos de que gostou, guarde no carrinho e depois registre ou remova |
| **Conferência automática** | Avisa quando sai o resultado e quanto o bolão ganhou, inclusive em jogos de 7+ números |
| **Gasto × ganho** | Saldo do bolão com os preços da tabela da Caixa |
| **Próximo sorteio** | Data, prêmio estimado e números do último sorteio em destaque |
| **Raio-x do acúmulo** | Por que ninguém ganhou o último concurso acumulado, e quais números mais acumulam |
| **WhatsApp** | "Copiar" monta a mensagem pronta para o grupo |

<p align="center">
  <img src="docs/img/carrinho.png" width="49%" alt="Carrinho">
  <img src="docs/img/minhas-apostas.png" width="49%" alt="Minhas apostas (exemplo de demonstração)">
</p>
<p align="center"><sub>Carrinho e conferência automática (imagens com jogos de demonstração).</sub></p>

## Por dentro

```mermaid
flowchart LR
    caixa["Site da Caixa<br/>planilha oficial + consulta"] --> dados["dados.py<br/>download, leitura e cache"]
    dados --> estrategia["estrategia.py<br/>modelo de popularidade,<br/>geração e avaliação"]
    dados --> conferencia["conferencia.py<br/>prêmios e custos"]
    estrategia --> tela["loterias.py<br/>tela (Tkinter)"]
    conferencia --> tela
    carrinho["carrinho.py"] --> tela
    github["GitHub<br/>download/versao.json"] --> atualizacao["atualizacao.py<br/>aviso de versão nova"] --> tela
    estrategia --> gerarsite["gerar_site.py<br/>(GitHub Actions, várias vezes ao dia)"] --> site["site/<br/>versão web (GitHub Pages)"]
```

**Destaques técnicos**

- **Dados:** leitura da planilha `.xlsx` oficial sem bibliotecas externas, cache
  incremental, nova tentativa quando a Caixa limita pedidos (HTTP 429) e descoberta
  automática do servidor da Caixa (que mudou de endereço durante o projeto).
- **Estatística:** regressão aditiva com regularização para separar o "peso" de cada
  número, validação fora da amostra, backtest de estratégias e simulação de Monte
  Carlo com teste de significância antes de mostrar qualquer diferença.
- **Engenharia:** módulos separados por responsabilidade, 42 testes automáticos
  rodando no GitHub Actions a cada envio, `.exe` com PyInstaller e aviso automático de
  versão nova.
- **Produto:** feito para colegas não técnicos. Linguagem simples, explicação de
  cada opção na tela e transparência sobre o que **não** aumenta a chance.

## Rodar pelo código

Requer Python 3.10+ (só biblioteca padrão).

```bash
python loterias.py                              # abre o programa
python -m unittest discover -s tests -t . -v    # roda os testes
pyinstaller --onefile --windowed --name "Gerador Bolao" loterias.py   # gera o .exe
```

| Arquivo | Função |
|---|---|
| `loterias.py` | Tela |
| `dados.py` | Download e leitura dos dados oficiais da Caixa |
| `estrategia.py` | Modelo de popularidade, geração dos jogos, chances e acúmulos |
| `decisao.py` | Valor esperado, Mega da Virada e simulador de orçamento |
| `conferencia.py` | Apostas, conferência de prêmios e custos |
| `carrinho.py` | Jogos separados para decidir depois |
| `atualizacao.py` | Versão do programa e aviso de versão nova |
| `gerar_site.py` | Gera os dados da versão web (`site/dados`) com o mesmo código Python |
| `site/` | Versão web: HTML, CSS e JavaScript, sem bibliotecas |
| `tests/` | Testes automáticos |
| `docs/` | Metodologia e imagens |
| `download/` | Zip da versão atual e `versao.json` (lido pelo aviso de versão nova) |

## Aviso

Projeto pessoal, sem vínculo com a Caixa. Loteria é diversão: o programa não
aumenta a chance de ganhar e mostra as chances reais de cada prêmio.

## Autor

**Heric Saliby** · [GitHub](https://github.com/hericsaliby)
