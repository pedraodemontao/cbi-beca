#!/usr/bin/env node
/**
 * Testes do método de preço teto eleito pela curadoria
 * (`chosenCeiling` em `src/lib/ceiling-price.ts`).
 *
 *   node scripts/testar-preco-teto.mjs
 *
 * Sem rede e sem banco. O que precisa ficar provado: a escolha da Beca resolve
 * para o número certo, e quando ela NÃO se aplica ao ativo o retorno é `null`
 * — para quem chama cair no padrão do app em vez de apagar o teto da tela.
 */

import './alias.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const {
  buildCeilingProjection,
  chosenCeiling,
  isCeilingMethod,
  methodTargetYield,
  CEILING_METHODS,
  CEILING_METHOD_LABEL,
  DEFAULT_FII_YIELD,
} = await import('../src/lib/ceiling-price.ts');

/** Uma empresa lucrativa qualquer: LPA 1,63 e payout de 60%, como no card. */
const projecao = buildCeilingProjection({
  price: 6.8,
  reportedProfit: 1_630_000,
  manualProfit: null,
  sharesOutstanding: 1_000_000,
  bookValuePerShare: 4,
  payout: 0.6,
});

test('cada yield resolve para o próprio teto da projeção', () => {
  const porYield = new Map(
    projecao.ceilings.map((c) => [Number(c.targetYield.toFixed(4)), c.ceiling])
  );
  assert.equal(chosenCeiling({ method: 'yield_6', projection: projecao }), porYield.get(0.06));
  assert.equal(chosenCeiling({ method: 'yield_8', projection: projecao }), porYield.get(0.08));
  assert.equal(chosenCeiling({ method: 'yield_10', projection: projecao }), porYield.get(0.1));
});

test('10% casa apesar do ponto flutuante', () => {
  // 0.1 não é exato em binário; comparar com === faria o método de 10% nunca
  // encontrar a própria linha e devolver null em todo ativo.
  assert.notEqual(chosenCeiling({ method: 'yield_10', projection: projecao }), null);
  assert.equal(methodTargetYield('yield_10'), 0.1);
});

test('graham vem da projeção; gordon e fundo vêm de fora', () => {
  assert.equal(chosenCeiling({ method: 'graham', projection: projecao }), projecao.graham);
  assert.equal(
    chosenCeiling({ method: 'gordon', projection: projecao, gordonValue: 17 }),
    17
  );
  assert.equal(
    chosenCeiling({ method: 'fii_yield', projection: null, fiiCeilingValue: 10.77 }),
    10.77
  );
});

test('método que não se aplica devolve null, para quem chama usar o padrão', () => {
  // Gordon e fundo sem valor calculado.
  assert.equal(chosenCeiling({ method: 'gordon', projection: projecao }), null);
  assert.equal(chosenCeiling({ method: 'fii_yield', projection: projecao }), null);
  // Fundo não tem projeção de lucro: Graham e yields não existem para ele.
  assert.equal(chosenCeiling({ method: 'graham', projection: null }), null);
  assert.equal(chosenCeiling({ method: 'yield_8', projection: null }), null);
});

test('empresa no prejuízo não produz teto por yield', () => {
  const prejuizo = buildCeilingProjection({
    price: 6.8,
    reportedProfit: -5_000_000,
    manualProfit: null,
    sharesOutstanding: 1_000_000,
    bookValuePerShare: 4,
    payout: 0.6,
  });
  assert.equal(chosenCeiling({ method: 'yield_6', projection: prejuizo }), null);
  assert.equal(chosenCeiling({ method: 'graham', projection: prejuizo }), null);
});

test('o guarda de tipo recusa lixo vindo do banco ou do formulário', () => {
  assert.equal(isCeilingMethod('yield_8'), true);
  assert.equal(isCeilingMethod('fii_yield'), true);
  assert.equal(isCeilingMethod('yield_7'), false);
  assert.equal(isCeilingMethod(''), false);
  assert.equal(isCeilingMethod(null), false);
  assert.equal(isCeilingMethod(8), false);
});

test('todo método tem rótulo — método novo sem texto é erro, não tela vazia', () => {
  for (const metodo of CEILING_METHODS) {
    assert.equal(typeof CEILING_METHOD_LABEL[metodo], 'string');
    assert.ok(CEILING_METHOD_LABEL[metodo].length > 0);
  }
});

test('o yield do fundo é o padrão do app, não um número solto', () => {
  assert.equal(methodTargetYield('fii_yield'), DEFAULT_FII_YIELD);
  assert.equal(methodTargetYield('graham'), null);
  assert.equal(methodTargetYield('gordon'), null);
});
