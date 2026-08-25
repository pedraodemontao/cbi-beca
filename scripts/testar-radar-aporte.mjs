#!/usr/bin/env node
/**
 * Testes do Radar de Aporte (`src/lib/contribution-radar.ts`).
 *
 *   node scripts/testar-radar-aporte.mjs
 *
 * Sem rede e sem banco. O que precisa ficar provado: as duas leituras saem
 * certas, a nota não inventa valor quando falta dado, e ativo incompleto vai
 * para o fim da lista em vez de sumir.
 */

import './alias.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const {
  readContribution,
  readPortfolio,
  monthPositionOf,
  discountScoreOf,
  bandForScore,
  CONTRIBUTION_BANDS,
  FULL_DISCOUNT_MARGIN,
} = await import('../src/lib/contribution-radar.ts');

/** 30 fechamentos subindo de 10 a 20 — o último é a máxima. */
const subindo = Array.from({ length: 30 }, (_, i) => 10 + (i * 10) / 29);
/** O inverso: o último é a mínima. */
const caindo = [...subindo].reverse();

test('a posição no mês lê os dois extremos', () => {
  assert.equal(Math.round(monthPositionOf(subindo)), 100);
  assert.equal(Math.round(monthPositionOf(caindo)), 0);
});

test('papel parado no mês fica no meio, sem dividir por zero', () => {
  assert.equal(monthPositionOf(Array(30).fill(12)), 50);
});

test('histórico curto demais não vira leitura', () => {
  assert.equal(monthPositionOf([12]), null);
  assert.equal(monthPositionOf([]), null);
  assert.equal(monthPositionOf(null), null);
});

test('valores inválidos no histórico são descartados, não propagados', () => {
  // O Postgres devolve numeric[] como string e já houve zero gravado.
  const sujo = [10, 0, NaN, 20, 15];
  const pos = monthPositionOf(sujo);
  // Sobram 10, 20 e 15: o último é 15, no meio da faixa de 10 a 20.
  assert.equal(Math.round(pos), 50);
});

test('a nota de desconto satura na margem cheia e nunca é negativa', () => {
  assert.equal(discountScoreOf(0), 0);
  assert.equal(discountScoreOf(FULL_DISCOUNT_MARGIN), 100);
  assert.equal(discountScoreOf(0.9), 100, 'acima da margem cheia continua 100');
  assert.equal(discountScoreOf(-0.3), 0, 'preço acima do teto é zero, não negativo');
  assert.equal(discountScoreOf(null), null);
});

test('margem sai do TETO, não do preço', () => {
  // Teto 100, preço 60 → (100−60)/100 = 40%. Pela conta errada (÷ preço) daria
  // 66,7%, que é a variante que o AGENTS.md proíbe reintroduzir.
  const r = readContribution({
    ticker: 'AAAA3',
    name: 'A',
    price: 60,
    ceiling: 100,
    priceHistory: null,
  });
  assert.ok(Math.abs(r.margin - 0.4) < 1e-9);
});

test('as duas leituras têm peso igual', () => {
  const r = readContribution({
    ticker: 'AAAA3',
    name: 'A',
    price: 60,
    ceiling: 100, // margem 40% → nota 80
    priceHistory: caindo, // fechou na mínima → nota 100
  });
  assert.equal(Math.round(r.discountScore), 80);
  assert.equal(Math.round(r.timingScore), 100);
  assert.equal(Math.round(r.score), 90);
  assert.equal(r.componentsUsed, 2);
});

test('com uma leitura só, a nota é ela — e a tela sabe disso', () => {
  const semHistorico = readContribution({
    ticker: 'AAAA3',
    name: 'A',
    price: 60,
    ceiling: 100,
    priceHistory: null,
  });
  assert.equal(Math.round(semHistorico.score), 80);
  assert.equal(semHistorico.componentsUsed, 1);
  assert.equal(semHistorico.timingScore, null);

  const semTeto = readContribution({
    ticker: 'BBBB3',
    name: 'B',
    price: 60,
    ceiling: null,
    priceHistory: caindo,
  });
  assert.equal(Math.round(semTeto.score), 100);
  assert.equal(semTeto.componentsUsed, 1);
  assert.equal(semTeto.discountScore, null);
});

test('sem preço não há leitura nenhuma, e a nota é nula', () => {
  const r = readContribution({
    ticker: 'AAAA3',
    name: 'A',
    price: null,
    ceiling: 100,
    priceHistory: null,
  });
  assert.equal(r.margin, null);
  assert.equal(r.score, null);
  assert.equal(r.componentsUsed, 0);
});

test('teto zero ou negativo não produz margem', () => {
  const r = readContribution({
    ticker: 'AAAA3',
    name: 'A',
    price: 10,
    ceiling: 0,
    priceHistory: null,
  });
  assert.equal(r.margin, null);
});

test('a carteira ordena por nota e joga o incompleto para o fim', () => {
  const lista = readPortfolio([
    { ticker: 'FRACO', name: 'F', price: 98, ceiling: 100, priceHistory: subindo },
    { ticker: 'SEMDADO', name: 'S', price: null, ceiling: null, priceHistory: null },
    { ticker: 'FORTE', name: 'T', price: 50, ceiling: 100, priceHistory: caindo },
  ]);
  assert.deepEqual(
    lista.map((r) => r.ticker),
    ['FORTE', 'FRACO', 'SEMDADO']
  );
  // Some ninguém: o ativo sem dado continua na lista, e a tela diz o que falta.
  assert.equal(lista.length, 3);
});

test('empate desempata pelo ticker, para a ordem não dançar', () => {
  const iguais = { price: 60, ceiling: 100, priceHistory: caindo };
  const lista = readPortfolio([
    { ticker: 'ZZZZ3', name: 'Z', ...iguais },
    { ticker: 'AAAA3', name: 'A', ...iguais },
  ]);
  assert.deepEqual(lista.map((r) => r.ticker), ['AAAA3', 'ZZZZ3']);
});

test('as faixas cobrem 0 a 100 e nenhuma recomenda compra', () => {
  assert.equal(bandForScore(100).from, 66);
  assert.equal(bandForScore(66).from, 66);
  assert.equal(bandForScore(65).from, 33);
  assert.equal(bandForScore(0).from, 0);

  const proibido = /compr|vend|oportunidade|barganha|recomend/i;
  for (const band of CONTRIBUTION_BANDS) {
    assert.ok(!proibido.test(band.label), `rótulo recomenda: ${band.label}`);
    assert.ok(!proibido.test(band.hint), `dica recomenda: ${band.hint}`);
  }
});
