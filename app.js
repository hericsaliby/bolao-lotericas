/* Gerador do Bolão — versão web.
 *
 * Os dados (resultados, modelo de popularidade, estudos) vêm de dados/*.json,
 * gerados por gerar_site.py com o mesmo código Python do programa de Windows.
 * Aqui ficam a geração dos jogos, a conferência e as contas do bolão.
 * Carrinho e apostas ficam guardados neste aparelho (localStorage).
 */
"use strict";

const VERSAO_SITE = (/[?&]v=(\w+)/.exec(document.currentScript?.src || "") || [])[1];
const MODOS = ["megasena", "lotofacil", "quina"];
// O "Recomendado" usa em cada loteria a receita que se saiu melhor nas medições
// (docs/METODOLOGIA.md, seção 4). Igual a ESTILOS/EXPLICA_ESTILO de estrategia.py.
const NOME_ESTILO = { recomendado: "Recomendado", surpresinha: "Surpresinha" };
const EXPLICA_ESTILO = {
  megasena: "Foge dos números que o público mais aposta (datas de aniversário, sequências). A chance é a mesma, mas, se acertar, o prêmio é dividido com menos gente.",
  lotofacil: "Escolhe jogos que se completam: juntos eles cobrem mais resultados, e o bolão tem mais chance de levar algum prêmio.",
  quina: "Faz as duas coisas: espalha os números entre os jogos, para ter mais chance de algum prêmio, e foge dos mais apostados, para dividir com menos gente.",
};
const EXPLICA_SURPRESINHA = "Números ao acaso, como a Surpresinha da lotérica. Cada jogo tem a mesma chance de sempre, mas o bolão fica sem as vantagens do Recomendado.";
// médias medidas com 10 jogos: [o quê, Recomendado, Surpresinha]
const COMPARA_ESTILO = {
  megasena: [["Chance de algum prêmio", "0,4%", "0,4%"], ["Prêmio se acertar a quadra", "+40%", "normal"], ["Prêmio se acertar a quina", "+50%", "normal"]],
  lotofacil: [["Chance de algum prêmio", "77%", "67%"], ["Prêmio se acertar 14 pontos", "normal", "normal"]],
  quina: [["Chance de algum prêmio", "27%", "25%"], ["Prêmio se acertar o terno", "+15%", "normal"], ["Prêmio se acertar a quadra", "+25%", "normal"]],
};
const FORCA_EFEITO = {
  megasena: "forte na sena: jogos populares são divididos com ~2,5x mais gente que os impopulares",
  quina: "médio: sorteios com números populares têm ~2x mais ganhadores na quadra",
  lotofacil: "pequeno: diferença de ~30% no número de ganhadores dos 14 pontos",
};
const DIAS = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];

const S = {
  modo: LSget("modo", "megasena"),
  estilo: "recomendado",
  dados: {},
  geral: null,
  ultimos: null, // {modo, jogos, fixos, marcados: Set}
  tela: "gerar",
  caixa: {}, // situação da consulta direta à Caixa
};
let IR = { aliquota: 0.30, isencao: 2428.80 };

// ---------- utilidades ----------

function LSget(k, padrao) {
  try { const v = JSON.parse(localStorage.getItem("bolao." + k)); return v ?? padrao; }
  catch { return padrao; }
}
function LSset(k, v) { localStorage.setItem("bolao." + k, JSON.stringify(v)); }
const $ = (id) => document.getElementById(id);
const dd = (n) => String(n).padStart(2, "0");
const reais = (v) => v == null ? "—" :
  "R$ " + v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const milhoes = (v) => Math.round(v / 1e6).toLocaleString("pt-BR");
const pct0 = (x) => Math.round(x * 100) + "%";
const vezes = (x) => x.toFixed(2).replace(".", ",") + "x";
const plural = (n, s, p) => `${n} ${n === 1 ? s : p || s + "s"}`;
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const chave = (j) => j.join("-");

function rand() { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] / 4294967296; }
function amostra(lista, k) {
  const a = lista.slice();
  for (let i = 0; i < k; i++) {
    const j = i + Math.floor(rand() * (a.length - i));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a.slice(0, k);
}
function comb(n, k) {
  if (k < 0 || k > n) return 0;
  k = Math.min(k, n - k);
  let r = 1;
  for (let i = 1; i <= k; i++) r = r * (n - k + i) / i;
  return Math.round(r);
}
function porcentagem(p) {
  const pct = p * 100;
  if (pct <= 0) return "0%";
  const casas = pct >= 0.01 ? 2 : 1 - Math.floor(Math.log10(pct));
  return pct.toFixed(casas).replace(".", ",") + "%";
}
function toast(msg) {
  const t = $("toast");
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { t.hidden = true; }, 3200);
}
function parseData(txt) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(txt || "");
  return m ? new Date(+m[3], +m[2] - 1, +m[1]) : null;
}
// a Mega da Virada é sorteada em 31/12 ou, como a de 2025 e a de 2026, já em 01/01
function dataDaVirada(txt) {
  const d = parseData(txt);
  if (!d) return false;
  const dia = d.getDate(), mes = d.getMonth();
  return (dia === 31 && mes === 11) || (dia === 1 && mes === 0);
}
function descreverData(txt) {
  const d = parseData(txt);
  if (!d) return txt || "—";
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  const dias = Math.round((d - hoje) / 86400000);
  const pre = dias === 0 ? "HOJE, " : dias === 1 ? "amanhã, " : "";
  return `${pre}${DIAS[d.getDay()]}, ${txt}`;
}
function agoraTxt() {
  const d = new Date();
  return `${dd(d.getDate())}/${dd(d.getMonth() + 1)}/${d.getFullYear()} ${dd(d.getHours())}:${dd(d.getMinutes())}`;
}
function bolas(jogo, { saiu = new Set(), fixos = new Set() } = {}) {
  return '<div class="bolas">' + jogo.map((n) =>
    `<span class="bola${saiu.has(n) ? " saiu" : ""}${fixos.has(n) ? " fixo" : ""}">${dd(n)}</span>`).join("") + "</div>";
}
function faixasDesc(cfg) {
  return Object.keys(cfg.faixas).map(Number).sort((a, b) => b - a);
}

// ---------- contas (mesmas do programa de Windows) ----------

function chanceFaixa(cfg, a) {
  const total = cfg.ate - cfg.de + 1;
  return comb(cfg.aposta, a) * comb(total - cfg.aposta, cfg.sorteio - a) / comb(total, cfg.sorteio);
}
function liquido(p) { return p - IR.aliquota * Math.max(0, p - IR.isencao); }
function fatiaMediaLiquida(premio, lam) {
  let total = 0, pk = Math.exp(-lam);
  for (let k = 0; k < 200; k++) {
    total += pk * liquido(premio / (1 + k));
    pk *= lam / (k + 1);
    if (pk < 1e-12 && k > lam) break;
  }
  return total;
}
function valorEsperado(cfg, premio, lam, valores, F = 1, rel = 1) {
  let total = chanceFaixa(cfg, cfg.sorteio) * fatiaMediaLiquida(premio, lam * F);
  for (const [a, v] of Object.entries(valores)) {
    const valor = cfg.fixas.includes(+a) ? v : v * (typeof rel === "number" ? rel : rel[a] ?? 1);
    total += chanceFaixa(cfg, +a) * liquido(valor);
  }
  return { total, por_real: total / cfg.preco };
}
// chance de o próximo sorteio acertar pelo menos `alvo` números de um jogo com `tam` números
function chanceMinima(cfg, tam, alvo) {
  const total = cfg.ate - cfg.de + 1;
  let p = 0;
  for (let a = alvo; a <= Math.min(tam, cfg.sorteio); a++) {
    p += comb(tam, a) * comb(total - tam, cfg.sorteio - a) / comb(total, cfg.sorteio);
  }
  return p;
}
function menorFaixa(cfg) { return Math.min(...Object.keys(cfg.faixas).map(Number)); }
// um jogo com mais números equivale a todos os jogos simples que cabem dentro dele
function simplesDe(jogo, cfg) {
  if (jogo.length === cfg.aposta) return [jogo];
  const out = [], atual = [];
  (function passo(i) {
    if (atual.length === cfg.aposta) { out.push(atual.slice()); return; }
    for (let j = i; j <= jogo.length - (cfg.aposta - atual.length); j++) {
      atual.push(jogo[j]); passo(j + 1); atual.pop();
    }
  })(0);
  return out;
}
function divisao(d, jogo) {
  const m = d.modelo;
  if (!m) return 1;
  prepararModelo(m);
  return Math.exp(logPop(m, somaPesos(m, jogo))) / m.norma;
}
// Mesmas contas de ModeloPopularidade (estrategia.py): a popularidade pesa diferente em
// cada faixa, e só os números do jogo que saíram contam na divisão daquela faixa.
const GH7 = [[0, 0.4571428571], [1.1544053948, 0.2401231786], [-1.1544053948, 0.2401231786],
  [2.3667594107, 0.0307571240], [-2.3667594107, 0.0307571240],
  [3.7504397177, 0.0005482689], [-3.7504397177, 0.0005482689]];
