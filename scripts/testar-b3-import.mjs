#!/usr/bin/env node
/**
 * Testes da importação do extrato da B3 — módulo puro, sem rede e sem banco.
 *
 * O leitor de XLSX é exercitado contra um arquivo DE VERDADE, montado aqui
 * mesmo (ZIP + XML, com deflate real). Testar o parser contra uma matriz de
 * strings provaria só metade: o que quebra na prática é a leitura do ZIP, a
 * tabela de textos compartilhados e a célula vazia que o Excel omite.
 *
 * Uso: node scripts/testar-b3-import.mjs
 */

import './alias.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync, crc32 } from 'node:zlib';

const { readFirstSheet, excelSerialToDate } = await import('../src/lib/xlsx.ts');
const { parseMovements, consolidate, importB3Statement, classifyUnknownProducts } =
  await import('../src/lib/b3-import.ts');

/* ---------------------------------------------------------------- fixtures */

/** Monta um XLSX de verdade: ZIP com sharedStrings e uma planilha. */
function buildXlsx(rows) {
  const shared = [];
  const indexOf = (text) => {
    const found = shared.indexOf(text);
    if (found >= 0) return found;
    shared.push(text);
    return shared.length - 1;
  };

  const letters = (index) => {
    let name = '';
    let n = index + 1;
    while (n > 0) {
      const rest = (n - 1) % 26;
      name = String.fromCharCode(65 + rest) + name;
      n = Math.floor((n - 1) / 26);
    }
    return name;
  };

  const xmlRows = rows
    .map((row, rowIndex) => {
      const cells = row
        .map((value, colIndex) => {
          if (value === null || value === undefined || value === '') return '';
          const ref = `${letters(colIndex)}${rowIndex + 1}`;
          if (typeof value === 'number') {
            return `<c r="${ref}"><v>${value}</v></c>`;
          }
          return `<c r="${ref}" t="s"><v>${indexOf(String(value))}</v></c>`;
        })
        .join('');
      return `<row r="${rowIndex + 1}">${cells}</row>`;
    })
    .join('');

  const sheetXml = `<?xml version="1.0"?><worksheet><sheetData>${xmlRows}</sheetData></worksheet>`;
  const sharedXml = `<?xml version="1.0"?><sst count="${shared.length}">${shared
    .map((s) => `<si><t>${s.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</t></si>`)
    .join('')}</sst>`;

  return zip([
    { name: 'xl/worksheets/sheet1.xml', content: sheetXml },
    { name: 'xl/sharedStrings.xml', content: sharedXml },
  ]);
}

/** ZIP mínimo com deflate — o mesmo formato que o Excel grava. */
function zip(files) {
  const chunks = [];
  const central = [];
  let offset = 0;

  for (const file of files) {
    const nameBytes = Buffer.from(file.name, 'utf8');
    const raw = Buffer.from(file.content, 'utf8');
    const deflated = deflateRawSync(raw);
    const crc = crc32(raw);

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(deflated.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    chunks.push(local, nameBytes, deflated);

    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4);
    entry.writeUInt16LE(20, 6);
    entry.writeUInt16LE(8, 10);
    entry.writeUInt32LE(crc, 16);
    entry.writeUInt32LE(deflated.length, 20);
    entry.writeUInt32LE(raw.length, 24);
    entry.writeUInt16LE(nameBytes.length, 28);
    entry.writeUInt32LE(offset, 42);
    central.push(entry, nameBytes);

    offset += local.length + nameBytes.length + deflated.length;
  }

  const centralBuf = Buffer.concat(central);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);

  const all = Buffer.concat([...chunks, centralBuf, eocd]);
  return all.buffer.slice(all.byteOffset, all.byteOffset + all.byteLength);
}

const CABECALHO = [
  'Entrada/Saída',
  'Data',
  'Movimentação',
  'Produto',
  'Instituição',
  'Quantidade',
  'Preço unitário',
  'Valor da Operação',
];

