#!/usr/bin/env node
/**
 * Testes do módulo puro do Tesouro Direto (`src/lib/treasury.ts`).
 *
 *   node scripts/testar-tesouro.mjs
 *
 * Sem rede e sem banco. O CSV é uma fixture curta com a MESMA forma do
 * arquivo real (cabeçalho conferido na fonte em 2026-08-24), incluindo o que
 * mais dói de verdade: as linhas não vêm ordenadas por data-base, e o
 * histórico tem títulos já vencidos.
 */

import './alias.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const {
  bondCode,
  bondName,
  custodyFee,
  parseTreasuryCsv,
  paysCoupons,
  rateLabel,
  valuateTreasury,
  TreasuryFormatError,
  TREASURY_INDEX,
  SELIC_CUSTODY_EXEMPTION,
} = await import('../src/lib/treasury.ts');

const HEADER =
  'Tipo Titulo;Data Vencimento;Data Base;Taxa Compra Manha;Taxa Venda Manha;PU Compra Manha;PU Venda Manha;PU Base Manha';

/** Fixture fora de ordem de propósito — o arquivo real também é. */
const CSV = [
  HEADER,
  // Data-base antiga primeiro, com preço diferente, para provar que é
  // descartada quando a mais recente aparece.
  'Tesouro Selic;01/03/2029;20/08/2026;0,03;0,04;19000,00;18990,00;18980,00',
  'Tesouro IPCA+;15/05/2035;21/08/2026;7,82;7,94;2468,95;2445,00;2440,00',
  'Tesouro Selic;01/03/2029;21/08/2026;0,03;0,04;19708,15;19692,97;19690,00',
  // Já vencido: não pode entrar no catálogo.
  'Tesouro Prefixado;01/01/2009;21/08/2026;10,81;10,86;855,90;855,31;854,96',
  // Volta para uma data antiga depois da recente — não pode sobrescrever.
  'Tesouro IPCA+;15/05/2035;27/06/2007;7,00;7,10;1000,00;999,00;998,00',
  'Tesouro Educa+;15/12/2030;21/08/2026;7,89;8,01;3500,57;3492,22;3490,00',
  '',
].join('\n');

const HOJE = '2026-08-24';

test('lê a data-base mais recente, mesmo fora de ordem no arquivo', () => {
  const r = parseTreasuryCsv(CSV, HOJE);
  assert.equal(r.referenceDate, '2026-08-21');

  const selic = r.bonds.find((b) => b.code === 'SELIC-2029');
  // 19.692,97 é o preço de 21/08. Se a varredura tivesse guardado a linha de
  // 20/08 ou a de 2007, viria 18.990,00 — e o patrimônio da aluna sairia
  // errado sem nenhum sinal.
  assert.equal(selic.unitPriceSell, 19692.97);
  assert.equal(selic.unitPriceBuy, 19708.15);
  assert.equal(selic.rateSell, 0.04);
});

test('descarta título já vencido e mantém os vivos', () => {
  const r = parseTreasuryCsv(CSV, HOJE);
  const codes = r.bonds.map((b) => b.code);
  assert.deepEqual(codes, ['EDUCA-2030', 'IPCA-2035', 'SELIC-2029']);
  assert.ok(!codes.includes('PRE-2009'));
});

test('cabeçalho diferente falha alto, em vez de gravar coluna trocada', () => {
  const torto = CSV.replace('PU Venda Manha', 'PU Recompra');
  assert.throws(() => parseTreasuryCsv(torto, HOJE), TreasuryFormatError);
});

test('dois títulos vivos com o mesmo código são recusados', () => {
  // Dois Prefixados vencendo em 2031 dariam ambos `PRE-2031`. Aconteceu de
  // verdade até 2013 (trimestrais); se voltar a acontecer, o lote inteiro
  // precisa parar em vez de uma linha sobrescrever a outra.
  const colidindo = [
    HEADER,
    'Tesouro Prefixado;01/01/2031;21/08/2026;14,56;14,68;555,76;552,95;552,00',
    'Tesouro Prefixado;01/07/2031;21/08/2026;14,60;14,72;540,00;538,00;537,00',
  ].join('\n');
  assert.throws(() => parseTreasuryCsv(colidindo, HOJE), TreasuryFormatError);
});

test('BOM no início não impede o cabeçalho de casar', () => {
  const r = parseTreasuryCsv(`﻿${CSV}`, HOJE);
  assert.equal(r.bonds.length, 3);
});

test('código e nome saem no formato do produto', () => {
  assert.equal(bondCode('ipca_semestral', '2035-05-15'), 'IPCAJS-2035');
  assert.equal(bondName('selic', '2029-03-01'), 'Tesouro Selic 2029');
  assert.equal(bondName('renda', '2064-12-15'), 'Tesouro Renda+ Aposentadoria Extra 2064');
});

test('Educa+ e Renda+ são IPCA por dentro, e pagam cupom', () => {
  assert.equal(TREASURY_INDEX.educa, 'ipca');
  assert.equal(TREASURY_INDEX.renda, 'ipca');
  assert.equal(TREASURY_INDEX.selic, 'selic');
  assert.equal(paysCoupons('educa'), true);
  assert.equal(paysCoupons('ipca_semestral'), true);
  assert.equal(paysCoupons('ipca'), false);
  assert.equal(paysCoupons('selic'), false);
});

