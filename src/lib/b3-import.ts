import { excelSerialToDate } from '@/lib/xlsx';
import type { AssetType } from '@/types/portfolio';

/**
 * Lê o extrato de MOVIMENTAÇÃO da Área do Investidor da B3 e devolve as
 * posições consolidadas, prontas para cadastrar.
 *
 * Pedido da Beca em áudio, em 2026-08-26: "a própria pessoa puxar a carteira
 * dela, os ativos que ela tem cadastrados no CPF, que está tudo na B3". A
 * integração automática existe (a B3 tem API de Área do Investidor, é o que o
 * Investidor 10 usa) mas é contrato B2B com licença paga — decisão comercial,
 * não de código. A importação do extrato resolve a dor de verdade, que é
 * cadastrar ativo por ativo, sem contrato e sem tocar em credencial.
 *
 * **A SENHA DA B3 NUNCA PASSA POR AQUI.** A aluna baixa o arquivo logada no
 * site da B3 e sobe o arquivo. Qualquer desenho que peça CPF e senha da B3
 * dentro da Central CBI está errado, e não é o que a API oficial pede também.
 *
 * POR QUE O EXTRATO DE MOVIMENTAÇÃO, E NÃO O DE POSIÇÃO: o relatório de
 * posição traz quantidade e preço de fechamento, mas NÃO traz preço médio — a
 * B3 não o conhece, ela conhece as operações. A movimentação traz cada compra
 * com preço e data, então dá para calcular o preço médio E preencher a data de
 * compra, que é justamente o campo que ninguém preenche à mão e de que o
 * cálculo de proventos depende (sem ele o app cai no `created_at` e
 * subestima).
 */

/** Cabeçalhos do arquivo da B3, na grafia que ela exporta. */
const COLUMN_SIDE = 'entrada/saída';
const COLUMN_DATE = 'data';
const COLUMN_KIND = 'movimentação';
const COLUMN_PRODUCT = 'produto';
const COLUMN_QUANTITY = 'quantidade';
const COLUMN_UNIT_PRICE = 'preço unitário';

/**
 * O que conta como compra.
 *
 * "Transferência - Liquidação" é como a B3 nomeia a liquidação de uma ordem
 * executada — é a compra e a venda, e quem separa as duas é a coluna
 * `Entrada/Saída`. Os outros tipos que ENTRAM em quantidade sem ser compra
 * (desdobro, bonificação) são tratados à parte, porque mexem na quantidade sem
 * mexer no custo.
 */
const BUY_KINDS = ['transferência - liquidação', 'compra', 'transferencia - liquidacao'];

/**
 * Eventos que mudam a QUANTIDADE sem mudar o custo total.
 *
 * Desdobramento e bonificação criam ações do nada: a quantidade sobe e o preço
 * médio cai na mesma proporção. Este módulo NÃO tenta reconstruir isso — ele
 * sinaliza, porque errar em silêncio um preço médio é pior do que dizer que
 * não dá para calcular.
 */
const CORPORATE_EVENT_KINDS = [
  'desdobro',
  'desdobramento',
  'bonificação em ativos',
  'grupamento',
  'fração em ativos',
  'leilão de fração',
  'atualização',
  'cisão',
  'incorporação',
];

export interface B3Movement {
  /** 'credito' entra na carteira, 'debito' sai. */
  side: 'credito' | 'debito';
  date: string | null;
  kind: string;
  ticker: string;
  name: string;
  quantity: number;
  unitPrice: number | null;
}

export interface B3Position {
  ticker: string;
  name: string;
  assetType: AssetType;
  quantity: number;
  /** Custo médio das compras, já descontando o que foi vendido. */
  avgPrice: number | null;
  /** Data da primeira compra — vira `purchase_date`. */
  firstPurchase: string | null;
  /**
   * Evento societário encontrado neste ticker. Quando true, o preço médio
   * calculado aqui pode estar errado e a tela precisa avisar.
   */
  hasCorporateEvent: boolean;
}

export interface B3ImportResult {
  positions: B3Position[];
  /** Linhas que não eram compra nem venda (provento, evento, transferência). */
  ignored: number;
  /** Tickers descartados por não parecerem código da B3. */
  unknownTickers: string[];
  /** Total de linhas de dado lidas. */
  rows: number;
}

function normalize(value: string): string {
  return value.trim().toLowerCase();
}

/**
 * Localiza as colunas pelo NOME, nunca pela posição.
 *
 * O arquivo da B3 já mudou de layout antes, e uma coluna nova no meio faria
 * uma leitura posicional gravar preço no lugar de quantidade sem erro nenhum —
 * exatamente o que a validação de cabeçalho do CSV do Tesouro existe para
 * impedir (2026-08-24).
 */
function mapHeader(header: string[]): Map<string, number> {
  const map = new Map<string, number>();
  header.forEach((cell, index) => {
    const key = normalize(cell);
    if (key) map.set(key, index);
  });
  return map;
}

