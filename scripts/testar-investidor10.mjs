#!/usr/bin/env node
/**
 * Testes da importação da carteira pública do Investidor 10 — módulo puro,
 * sem rede e sem banco.
 *
 * As fixtures são RECORTES DA RESPOSTA REAL, medida em 2026-09-10 na carteira
 * de exemplo que o Pedro mandou (17 ativos, cobrindo ação, FII, cripto,
 * Tesouro e quatro ativos em dólar). Inventar o payload provaria só que o
 * código concorda consigo mesmo — e o formato é de terceiro, não documentado,
 * que é exatamente o que pode mudar.
 *
 * Uso: node scripts/testar-investidor10.mjs
 */

import './alias.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { parseWalletLink, mapWalletAssets, SKIP_REASON_LABEL } = await import(
  '../src/lib/investidor10.ts'
);

/** As 30 moedas de `lib/coingecko.ts` não são importadas aqui: o módulo é
 *  `server-only`. O conjunto é injetado, como em produção. */
const CRYPTO = new Set(['BTC', 'ETH', 'SOL']);

const wallet = (...rows) => ({ total: rows.length, data: rows, weighted: 0, draw: 0 });

/* ---------------------------------------------------------------- fixtures */

const CMIG4 = {
  ticker: 'CMIG4',
  ticker_name: 'CMIG4',
  ticker_type: 'Ticker',
  currency: 'BRL',
  quantity: 400,
  avg_price: 10.87,
  user_avg_price: null,
  url: 'https://investidor10.com.br/acoes/cmig4/',
};

const BTLG11 = {
  ticker: 'BTLG11',
  ticker_name: 'BTLG11',
  ticker_type: 'Fii',
  currency: 'BRL',
  quantity: 4,
  avg_price: 99.6325,
  user_avg_price: null,
  url: 'https://investidor10.com.br/fiis/btlg11/',
};

const BTC = {
  ticker: 'BTC',
  ticker_name: 'BTC',
  ticker_type: 'Crypto',
  currency: 'BRL',
  quantity: '0.00015000',
  avg_price: 348386.67000000004,
  user_avg_price: null,
  url: 'https://investidor10.com.br/criptomoedas/bitcoin/',
};

const SCHD = {
  ticker: 'SCHD',
  ticker_name: 'SCHD',
  ticker_type: 'EtfInternational',
  currency: 'USD',
  quantity: '7.61000000',
  avg_price: 31.781918528252298,
  user_avg_price: null,
  url: 'https://investidor10.com.br/etfs-global/schd/',
};

/** O REIT vem com a moeda escrita de OUTRO jeito, na mesma resposta. */
const REALTY = {
  ticker: 'O',
  ticker_name: 'O',
  ticker_type: 'Reit',
  currency: 'US$',
  quantity: '1.76918302',
  avg_price: 61.836307314321836,
  user_avg_price: null,
  url: 'https://investidor10.com.br/reits/o/',
};

const SELIC_2031 = {
  ticker: 'Tesouro Selic 2031',
  ticker_name: 'Tesouro Selic 2031',
  ticker_type: 'Treasure',
  currency: 'BRL',
  quantity: '0.03000000',
  avg_price: null,
  user_avg_price: null,
  url: 'https://investidor10.com.br/tesouro-direto/tesouro-selic-2031/',
};

/* ------------------------------------------------------------------- link */

test('aceita o link público, com e sem barra final', () => {
  const esperado = { walletId: '2656729', hash: null };
  assert.deepEqual(
    parseWalletLink('https://investidor10.com.br/wallet/public/2656729'),
    esperado
  );
  assert.deepEqual(
    parseWalletLink('  https://www.investidor10.com.br/wallet/public/2656729/  '),
    esperado
  );
  assert.deepEqual(parseWalletLink('investidor10.com.br/wallet/public/2656729'), esperado);
});

test('aceita só o número, que é o que ela às vezes copia', () => {
  assert.deepEqual(parseWalletLink('2656729'), { walletId: '2656729', hash: null });
});

test('carteira compartilhada leva o hash junto', () => {
  assert.deepEqual(
    parseWalletLink('https://investidor10.com.br/wallet/public/2656729?hash=abc-123_XY'),
    { walletId: '2656729', hash: 'abc-123_XY' }
  );
});

test('host de fora é recusado — o campo não vira buscador de URL', () => {
  assert.equal(parseWalletLink('https://exemplo.com/wallet/public/2656729'), null);
  assert.equal(parseWalletLink('https://investidor10.com.br.exemplo.com/wallet/public/1'), null);
  assert.equal(parseWalletLink('http://127.0.0.1:3000/wallet/public/1'), null);
  assert.equal(parseWalletLink('não é link'), null);
  assert.equal(parseWalletLink(''), null);
});

test('link de outra página do Investidor 10 não passa por carteira', () => {
  assert.equal(parseWalletLink('https://investidor10.com.br/acoes/petr4/'), null);
});

/* --------------------------------------------------------------- mapeamento */

