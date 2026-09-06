#!/usr/bin/env node
/**
 * Testes da página de ativo lendo do banco em vez da brapi
 * (`src/lib/asset-indicators.ts` e `src/lib/payment-history.ts`).
 *
 *   node scripts/testar-indicadores.mjs
 *
 * Sem rede e sem banco. O que precisa ficar provado: P/L, P/VP e DY saem do
 * PREÇO RECEBIDO (o ao vivo), empresa no prejuízo não ganha P/L, fundo não
 * ganha indicador de empresa, e o histórico de proventos não descarta
 * pagamento sem data — que é o defeito que deixava todo FII com lista vazia.
 */

import './alias.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { buildAssetIndicators } = await import('../src/lib/asset-indicators.ts');
const { buildPaymentHistory, paymentTypeLabel } = await import(
  '../src/lib/payment-history.ts'
);

/** CPFE3 como estava no banco em 2026-09-06. */
const cpfe3 = {
  referenceDate: '2026-06-30',
  lpa: 4.969352,
  vpa: 19.715422,
  roe: 25.21,
  netMargin: 13.34,
  netDebtEbitda: 2.11,
  dividends12m: 12.5395,
};

const byLabel = (list) => new Map(list.map((i) => [i.label, i.value]));

test('ação lucrativa: os oito indicadores, com P/L e P/VP pelo preço recebido', () => {
  const list = byLabel(buildAssetIndicators(cpfe3, 46.83, 'stock'));
  assert.deepEqual(
    [...list.keys()],
    [
      'P/L',
      'P/VP',
      'Dividend Yield',
      'ROE',
      'Margem líquida',
      'Dívida líquida / EBITDA',
      'Lucro por ação',
      'Valor patrimonial por ação',
    ]
  );
  // 46,83 ÷ 4,969352 = 9,42 — não o 8,96 gravado com o preço do dia da sincronização.
  assert.equal(list.get('P/L'), '9,42');
  assert.equal(list.get('P/VP'), '2,38');
  assert.equal(list.get('ROE'), '25,2%');
  assert.equal(list.get('Margem líquida'), '13,3%');
  assert.equal(list.get('Dívida líquida / EBITDA'), '2,11');
  assert.equal(list.get('Lucro por ação'), 'R$\u00a04,97');
});

test('dividend yield acima de 15% ganha o aviso de evento extraordinário', () => {
  const dy = buildAssetIndicators(cpfe3, 46.83, 'stock').find((i) => i.label === 'Dividend Yield');
  assert.equal(dy.value, '26,8%');
  assert.match(dy.hint, /não se repete/);

  const comum = buildAssetIndicators({ ...cpfe3, dividends12m: 2.8 }, 46.83, 'stock').find(
    (i) => i.label === 'Dividend Yield'
  );
  assert.equal(comum.value, '6,0%');
  assert.doesNotMatch(comum.hint, /não se repete/);
  assert.match(comum.hint, /JCP/);
});

test('empresa no prejuízo: P/L vira traço explicado, o resto segue', () => {
  const list = buildAssetIndicators({ ...cpfe3, lpa: -0.8 }, 10, 'stock');
  const pl = list.find((i) => i.label === 'P/L');
  assert.equal(pl.value, '—');
  assert.match(pl.hint, /prejuízo/);
  assert.equal(list.find((i) => i.label === 'Lucro por ação').value, '-R$\u00a00,80');
});

test('sem preço: só o que não depende de cotação', () => {
  const list = byLabel(buildAssetIndicators(cpfe3, null, 'stock'));
  assert.deepEqual(
    [...list.keys()],
    ['ROE', 'Margem líquida', 'Dívida líquida / EBITDA', 'Lucro por ação', 'Valor patrimonial por ação']
  );
});

test('fundo: P/VP, rendimento e VP por cota — nada de lucro, ROE ou dívida', () => {
  const hglg11 = {
    referenceDate: '2026-07-01',
    lpa: null,
    vpa: 166.431221,
    roe: null,
    netMargin: null,
    netDebtEbitda: null,
    dividends12m: 12.0259,
  };
  const list = byLabel(buildAssetIndicators(hglg11, 148.3, 'fii'));
  assert.deepEqual([...list.keys()], ['P/VP', 'Dividend Yield', 'Valor patrimonial por cota']);
  assert.equal(list.get('P/VP'), '0,89');
  assert.equal(list.get('Dividend Yield'), '8,1%');
});