const linha = (side, data, tipo, produto, qtd, preco) => [
  side,
  data,
  tipo,
  produto,
  'CORRETORA X',
  qtd,
  preco,
  qtd && preco ? qtd * preco : '',
];

/* ------------------------------------------------------------------ leitor */

test('lê um XLSX de verdade, com ZIP, deflate e textos compartilhados', async () => {
  const buffer = buildXlsx([
    CABECALHO,
    linha('Credito', '02/01/2026', 'Transferência - Liquidação', 'PETR4 - PETROLEO BRASILEIRO S.A.', 100, 38.44),
  ]);

  const rows = await readFirstSheet(buffer);
  assert.equal(rows.length, 2);
  assert.equal(rows[0][0], 'Entrada/Saída');
  assert.equal(rows[1][3], 'PETR4 - PETROLEO BRASILEIRO S.A.');
  assert.equal(rows[1][5], '100');
});

test('célula vazia no meio não desloca as colunas seguintes', async () => {
  // O Excel OMITE a célula em branco do XML. Sem respeitar o `r="D2"`, tudo
  // depois do buraco andaria uma casa para a esquerda.
  const buffer = buildXlsx([
    CABECALHO,
    ['Credito', '02/01/2026', '', 'PETR4 - PETROLEO', 'CORRETORA', 100, 38.44, ''],
  ]);

  const rows = await readFirstSheet(buffer);
  assert.equal(rows[1][2], '', 'a coluna vazia continua vazia');
  assert.equal(rows[1][3], 'PETR4 - PETROLEO', 'o produto continua na coluna do produto');
  assert.equal(rows[1][5], '100');
});

test('número de série do Excel vira data, com a época de 1899-12-30', () => {
  // 45659 é 02/01/2025 — o deslocamento de dois dias vem do bug do ano
  // bissexto de 1900 que o Excel herdou do Lotus.
  assert.equal(excelSerialToDate(45659), '2025-01-02');
  assert.equal(excelSerialToDate(0), null);
  assert.equal(excelSerialToDate(NaN), null);
});

/* ------------------------------------------------------------------ parser */

test('acha o cabeçalho mesmo com linha de título antes', () => {
  const { movements } = parseMovements([
    ['Extrato de Movimentação', '', '', '', '', '', '', ''],
    ['', '', '', '', '', '', '', ''],
    CABECALHO,
    linha('Credito', '02/01/2026', 'Transferência - Liquidação', 'PETR4 - PETROLEO', 100, 38.44),
  ]);
  assert.equal(movements.length, 1);
  assert.equal(movements[0].ticker, 'PETR4');
});

test('arquivo sem as colunas da B3 falha com instrução, não com erro técnico', () => {
  assert.throws(
    () => parseMovements([['alguma', 'outra', 'coisa'], ['1', '2', '3']]),
    /extrato de movimentação/i
  );
});

test('B3SA3 é reconhecida — o padrão de 4 letras a perderia', () => {
  const { movements } = parseMovements([
    CABECALHO,
    linha('Credito', '02/01/2026', 'Transferência - Liquidação', 'B3SA3 - B3 S.A. - BRASIL BOLSA BALCAO', 50, 12.1),
  ]);
  assert.equal(movements[0].ticker, 'B3SA3');
  assert.match(movements[0].name, /BRASIL BOLSA/);
});

test('aceita número em pt-BR e no formato cru do Excel', () => {
  const { movements } = parseMovements([
    CABECALHO,
    linha('Credito', '02/01/2026', 'Transferência - Liquidação', 'PETR4 - X', '1.500,00', '38,44'),
    linha('Credito', '02/01/2026', 'Transferência - Liquidação', 'VALE3 - X', '1500', '38.44'),
  ]);
  assert.equal(movements[0].quantity, 1500, 'pt-BR: ponto é milhar quando há vírgula');
  assert.equal(movements[0].unitPrice, 38.44);
  assert.equal(movements[1].quantity, 1500, 'cru do Excel: sem vírgula');
  assert.equal(movements[1].unitPrice, 38.44, 'sem vírgula, o ponto é decimal');
});