test('ação e FII entram com quantidade e preço médio', () => {
  const { positions, skipped } = mapWalletAssets(wallet(CMIG4, BTLG11), CRYPTO);
  assert.deepEqual(skipped, []);
  assert.deepEqual(positions, [
    { ticker: 'CMIG4', name: 'CMIG4', assetType: 'stock', quantity: 400, avgPrice: 10.87, priceCurrency: 'BRL' },
    { ticker: 'BTLG11', name: 'BTLG11', assetType: 'fii', quantity: 4, avgPrice: 99.6325, priceCurrency: 'BRL' },
  ]);
});

test('número em string usa PONTO decimal, nunca a regra de milhar da B3', () => {
  const { positions } = mapWalletAssets(wallet(SCHD, BTC), CRYPTO);
  const btc = positions.find((position) => position.ticker === 'BTC');
  assert.equal(btc.quantity, 0.00015);

  // "7.61000000" no extrato da B3 seria ambíguo; aqui é sempre 7,61 cotas.
  const { positions: convertido } = mapWalletAssets(
    wallet({ ...SCHD, currency: 'BRL', ticker_type: 'Etf', ticker: 'BOVA11' }),
    CRYPTO
  );
  assert.equal(convertido[0].quantity, 7.61);
  assert.equal(convertido[0].assetType, 'etf');
});

test('ativo em dólar ENTRA, nas duas grafias de moeda, com o custo em dólar', () => {
  const { positions, skipped } = mapWalletAssets(wallet(SCHD, REALTY, CMIG4), CRYPTO);
  assert.deepEqual(skipped, []);
  assert.deepEqual(
    positions.map((p) => [p.ticker, p.assetType, p.priceCurrency]),
    [
      ['SCHD', 'foreign', 'USD'],
      ['O', 'foreign', 'USD'],
      ['CMIG4', 'stock', 'BRL'],
    ]
  );
  // O módulo puro NÃO converte: câmbio é rede, e quem converte é `readWallet`.
  assert.equal(positions[0].avgPrice, 31.781918528252298);
});

test('moeda que não bate com a classe derruba a linha', () => {
  // Papel da B3 chegando em dólar gravaria o custo multiplicado por cinco.
  const { positions, skipped } = mapWalletAssets(
    wallet({ ...CMIG4, currency: 'USD' }, { ...SCHD, currency: 'BRL' }),
    CRYPTO
  );
  assert.deepEqual(positions, []);
  assert.deepEqual(skipped, [
    { label: 'CMIG4', reason: 'other_currency' },
    { label: 'SCHD', reason: 'other_currency' },
  ]);
});

test('moeda desconhecida sai nomeada, não vira real', () => {
  const { positions, skipped } = mapWalletAssets(
    wallet({ ...CMIG4, currency: 'EUR' }),
    CRYPTO
  );
  assert.deepEqual(positions, []);
  assert.deepEqual(skipped, [{ label: 'CMIG4', reason: 'other_currency' }]);
});

test('código americano de uma ou duas letras é aceito — foi o caso do vídeo', () => {
  const { positions } = mapWalletAssets(
    wallet(
      { ...SCHD, ticker: 'VT', ticker_name: 'VT' },
      { ...SCHD, ticker: 'O', ticker_name: 'O' }
    ),
    CRYPTO
  );
  assert.deepEqual(positions.map((p) => p.ticker), ['VT', 'O']);
});

test('Tesouro fica de fora pelo motivo dele, e NOMEADO', () => {
  const { positions, skipped } = mapWalletAssets(wallet(SELIC_2031), CRYPTO);
  assert.deepEqual(positions, []);
  assert.deepEqual(skipped, [{ label: 'Tesouro Selic 2031', reason: 'treasury' }]);
});

test('BDR e renda fixa caem no balde certo', () => {
  const { positions, skipped } = mapWalletAssets(
    wallet(
      { ...CMIG4, ticker: 'AAPL34', ticker_name: 'AAPL34', ticker_type: 'StockBdr', url: 'https://investidor10.com.br/bdrs/aapl34/' },
      { ...SELIC_2031, ticker: 'CDB Banco X', ticker_name: 'CDB Banco X', ticker_type: 'FixedIncome', url: 'https://investidor10.com.br/renda-fixa/cdb/' }
    ),
    CRYPTO
  );
  assert.deepEqual(positions.map((position) => position.assetType), ['bdr']);
  assert.deepEqual(skipped, [{ label: 'CDB Banco X', reason: 'fixed_income' }]);
});

test('cripto fora da nossa lista de cotação não entra em silêncio', () => {
  const { positions, skipped } = mapWalletAssets(
    wallet({ ...BTC, ticker: 'PEPE', ticker_name: 'PEPE' }),
    CRYPTO
  );
  assert.deepEqual(positions, []);
  assert.deepEqual(skipped, [{ label: 'PEPE', reason: 'crypto_unknown' }]);
});

test('sem preço médio não grava — inventar o custo dela seria pior', () => {
  const { positions, skipped } = mapWalletAssets(
    wallet({ ...CMIG4, avg_price: null, user_avg_price: null }),
    CRYPTO
  );
  assert.deepEqual(positions, []);
  assert.deepEqual(skipped, [{ label: 'CMIG4', reason: 'missing_avg_price' }]);
});