test('marca a mercado e aplica a faixa de IR pelo tempo de aplicação', () => {
  const v = valuateTreasury({
    quantity: 1,
    avgUnitPrice: 2200,
    unitPriceSell: 2445,
    purchasedOn: new Date(2025, 0, 10),
    maturesOn: new Date(2035, 4, 15),
    now: new Date(2026, 7, 24),
  });

  assert.equal(v.invested, 2200);
  assert.equal(v.grossValue, 2445);
  assert.equal(v.grossYield, 245);
  // 10/01/2025 → 24/08/2026 são 591 dias corridos: faixa de 17,5%.
  assert.equal(v.elapsedDays, 591);
  assert.equal(v.taxRate, 0.175);
  assert.ok(Math.abs(v.taxDue - 42.875) < 1e-9);
  assert.ok(Math.abs(v.netValue - 2402.125) < 1e-9);
  assert.equal(v.isMatured, false);
});

test('a faixa de IR muda no dia certo', () => {
  const base = {
    quantity: 1,
    avgUnitPrice: 1000,
    unitPriceSell: 1100,
    maturesOn: new Date(2035, 4, 15),
  };
  const em = (dias) => {
    const compra = new Date(2026, 0, 1);
    const agora = new Date(2026, 0, 1 + dias);
    return valuateTreasury({ ...base, purchasedOn: compra, now: agora }).taxRate;
  };
  assert.equal(em(180), 0.225);
  assert.equal(em(181), 0.2);
  assert.equal(em(360), 0.2);
  assert.equal(em(361), 0.175);
  assert.equal(em(720), 0.175);
  assert.equal(em(721), 0.15);
});

test('prejuízo não gera imposto — e prefixado longo cai de verdade', () => {
  const v = valuateTreasury({
    quantity: 10,
    avgUnitPrice: 600,
    unitPriceSell: 552.95,
    purchasedOn: new Date(2025, 0, 10),
    maturesOn: new Date(2031, 0, 1),
    now: new Date(2026, 7, 24),
  });
  assert.ok(v.grossYield < 0);
  assert.equal(v.taxDue, 0);
  assert.equal(v.netValue, v.grossValue);
});

test('título vencido congela: o IR para de contar no vencimento', () => {
  const v = valuateTreasury({
    quantity: 1,
    avgUnitPrice: 900,
    unitPriceSell: 1000,
    purchasedOn: new Date(2024, 0, 1),
    maturesOn: new Date(2025, 0, 1),
    now: new Date(2026, 7, 24),
  });
  assert.equal(v.isMatured, true);
  // 01/01/2024 → 01/01/2025 são 366 dias (2024 é bissexto), não os ~966 que
  // teriam passado até hoje. Sem o corte, a alíquota cairia sozinha depois do
  // vencimento e o líquido subiria sem nada ter acontecido.
  assert.equal(v.elapsedDays, 366);
  assert.equal(v.taxRate, 0.175);
});

test('sem preço de recompra devolve null, em vez de inventar valor', () => {
  const v = valuateTreasury({
    quantity: 1,
    avgUnitPrice: 900,
    unitPriceSell: null,
    purchasedOn: new Date(2025, 0, 1),
    maturesOn: new Date(2030, 0, 1),
    now: new Date(2026, 7, 24),
  });
  assert.equal(v, null);
});

test('custódia: a isenção do Selic é por CPF, não por aplicação', () => {
  const fee = custodyFee([
    { kind: 'selic', grossValue: 6000 },
    { kind: 'selic', grossValue: 6000 },
  ]);
  // Somadas dão 12.000; isentos os primeiros 10.000, sobram 2.000 tributáveis.
  // Isentar cada posição em separado daria zero e subestimaria o custo.
  assert.equal(fee.exemptValue, SELIC_CUSTODY_EXEMPTION);
  assert.equal(fee.taxableValue, 2000);
  assert.ok(Math.abs(fee.yearly - 4) < 1e-9);
});

test('custódia: fora do Selic paga desde o primeiro real', () => {
  const fee = custodyFee([
    { kind: 'selic', grossValue: 6000 },
    { kind: 'ipca', grossValue: 5000 },
  ]);
  assert.equal(fee.exemptValue, 6000);
  assert.equal(fee.taxableValue, 5000);
  assert.ok(Math.abs(fee.yearly - 10) < 1e-9);
});

test('carteira só de Selic dentro da isenção não paga custódia', () => {
  const fee = custodyFee([{ kind: 'selic', grossValue: 9000 }]);
  assert.equal(fee.taxableValue, 0);
  assert.equal(fee.yearly, 0);
});

test('a taxa do Selic é ágio, e não pode virar "0% a.a." na tela', () => {
  // Ágio zero ou negativo (o CSV traz "-0,00") some do rótulo: o título rende
  // a Selic inteira, e "0% a.a." leria como papel que não rende nada.
  assert.equal(rateLabel('selic', 0), 'Selic');
  assert.equal(rateLabel('selic', -0.0), 'Selic');
  assert.equal(rateLabel('selic', null), 'Selic');
  assert.equal(rateLabel('selic', 0.04, (v) => v.toFixed(2)), 'Selic + 0.04%');
});

test('cada indexador se descreve como o Tesouro anuncia', () => {
  const f = (v) => v.toFixed(2);
  assert.equal(rateLabel('prefixado', 13.71, f), '13.71% a.a.');
  assert.equal(rateLabel('prefixado_semestral', 13.56, f), '13.56% a.a.');
  assert.equal(rateLabel('ipca', 7.9, f), 'IPCA + 7.90%');
  // Educa+ e Renda+ são NTN-B: anunciam IPCA + juro real, não taxa fixa.
  assert.equal(rateLabel('educa', 8.01, f), 'IPCA + 8.01%');
  assert.equal(rateLabel('renda', 7.66, f), 'IPCA + 7.66%');
  assert.equal(rateLabel('igpm_semestral', 8.06, f), 'IGP-M + 8.06%');
});