test('sem vírgula, o ponto NUNCA é lido como milhar', () => {
  // "9.430" é R$ 9,43 no formato do Excel. Uma heurística de "3 dígitos depois
  // do ponto = milhar" leria nove mil e quatrocentos e corromperia o preço
  // médio da posição inteira.
  const { movements } = parseMovements([
    CABECALHO,
    linha('Credito', '02/01/2026', 'Transferência - Liquidação', 'MXRF11 - X', '200', '9.430'),
  ]);
  assert.equal(movements[0].unitPrice, 9.43);
});

/* ------------------------------------------------------------- consolidação */

test('preço médio pondera as compras, e a venda não mexe nele', () => {
  const posicoes = consolidate([
    { side: 'credito', date: '2026-01-02', kind: 'transferência - liquidação', ticker: 'PETR4', name: 'PETROBRAS', quantity: 100, unitPrice: 30 },
    { side: 'credito', date: '2026-02-10', kind: 'transferência - liquidação', ticker: 'PETR4', name: 'PETROBRAS', quantity: 100, unitPrice: 40 },
    { side: 'debito', date: '2026-03-05', kind: 'transferência - liquidação', ticker: 'PETR4', name: 'PETROBRAS', quantity: 50, unitPrice: 45 },
  ]);

  assert.equal(posicoes.length, 1);
  assert.equal(posicoes[0].quantity, 150, 'vendeu 50 das 200');
  assert.equal(posicoes[0].avgPrice, 35, 'a venda não altera o custo unitário');
});

test('a data da PRIMEIRA compra vira purchase_date', () => {
  const [posicao] = consolidate([
    { side: 'credito', date: '2026-05-10', kind: 'transferência - liquidação', ticker: 'BBAS3', name: 'BB', quantity: 10, unitPrice: 25 },
    { side: 'credito', date: '2026-01-08', kind: 'transferência - liquidação', ticker: 'BBAS3', name: 'BB', quantity: 10, unitPrice: 20 },
  ]);
  assert.equal(posicao.firstPurchase, '2026-01-08');
});

test('posição zerada não vira cadastro', () => {
  const posicoes = consolidate([
    { side: 'credito', date: '2026-01-02', kind: 'transferência - liquidação', ticker: 'VALE3', name: 'VALE', quantity: 100, unitPrice: 60 },
    { side: 'debito', date: '2026-06-02', kind: 'transferência - liquidação', ticker: 'VALE3', name: 'VALE', quantity: 100, unitPrice: 70 },
  ]);
  assert.equal(posicoes.length, 0);
});

test('provento não entra na quantidade', () => {
  const [posicao] = consolidate([
    { side: 'credito', date: '2026-01-02', kind: 'transferência - liquidação', ticker: 'MXRF11', name: 'MAXI', quantity: 200, unitPrice: 9.4 },
    { side: 'credito', date: '2026-02-15', kind: 'rendimento', ticker: 'MXRF11', name: 'MAXI', quantity: 20, unitPrice: 0.1 },
  ]);
  assert.equal(posicao.quantity, 200, 'o rendimento não vira cota');
  assert.equal(posicao.avgPrice, 9.4);
});

test('desdobro entra na quantidade e levanta a flag de custo não confiável', () => {
  const [posicao] = consolidate([
    { side: 'credito', date: '2026-01-02', kind: 'transferência - liquidação', ticker: 'WEGE3', name: 'WEG', quantity: 100, unitPrice: 50 },
    { side: 'credito', date: '2026-03-01', kind: 'desdobro', ticker: 'WEGE3', name: 'WEG', quantity: 100, unitPrice: null },
  ]);
  assert.equal(posicao.quantity, 200, 'as ações do desdobro existem de verdade');
  assert.equal(posicao.hasCorporateEvent, true, 'a tela precisa avisar sobre o preço médio');
});

