#!/usr/bin/env node
/**
 * Testes da classe "exterior" — ativo listado nos Estados Unidos.
 *
 * Nasceu do vídeo de 2026-09-10: a tela recusava o VT com "Ticker inválido",
 * e três coisas concorriam para isso. Os testes cobrem as três e a decisão de
 * composição que veio junto (BDR e dólar dividem a mesma fatia).
 *
 * Sem rede e sem banco: o que depende de câmbio vive em `lib/yahoo.ts`.
 *
 * Uso: node scripts/testar-exterior.mjs
 */

import './alias.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { positionFormSchema } = await import('../src/lib/schemas.ts');
const { allocationClassOf, ALLOCATION_LABEL, ASSET_TYPE_LABEL } = await import(
  '../src/lib/asset-type.ts'
);
const { buildAllocation } = await import('../src/lib/portfolio.ts');

const form = (extra) => ({
  ticker: 'VT',
  assetType: 'foreign',
  quantity: '0.3144',
  avgPrice: '256',
  ...extra,
});

/* ------------------------------------------------------------ o do vídeo */

test('VT é aceito como exterior — o caso exato que a tela recusava', () => {
  const parsed = positionFormSchema.safeParse(form());
  assert.ok(parsed.success, parsed.error?.issues[0]?.message);
  assert.equal(parsed.data.ticker, 'VT');
  assert.equal(parsed.data.quantity, 0.3144);
  assert.equal(parsed.data.avgPrice, 256);
});

test('o nome inteiro do fundo é recusado com instrução, não com "Ticker inválido"', () => {
  const parsed = positionFormSchema.safeParse(
    form({ ticker: 'VT ETF VANGUARD TOTAL WORLD STOCK' })
  );
  assert.ok(!parsed.success);
  const message = parsed.error.issues[0].message;
  assert.match(message, /só o código/i);
  assert.match(message, /sem o nome/i);
});

test('o piso de caracteres depende do tipo', () => {
  // VT como ativo da B3 continua inválido: lá o código tem 5 ou 6.
  assert.ok(!positionFormSchema.safeParse(form({ assetType: 'stock' })).success);
  // Cripto segue com piso de 3.
  assert.ok(
    !positionFormSchema.safeParse(form({ ticker: 'BT', assetType: 'crypto' })).success
  );
  assert.ok(
    positionFormSchema.safeParse(form({ ticker: 'BTC', assetType: 'crypto' })).success
  );
  // E o que sempre valeu continua valendo.
  assert.ok(
    positionFormSchema.safeParse(form({ ticker: 'PETR4', assetType: 'stock' })).success
  );
  assert.ok(
    positionFormSchema.safeParse(form({ ticker: 'B3SA3', assetType: 'stock' })).success
  );
});

test('a moeda do preço é declarada, e o padrão é real', () => {
  assert.equal(positionFormSchema.safeParse(form()).data.priceCurrency, 'BRL');
  assert.equal(
    positionFormSchema.safeParse(form({ priceCurrency: 'USD' })).data.priceCurrency,
    'USD'
  );
  // Qualquer outra moeda é recusada: só existe conversão de dólar.
  assert.ok(!positionFormSchema.safeParse(form({ priceCurrency: 'EUR' })).success);
});

/* --------------------------------------------------------- composição */

test('exterior não tem fatia própria: entra na de BDR', () => {
  assert.equal(allocationClassOf('foreign'), 'bdr');
  assert.equal(allocationClassOf('stock'), 'stock');
  assert.equal(allocationClassOf('crypto'), 'crypto');
});

test('BDR e ativo em dólar viram UMA fatia só, chamada Exterior', () => {
  const slices = buildAllocation(
    [
      { assetType: 'stock', value: 1000, percentage: 0 },
      { assetType: 'bdr', value: 300, percentage: 0 },
      { assetType: 'foreign', value: 700, percentage: 0 },
    ],
    0
  );

  assert.equal(slices.length, 2);
  const exterior = slices.find((slice) => slice.class === 'bdr');
  assert.equal(exterior.value, 1000);
  assert.equal(exterior.percentage, 50);
  assert.equal(ALLOCATION_LABEL.bdr, 'Exterior');
});

test('a renda fixa continua entrando como classe própria', () => {
  const slices = buildAllocation([{ assetType: 'stock', value: 500, percentage: 0 }], 500);
  assert.deepEqual(
    slices.map((slice) => [slice.class, slice.percentage]),
    [
      ['stock', 50],
      ['fixed_income', 50],
    ]
  );
});

test('o selo do card continua separando BDR de exterior', () => {
  assert.equal(ASSET_TYPE_LABEL.bdr, 'BDR');
  assert.equal(ASSET_TYPE_LABEL.foreign, 'Exterior');
});