const mediaNormal = (mu, dp, f) => GH7.reduce((t, [z, p]) => t + p * f(mu + dp * z), 0);
function somaPesos(m, jogo) { let s = 0; for (const n of jogo) s += m.pesos[n] - m.media; return s; }
function logPop(m, s, a = null) { // a = null: prêmio principal
  const [t, c] = m.calib[a ?? m.abaixo];
  if (c > 0) s = Math.max(s, -t / (2 * c));
  return (a == null ? m.kappa : 1) * (t * s + c * s * s);
}
function prepararModelo(m) {
  if (m.norma) return;
  m.norma = mediaNormal(0, m.desvio, (x) => Math.exp(logPop(m, x)));
  m.normaRel = {};
  for (const a of Object.keys(m.calib)) m.normaRel[a] = mediaNormal(0, m.desvio, (x) => Math.exp(-logPop(m, x, a)));
}
function premiosRelativos(d, jogo) {
  const m = d.modelo, k = d.cfg.sorteio, marcados = new Set(jogo);
  prepararModelo(m);
  const dentro = jogo.map((n) => m.pesos[n] - m.media), fora = [];
  for (let n = d.cfg.de; n <= d.cfg.ate; n++) if (!marcados.has(n)) fora.push(m.pesos[n] - m.media);
  const parte = (v) => {
    const n = v.length, md = v.reduce((x, y) => x + y, 0) / n;
    const vr = v.reduce((x, y) => x + (y - md) ** 2, 0) / n;
    return (q) => [q * md, n > 1 ? q * vr * (n - q) / (n - 1) : 0];
  };
  const pd = parte(dentro), pf = parte(fora), out = {};
  for (const a of Object.keys(m.calib).map(Number)) {
    if (d.cfg.fixas.includes(a)) continue;
    const [m1, v1] = pd(a), [m2, v2] = pf(k - a);
    out[a] = mediaNormal(m1 + m2, Math.sqrt(Math.max(0, v1 + v2)), (x) => Math.exp(-logPop(m, x, a))) / m.normaRel[a];
  }
  return out;
}
function premiosDoBolao(d, simples) { // {faixa: prêmio relativo médio}
  const t = {};
  for (const j of simples) for (const [a, v] of Object.entries(premiosRelativos(d, j))) t[a] = (t[a] || 0) + v / simples.length;
  return t;
}
function temSequencia(jogo, tamanho = 3) {
  let seguidos = 1;
  for (let i = 1; i < jogo.length; i++) {
    seguidos = jogo[i] === jogo[i - 1] + 1 ? seguidos + 1 : 1;
    if (seguidos >= tamanho) return true;
  }
  return false;
}
function sorteioComPeso(pesos, k) {
  const nums = [...pesos.keys()], ws = nums.map((n) => pesos.get(n));
  const escolhidos = [];
  for (let r = 0; r < k; r++) {
    let soma = 0;
    for (const w of ws) soma += w;
    const alvo = rand() * soma;
    let acc = 0, i = 0;
    for (; i < ws.length - 1; i++) { acc += ws[i]; if (acc >= alvo) break; }
    escolhidos.push(nums[i]);
    nums.splice(i, 1); ws.splice(i, 1);
  }
  return escolhidos;
}

// tamanho: quantos números em cada jogo; previos: jogos já escolhidos para o mesmo bolão
function gerarBolao(d, quantidade, estilo, espalhar, fixos, rigor, tamanho = d.cfg.aposta, previos = []) {
  const cfg = d.cfg;
  const usados = new Set(LSget("gerados." + d.modo, []).concat(previos.map(chave)));
  const livres = [];
  for (let n = cfg.de; n <= cfg.ate; n++) if (!fixos.includes(n)) livres.push(n);
  const faltam = tamanho - fixos.length;
  const usarModelo = estilo === "populares" && d.modelo;
  const filtrarSeq = estilo === "populares" && cfg.aposta <= 6 && !temSequencia(fixos);
  let pesos = null;
  if (usarModelo) {
    const vals = Object.values(d.modelo.pesos);
    const topo = Math.max(...vals), escala = 4 / ((topo - Math.min(...vals)) || 1);
    pesos = new Map(livres.map((n) => [n, Math.exp(-escala * (d.modelo.pesos[n] - topo))]));
  }
  const tentativas = cfg.aposta <= 15 ? 600 : 250;
  const semFixos = (c) => new Set(c.filter((n) => !fixos.includes(n)));
  const escolhidos = [], conjuntos = previos.map(semFixos), feitos = previos.map((j) => new Set(j));
  // com jogos maiores: não pagar duas vezes a mesma combinação nem repetir uma já sorteada
  const aproveita = (c) => {
    if (tamanho === cfg.aposta && !previos.length) return true;
    if (feitos.some((f) => c.filter((n) => f.has(n)).length >= cfg.aposta)) return false;
    return tamanho === cfg.aposta || !simplesDe(c, cfg).some((x) => d.sorteados.has(chave(x)));
  };
  let semNovo = 0;
  while (escolhidos.length < quantidade && semNovo < 8) {
    const cands = new Map();
    for (let i = 0; i < tentativas; i++) {
      const resto = pesos && i % 2 === 0 ? sorteioComPeso(pesos, faltam) : amostra(livres, faltam);
      const c = fixos.concat(resto).sort((a, b) => a - b);
      const k = chave(c);
      if (usados.has(k) || d.sorteados.has(k)) continue;
      if (filtrarSeq && temSequencia(c)) continue;
      cands.set(k, c);
    }
    let lista = [...cands.values()];
    if (!lista.length) { semNovo++; continue; }
    semNovo = 0;
    if (espalhar && conjuntos.length) {
      const rep = new Map(lista.map((c) => {
        let s = 0;
        for (const conj of conjuntos) { let x = 0; for (const n of c) if (conj.has(n)) x++; s += x * x; }
        return [c, s];
      }));
      const ord = [...rep.values()].sort((a, b) => a - b);
      const corte = ord[Math.max(0, Math.floor(lista.length * rigor) - 1)];
      lista = lista.filter((c) => rep.get(c) <= corte);
    }
    if (usarModelo) {
      const F = new Map(lista.map((c) => [c, divisao(d, c)]));
      lista.sort((a, b) => F.get(a) - F.get(b));
    } else {
      lista = amostra(lista, lista.length);
    }
    const c = lista.find(aproveita);
    if (!c) { semNovo++; continue; }
    escolhidos.push(c);
    feitos.push(new Set(c));
    conjuntos.push(semFixos(c));
    usados.add(chave(c));
  }
  return escolhidos;
}

// Um estilo só para a pessoa escolher; a receita de cada loteria fica aqui.
function gerarPorEstilo(d, quantidade, estilo, fixos, tamanho, previos) {
  if (estilo === "surpresinha") return gerarBolao(d, quantidade, "aleatorio", false, fixos, 1, tamanho, previos);
  if (d.cfg.ate <= 25) return gerarCobertura(d, quantidade, "populares", fixos, tamanho, previos);
  // na Mega, fugir mais dos populares não tira chance de prêmio; na Quina tira
  return gerarBolao(d, quantidade, "populares", true, fixos, d.modo === "megasena" ? 0.60 : 0.10, tamanho, previos);
}

// Escolhe os jogos que, juntos, saem premiados no maior número de sorteios simulados.
// Usado onde os números cabem em 25 bits (Lotofácil), a loteria em que isso rende: com
// 10 jogos, de ~73% para ~77% de chance de algum prêmio. Na Quina e na Mega não muda nada.
function bits(x) {
  x -= (x >>> 1) & 0x55555555;
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}
const mascara = (jogo) => jogo.reduce((m, n) => m | (1 << (n - 1)), 0);
function gerarCobertura(d, quantidade, estilo, fixos, tamanho, previos) {
  const cfg = d.cfg, alvo = menorFaixa(cfg), nums = [];
  for (let n = cfg.de; n <= cfg.ate; n++) nums.push(n);
  const livres = nums.filter((n) => !fixos.includes(n));
  const usados = new Set(LSget("gerados." + d.modo, []).concat(previos.map(chave)));
  const pode = (c) => !usados.has(chave(c)) && !simplesDe(c, cfg).some((x) => d.sorteados.has(chave(x)));
  const w = d.modelo && estilo === "populares" ? d.modelo.pesos : null;
  const nota = (jogo) => w ? 1 - somaPesos(d.modelo, jogo) * cfg.aposta / jogo.length : 1; // desempata pelos menos apostados
  // sorteios simulados (só para medir a cobertura): Math.random basta e é bem mais rápido
  const urna = nums.slice();
  const simulado = () => {
    let m = 0;
    for (let i = 0; i < cfg.sorteio; i++) {
      const j = i + Math.floor(Math.random() * (urna.length - i)), t = urna[i];
      urna[i] = urna[j]; urna[j] = t; m |= 1 << (urna[i] - 1);
    }
    return m;
  };
  const SORTEIOS = 8000, sort = new Int32Array(SORTEIOS);
  for (let i = 0; i < SORTEIOS; i++) sort[i] = simulado();
  const feitos = previos.map(mascara), jogos = [];
  let abertos = sort.filter((x) => !feitos.some((m) => bits(m & x) >= alvo));
  const conta = (m, lista) => { let q = 0; for (let i = 0; i < lista.length; i++) if (bits(m & lista[i]) >= alvo) q++; return q; };
  for (let r = 0; r < quantidade; r++) {
    let melhor = null, mv = -1;
    if (abertos.length < 300) { // quase tudo coberto: procura mais sorteios ainda sem prêmio
      const tudo = feitos.concat(jogos.map(mascara)), extra = Array.from(abertos);
      for (let i = 0; i < 5 * SORTEIOS && extra.length < 600; i++) {
        const x = simulado();
        if (!tudo.some((m) => bits(m & x) >= alvo)) extra.push(x);
      }
      abertos = Int32Array.from(extra);
    }
    const usar = abertos.length ? abertos : sort;
    for (let i = 0; i < 300; i++) {
      const c = fixos.concat(amostra(livres, tamanho - fixos.length)).sort((a, b) => a - b);
      const v = conta(mascara(c), usar) * nota(c);
      if (v > mv && pode(c)) { mv = v; melhor = c; }
    }
    if (!melhor) break;
    jogos.push(melhor); usados.add(chave(melhor));
    const m = mascara(melhor);
    abertos = abertos.filter((x) => bits(m & x) < alvo);
  }
  // melhora: troca um número por vez enquanto o bolão cobrir mais sorteios
  for (let volta = 0; volta < 2; volta++) for (let g = 0; g < jogos.length; g++) {
    const outros = feitos.concat(jogos.filter((_, i) => i !== g).map(mascara));
    const falta = sort.filter((x) => { for (const m of outros) if (bits(m & x) >= alvo) return false; return true; });
    if (falta.length < 200) continue; // poucos sorteios: a troca seguiria o acaso
    const atual = jogos[g];
    let melhor = atual, mv = conta(mascara(atual), falta) * nota(atual);
    for (const sai of atual) if (!fixos.includes(sai)) for (const entra of livres) if (!atual.includes(entra)) {
      const c = atual.filter((n) => n !== sai).concat(entra).sort((a, b) => a - b);
      const v = conta(mascara(c), falta) * nota(c);
      if (v > mv && pode(c)) { mv = v; melhor = c; }
    }
    usados.delete(chave(atual)); usados.add(chave(melhor)); jogos[g] = melhor;
  }
  return jogos;
}

