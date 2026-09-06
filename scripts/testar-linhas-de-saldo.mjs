#!/usr/bin/env node
/**
 * Testes das linhas de saldo que a bolsai mistura aos pagamentos
 * (`src/lib/dividend-balances.ts`).
 *
 *   node scripts/testar-linhas-de-saldo.mjs
 *
 * Sem rede e sem banco. As fixtures são os payloads reais de 2026-09-06: o
 * que precisa ficar provado é que CPFE3, HBTS5 e ABEV3 perdem SÓ o saldo, e
 * que a Petrobras — parcelas iguais, a primeira dividida em JCP + dividendo —
 * não perde nada.
 */

import './alias.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { dropBalanceRows, ttmFromPayments, annualTotalsFromPayments } = await import(
  '../src/lib/dividend-balances.ts'
);

const p = (exDate, paymentDate, valuePerShare, type = 'Dividendo') => ({
  exDate,
  paymentDate,
  valuePerShare,
  type,
});
const values = (rows) => rows.map((r) => r.valuePerShare).sort((a, b) => a - b);

/** CPFE3, data-com 30/04/2026, como a bolsai entregou. */
const cpfe3_2026 = [
  p('2026-04-30', null, 3.731536),
  p('2026-04-30', null, 2.603313),
  p('2026-04-30', '2026-12-31', 2.473133),
  p('2026-04-30', '2026-12-31', 2.256167),
  p('2026-04-30', '2026-05-18', 1.128223),
  p('2026-04-30', '2026-08-21', 0.216965),
  p('2026-04-30', '2026-06-18', 0.130179),
];

/** CPFE3, data-com 30/04/2025: sete parcelas de verdade, mês a mês. */
const cpfe3_2025 = [
  p('2025-04-30', '2025-06-25', 0.781077),
  p('2025-04-30', '2025-11-19', 0.607504),
  p('2025-04-30', '2025-07-25', 0.433931),
  p('2025-04-30', '2025-08-25', 0.321109),
  p('2025-04-30', '2025-12-15', 0.260014),
  p('2025-04-30', '2025-09-25', 0.216965),
  p('2025-04-30', '2025-10-27', 0.173572),
];

test('CPFE3 2026: caem os três saldos encadeados, ficam as quatro parcelas', () => {
  const { kept, dropped } = dropBalanceRows(cpfe3_2026);
  assert.deepEqual(values(dropped), [2.473133, 2.603313, 3.731536]);
  assert.deepEqual(values(kept), [0.130179, 0.216965, 1.128223, 2.256167]);
  const total = kept.reduce((s, r) => s + r.valuePerShare, 0);
  assert.ok(Math.abs(total - 3.731534) < 1e-5, `total das parcelas ${total} ≈ 3,7315 do Yahoo`);
});

test('CPFE3 2025: coincidência de proporção não é saldo — nada cai', () => {
  // 0,7811 (junho) = 0,6075 (novembro) + 0,1736 (outubro) na aritmética, mas
  // quem paga em junho não é saldo de novembro.
  const { dropped } = dropBalanceRows(cpfe3_2025);
  assert.deepEqual(dropped, []);
});

test('HBTS5: total declarado com a data da última parcela cai', () => {
  const { kept, dropped } = dropBalanceRows([
    p('2026-04-27', '2026-06-15', 2.016382),
    p('2026-04-27', '2026-12-31', 7.21588),
    p('2026-04-27', '2026-12-31', 5.199498),
  ]);
  assert.deepEqual(values(dropped), [7.21588]);
  assert.deepEqual(values(kept), [2.016382, 5.199498]);
});

test('ABEV3: saldo sem data igual à soma das parcelas futuras cai', () => {
  const { dropped } = dropBalanceRows([
    p('2025-12-19', '2025-12-30', 0.4612),
    p('2025-12-19', '2026-04-06', 0.075, 'JCP'),
    p('2025-12-19', '2026-07-06', 0.0755, 'JCP'),
    p('2025-12-19', '2026-10-06', 0.1185, 'JCP'),
    p('2025-12-19', null, 0.194, 'JCP'),
  ]);
  assert.deepEqual(values(dropped), [0.194]);
});

test('Petrobras: duas parcelas iguais, a primeira dividida em JCP + dividendo — nada cai', () => {
  const maio2022 = [
    p('2022-05-24', '2022-06-20', 1.427568),
    p('2022-05-24', '2022-06-20', 0.430177, 'JCP'),
    p('2022-05-24', '2022-07-20', 1.857745),
  ];
  const ago2026 = [
    p('2026-08-24', '2026-11-23', 0.674071, 'JCP'),
    p('2026-08-24', '2026-12-21', 0.471567),
    p('2026-08-24', '2026-12-21', 0.202504, 'JCP'),
  ];
  assert.deepEqual(dropBalanceRows(maio2022).dropped, []);
  assert.deepEqual(dropBalanceRows(ago2026).dropped, []);
});

test('grupos pequenos, fundo mensal e linhas sem data-com passam intactos', () => {
  const duas = [p('2026-01-10', '2026-02-01', 1), p('2026-01-10', '2026-03-01', 1)];
  assert.deepEqual(dropBalanceRows(duas).dropped, []);

  const fundo = Array.from({ length: 12 }, (_, i) =>
    p(`2026-${String(i + 1).padStart(2, '0')}-01`, null, 0.1)
  );
  assert.deepEqual(dropBalanceRows(fundo).dropped, []);

  const semData = [p(null, null, 3), p(null, null, 1), p(null, '2026-01-01', 2)];
  assert.equal(dropBalanceRows(semData).kept.length, 3);
});

test('grupo acima de 14 linhas fica fora da busca (custo exponencial)', () => {
  const grande = Array.from({ length: 15 }, (_, i) => p('2023-07-28', `2023-08-${String(i + 1).padStart(2, '0')}`, 0.31));
  grande.push(p('2023-07-28', null, 0.62));
  assert.deepEqual(dropBalanceRows(grande).dropped, []);
});

test('a ordem e a identidade das linhas mantidas são preservadas', () => {
  const { kept } = dropBalanceRows(cpfe3_2026);
  assert.deepEqual(
    kept.map((r) => r.paymentDate),
    ['2026-12-31', '2026-05-18', '2026-08-21', '2026-06-18']
  );
  assert.ok(kept.every((r) => cpfe3_2026.includes(r)));
});

test('TTM refeito: soma por data-com nos últimos 12 meses, inclusive o dia', () => {
  const { kept } = dropBalanceRows([...cpfe3_2026, ...cpfe3_2025]);
  assert.ok(Math.abs(ttmFromPayments(kept, '2026-09-06') - 3.731534) < 1e-5);
  // No dia exato de um ano depois a data-com de 2025 ainda entra…
  assert.ok(Math.abs(ttmFromPayments(kept, '2026-04-30') - (3.731534 + 2.794172)) < 1e-5);
  // …e no dia seguinte sai.
  assert.ok(Math.abs(ttmFromPayments(kept, '2026-05-01') - 3.731534) < 1e-5);
});

test('resumo anual refeito por ano da data-com', () => {
  const { kept } = dropBalanceRows([...cpfe3_2026, ...cpfe3_2025]);
  const anos = annualTotalsFromPayments(kept);
  assert.deepEqual(anos.map((a) => [a.year, a.payments]), [[2026, 4], [2025, 7]]);
  assert.ok(Math.abs(anos[0].totalPerShare - 3.731534) < 1e-5);
  assert.ok(Math.abs(anos[1].totalPerShare - 2.794172) < 1e-5);
});