test('o preço médio digitado por ela vence o calculado', () => {
  const { positions } = mapWalletAssets(
    wallet({ ...CMIG4, user_avg_price: '9.50' }),
    CRYPTO
  );
  assert.equal(positions[0].avgPrice, 9.5);
});

test('posição zerada some sem nota — não é ativo que ela tem', () => {
  const { positions, skipped } = mapWalletAssets(
    wallet({ ...CMIG4, quantity: 0 }, { ...BTLG11, quantity: '0.00000000' }),
    CRYPTO
  );
  assert.deepEqual(positions, []);
  assert.deepEqual(skipped, []);
});

test('sem ticker_type, a classe sai da URL do ativo', () => {
  const semTipo = { ...BTLG11 };
  delete semTipo.ticker_type;
  const { positions } = mapWalletAssets(wallet(semTipo), CRYPTO);
  assert.equal(positions[0].assetType, 'fii');
});

test('ticker que não é código da B3 não vira posição', () => {
  const { positions, skipped } = mapWalletAssets(
    wallet({ ...CMIG4, ticker: 'AÇÃO QUALQUER', ticker_name: 'Ação Qualquer' }),
    CRYPTO
  );
  assert.deepEqual(positions, []);
  assert.deepEqual(skipped, [{ label: 'Ação Qualquer', reason: 'unsupported' }]);
});

test('ticker repetido vira um lote só, com preço médio ponderado', () => {
  const { positions } = mapWalletAssets(
    wallet(CMIG4, { ...CMIG4, quantity: 100, avg_price: 14.87 }),
    CRYPTO
  );
  assert.equal(positions.length, 1);
  assert.equal(positions[0].quantity, 500);
  assert.equal(positions[0].avgPrice, (400 * 10.87 + 100 * 14.87) / 500);
});

test('resposta sem a lista de ativos falha com instrução, não com erro técnico', () => {
  assert.throws(
    () => mapWalletAssets({ mensagem: 'mudou tudo' }, CRYPTO),
    /formato que não reconheço/
  );
  assert.throws(() => mapWalletAssets(null, CRYPTO), /formato que não reconheço/);
});

test('todo motivo de exclusão tem texto para a tela', () => {
  const usados = new Set();
  const { skipped } = mapWalletAssets(
    wallet(
      { ...CMIG4, currency: 'EUR' },
      SELIC_2031,
      { ...SELIC_2031, ticker: 'CDB', ticker_name: 'CDB', ticker_type: 'FixedIncome' },
      { ...CMIG4, ticker_type: 'Fund', ticker_name: 'Fundo Multimercado' },
      { ...BTC, ticker: 'PEPE', ticker_name: 'PEPE' },
      { ...CMIG4, avg_price: null },
      { ...CMIG4, ticker_type: 'Other', ticker_name: 'Outro' }
    ),
    CRYPTO
  );
  for (const item of skipped) usados.add(item.reason);

  assert.deepEqual(
    [...usados].sort(),
    ['crypto_unknown', 'fixed_income', 'fund', 'missing_avg_price', 'other_currency', 'treasury', 'unsupported']
  );
  for (const reason of usados) {
    assert.equal(typeof SKIP_REASON_LABEL[reason], 'string');
    assert.ok(SKIP_REASON_LABEL[reason].length > 0);
  }
});

test('caminho inteiro: a carteira de exemplo vira 15 posições', () => {
  // Recorte fiel da resposta real: 6 ações, 4 FIIs, 1 cripto e os 4 ativos em
  // dólar entram; só os 2 títulos do Tesouro ficam de fora.
  const acoes = ['CMIG4', 'ABCB4', 'RANI3', 'ITSA4', 'BBSE3', 'POMO3'].map((ticker) => ({
    ...CMIG4,
    ticker,
    ticker_name: ticker,
  }));
  const fundos = ['BTLG11', 'XPML11', 'KNCR11', 'KNRI11'].map((ticker) => ({
    ...BTLG11,
    ticker,
    ticker_name: ticker,
  }));
  const exterior = [
    SCHD,
    REALTY,
    { ...SCHD, ticker: 'KO', ticker_name: 'KO', ticker_type: 'Stock' },
    { ...SCHD, ticker: 'SPY', ticker_name: 'SPY' },
  ];
  const tesouro = [SELIC_2031, { ...SELIC_2031, ticker: 'Tesouro IPCA+ 2032', ticker_name: 'Tesouro IPCA+ 2032' }];

  const { positions, skipped } = mapWalletAssets(
    wallet(...acoes, ...fundos, BTC, ...exterior, ...tesouro),
    CRYPTO
  );

  assert.equal(positions.length, 15);
  assert.equal(positions.filter((p) => p.assetType === 'foreign').length, 4);
  assert.equal(skipped.length, 2);
  assert.equal(skipped.filter((item) => item.reason === 'treasury').length, 2);
});