function avaliarBolao(d, jogos) {
  const cfg = d.cfg, total = cfg.ate - cfg.de + 1, n = jogos.length;
  const alvo = menorFaixa(cfg);
  const simples = jogos.flatMap((j) => simplesDe(j, cfg));
  const chanceAcaso = 1 - jogos.reduce((p, j) => p * (1 - chanceMinima(cfg, j.length, alvo)), 1);
  const nSim = Math.min(100000, Math.max(20000, Math.floor(3e6 / Math.max(1, Math.floor(n * cfg.aposta / 6)))));
  const nums = []; for (let x = cfg.de; x <= cfg.ate; x++) nums.push(x);
  const marca = new Int32Array(cfg.ate + 1);
  const buf = new Uint32Array(cfg.sorteio);
  let ganhou = 0;
  for (let s = 1; s <= nSim; s++) {
    crypto.getRandomValues(buf);
    for (let i = 0; i < cfg.sorteio; i++) {
      const j = i + (buf[i] % (nums.length - i));
      const t = nums[i]; nums[i] = nums[j]; nums[j] = t;
      marca[nums[i]] = s;
    }
    for (const jg of jogos) {
      let ac = 0;
      for (const x of jg) if (marca[x] === s) ac++;
      if (ac >= alvo) { ganhou++; break; }
    }
  }
  const chance = ganhou / nSim;
  const erro = Math.sqrt(Math.max(chance * (1 - chance), 1e-12) / nSim);
  let maiorRep = 0;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
    const b = new Set(jogos[j]); let x = 0;
    for (const v of jogos[i]) if (b.has(v)) x++;
    maiorRep = Math.max(maiorRep, x);
  }
  const r = {
    jogos: n,
    chance_principal: simples.length * chanceFaixa(cfg, cfg.sorteio),
    distintos: new Set(jogos.flat()).size,
    distintos_acaso: Math.round(total * (1 - jogos.reduce((p, j) => p * (1 - j.length / total), 1))),
    total_numeros: total,
    maior_repeticao: maiorRep,
    chance, chance_acaso: chanceAcaso,
    diferenca_real: Math.abs(chance - chanceAcaso) > 2.5 * erro,
    faixa: cfg.faixas[alvo],
  };
  if (d.modelo) {
    const ns = simples.length;
    r.premios = premiosDoBolao(d, simples);
    const lam = d.ctx.normal ? d.ctx.normal.lam : null;
    if (lam != null) {
      r.sozinho = simples.reduce((s, j) => s + Math.exp(-lam * divisao(d, j)), 0) / ns;
      r.sozinho_comum = Math.exp(-lam);
    }
  }
  return r;
}

function decisaoBolao(d, jogos, ctx) {
  if (!ctx || !ctx.premio || !d.modelo) return null;
  const cfg = d.cfg;
  jogos = jogos.flatMap((j) => simplesDe(j, cfg));
  const F = jogos.reduce((s, j) => s + divisao(d, j), 0) / jogos.length;
  const rel = premiosDoBolao(d, jogos);
  const fatia = (f) => (1 - Math.exp(-ctx.lam * f)) / (ctx.lam * f);
  const out = {
    virada: ctx.virada, lam: ctx.lam,
    ev_bolao: valorEsperado(cfg, ctx.premio, ctx.lam, ctx.valores, F, rel).por_real,
    ev_comum: valorEsperado(cfg, ctx.premio, ctx.lam, ctx.valores).por_real,
    fatia_bolao: fatia(F), fatia_comum: fatia(1),
  };
  if (cfg.ate > 31) {
    const datas = []; for (let x = cfg.de; x <= 31; x++) datas.push(x);
    let s = 0;
    for (let i = 0; i < 500; i++) s += divisao(d, amostra(datas, cfg.aposta));
    out.fatia_datas = fatia(s / 500);
  }
  return out;
}

// ---------- conferência ----------

function premiosDoJogo(jogo, sorteadas, cfg) {
  const s = new Set(sorteadas);
  const acertos = jogo.filter((n) => s.has(n)).length;
  const n = jogo.length, faixas = Object.keys(cfg.faixas).map(Number);
  if (n === cfg.aposta) return { prem: faixas.includes(acertos) ? { [acertos]: 1 } : {}, acertos };
  const prem = {};
  for (const f of faixas) if (f <= acertos) {
    const q = comb(acertos, f) * comb(n - acertos, cfg.aposta - f);
    if (q) prem[f] = q;
  }
  return { prem, acertos };
}
function custoJogos(jogos, cfg) { return jogos.reduce((s, j) => s + cfg.preco * comb(j.length, cfg.aposta), 0); }
function descreverPremios(prem, cfg) {
  return Object.entries(prem).map(([f, q]) => [+f, q]).sort((a, b) => b[0] - a[0]).map(([f, q]) => {
    const nome = cfg.faixas[f] || `${f} acertos`;
    if (q === 1) return nome;
    return nome.endsWith("pontos") ? `${q}x ${nome}` : `${q} ${nome}s`;
  }).join(" + ");
}
function conferir(apostas) {
  const mudaram = [];
  for (const ap of apostas) {
    const d = S.dados[ap.modo];
    if (!d) continue;
    if (ap.resultado && ap.resultado.valores_completos) continue;
    const sorteadas = d.resMap.get(ap.concurso);
    if (!sorteadas) continue;
    const fv = d.premios_recentes[ap.concurso] || {};
    let total = 0, completos = true;
    const jogos = ap.jogos.map((j) => {
      const { prem, acertos } = premiosDoJogo(j, sorteadas, d.cfg);
      let valor = 0;
      for (const [f, q] of Object.entries(prem)) {
        const v = fv[f];
        if (v == null) completos = false; else valor += q * (v[1] || 0);
      }
      total += valor;
      return { acertos, premios: prem, valor };
    });
    const novo = { dezenas: sorteadas, jogos, total, valores_completos: completos };
    if (JSON.stringify(novo) !== JSON.stringify(ap.resultado)) { ap.resultado = novo; mudaram.push(ap); }
  }
  return mudaram;
}

// ---------- simulador de orçamento ----------

function gauss() { let u = 0; while (!u) u = rand(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand()); }
function poisson(media) {
  if (media > 50) return Math.max(0, Math.round(media + Math.sqrt(media) * gauss()));
  const limite = Math.exp(-media); let k = 0, p = 1;
  for (;;) { p *= rand(); if (p <= limite) return k; k++; }
}
function simularOrcamento(d, jogosPorConcurso, concursos, sims = 4000) {
  const cfg = d.cfg, nJogos = jogosPorConcurso * concursos, gasto = nJogos * cfg.preco;
  const faixas = Object.keys(d.historico).map(Number).filter((a) => d.historico[a].length).sort((a, b) => b - a);
  const probs = Object.fromEntries(faixas.map((a) => [a, chanceFaixa(cfg, a)]));
  const liq = Object.fromEntries(faixas.map((a) => [a, d.historico[a].map(liquido)]));
  const media = Object.fromEntries(faixas.map((a) => [a, liq[a].reduce((s, v) => s + v, 0) / liq[a].length]));
  const rec = []; let algum = 0, mil = 0;
  for (let s = 0; s < sims; s++) {
    let total = 0, maior = 0;
    for (const a of faixas) {
      const c = poisson(nJogos * probs[a]);
      if (!c) continue;
      const vals = liq[a];
      if (c <= 30) {
        for (let i = 0; i < c; i++) { const v = vals[Math.floor(rand() * vals.length)]; total += v; maior = Math.max(maior, v); }
      } else {
        total += c * media[a];
        maior = Math.max(maior, ...vals.slice(0, 50));
      }
    }
    rec.push(total); if (total > 0) algum++; if (maior >= 1000) mil++;
  }
  rec.sort((a, b) => a - b);
  return {
    gasto, jogos: nJogos, mediana: rec[Math.floor(sims / 2)], p90: rec[Math.floor(sims * 0.9)],
    p_recupera: rec.filter((r) => r >= gasto).length / sims, p_algum: algum / sims, p_mil: mil / sims,
    p_principal: 1 - Math.pow(1 - chanceFaixa(cfg, cfg.sorteio), nJogos),
  };
}

// ---------- dados ----------

async function carregar() {
  const opc = { cache: "no-cache" };
  S.geral = await (await fetch("dados/geral.json", opc)).json();
  // página antiga guardada no celular com dados novos: baixa a página nova (uma vez só)
  if (S.geral.site && S.geral.site !== VERSAO_SITE && sessionStorage.getItem("bolao.recarregou") !== S.geral.site) {
    sessionStorage.setItem("bolao.recarregou", S.geral.site);
    await fetch(location.href, { cache: "reload" });
    location.reload();
    return new Promise(() => {}); // a página vai recarregar
  }
  if (S.geral.ir) IR = S.geral.ir;
  await Promise.all(MODOS.map(async (m) => {
    const d = await (await fetch(`dados/${m}.json`, opc)).json();
    d.resMap = new Map(d.resultados);
    d.sorteados = new Set(d.resultados.map(([, dz]) => chave(dz)));
    const ult = d.resultados[d.resultados.length - 1];
    d.ultimo = { concurso: ult[0], dezenas: new Set(ult[1]) };
    S.dados[m] = d;
  }));
}

// O GitHub (que gera dados/*.json) é bloqueado pela Caixa e a cópia pública às vezes
// para de atualizar. O celular não é bloqueado e a Caixa libera a consulta pelo
// navegador: então o próprio site busca ali o último concurso e o próximo sorteio.
const CAIXA_API = ["https://servicebus2.caixa.gov.br/portaldeloterias/api",
                   "https://servicebus3.caixa.gov.br/portaldeloterias/api"];