/**
 * Aceita "1.234,56" (pt-BR) e "1234.56" (o que o Excel grava cru).
 *
 * A REGRA É A VÍRGULA, e isso importa: sem ela, "1.500" é ambíguo — mil e
 * quinhentos para quem lê em português, um e meio para quem lê o formato do
 * Excel. Adivinhar pelo número de dígitos resolveria a quantidade e
 * corromperia o preço, porque "9.430" viraria nove mil e quatrocentos em vez
 * de R$ 9,43.
 *
 * Então: havendo vírgula, o ponto é separador de milhar; não havendo, o ponto
 * é decimal. É o que o Excel grava de fato quando a célula é numérica, que é o
 * caso do arquivo da B3.
 */
function parseNumber(raw: unknown): number | null {
  // Defensivo de propósito: a assinatura promete texto, mas o leitor pode
  // devolver número se um dia passar a converter, e uma exceção aqui derruba a
  // importação inteira por causa de uma célula.
  const text = String(raw ?? '').trim();
  if (!text || text === '-') return null;

  const cleaned = text.includes(',')
    ? text.replace(/\./g, '').replace(',', '.')
    : text;
  const value = Number(cleaned.replace(/[^\d.-]/g, ''));
  return Number.isFinite(value) ? value : null;
}

/** A data vem como número de série do Excel ou como texto DD/MM/AAAA. */
function parseDate(raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;

  const brazilian = text.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (brazilian) return `${brazilian[3]}-${brazilian[2]}-${brazilian[1]}`;

  const serial = Number(text);
  return Number.isFinite(serial) ? excelSerialToDate(serial) : null;
}

/**
 * O ticker sai da coluna `Produto`, que vem como "PETR4 - PETROLEO
 * BRASILEIRO S.A. PETROBRAS".
 *
 * O padrão é o mesmo já usado no casamento de notícias, e pela mesma razão:
 * `[A-Z]{4}\d{1,2}` PERDE A B3SA3, porque a própria bolsa tem dígito no meio
 * do código.
 */
const TICKER_PATTERN = /^([A-Z][A-Z0-9]{3}\d{1,2})\b/;

function parseProduct(raw: string): { ticker: string; name: string } | null {
  const text = raw.trim();
  const match = TICKER_PATTERN.exec(text.toUpperCase());
  if (!match) return null;

  const ticker = match[1]!;
  const name = text.slice(match[0].length).replace(/^\s*-\s*/, '').trim();
  return { ticker, name: name || ticker };
}

/**
 * Fundo listado termina em 11, ação não.
 *
 * É a mesma heurística que o cadastro manual usa. Ela erra em unit (SAPR11 é
 * unit de ação, não fundo), e o catálogo é quem corrige: quem importa cruza
 * com `companies` antes de gravar.
 */
function guessAssetType(ticker: string): AssetType {
  return /11$/.test(ticker) ? 'fii' : 'stock';
}

/** Lê as linhas cruas do Excel e devolve só as movimentações reconhecidas. */
export function parseMovements(rows: string[][]): {
  movements: B3Movement[];
  ignoredRows: number;
  unknownTickers: string[];
} {
  if (rows.length === 0) {
    throw new Error('A planilha está vazia.');
  }

  // O cabeçalho nem sempre é a primeira linha: a B3 às vezes abre o arquivo
  // com uma linha de título. Procurar a linha que tem 'Produto' e
  // 'Quantidade' é mais robusto que assumir a posição.
  const headerIndex = rows.findIndex((row) => {
    const cells = row.map(normalize);
    return cells.includes(COLUMN_PRODUCT) && cells.includes(COLUMN_QUANTITY);
  });

  if (headerIndex === -1) {
    throw new Error(
      'Não encontrei as colunas da B3 neste arquivo. Baixe o extrato de movimentação em Extratos → Movimentação, no site da B3, e envie o arquivo Excel sem editar.'
    );
  }

  const columns = mapHeader(rows[headerIndex]!);
  const at = (row: string[], key: string): string => {
    const index = columns.get(key);
    return index === undefined ? '' : String(row[index] ?? '');
  };

  const movements: B3Movement[] = [];
  const unknown = new Set<string>();
  let ignoredRows = 0;

  for (const row of rows.slice(headerIndex + 1)) {
    if (row.every((cell) => !cell.trim())) continue;

    const product = parseProduct(at(row, COLUMN_PRODUCT));
    if (!product) {
      const raw = at(row, COLUMN_PRODUCT).trim();
      if (raw) unknown.add(raw.slice(0, 40));
      ignoredRows += 1;
      continue;
    }

    const quantity = parseNumber(at(row, COLUMN_QUANTITY));
    if (quantity === null || quantity === 0) {
      ignoredRows += 1;
      continue;
    }

    movements.push({
      side: normalize(at(row, COLUMN_SIDE)).startsWith('deb') ? 'debito' : 'credito',
      date: parseDate(at(row, COLUMN_DATE)),
      kind: normalize(at(row, COLUMN_KIND)),
      ticker: product.ticker,
      name: product.name,
      quantity: Math.abs(quantity),
      unitPrice: parseNumber(at(row, COLUMN_UNIT_PRICE)),
    });
  }

  return { movements, ignoredRows, unknownTickers: [...unknown] };
}

