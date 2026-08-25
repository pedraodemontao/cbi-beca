#!/usr/bin/env node
/**
 * Testes do módulo puro da renda fixa (`src/lib/fixed-income.ts`).
 *
 *   node scripts/testar-renda-fixa.mjs
 *
 * Sem rede e sem banco. As asserções da primeira versão (CDI, prefixado, IR,
 * vencimento) rodaram avulsas em 2026-08-17 e não foram versionadas; o IPCA+
 * as trouxe para cá, junto com as suas.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  accrueIpca,
  curveValue,
  incomeTaxRate,
  indexLabel,
  valuate,
} from '../src/lib/fixed-income.ts';

const close = (actual, expected, digits = 6, message) =>
  assert.equal(Number(actual.toFixed(digits)), Number(expected.toFixed(digits)), message);

/** Série como a 433 do SGS em 18/08/2026: julho publicado, agosto não. */
const IPCA_2026 = [
  { month: '2026-01', monthly: 0.33 },
  { month: '2026-02', monthly: 0.7 },
  { month: '2026-03', monthly: 0.88 },
  { month: '2026-04', monthly: 0.67 },
  { month: '2026-05', monthly: 0.58 },
  { month: '2026-06', monthly: 0.16 },
  { month: '2026-07', monthly: 0.07 },
];

test('IPCA: mês inteiro entra inteiro; meio-aberto dá fator 1 no mesmo dia', () => {
  const full = accrueIpca(IPCA_2026, '2026-03-01', '2026-04-01');
  close(full.factor, 1.0088);
  assert.equal(full.projectedMonths, 0);
  assert.equal(full.publishedThrough, '2026-07');

  const same = accrueIpca(IPCA_2026, '2026-03-10', '2026-03-10');
  assert.equal(same.factor, 1);
});

test('IPCA: pro-rata por dias corridos dentro do mês', () => {
  // 20/03 a 01/04: dias 20 a 31 = 12 dos 31 dias de março.
  const partial = accrueIpca(IPCA_2026, '2026-03-20', '2026-04-01');
  close(partial.factor, (1 + 0.88 / 100) ** (12 / 31));

  // Atravessa: metade de março (16..31 = 16 dias) + 9 dias de abril (1..9).
  const across = accrueIpca(IPCA_2026, '2026-03-16', '2026-04-10');
  close(across.factor, (1 + 0.88 / 100) ** (16 / 31) * (1 + 0.67 / 100) ** (9 / 30));
});

test('IPCA: mês sem divulgação entra projetado com o último publicado, e conta', () => {
  // 01/07 a 18/08: julho oficial (0,07), agosto projetado com 0,07 (17/31).
  const result = accrueIpca(IPCA_2026, '2026-07-01', '2026-08-18');
  close(result.factor, (1 + 0.07 / 100) * (1 + 0.07 / 100) ** (17 / 31));
  assert.equal(result.projectedMonths, 1);
  assert.equal(result.publishedThrough, '2026-07');

  // Dois meses à frente do publicado: dois projetados.
  const two = accrueIpca(IPCA_2026, '2026-08-01', '2026-09-15');
  assert.equal(two.projectedMonths, 2);
});

test('IPCA: buraco no meio da série é dado faltando, não projeção → null', () => {
  const withGap = IPCA_2026.filter((point) => point.month !== '2026-04');
  assert.equal(accrueIpca(withGap, '2026-03-01', '2026-06-01'), null);
  assert.equal(accrueIpca([], '2026-03-01', '2026-06-01'), null);
});

test('curva IPCA+: principal × IPCA × juro real em dias úteis/252', () => {
  const ipca = accrueIpca(IPCA_2026, '2026-01-01', '2026-07-01'); // 6 meses fechados
  const value = curveValue({
    principal: 10_000,
    indexKind: 'ipca',
    indexPercent: null,
    ratePercent: 6,
    cdiFactor: null,
    businessDays: 126,
    ipcaAccrual: ipca,
  });
  close(value, 10_000 * ipca.factor * 1.06 ** (126 / 252), 2);

  // Sem IPCA não há como avaliar — não cai no prefixado por engano.
  assert.equal(
    curveValue({
      principal: 10_000,
      indexKind: 'ipca',
      indexPercent: null,
      ratePercent: 6,
      cdiFactor: null,
      businessDays: 126,
      ipcaAccrual: null,
    }),
    null
  );
});

test('curva CDI e prefixado seguem iguais', () => {
  close(
    curveValue({ principal: 10_000, indexKind: 'cdi', indexPercent: 110, ratePercent: null, cdiFactor: 1.161844, businessDays: 251, ipcaAccrual: null }),
    11_618.44,
    2
  );
  close(
    curveValue({ principal: 5_000, indexKind: 'prefixado', indexPercent: null, ratePercent: 12, cdiFactor: 1, businessDays: 252, ipcaAccrual: null }),
    5_600,
    2
  );
});

test('IR regressivo por dias corridos; LCI/LCA isentas', () => {
  assert.equal(incomeTaxRate('cdb', 180), 0.225);
  assert.equal(incomeTaxRate('cdb', 181), 0.2);
  assert.equal(incomeTaxRate('cdb', 360), 0.2);
  assert.equal(incomeTaxRate('cdb', 361), 0.175);
  assert.equal(incomeTaxRate('cdb', 720), 0.175);
  assert.equal(incomeTaxRate('cdb', 721), 0.15);
  assert.equal(incomeTaxRate('lci', 10), 0);
  assert.equal(incomeTaxRate('lca', 1000), 0);
});

test('valuate: IPCA+ carrega a nota de projeção; vencido congela; IR só sobre o rendimento', () => {
  const ipca = accrueIpca(IPCA_2026, '2026-02-01', '2026-08-18');
  const v = valuate({
    principal: 10_000,
    kind: 'cdb',
    indexKind: 'ipca',
    indexPercent: null,
    ratePercent: 6,
    cdiFactor: null,
    businessDays: 137,
    ipcaAccrual: ipca,
    appliedOn: new Date(2026, 1, 1),
    maturesOn: null,
    now: new Date(2026, 7, 18),
  });
  assert.deepEqual(v.ipca, { publishedThrough: '2026-07', projectedMonths: 1 });
  assert.equal(v.taxRate, 0.2); // 198 dias
  close(v.taxDue, v.grossYield * 0.2, 6);
  close(v.netValue, v.grossValue - v.taxDue, 6);

  const matured = valuate({
    principal: 5_000,
    kind: 'lci',
    indexKind: 'prefixado',
    indexPercent: null,
    ratePercent: 12,
    cdiFactor: 1,
    businessDays: 252,
    ipcaAccrual: null,
    appliedOn: new Date(2023, 0, 10),
    maturesOn: new Date(2024, 0, 10),
    now: new Date(2026, 7, 18),
  });
  assert.equal(matured.isMatured, true);
  assert.equal(matured.taxRate, 0);
  assert.equal(matured.ipca, null);
  assert.equal(matured.elapsedDays, 365);
});

test('indexLabel cobre os três indexadores', () => {
  assert.equal(indexLabel('cdi', 110, null), '110% do CDI');
  assert.equal(indexLabel('prefixado', null, 12.5), '12.5% ao ano (prefixado)');
  assert.equal(indexLabel('ipca', null, 6), 'IPCA + 6% ao ano');
  assert.equal(indexLabel('ipca', null, 6.5, (n) => String(n).replace('.', ',')), 'IPCA + 6,5% ao ano');
});