async function consultarCaixa(caminho) {
  for (const base of CAIXA_API) {
    try {
      const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), 12000);
      const r = await fetch(`${base}/${caminho}`, { cache: "no-store", signal: ctrl.signal });
      clearTimeout(t);
      if (r.ok) { const j = await r.json(); if (j && j.numero) return j; S.caixa.erro = "resposta vazia"; }
      else S.caixa.erro = `a Caixa respondeu ${r.status}`;
    } catch (e) { S.caixa.erro = e.name === "AbortError" ? "a Caixa demorou demais" : "sem conexão com a Caixa"; }
  }
  return null;
}
function lerCaixa(j) {
  const faixas = {};
  for (const p of j.listaRateioPremio || []) {
    const m = /(\d+)\s*acerto/i.exec(p.descricaoFaixa || "");
    if (m) faixas[m[1]] = [p.numeroDeGanhadores || 0, p.valorPremio || 0];
  }
  return { num: +j.numero, dezenas: j.listaDezenas.map(Number).sort((a, b) => a - b), faixas };
}
function incluirConcurso(d, c) {
  if (!d.resMap.has(c.num)) {
    d.resultados.push([c.num, c.dezenas]);
    d.resultados.sort((a, b) => a[0] - b[0]);
    d.sorteados.add(chave(c.dezenas));
  }
  d.resMap.set(c.num, c.dezenas);
  if (Object.keys(c.faixas).length) d.premios_recentes[c.num] = c.faixas;
}
async function atualizarDaCaixa(m) {
  const d = S.dados[m];
  const j = await consultarCaixa(m);
  if (!j) return false;
  const c = lerCaixa(j);
  const antes = d.ultimo.concurso;
  // concursos que faltam entre o arquivo e o último (no máximo os 10 mais recentes)
  for (let n = Math.max(antes + 1, c.num - 10); n < c.num; n++) {
    const x = await consultarCaixa(`${m}/${n}`);
    if (x) incluirConcurso(d, lerCaixa(x));
  }
  incluirConcurso(d, c);
  if (c.num >= antes) d.ultimo = { concurso: c.num, dezenas: new Set(c.dezenas) };
  d.info = {
    ultimo: c.num, data_ultimo: j.dataApuracao, dezenas_ultimo: c.dezenas,
    proximo: j.numeroConcursoProximo, data: j.dataProximoConcurso,
    valor: j.valorEstimadoProximoConcurso, acumulou: j.acumulado,
  };
  // retorno por real com o prêmio novo (ganhadores esperados e faixas fixas não mudam)
  const valor = d.info.valor || 0;
  const ehVirada = m === "megasena" && dataDaVirada(d.info.data);
  const recalcular = (ctx) => {
    if (!ctx || !valor) return;
    ctx.premio = valor; ctx.premio_referencia = null;
    const v = ctx.vendas;
    if (v && !ctx.virada && c.num > v.ultimo) { // mais apostas = mais gente para dividir (decisao.py)
      const especial = j.valorArrecadado > 6 * v.apos_ganhador;
      ctx.lam = (j.acumulado && j.valorArrecadado && !especial ? j.valorArrecadado * v.crescimento : v.apos_ganhador) * v.fator;
    }
    ctx.ev_por_real = valorEsperado(d.cfg, valor, ctx.lam, ctx.valores).por_real;
  };
  if (ehVirada) recalcular(d.ctx.virada); else recalcular(d.ctx.normal);
  d.atualizado_em = agoraTxt();
  d.fonte = "Caixa (pelo navegador)";
  return true;
}
async function atualizarTudoDaCaixa() {
  if (S.caixa.estado === "consultando") return;
  S.caixa = { estado: "consultando", quando: Date.now() };
  mostrarPainel();
  const ok = await Promise.all(MODOS.map((m) => atualizarDaCaixa(m).catch((e) => { S.caixa.erro = String(e); return false; })));
  S.caixa.estado = ok.some(Boolean) ? "ok" : "falhou";
  S.caixa.hora = agoraTxt().slice(-5);
  mostrarPainel();
  conferirAoAbrir();
  if (S.tela === "apostas") mostrarApostas();
  if (S.tela === "carrinho") mostrarCarrinho();
}

// ---------- tela: painel e opções ----------

function proximoEhVirada() { return !!dataDaVirada(S.dados.megasena.info?.data); }
// a Caixa vende a Virada junto com os concursos comuns no fim do ano: só aí a pessoa precisa dizer
function podeMarcarVirada() { return !proximoEhVirada() && new Date().getMonth() >= 10; }
function viradaAtiva(m = S.modo) {
  return m === "megasena" && (proximoEhVirada() || (podeMarcarVirada() && $("virada").checked));
}
function ctxAtual(m = S.modo) {
  const d = S.dados[m];
  return viradaAtiva(m) && d.ctx.virada ? d.ctx.virada : d.ctx.normal;
}

function mostrarPainel() {
  const d = S.dados[S.modo], cfg = d.cfg, info = d.info || {};
  document.documentElement.style.setProperty("--cor", cfg.cor);
  document.querySelector('meta[name="theme-color"]').content = cfg.cor;
  document.body.className = S.modo + (document.body.classList.contains("com-barra") ? " com-barra" : "");
  document.querySelectorAll(".abas button").forEach((b) => b.classList.toggle("ativa", b.dataset.modo === S.modo));
  $("p-proximo").textContent = `Próximo sorteio: ${descreverData(info.data)} • concurso ${info.proximo || "—"}`;
  $("p-premio").innerHTML = `${reais(info.valor)}${info.acumulou ? " <small>ACUMULOU!</small>" : ""}`;
  $("p-ultimo").innerHTML = `Último resultado (concurso ${info.ultimo}, ${info.data_ultimo}):` +
    bolas([...(info.dezenas_ultimo || [])]);
  const ctx = ctxAtual();
  let ret = "";
  if (ctx && ctx.premio) {
    ret = `Cada R$ 1,00 apostado volta em média ${reais(ctx.ev_por_real)} (já com imposto)`;
    if (ctx.empate) ret += ` • só empataria com prêmio de R$ ${milhoes(ctx.empate)} milhões`;
    if (ctx.virada) {
      ret = `MEGA DA VIRADA: costuma sair ~${Math.round(ctx.lam)} ganhadores da sena • ` + ret;
      if (ctx.premio_referencia) ret += ` (estimativa da Virada ainda não divulgada: usando o prêmio da última Virada, R$ ${milhoes(ctx.premio)} milhões)`;
    }
  }
  $("p-retorno").textContent = ret;
  const cx = S.caixa;
  const situacao = cx.estado === "consultando" ? "Consultando a Caixa..."
    : cx.estado === "ok" && d.fonte === "Caixa (pelo navegador)" ? `Conferido na Caixa às ${cx.hora}`
    : cx.estado === "falhou" ? `Não consegui consultar a Caixa (${esc(cx.erro || "erro")}). Dados de ${esc(d.atualizado_em || "—")}`
    : (d.atualizado_em ? `Dados de ${esc(d.atualizado_em)}` : "Dados salvos");
  $("p-atualizado").innerHTML = `${situacao} • <a href="#" id="recarregar" style="color:#fff">atualizar agora</a>`;
  $("recarregar").onclick = (e) => { e.preventDefault(); atualizarTudoDaCaixa(); };
  $("linha-virada").hidden = S.modo !== "megasena" || !podeMarcarVirada();
  $("fixos").value = (LSget("fixos", {})[S.modo]) || "";
  explicar();
  mostrarSugestao();
}

function lerFixos(texto, cfg) {
  const partes = texto.replace(/[,;-]/g, " ").split(/\s+/).filter(Boolean);
  if (!partes.length) return [];
  if (partes.some((p) => !/^\d+$/.test(p))) throw new Error('Em "Meus números" só pode ter números separados por espaço.');
  const nums = partes.map(Number);
  if (new Set(nums).size !== nums.length) throw new Error('Em "Meus números" tem número repetido.');
  const fora = nums.filter((n) => n < cfg.de || n > cfg.ate);
  if (fora.length) throw new Error(`Na ${cfg.nome} os números vão de ${dd(cfg.de)} a ${dd(cfg.ate)}. Fora disso: ${fora.join(", ")}.`);
  if (nums.length >= cfg.aposta) throw new Error(`Na ${cfg.nome} dá para fixar até ${cfg.aposta - 1} números (o jogo tem ${cfg.aposta}); o app completa o resto.`);
  return nums.sort((a, b) => a - b);
}

function explicar() {
  const d = S.dados[S.modo], cfg = d.cfg;
  const surpresa = S.estilo === "surpresinha";
  document.querySelectorAll("#estilos button").forEach((b) => {
    b.classList.toggle("ativa", b.dataset.estilo === S.estilo);
    b.setAttribute("aria-pressed", b.dataset.estilo === S.estilo);
  });
  const cl = (x) => (x === surpresa ? ' class="sel"' : "");
  $("explica-estilo").innerHTML = `<p>${surpresa ? EXPLICA_SURPRESINHA : EXPLICA_ESTILO[S.modo]}</p>` +
    `<table class="compara"><tr><th>Média com 10 jogos</th><th${cl(false)}>Recomendado</th><th${cl(true)}>Surpresinha</th></tr>` +
    COMPARA_ESTILO[S.modo].map(([o, a, b]) => `<tr><td>${o}</td><td${cl(false)}>${a}</td><td${cl(true)}>${b}</td></tr>`).join("") + "</table>";
  $("btn-gerar").textContent = `GERAR JOGOS (${NOME_ESTILO[S.estilo]})`;
  const p = [];
  if (viradaAtiva()) p.push("<p>★ Mega da Virada: costuma ter vários ganhadores da sena, então dividir com menos gente vale ainda mais.</p>");
  try {
    const fixos = lerFixos($("fixos").value, cfg);
    if (fixos.length) {
      let t = `★ Seus números (${fixos.map(dd).join(" ")}) entram em todos os jogos; o app escolhe os outros ${cfg.aposta - fixos.length} de cada jogo.`;
      if (d.modelo) {
        const top = new Set(d.modelo.ranking.slice(0, 10));
        const pop = fixos.filter((n) => top.has(n)).map(dd);
        if (pop.length) t += ` Obs.: ${pop.join(", ")} ${pop.length === 1 ? "está" : "estão"} entre os mais apostados pelo público (não muda a chance, só a divisão).`;
      }
      p.push(`<p>${t}</p>`);
    }
  } catch (e) { p.push(`<p class="alerta">⚠ ${esc(e.message)}</p>`); }
  $("explica").innerHTML = p.join("");
}