test('fundo é separado de ação pelo final 11', () => {
  const posicoes = consolidate([
    { side: 'credito', date: '2026-01-02', kind: 'transferência - liquidação', ticker: 'MXRF11', name: 'MAXI', quantity: 100, unitPrice: 9 },
    { side: 'credito', date: '2026-01-02', kind: 'transferência - liquidação', ticker: 'PETR4', name: 'PETRO', quantity: 100, unitPrice: 38 },
  ]);
  assert.equal(posicoes.find((p) => p.ticker === 'MXRF11').assetType, 'fii');
  assert.equal(posicoes.find((p) => p.ticker === 'PETR4').assetType, 'stock');
});

/* ------------------------------------------------------------- ponta a ponta */

test('caminho inteiro: planilha da B3 → posições prontas', () => {
  const resultado = importB3Statement([
    CABECALHO,
    linha('Credito', '02/01/2026', 'Transferência - Liquidação', 'PETR4 - PETROLEO BRASILEIRO S.A.', 100, 30),
    linha('Credito', '10/02/2026', 'Transferência - Liquidação', 'PETR4 - PETROLEO BRASILEIRO S.A.', 100, 40),
    linha('Credito', '15/02/2026', 'Dividendo', 'PETR4 - PETROLEO BRASILEIRO S.A.', 1, 250),
    linha('Credito', '03/03/2026', 'Transferência - Liquidação', 'MXRF11 - MAXI RENDA FII', 200, 9.43),
    ['', '', '', 'Saldo anterior', '', '', '', ''],
  ]);

  assert.equal(resultado.positions.length, 2);
  const petr = resultado.positions.find((p) => p.ticker === 'PETR4');
  assert.equal(petr.quantity, 200);
  assert.equal(petr.avgPrice, 35);
  assert.equal(petr.firstPurchase, '2026-01-02');
  assert.equal(resultado.positions.find((p) => p.ticker === 'MXRF11').assetType, 'fii');
  assert.ok(resultado.ignored >= 1, 'a linha de saldo não vira posição');
});

/* ------------------------------------------- o que o extrato NÃO traz */

test('Tesouro e renda fixa do extrato são separados por família', () => {
  const { treasury, fixedIncome, other } = classifyUnknownProducts([
    'Tesouro Selic 2029',
    'TESOURO IPCA+ 2035',
    'CDB BANCO EXEMPLO',
    'LCI BANCO EXEMPLO',
    'DEBENTURE XPTO',
    'ALGUMA COISA',
  ]);
  assert.deepEqual(treasury, ['Tesouro Selic 2029', 'TESOURO IPCA+ 2035']);
  assert.deepEqual(fixedIncome, ['CDB BANCO EXEMPLO', 'LCI BANCO EXEMPLO', 'DEBENTURE XPTO']);
  assert.deepEqual(other, ['ALGUMA COISA']);
});

test('extrato com Tesouro no meio: a ação entra e o título é nomeado', () => {
  // Foi o relato da Beca em 2026-09-11: o aluno importou, a renda fixa dele não
  // apareceu e ele concluiu que a ferramenta tinha falhado.
  const { positions, unknownTickers } = importB3Statement([
    ['Entrada/Saída', 'Data', 'Movimentação', 'Produto', 'Quantidade', 'Preço unitário'],
    ['Credito', '02/01/2026', 'Transferência - Liquidação', 'PETR4 - PETROLEO BRASILEIRO', '100', '30,00'],
    ['Credito', '03/01/2026', 'Compra', 'Tesouro Selic 2029', '0,5', '15000,00'],
    ['Credito', '04/01/2026', 'Compra', 'CDB BANCO EXEMPLO', '1', '1000,00'],
  ]);

  assert.deepEqual(positions.map((position) => position.ticker), ['PETR4']);
  const { treasury, fixedIncome } = classifyUnknownProducts(unknownTickers);
  assert.deepEqual(treasury, ['Tesouro Selic 2029']);
  assert.deepEqual(fixedIncome, ['CDB BANCO EXEMPLO']);
});