test('campos nulos são pulados, não impressos como zero', () => {
  const banco = { ...cpfe3, netDebtEbitda: null, netMargin: null };
  const labels = buildAssetIndicators(banco, 41.92, 'stock').map((i) => i.label);
  assert.ok(!labels.includes('Dívida líquida / EBITDA'));
  assert.ok(!labels.includes('Margem líquida'));
});

test('dívida/EBITDA igual a zero é sentinela da bolsai (banco) e não aparece', () => {
  // ITUB4 como está no banco: 0,00 onde a conta não se aplica.
  const itub4 = { ...cpfe3, netDebtEbitda: 0 };
  const labels = buildAssetIndicators(itub4, 41.92, 'stock').map((i) => i.label);
  assert.ok(!labels.includes('Dívida líquida / EBITDA'));
  // Negativo é medida de verdade (mais caixa que dívida) e fica.
  const weg = buildAssetIndicators({ ...cpfe3, netDebtEbitda: -0.41 }, 51.74, 'stock').find(
    (i) => i.label === 'Dívida líquida / EBITDA'
  );
  assert.equal(weg.value, '-0,41');
  assert.match(weg.hint, /mais caixa/);
});

// ---------------------------------------------------------------------------

const pagamentos = [
  { ticker: 'CPFE3', exDate: '2025-04-30', paymentDate: '2025-06-25', type: 'Dividendo', valuePerShare: 0.781077 },
  { ticker: 'CPFE3', exDate: '2026-04-30', paymentDate: null, type: 'Dividendo', valuePerShare: 3.731536 },
  { ticker: 'CPFE3', exDate: '2026-04-30', paymentDate: '2026-12-31', type: 'Dividendo', valuePerShare: 2.256167 },
  { ticker: 'CPFE3', exDate: '2026-04-30', paymentDate: '2026-12-31', type: 'Dividendo', valuePerShare: 2.473133 },
  { ticker: 'CPFE3', exDate: '2026-04-30', paymentDate: '2026-05-18', type: 'Dividendo', valuePerShare: 1.128223 },
  { ticker: 'CPFE3', exDate: '2021-05-03', paymentDate: '2021-06-29', type: 'JCP', valuePerShare: 1.501834 },
];

test('histórico: data-com mais recente primeiro; na mesma data-com, pagamento mais recente primeiro e sem data por último', () => {
  const { rows, total, firstYear } = buildPaymentHistory(pagamentos, '2026-09-06');
  assert.equal(total, 6);
  assert.equal(firstYear, 2021);
  assert.deepEqual(
    rows.map((r) => [r.exDate, r.paymentDate, r.status, r.valuePerShare]),
    [
      // Mesma data-com e mesma data de pagamento: o valor maior desempata.
      ['2026-04-30', '2026-12-31', 'scheduled', 2.473133],
      ['2026-04-30', '2026-12-31', 'scheduled', 2.256167],
      ['2026-04-30', '2026-05-18', 'paid', 1.128223],
      ['2026-04-30', null, 'unknown', 3.731536],
      ['2025-04-30', '2025-06-25', 'paid', 0.781077],
      ['2021-05-03', '2021-06-29', 'paid', 1.501834],
    ]
  );
});

test('pagamento sem data de pagamento NÃO é descartado (é o caso de 13 mil linhas de fundo)', () => {
  const fundo = Array.from({ length: 14 }, (_, i) => ({
    ticker: 'MXRF11',
    exDate: `2025-${String(i + 1).padStart(2, '0')}-01`.replace('2025-13', '2026-01').replace('2025-14', '2026-02'),
    paymentDate: null,
    type: 'Provento',
    valuePerShare: 0.1,
  }));
  const { rows, total } = buildPaymentHistory(fundo, '2026-09-06');
  assert.equal(total, 14);
  assert.equal(rows.length, 12, 'mostra um ano de fundo');
  assert.equal(rows[0].exDate, '2026-02-01');
  assert.ok(rows.every((r) => r.status === 'unknown' && r.label === 'Rendimento'));
});

test('JCP é marcado e Provento vira Rendimento', () => {
  const { rows } = buildPaymentHistory(pagamentos, '2026-09-06');
  const jcp = rows.find((r) => r.exDate === '2021-05-03');
  assert.equal(jcp.isJcp, true);
  assert.equal(jcp.label, 'JCP');
  assert.equal(paymentTypeLabel('Provento'), 'Rendimento');
  assert.equal(paymentTypeLabel('Dividendo'), 'Dividendo');
});

test('lista vazia devolve zero linhas sem quebrar', () => {
  assert.deepEqual(buildPaymentHistory([], '2026-09-06'), { rows: [], total: 0, firstYear: null });
});