function salvarFixos() {
  const f = LSget("fixos", {}); f[S.modo] = $("fixos").value.trim(); LSset("fixos", f);
  explicar();
}

// ---------- quanto gastar: sugestão de jogos ----------

const MAX_BILHETES = 50, MAX_SIMPLES_POR_JOGO = 1000;

function lerValor(txt) {
  let t = String(txt || "").replace(/[R$\s]/g, "");
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
  const v = /^\d+(\.\d+)?$/.test(t) ? parseFloat(t) : NaN;
  return v > 0 ? v : null;
}
const umEm = (p) => "1 em " + Math.round(1 / p).toLocaleString("pt-BR");
const cota = (valor, pessoas) => Math.ceil(valor * 100 / pessoas - 1e-6) / 100;

// Formas de gastar o valor. Cada uma começa pelos maiores jogos do tamanho pedido e
// usa o troco em jogos menores. A primeira é só com jogos simples, quando couber.
function opcoesPorValor(cfg, valor) {
  const alvo = menorFaixa(cfg), opcoes = [];
  const combos = Math.floor(valor / cfg.preco + 1e-9);
  for (let maior = cfg.aposta; maior <= cfg.max_aposta; maior++) {
    const vale = comb(maior, cfg.aposta);
    if (vale > combos || vale > MAX_SIMPLES_POR_JOGO) break;
    const partes = [];
    let resto = combos;
    for (let t = maior; t >= cfg.aposta; t--) {
      const q = Math.floor(resto / comb(t, cfg.aposta));
      if (q) { partes.push([t, q]); resto -= q * comb(t, cfg.aposta); }
    }
    const bilhetes = partes.reduce((s, [, q]) => s + q, 0);
    if (bilhetes > MAX_BILHETES) continue;
    opcoes.push({
      partes, bilhetes, combos, custo: combos * cfg.preco,
      principal: combos * chanceFaixa(cfg, cfg.sorteio),
      algum: 1 - partes.reduce((p, [t, q]) => p * Math.pow(1 - chanceMinima(cfg, t, alvo), q), 1),
    });
  }
  return opcoes.sort((a, b) => b.algum - a.algum).slice(0, 3);
}
function descreverPartes(cfg, partes) {
  return partes.map(([t, q]) => `${plural(q, "jogo")} de ${t} números`).join(" + ");
}

function mostrarSugestao() {
  const cfg = S.dados[S.modo].cfg, el = $("sugestao");
  const texto = $("s-valor").value.trim();
  const pessoas = Math.max(1, Math.min(100, parseInt($("s-pessoas").value, 10) || 1));
  LSset("sugestao", { valor: texto, pessoas });
  if (!texto) { el.innerHTML = ""; return; }
  const valor = lerValor(texto);
  if (!valor) { el.innerHTML = '<p class="erro">Digite só o valor, por exemplo 100.</p>'; return; }
  if (valor < cfg.preco) { el.innerHTML = `<p class="erro">O jogo mais barato da ${cfg.nome} custa ${reais(cfg.preco)}.</p>`; return; }
  const ops = opcoesPorValor(cfg, valor);
  if (!ops.length) { el.innerHTML = `<p class="erro">Esse valor daria mais de ${MAX_BILHETES} bilhetes. Digite um valor menor.</p>`; return; }
  const melhor = ops[0], principal = nomePrincipal(cfg), faixa = cfg.faixas[menorFaixa(cfg)];
  const sobra = valor - melhor.custo;
  const h = [`<p>Com ${reais(valor)} dá para gastar <b>${reais(melhor.custo)}</b>${sobra >= 0.005 ? ` (sobram ${reais(sobra)})` : ""}` +
    (pessoas > 1 ? `: <b>${reais(cota(melhor.custo, pessoas))} para cada um</b> dos ${pessoas}.` : ".") + "</p>"];
  h.push(`<p>Chance d${principal}: <b>${umEm(melhor.principal)}</b>${ops.length > 1 ? ", igual em todas as opções" : ""}.</p>`);
  ops.forEach((o, i) => {
    h.push(`<div class="opcao${i ? "" : " melhor"}">${i || ops.length < 2 ? "" : '<div class="selo">Recomendado</div>'}
      <b>${descreverPartes(cfg, o.partes)}</b>
      <div>Chance de algum prêmio (${faixa} ou mais): <b>${umEmOuPct(o.algum)}</b></div>
      <button type="button" data-op="${i}"${i ? "" : ' class="principal"'}>Gerar ${plural(o.bilhetes, "jogo")} (${NOME_ESTILO[S.estilo]})</button></div>`);
  });
  if (ops.length > 1) {
    h.push(melhor.partes[0][0] === cfg.aposta
      ? `<p class="nota">Por que jogos simples: um jogo de ${cfg.aposta + 1} números custa o mesmo que ${comb(cfg.aposta + 1, cfg.aposta)} simples e dá a mesma chance d${principal}. Separados, os simples cobrem mais números e saem sem nada menos vezes. Vantagem dos maiores: quando acertam, pagam vários prêmios de uma vez. E, com menos bilhetes, o app consegue usar só os números menos apostados, o que pode aumentar a sua parte se ganhar. Gere as opções e compare em "VALE A PENA?".</p>`
      : `<p class="nota">Só com jogos simples passaria de ${MAX_BILHETES} bilhetes, então a sugestão usa jogos com mais números. A chance d${principal} é a mesma.</p>`);
  }
  h.push(pessoas > 1
    ? `<p class="nota">Bolão de ${pessoas}: o grupo tem a chance de todos os jogos juntos, e o prêmio é dividido por ${pessoas}.</p>`
    : '<p class="nota">Em bolão, a chance cresce com o valor somado do grupo, e o prêmio é dividido entre todos.</p>');
  el.innerHTML = h.join("");
  el.querySelectorAll("button[data-op]").forEach((b) => { b.onclick = () => gerar(ops[+b.dataset.op], pessoas, b); });
}
const umEmOuPct = (p) => p >= 0.1 ? pct0(Math.min(p, 0.99)) : umEm(p);

// ---------- gerar ----------

// sem opção: usa a quantidade digitada; com opção (sugestão por valor): os jogos dela
function gerar(opcao = null, pessoas = 1, botao = $("btn-gerar")) {
  const d = S.dados[S.modo], cfg = d.cfg;
  let fixos;
  try { fixos = lerFixos($("fixos").value, cfg); } catch (e) { alert(e.message); return; }
  let qtd = opcao && opcao.bilhetes;
  if (!opcao) {
    qtd = Math.max(1, Math.min(50, parseInt($("qtd").value, 10) || 4));
    $("qtd").value = qtd;
  }
  const partes = opcao ? opcao.partes : [[cfg.aposta, qtd]];
  const estilo = S.estilo;
  const btn = botao, rotulo = btn.textContent;
  btn.disabled = true; btn.textContent = "GERANDO...";
  setTimeout(() => {
    try {
      const jogos = [];
      for (const [tam, q] of partes) {
        jogos.push(...gerarPorEstilo(d, q, estilo, fixos, tam, jogos.slice()));
      }
      if (!jogos.length) throw new Error('Com esses números fixos não sobrou nenhum jogo novo (todos já foram gerados ou sorteados). Tire um ou mais números de "Meus números".');
      const g = LSget("gerados." + S.modo, []);
      LSset("gerados." + S.modo, g.concat(jogos.map(chave)).slice(-5000));
      const av = avaliarBolao(d, jogos);
      av.decisao = decisaoBolao(d, jogos, ctxAtual());
      S.ultimos = { modo: S.modo, jogos, fixos, marcados: new Set(), estilo, pedidos: qtd, pessoas, av, quando: agoraTxt() };
      mostrarJogos();
      $("saida").scrollIntoView({ behavior: "smooth" });
    } catch (e) { alert(e.message); }
    btn.disabled = false; btn.textContent = rotulo;
  }, 30);
}