/**
 * As movimentações viradas posições.
 *
 * O preço médio sai só das COMPRAS: venda reduz a quantidade e não mexe no
 * custo unitário, que é a convenção do preço médio brasileiro e a mesma que o
 * app usa no cadastro manual. Provento não entra em quantidade nenhuma — ele
 * já é calculado por `lib/dividend-income.ts` a partir da posição e da data.
 */
export function consolidate(movements: readonly B3Movement[]): B3Position[] {
  interface Accumulator {
    name: string;
    quantity: number;
    boughtQuantity: number;
    boughtCost: number;
    firstPurchase: string | null;
    hasCorporateEvent: boolean;
  }

  const byTicker = new Map<string, Accumulator>();

  for (const movement of movements) {
    const current = byTicker.get(movement.ticker) ?? {
      name: movement.name,
      quantity: 0,
      boughtQuantity: 0,
      boughtCost: 0,
      firstPurchase: null,
      hasCorporateEvent: false,
    };

    const isBuy = BUY_KINDS.some((kind) => movement.kind.includes(kind));
    const isCorporate = CORPORATE_EVENT_KINDS.some((kind) =>
      movement.kind.includes(kind)
    );

    if (isCorporate) {
      current.hasCorporateEvent = true;
      // A quantidade do evento entra: desdobro e bonificação criam ações que a
      // pessoa REALMENTE tem. O que não dá para reconstruir é o custo, e é
      // disso que a flag avisa.
      current.quantity += movement.side === 'debito' ? -movement.quantity : movement.quantity;
    } else if (isBuy && movement.side === 'credito') {
      current.quantity += movement.quantity;
      current.boughtQuantity += movement.quantity;
      current.boughtCost += movement.quantity * (movement.unitPrice ?? 0);
      if (
        movement.date &&
        (current.firstPurchase === null || movement.date < current.firstPurchase)
      ) {
        current.firstPurchase = movement.date;
      }
    } else if (isBuy && movement.side === 'debito') {
      current.quantity -= movement.quantity;
    }

    if (current.name === current.name.toUpperCase() && movement.name) {
      current.name = movement.name;
    }
    byTicker.set(movement.ticker, current);
  }

  const positions: B3Position[] = [];

  for (const [ticker, acc] of byTicker) {
    // Posição zerada não vira cadastro: a pessoa vendeu tudo, e trazer uma
    // linha de quantidade zero para a carteira seria ruído que ela teria de
    // apagar à mão.
    if (acc.quantity <= 0) continue;

    positions.push({
      ticker,
      name: acc.name,
      assetType: guessAssetType(ticker),
      quantity: acc.quantity,
      avgPrice:
        acc.boughtQuantity > 0 && acc.boughtCost > 0
          ? acc.boughtCost / acc.boughtQuantity
          : null,
      firstPurchase: acc.firstPurchase,
      hasCorporateEvent: acc.hasCorporateEvent,
    });
  }

  return positions.sort((a, b) => a.ticker.localeCompare(b.ticker));
}

/** O caminho inteiro: linhas do Excel → posições prontas para revisar. */
export function importB3Statement(rows: string[][]): B3ImportResult {
  const { movements, ignoredRows, unknownTickers } = parseMovements(rows);
  return {
    positions: consolidate(movements),
    ignored: ignoredRows,
    unknownTickers,
    rows: movements.length,
  };
}

/**
 * Separa o que apareceu no extrato e NÃO virou posição, por família.
 *
 * Pedido da Beca em áudio, em 2026-09-11: um aluno da comunidade importou o
 * extrato e concluiu que a ferramenta tinha falhado, porque a renda fixa dele
 * não apareceu. Ela não falhou — CDB, LCI e Tesouro Direto têm tabela própria
 * aqui, com taxa, indexador e vencimento, e nada disso está no extrato de
 * movimentação. O defeito era a tela dizer só "N linhas foram ignoradas", que
 * não distingue "não trouxe porque não era compra" de "não trouxe porque tem
 * outro caminho".
 *
 * `parseMovements` já guardava esses nomes em `unknownTickers` desde o
 * início; faltava alguém contar para a aluna o que eram.
 */
export interface UnknownProducts {
  treasury: string[];
  fixedIncome: string[];
  other: string[];
}

const FIXED_INCOME_HINTS = [
  'cdb',
  'lci',
  'lca',
  'cri',
  'cra',
  'debenture',
  'debênture',
  'letra financeira',
  'lf ',
  'rdb',
];

export function classifyUnknownProducts(names: readonly string[]): UnknownProducts {
  const treasury: string[] = [];
  const fixedIncome: string[] = [];
  const other: string[] = [];

  for (const name of names) {
    const text = normalize(name);
    if (text.startsWith('tesouro')) treasury.push(name);
    else if (FIXED_INCOME_HINTS.some((hint) => text.includes(hint))) fixedIncome.push(name);
    else other.push(name);
  }

  return { treasury, fixedIncome, other };
}