function mostrarJogos() {
  const u = S.ultimos;
  if (!u || u.modo !== S.modo) { $("saida").innerHTML = ""; barraJogos(); return; }
  const d = S.dados[u.modo], cfg = d.cfg, av = u.av, dec = av.decisao;
  const fixos = new Set(u.fixos), saiu = d.ultimo.dezenas;
  const h = [];
  h.push('<div class="cartao">');
  h.push(`<div class="topo-jogos"><h2>${cfg.nome}${dec && dec.virada ? " — Virada" : ""}</h2><span class="nota">${u.quando}</span></div>`);
  h.push(`<div class="nota">Estilo: ${NOME_ESTILO[u.estilo]}</div>`);
  const custo = custoJogos(u.jogos, cfg), maiores = u.jogos.some((j) => j.length > cfg.aposta);
  h.push(`<p><b>${plural(u.jogos.length, "jogo")} • ${reais(custo)}</b>${u.pessoas > 1 ? ` • ${u.pessoas} pessoas, ${reais(cota(custo, u.pessoas))} cada` : ""}</p>`);
  if (u.fixos.length) h.push(`<p class="bom">Seus números em todos os jogos: ${u.fixos.map(dd).join(" ")} (bolinha cheia)</p>`);
  if (u.jogos.length < u.pedidos) h.push(`<p>Só deu para gerar ${u.jogos.length} de ${u.pedidos} jogos novos com esses números fixos.</p>`);
  h.push(`<div class="legenda"><span>Amarelo = saiu no último sorteio (concurso ${d.ultimo.concurso}):</span>${bolas([...saiu].sort((a, b) => a - b), { saiu })}</div>`);
  h.push(`<label class="marcar"><input type="checkbox" id="marcar-todos"${u.marcados.size === u.jogos.length ? " checked" : ""}> Marcar todos</label>`);
  u.jogos.forEach((j, i) => {
    h.push(`<label class="jogo"><input type="checkbox" data-i="${i}"${u.marcados.has(i) ? " checked" : ""}><span class="rot">Jogo ${i + 1}${maiores ? `<br>${j.length} nºs` : ""}</span>${bolas(j, { saiu, fixos })}</label>`);
  });
  h.push("</div>");

  if (dec) {
    h.push('<div class="cartao"><h3>VALE A PENA?</h3><ul class="bloco">');
    h.push(`<li${dec.ev_bolao > dec.ev_comum + 0.005 ? ' class="bom"' : ""}>Cada R$ 1,00 deste bolão volta em média <b>${reais(dec.ev_bolao)}</b> (jogo comum: ${reais(dec.ev_comum)}), já com imposto.</li>`);
    const principal = nomePrincipal(cfg);
    if (dec.virada) {
      h.push(`<li class="bom">Na Virada costuma haver ~${Math.round(dec.lam)} ganhadores da sena. Se acertar, a fatia média deste bolão é ${pct0(dec.fatia_bolao)} (jogo comum: ${pct0(dec.fatia_comum)}${dec.fatia_datas != null ? `; só datas: ${pct0(dec.fatia_datas)}` : ""}).</li>`);
    } else if (av.sozinho != null) {
      h.push(`<li${av.sozinho > av.sozinho_comum + 0.005 ? ' class="bom"' : ""}>Se acertar ${principal}: chance de levar sozinho ~${pct0(av.sozinho)} (jogo comum: ~${pct0(av.sozinho_comum)}).</li>`);
    }
    h.push('<li>Loteria devolve menos do que custa: jogue como diversão, com valor que não faz falta. Veja "Orçamento".</li></ul></div>');
  }

  h.push('<div class="cartao"><h3>RESUMO DO BOLÃO</h3><ul class="bloco">');
  h.push(`<li>Números diferentes usados: ${av.distintos} de ${av.total_numeros} (jogos ao acaso usariam ~${av.distintos_acaso})</li>`);
  h.push(`<li>Chance d${nomePrincipal(cfg)} com o bolão todo: ${umEm(av.chance_principal)}</li>`);
  if (av.jogos > 1) h.push(`<li>Máximo de números repetidos entre dois jogos: ${av.maior_repeticao}</li>`);
  const comp = av.diferenca_real ? `jogos ao acaso: ${porcentagem(av.chance_acaso)}` : "igual a jogos ao acaso";
  h.push(`<li${av.diferenca_real && av.chance > av.chance_acaso ? ' class="bom"' : ""}>Chance de pelo menos um prêmio (${av.faixa} ou mais): ${porcentagem(av.chance)} (${comp})</li>`);
  if (av.premios) {
    const pr = Object.entries(av.premios).sort((a, b) => b[0] - a[0]);
    h.push(`<li${pr.some(([, v]) => v >= 1.05) ? ' class="bom"' : ""}>Se acertar, menos gente para dividir. Prêmio médio perto do normal: ${pr.map(([a, v]) => `${cfg.faixas[a]} ${vezes(v)}`).join(", ")}</li>`);
    h.push(`<li>Efeito nesta loteria: ${FORCA_EFEITO[u.modo]}</li>`);
  }
  h.push('<li class="bom">✔ Nenhum repete jogo já sorteado nem jogo gerado antes neste aparelho.</li></ul></div>');

  h.push(`<div class="cartao"><h3>CHANCE REAL DE CADA JOGO${maiores ? " SIMPLES" : ""} NO PRÓXIMO SORTEIO</h3>${tabelaChances(cfg)}
    <p class="nota">Igual para qualquer jogo: sorteio não tem memória. O que muda com a escolha dos números é com quantas pessoas o prêmio é dividido.</p></div>`);
  $("saida").innerHTML = h.join("");
  $("marcar-todos").onchange = (e) => {
    u.marcados = e.target.checked ? new Set(u.jogos.map((_, i) => i)) : new Set();
    document.querySelectorAll("#saida .jogo input").forEach((c) => { c.checked = e.target.checked; });
    barraJogos();
  };
  document.querySelectorAll("#saida .jogo input").forEach((c) => {
    c.onchange = () => { const i = +c.dataset.i; c.checked ? u.marcados.add(i) : u.marcados.delete(i); barraJogos(); };
  });
  barraJogos();
}

function tabelaChances(cfg) {
  return "<table>" + faixasDesc(cfg).map((a) => {
    const p = chanceFaixa(cfg, a);
    return `<tr><td>${cfg.faixas[a]}</td><td class="num">1 em ${Math.round(1 / p).toLocaleString("pt-BR")}</td><td class="num">${porcentagem(p)}</td></tr>`;
  }).join("") + "</table>";
}
function nomePrincipal(cfg) {
  const n = cfg.faixas[cfg.sorteio];
  return n.endsWith("pontos") ? `os ${n}` : `a ${n.toLowerCase()}`;
}

function barraJogos() {
  const u = S.ultimos;
  const mostrar = S.tela === "gerar" && u && u.modo === S.modo;
  $("barra-jogos").hidden = !mostrar;
  document.body.classList.toggle("com-barra", !!mostrar);
  if (!mostrar) return;
  const n = u.marcados.size;
  $("btn-carrinho-add").disabled = !n;
  $("btn-carrinho-add").textContent = n ? `Pôr ${n} no carrinho` : "Marque para o carrinho";
  $("btn-compartilhar").textContent = n ? `Enviar ${n} (WhatsApp)` : "Enviar todos (WhatsApp)";
}

function textoWhatsapp(modo, jogos, pessoas = 1) {
  const d = S.dados[modo], cfg = d.cfg, info = d.info || {};
  const l = [`*Bolão ${cfg.nome}*` + (info.proximo ? ` — concurso ${info.proximo} (${descreverData(info.data)})` : "")];
  if (info.valor) l.push(`Prêmio estimado: ${reais(info.valor)}${info.acumulou ? " (acumulou!)" : ""}`);
  l.push("");
  jogos.forEach((j, i) => l.push(`Jogo ${dd(i + 1)}: ${j.map(dd).join(" ")}`));
  const custo = custoJogos(jogos, cfg);
  l.push("", `${plural(jogos.length, "jogo")} • ${reais(custo)}`);
  if (pessoas > 1) l.push(`${pessoas} pessoas • ${reais(cota(custo, pessoas))} cada`);
  return l.join("\n");
}
async function compartilhar(texto) {
  if (navigator.share) {
    try { await navigator.share({ text: texto }); return; } catch (e) { if (e.name === "AbortError") return; }
  }
  try { await navigator.clipboard.writeText(texto); toast("Mensagem copiada: é só colar no WhatsApp"); }
  catch { prompt("Copie a mensagem:", texto); }
}

// ---------- carrinho ----------

function carrinho() { return LSget("carrinho", []); }
function contarCarrinho() { const n = carrinho().length; $("n-carrinho").textContent = n || ""; }
function porNoCarrinho() {
  const u = S.ultimos; if (!u || !u.marcados.size) return;
  const c = carrinho(), tem = new Set(c.map((x) => x.modo + ":" + chave(x.jogo)));
  let novos = 0;
  [...u.marcados].sort((a, b) => a - b).forEach((i) => {
    const k = u.modo + ":" + chave(u.jogos[i]);
    if (!tem.has(k)) { c.push({ modo: u.modo, jogo: u.jogos[i] }); tem.add(k); novos++; }
  });
  LSset("carrinho", c);
  u.marcados.clear(); mostrarJogos(); contarCarrinho();
  toast(novos ? `${plural(novos, "jogo")} no carrinho` : "Esses jogos já estavam no carrinho");
}
function mostrarCarrinho() {
  const c = carrinho();
  if (!c.length) {
    $("carrinho").innerHTML = '<p class="nota">O carrinho está vazio. Gere jogos, marque os de que gostou e toque em "Pôr no carrinho".</p>';
    return;
  }
  const h = ['<label class="marcar"><input type="checkbox" id="car-todos"> Marcar todos</label>'];
  for (const m of MODOS) {
    const itens = c.map((x, i) => [x, i]).filter(([x]) => x.modo === m);
    if (!itens.length) continue;
    const d = S.dados[m];
    h.push(`<h3>${d.cfg.nome} — próximo concurso ${d.info?.proximo || "—"}</h3>`);
    for (const [x, i] of itens) h.push(`<label class="item"><input type="checkbox" data-i="${i}">${bolas(x.jogo)}</label>`);
  }
  h.push(`<div class="acoes"><button id="car-registrar" class="principal">Registrar marcados como apostados</button>
    <button id="car-enviar">Enviar marcados</button><button id="car-remover">Remover marcados</button></div>
    <p class="nota">Registrados vão para "Apostas" e são conferidos sozinhos quando sair o resultado.</p>`);
  $("carrinho").innerHTML = h.join("");
  $("car-todos").onchange = (e) => document.querySelectorAll("#carrinho .item input").forEach((x) => { x.checked = e.target.checked; });
  $("car-remover").onclick = () => {
    const sel = marcadosCarrinho(); if (!sel.length) return toast("Marque os jogos primeiro");
    const idx = new Set(sel.map(([, i]) => i));
    LSset("carrinho", carrinho().filter((_, i) => !idx.has(i)));
    mostrarCarrinho(); contarCarrinho(); toast(`${plural(sel.length, "jogo removido", "jogos removidos")}`);
  };
  $("car-enviar").onclick = () => {
    const sel = marcadosCarrinho(); if (!sel.length) return toast("Marque os jogos primeiro");
    const modos = new Set(sel.map(([x]) => x.modo));
    if (modos.size > 1) return toast("Marque jogos de uma loteria por vez");
    compartilhar(textoWhatsapp(sel[0][0].modo, sel.map(([x]) => x.jogo)));
  };
  $("car-registrar").onclick = abrirRegistrar;
}
function marcadosCarrinho() {
  const c = carrinho();
  return [...document.querySelectorAll("#carrinho .item input:checked")].map((x) => [c[+x.dataset.i], +x.dataset.i]);
}
function abrirRegistrar() {
  const sel = marcadosCarrinho(); if (!sel.length) return toast("Marque os jogos primeiro");
  const modos = new Set(sel.map(([x]) => x.modo));
  if (modos.size > 1) return toast("Registre uma loteria por vez");
  const m = sel[0][0].modo, d = S.dados[m];
  $("reg-texto").textContent = `Em qual concurso da ${d.cfg.nome} ${sel.length === 1 ? "esse jogo foi apostado?" : `esses ${sel.length} jogos foram apostados?`}`;
  $("reg-concurso").value = d.info?.proximo || "";
  $("reg-erro").textContent = "";
  $("registrar").showModal();
  $("reg-ok").onclick = () => {
    const conc = parseInt($("reg-concurso").value, 10);
    if (!conc) { $("reg-erro").textContent = "Digite o número do concurso (só números)."; return; }
    registrarAposta(m, conc, sel.map(([x]) => x.jogo), "gerado");
    const idx = new Set(sel.map(([, i]) => i));
    LSset("carrinho", carrinho().filter((_, i) => !idx.has(i)));
    $("registrar").close();
    mostrarCarrinho(); contarCarrinho();
    toast(`${plural(sel.length, "jogo registrado", "jogos registrados")} no concurso ${conc}`);
  };
}

// ---------- apostas ----------

function registrarAposta(modo, concurso, jogos, origem) {
  const ap = LSget("apostas", []);
  const id = ap.reduce((m, a) => Math.max(m, a.id), 0) + 1;
  jogos = jogos.map((j) => j.slice().sort((a, b) => a - b));
  ap.push({ id, modo, concurso, jogos, custo: custoJogos(jogos, S.dados[modo].cfg), origem, registrado_em: agoraTxt(), resultado: null });
  conferir(ap);
  LSset("apostas", ap);
}
function mostrarApostas() {
  $("man-titulo").textContent = `Adicionar jogos da ${S.dados[S.modo].cfg.nome} feitos fora do app`;
  const ap = LSget("apostas", []).filter((a) => S.dados[a.modo]);
  if (!ap.length) {
    $("apostas").innerHTML = '<p class="nota">Nenhuma aposta registrada ainda. No Carrinho, marque os jogos que o bolão jogou e toque em "Registrar marcados como apostados".</p>';
    return;
  }
  const gasto = ap.reduce((s, a) => s + (a.custo ?? custoJogos(a.jogos, S.dados[a.modo].cfg)), 0);
  const ganho = ap.reduce((s, a) => s + ((a.resultado || {}).total || 0), 0);
  const h = [`<div class="saldo"><div>Gasto<b>${reais(gasto)}</b></div><div>Ganho<b>${reais(ganho)}</b></div><div>Saldo<b class="${ganho - gasto >= 0 ? "bom" : ""}">${reais(ganho - gasto)}</b></div></div>`];
  for (const a of ap.slice().reverse()) {
    const cfg = S.dados[a.modo].cfg, r = a.resultado;
    const saiu = new Set(r ? r.dezenas : []);
    h.push(`<div class="aposta"><div class="cab">${cfg.nome} — concurso ${a.concurso}</div>
      <div class="nota">${plural(a.jogos.length, "jogo")}, ${reais(a.custo)}, registrado em ${a.registrado_em}</div>`);
    if (r) h.push(`<div class="nota">Sorteadas:</div>${bolas(r.dezenas, { saiu })}`);
    a.jogos.forEach((j, i) => {
      let info = r ? "" : "Aguardando o sorteio";
      if (r) {
        const x = r.jogos[i];
        info = plural(x.acertos, "acerto");
        if (Object.keys(x.premios).length) info += " → " + descreverPremios(x.premios, cfg) + (x.valor ? " = " + reais(x.valor) : " (valor ainda não divulgado)");
      }
      const ganhou = r && Object.keys(r.jogos[i].premios).length;
      h.push(`<div class="jogo">${bolas(j, { saiu })}<span class="res${ganhou ? " ganhou" : ""}">Jogo ${i + 1}: ${info}</span></div>`);
    });
    if (r) {
      if (r.total) h.push(`<p class="bom"><b>TOTAL GANHO: ${reais(r.total)}</b></p>`);
      else if (r.jogos.some((x) => Object.keys(x.premios).length)) h.push("<p>Premiado! Valor ainda não divulgado pela Caixa.</p>");
      else h.push('<p class="nota">Nenhum prêmio desta vez.</p>');
    }
    h.push(`<button class="leve" data-excluir="${a.id}">Excluir esta aposta</button></div>`);
  }
  $("apostas").innerHTML = h.join("");
  document.querySelectorAll("[data-excluir]").forEach((b) => {
    b.onclick = () => {
      if (!confirm("Excluir esta aposta deste aparelho?")) return;
      LSset("apostas", LSget("apostas", []).filter((a) => a.id !== +b.dataset.excluir));
      mostrarApostas();
    };
  });
}
function adicionarManual() {
  const d = S.dados[S.modo], cfg = d.cfg;
  const erro = (t) => { $("man-erro").textContent = t; };
  const conc = parseInt($("man-concurso").value, 10);
  if (!conc) return erro("Digite o número do concurso (só números, ex.: 3095).");
  const jogos = [];
  for (const linha of $("man-jogos").value.split("\n").map((l) => l.trim()).filter(Boolean)) {
    const partes = linha.replace(/[,-]/g, " ").split(/\s+/);
    if (partes.some((p) => !/^\d+$/.test(p))) return erro(`"${linha}" tem algo que não é número.`);
    const nums = [...new Set(partes.map(Number))].sort((a, b) => a - b);
    if (nums.length !== partes.length) return erro(`"${linha}" tem número repetido.`);
    const fora = nums.filter((n) => n < cfg.de || n > cfg.ate);
    if (fora.length) return erro(`Números fora de ${dd(cfg.de)}-${dd(cfg.ate)}: ${fora.join(", ")}`);
    if (nums.length < cfg.aposta || nums.length > cfg.max_aposta) return erro(`${cfg.nome} aceita ${cfg.aposta} a ${cfg.max_aposta} números por jogo; "${linha}" tem ${nums.length}.`);
    jogos.push(nums);
  }
  if (!jogos.length) return erro("Digite pelo menos um jogo (um por linha).");
  registrarAposta(S.modo, conc, jogos, "manual");
  erro(""); $("man-jogos").value = "";
  mostrarApostas();
  toast(`${plural(jogos.length, "jogo adicionado", "jogos adicionados")} ao concurso ${conc} da ${cfg.nome}`);
}
function conferirAoAbrir() {
  const ap = LSget("apostas", []);
  const mudaram = conferir(ap);
  if (!mudaram.length) return;
  LSset("apostas", ap);
  const linhas = mudaram.map((a) => {
    const cfg = S.dados[a.modo].cfg, r = a.resultado;
    const prem = r.jogos.map((x, i) => [i + 1, x]).filter(([, x]) => Object.keys(x.premios).length);
    if (!prem.length) return `${cfg.nome} ${a.concurso}: nenhum prêmio (${plural(a.jogos.length, "jogo conferido", "jogos conferidos")}).`;
    return `${cfg.nome} ${a.concurso}: ` + prem.map(([i, x]) => `jogo ${i}: ${descreverPremios(x.premios, cfg)}`).join("; ") +
      (r.total ? ` — total ${reais(r.total)}` : "");
  });
  const av = $("aviso");
  av.innerHTML = `<b>Resultado das apostas do bolão</b>\n${esc(linhas.join("\n"))}\n<button id="aviso-ver">Ver apostas</button> <button id="aviso-ok" class="leve">OK</button>`;
  av.hidden = false;
  $("aviso-ver").onclick = () => { av.hidden = true; irPara("apostas"); };
  $("aviso-ok").onclick = () => { av.hidden = true; };
}

// ---------- estatísticas ----------

// Teste de 29/12/2026 (estudos/previsao.py): em cada concurso, o método escolhe os números
// usando só os sorteios anteriores. Valor = acertos médios por jogo.
const PREVISAO = {
  megasena: { concursos: 2499, acaso: 0.600, faixa: [0.556, 0.644], linhas: [["Aprendizado de máquina", 0.635], ["Quentes (50 concursos)", 0.617], ["Mais sorteados na história", 0.605], ["Cadeia de Markov", 0.601], ["Repetir o último sorteio", 0.583], ["Mais atrasados", 0.575], ["Frios (50 concursos)", 0.574]] },
  lotofacil: { concursos: 3265, acaso: 9.000, faixa: [8.934, 9.066], linhas: [["Mais atrasados", 9.027], ["Mais sorteados na história", 9.023], ["Aprendizado de máquina", 9.020], ["Cadeia de Markov", 9.018], ["Quentes (50 concursos)", 9.003], ["Repetir o último sorteio", 8.977], ["Frios (50 concursos)", 8.972]] },
  quina: { concursos: 6597, acaso: 0.3125, faixa: [0.292, 0.333], linhas: [["Aprendizado de máquina", 0.318], ["Mais sorteados na história", 0.318], ["Repetir o último sorteio", 0.310], ["Quentes (50 concursos)", 0.308], ["Mais atrasados", 0.308], ["Cadeia de Markov", 0.308], ["Frios (50 concursos)", 0.302]] },
};
function quadroPrevisao(cfg) {
  const p = PREVISAO[S.modo], n3 = (x) => x.toFixed(3).replace(".", ",");
  return `<div class="cartao"><h3>DÁ PARA PREVER? MÉTODOS TESTADOS</h3>
    <p>Acertos médios por jogo em ${p.concursos.toLocaleString("pt-BR")} concursos, usando só os sorteios anteriores:</p>
    <table>${p.linhas.map(([nome, v]) => `<tr><td>${nome}</td><td class="num">${n3(v)}</td></tr>`).join("")}
    <tr><td><b>Ao acaso (teoria)</b></td><td class="num"><b>${n3(p.acaso)}</b></td></tr></table>
    <p class="nota">Só pela sorte, com tantos métodos testados, é normal cair entre ${n3(p.faixa[0])} e ${n3(p.faixa[1])}. Nenhum saiu disso, então o app não usa nenhum deles para escolher números.</p></div>`;
}

function mostrarEstatisticas() {
  const d = S.dados[S.modo], cfg = d.cfg, t = d.textos;
  const linhas = MODOS.map((m) => {
    const x = S.dados[m], ctx = ctxAtual(m);
    if (!ctx || !ctx.premio) return `<tr><td>${x.cfg.nome}</td><td colspan="2">sem dados do próximo concurso</td></tr>`;
    const emp = ctx.empate ? `empataria com prêmio de R$ ${milhoes(ctx.empate)} mi` : "não empata com nenhum prêmio";
    return `<tr><td>${x.cfg.nome}${ctx.virada ? " (Virada)" : ""}<div class="nota">prêmio ${reais(ctx.premio).slice(0, -3)}</div></td>
      <td class="num"><b>${reais(ctx.ev_por_real)}</b></td><td class="nota">${emp}</td></tr>`;
  }).join("");
  const bloco = (titulo, txt) => `<div class="cartao"><h3>${titulo}</h3><div class="texto">${esc(txt)}</div></div>`;
  $("estatisticas").innerHTML =
    `<div class="cartao"><h2>${cfg.nome}: retorno, números populares e acúmulos</h2>
      <h3>QUANTO VOLTA CADA R$ 1 NOS PRÓXIMOS CONCURSOS</h3>
      <table><tr><th>Loteria</th><th class="num">por R$ 1</th><th></th></tr>${linhas}</table>
      <p class="nota">Média já com imposto. O prêmio estimado é da Caixa; o retorno sobe quando o prêmio acumula, mas mais gente aposta e divide. Com números pouco apostados, divide menos.</p></div>` +
    bloco("O QUE O PÚBLICO MAIS APOSTA (muda o prêmio, não a chance)", t.populares) +
    bloco("ACÚMULOS (quando ninguém acerta o prêmio principal)", t.acumulos) +
    bloco("ÚLTIMO ACÚMULO: POR QUE NINGUÉM GANHOU", t.ultimo_acumulo) +
    bloco("CURIOSIDADE: O QUE MAIS SAIU NOS ÚLTIMOS 50 CONCURSOS (não ajuda a prever)", t.quentes_frios) +
    quadroPrevisao(cfg) +
    `<div class="cartao"><p class="nota">Os sorteios foram testados (frequência, repetição, memória entre concursos) e se comportam como sorte pura: número que saiu muito não tem mais chance de sair.
      Como tudo é calculado: <a href="https://github.com/hericsaliby/bolao-lotericas/blob/main/docs/METODOLOGIA.md">metodologia</a>.</p></div>`;
}

// ---------- orçamento ----------

function prepararOrcamento() {
  const d = S.dados[S.modo];
  $("o-semana").value = d.cfg.concursos_semana;
  if (S.ultimos && S.ultimos.modo === S.modo) $("o-jogos").value = Math.min(200, Math.round(custoJogos(S.ultimos.jogos, d.cfg) / d.cfg.preco));
  $("orcamento").innerHTML = "";
}
function simular() {
  const d = S.dados[S.modo], cfg = d.cfg;
  const j = Math.max(1, parseInt($("o-jogos").value, 10) || 1);
  const semanas = Math.max(1, parseInt($("o-semanas").value, 10) || 52);
  const c = Math.max(1, parseInt($("o-semana").value, 10) || 1) * semanas;
  $("orcamento").innerHTML = '<div class="carregando">Simulando...</div>';
  setTimeout(() => {
    const s = simularOrcamento(d, j, c);
    const ctx = ctxAtual();
    const ev = ctx && ctx.premio ? ctx.ev_por_real : null;
    const umEm = s.p_principal ? "1 em " + Math.round(1 / s.p_principal).toLocaleString("pt-BR") : "—";
    $("orcamento").innerHTML = `<div class="cartao">
      <p>${cfg.nome}: ${j} jogos × ${c} concursos = ${s.jogos.toLocaleString("pt-BR")} jogos</p>
      <h2>Gasto total: ${reais(s.gasto)}</h2>
      <p class="nota">Em ${semanas} semanas, simulando 4.000 vezes (prêmios reais dos últimos 300 concursos, já com imposto):</p>
      <ul class="bloco">
        <li>Recebido na metade das simulações: até <b>${reais(s.mediana)}</b></li>
        <li>Recebido em 9 de cada 10: até <b>${reais(s.p90)}</b></li>
        <li>Chance de ganhar algum prêmio: <b>${pct0(s.p_algum)}</b></li>
        <li>Chance de um prêmio de R$ 1.000 ou mais: <b>${pct0(s.p_mil)}</b></li>
        <li>Chance de recuperar todo o gasto: <b>${(s.p_recupera * 100).toFixed(1).replace(".", ",")}%</b></li>
        <li>Chance do prêmio principal no período: <b>${umEm}</b></li>
      </ul>
      ${ev != null ? `<p>Na média de longo prazo (contando o prêmio principal), cada R$ 1 volta ${reais(ev)}: o custo esperado do bolão no período é de <b>${reais(s.gasto * (1 - ev))}</b>.</p>` : ""}
      <p class="nota">Leitura: é o preço da diversão e do sonho. Defina um valor que não faça falta; aumentar o número de jogos aumenta o gasto na mesma proporção.</p></div>`;
  }, 30);
}

// ---------- volante ----------

function abrirVolante() {
  const cfg = S.dados[S.modo].cfg;
  let sel;
  try { sel = new Set(lerFixos($("fixos").value, cfg)); } catch { sel = new Set(); }
  const max = cfg.aposta - 1;
  $("vol-titulo").textContent = `Seus números na ${cfg.nome} (até ${max})`;
  const grade = $("vol-grade");
  grade.innerHTML = "";
  const info = () => { $("vol-info").textContent = `${sel.size} de até ${max} escolhidos. O app completa o resto de cada jogo.`; };
  for (let n = cfg.de; n <= cfg.ate; n++) {
    const b = document.createElement("button");
    b.type = "button"; b.textContent = dd(n); b.classList.toggle("sel", sel.has(n));
    b.onclick = () => {
      if (sel.has(n)) sel.delete(n);
      else if (sel.size >= max) return toast(`No máximo ${max} números`);
      else sel.add(n);
      b.classList.toggle("sel", sel.has(n)); info();
    };
    grade.appendChild(b);
  }
  info();
  $("vol-limpar").onclick = () => { sel.clear(); grade.querySelectorAll("button").forEach((b) => b.classList.remove("sel")); info(); };
  $("vol-ok").onclick = () => {
    $("fixos").value = [...sel].sort((a, b) => a - b).map(dd).join(" ");
    salvarFixos(); $("volante").close();
  };
  $("volante").showModal();
}

// ---------- navegação ----------

function irPara(tela) {
  S.tela = tela;
  document.querySelectorAll(".tela").forEach((s) => { s.hidden = s.id !== "tela-" + tela; });
  document.querySelectorAll("#menu button").forEach((b) => b.classList.toggle("ativo", b.dataset.tela === tela));
  if (tela === "carrinho") mostrarCarrinho();
  if (tela === "apostas") mostrarApostas();
  if (tela === "estatisticas") mostrarEstatisticas();
  if (tela === "orcamento") prepararOrcamento();
  barraJogos();
  window.scrollTo(0, 0);
}
function trocarModo(m) {
  S.modo = m; LSset("modo", m);
  mostrarPainel(); mostrarJogos();
  if (S.tela !== "gerar") irPara(S.tela);
}
async function iniciar() {
  try { await carregar(); }
  catch (e) {
    $("p-proximo").textContent = "Não consegui carregar os dados. Verifique a internet e recarregue a página.";
    return;
  }
  document.querySelectorAll(".abas button").forEach((b) => { b.onclick = () => trocarModo(b.dataset.modo); });
  document.querySelectorAll("#menu button").forEach((b) => { b.onclick = () => irPara(b.dataset.tela); });
  $("menos").onclick = () => { $("qtd").value = Math.max(1, (+$("qtd").value || 1) - 1); };
  $("mais").onclick = () => { $("qtd").value = Math.min(50, (+$("qtd").value || 0) + 1); };
  document.querySelectorAll("#estilos button").forEach((b) => { b.onclick = () => { S.estilo = b.dataset.estilo; explicar(); mostrarSugestao(); }; });
  $("virada").onchange = mostrarPainel;
  $("fixos").oninput = salvarFixos;
  $("btn-volante").onclick = abrirVolante;
  $("btn-limpar").onclick = () => { $("fixos").value = ""; salvarFixos(); };
  $("btn-gerar").onclick = () => gerar();
  const sug = LSget("sugestao", {});
  $("s-valor").value = sug.valor || "";
  $("s-pessoas").value = sug.pessoas || 1;
  $("s-valor").oninput = mostrarSugestao;
  $("s-pessoas").oninput = mostrarSugestao;
  const mudarPessoas = (x) => { $("s-pessoas").value = Math.max(1, Math.min(100, (+$("s-pessoas").value || 1) + x)); mostrarSugestao(); };
  $("s-menos").onclick = () => mudarPessoas(-1);
  $("s-mais").onclick = () => mudarPessoas(1);
  $("btn-carrinho-add").onclick = porNoCarrinho;
  $("btn-compartilhar").onclick = () => {
    const u = S.ultimos; if (!u) return;
    const jogos = u.marcados.size ? [...u.marcados].sort((a, b) => a - b).map((i) => u.jogos[i]) : u.jogos;
    compartilhar(textoWhatsapp(u.modo, jogos, u.pessoas));
  };
  $("reg-cancelar").onclick = () => $("registrar").close();
  $("btn-manual").onclick = adicionarManual;
  $("btn-simular").onclick = simular;
  if (!MODOS.includes(S.modo)) S.modo = "megasena";
  mostrarPainel();
  contarCarrinho();
  conferirAoAbrir();
  atualizarTudoDaCaixa();
  // no celular o app fica aberto em segundo plano: ao voltar para ele, consulta de novo
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && Date.now() - (S.caixa.quando || 0) > 60000) atualizarTudoDaCaixa();
  });
}

iniciar();
