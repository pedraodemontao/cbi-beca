/**
 * Tesouro Direto: catálogo, marcação a mercado e imposto.
 *
 * 100% função pura — sem rede e sem banco, como `fixed-income.ts`,
 * `ceiling-price.ts` e `market-radar.ts`. Quem baixa o CSV do Tesouro
 * Transparente é `lib/treasury-sync.ts`; aqui só entra texto e sai número.
 *
 * POR QUE NÃO ENTROU EM `fixed_income_positions`. Aquela tabela guarda
 * principal, taxa contratada e indexador, e calcula o saldo pela CURVA — é o
 * modelo certo para CDB e LCI, que não têm preço público. Título público tem:
 * o Tesouro divulga o PU de compra e de venda de cada papel todo dia útil.
 * Guardar um Tesouro como principal + taxa jogaria fora justamente o dado que
 * existe, e a marcação a mercado é a diferença entre "quanto rendeu na regra"
 * e "quanto eu recebo se vender hoje" — que num IPCA+ longo passa de 20%.
 *
 * POR QUE NÃO ENTROU EM `positions`. Lá a cotação vem da brapi ou da
 * CoinGecko e não há onde pôr vencimento, IR regressivo nem taxa de custódia
 * — os três que decidem quanto a pessoa efetivamente recebe.
 */

import { daysBetween, regressiveTaxRate } from '@/lib/fixed-income';

/**
 * Os oito tipos que o Tesouro Transparente publica, medidos no CSV em
 * 2026-08-24 (175.288 linhas, desde 2004).
 *
 * O valor do enum é nosso e estável; o texto do CSV é da fonte e pode mudar
 * de grafia — daí `TREASURY_KIND_BY_CSV` existir como tradução explícita, e
 * tipo desconhecido ser DESCARTADO na ingestão em vez de virar linha com
 * rótulo errado.
 */
export type TreasuryKind =
  | 'selic'
  | 'prefixado'
  | 'prefixado_semestral'
  | 'ipca'
  | 'ipca_semestral'
  | 'igpm_semestral'
  | 'educa'
  | 'renda';

export const TREASURY_KIND_BY_CSV: Record<string, TreasuryKind> = {
  'Tesouro Selic': 'selic',
  'Tesouro Prefixado': 'prefixado',
  'Tesouro Prefixado com Juros Semestrais': 'prefixado_semestral',
  'Tesouro IPCA+': 'ipca',
  'Tesouro IPCA+ com Juros Semestrais': 'ipca_semestral',
  'Tesouro IGPM+ com Juros Semestrais': 'igpm_semestral',
  'Tesouro Educa+': 'educa',
  'Tesouro Renda+ Aposentadoria Extra': 'renda',
};

/** O nome comercial, que é como o título aparece no site do Tesouro e na corretora. */
export const TREASURY_KIND_LABEL: Record<TreasuryKind, string> = {
  selic: 'Tesouro Selic',
  prefixado: 'Tesouro Prefixado',
  prefixado_semestral: 'Tesouro Prefixado com Juros Semestrais',
  ipca: 'Tesouro IPCA+',
  ipca_semestral: 'Tesouro IPCA+ com Juros Semestrais',
  igpm_semestral: 'Tesouro IGPM+ com Juros Semestrais',
  educa: 'Tesouro Educa+',
  renda: 'Tesouro Renda+ Aposentadoria Extra',
};

/** Prefixo do código. Curto porque vira o identificador da posição na tela. */
const KIND_SLUG: Record<TreasuryKind, string> = {
  selic: 'SELIC',
  prefixado: 'PRE',
  prefixado_semestral: 'PREJS',
  ipca: 'IPCA',
  ipca_semestral: 'IPCAJS',
  igpm_semestral: 'IGPMJS',
  educa: 'EDUCA',
  renda: 'RENDA',
};

/**
 * A que o papel está atrelado. Serve para agrupar na tela e para explicar o
 * risco: prefixado e indexado a índice oscilam se vendidos antes do
 * vencimento, o Selic praticamente não.
 *
 * Educa+ e Renda+ são NTN-B por dentro — IPCA mais juro real —, e é por isso
 * que aparecem aqui como `ipca` mesmo tendo nome comercial próprio.
 */
export const TREASURY_INDEX: Record<TreasuryKind, 'selic' | 'prefixado' | 'ipca' | 'igpm'> =
  {
    selic: 'selic',
    prefixado: 'prefixado',
    prefixado_semestral: 'prefixado',
    ipca: 'ipca',
    ipca_semestral: 'ipca',
    igpm_semestral: 'igpm',
    educa: 'ipca',
    renda: 'ipca',
  };

/** Paga cupom no meio do caminho, em vez de tudo no vencimento. */
export function paysCoupons(kind: TreasuryKind): boolean {
  return (
    kind === 'prefixado_semestral' ||
    kind === 'ipca_semestral' ||
    kind === 'igpm_semestral' ||
    kind === 'educa' ||
    kind === 'renda'
  );
}

/**
 * O código do título: `SELIC-2029`, `IPCAJS-2035`.
 *
 * É o ano do vencimento porque é assim que o Tesouro nomeia o produto na
 * plataforma dele, e é o nome que a aluna vê no extrato da corretora. O risco
 * conhecido é colisão: dois vencimentos do mesmo tipo no mesmo ano dariam o
 * mesmo código. Medido em 2026-08-24 sobre o histórico inteiro — isso
 * aconteceu 10 vezes, TODAS em papéis emitidos até 2013 e já vencidos
 * (Prefixado trimestral de 2005 a 2009, entre outros), e nenhuma entre os 58
 * títulos vivos hoje. A ingestão detecta e recusa o lote em vez de deixar uma
 * linha sobrescrever a outra em silêncio — ver `parseTreasuryCsv`.
 */
export function bondCode(kind: TreasuryKind, maturity: string): string {
  return `${KIND_SLUG[kind]}-${maturity.slice(0, 4)}`;
}

export function bondName(kind: TreasuryKind, maturity: string): string {
  return `${TREASURY_KIND_LABEL[kind]} ${maturity.slice(0, 4)}`;
}

/**
 * Como a taxa do título se lê na tela: "Selic + 0,04%", "IPCA + 7,90%",
 * "13,71% a.a.".
 *
 * NÃO é "X% a.a." para todo mundo, e a diferença importa: no Tesouro Selic a
 * taxa publicada é o ÁGIO sobre a taxa básica, não o rendimento. O formulário
 * chegou a oferecer "Tesouro Selic 2027 — 0% a.a.", que lê como título que
 * não rende — quando na verdade ele rende a Selic inteira, hoje em dois
 * dígitos. Ágio zero (ou negativo, que acontece) some do rótulo em vez de
 * aparecer como "+ 0%".
 *
 * `format` é injetado pelo mesmo motivo de `indexLabel` na renda fixa: a tela
 * usa vírgula de `pt-BR` e quem escreve para o modelo manda o número cru.
 */
export function rateLabel(
  kind: TreasuryKind,
  rate: number | null,
  format: (value: number) => string = (value) => String(value)
): string {
  const index = TREASURY_INDEX[kind];

  if (index === 'selic') {
    return rate !== null && rate > 0 ? `Selic + ${format(rate)}%` : 'Selic';
  }
  if (rate === null) return index === 'prefixado' ? 'taxa não divulgada' : '';
  if (index === 'ipca') return `IPCA + ${format(rate)}%`;
  if (index === 'igpm') return `IGP-M + ${format(rate)}%`;
  return `${format(rate)}% a.a.`;
}

/** Um título com o preço do dia, pronto para gravar. */
export interface TreasuryBond {
  code: string;
  name: string;
  kind: TreasuryKind;
  /** ISO `AAAA-MM-DD`. */
  maturesOn: string;
  /** Taxa anual que o Tesouro paga a quem compra hoje, em % ao ano. */
  rateBuy: number | null;
  /** Taxa da recompra. Nula quando o título não está sendo recomprado. */
  rateSell: number | null;
  /** Preço unitário de compra, em reais. */
  unitPriceBuy: number | null;
  /** Preço unitário de recompra — é este que marca a posição a mercado. */
  unitPriceSell: number | null;
  /** Dia a que os preços se referem, ISO. */
  referenceDate: string;
}

export interface TreasuryParseResult {
  bonds: TreasuryBond[];
  /** A data-base mais recente encontrada no arquivo, ISO. */
  referenceDate: string;
  /** Linhas descartadas por tipo desconhecido ou campo inválido. */
  skipped: number;
}

/** `1.234,56` → 1234.56. Campo vazio ou não numérico vira null. */
function parseDecimal(raw: string): number | null {
  const cleaned = raw.trim().replace(/\./g, '').replace(',', '.');
  if (cleaned === '') return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

/** `01/03/2027` → `2027-03-01`. Formato errado devolve null. */
function parseDate(raw: string): string | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(raw.trim());
  if (!match) return null;
  const [, day, month, year] = match;
  return `${year}-${month}-${day}`;
}

/**
 * Colunas do CSV, conferidas na fonte em 2026-08-24. São posicionais porque o
 * arquivo tem cabeçalho fixo — mas o cabeçalho é validado antes de qualquer
 * linha ser lida, senão uma coluna nova no meio deslocaria tudo e gravaria
 * taxa no lugar de preço sem erro nenhum.
 */
const CSV_HEADER =
  'Tipo Titulo;Data Vencimento;Data Base;Taxa Compra Manha;Taxa Venda Manha;PU Compra Manha;PU Venda Manha;PU Base Manha';

export class TreasuryFormatError extends Error {}

/**
 * O preço de cada título na data-base mais recente do arquivo.
 *
 * O CSV traz 175 mil linhas e 5.402 datas-base — o histórico inteiro desde
 * 2004 —, e NÃO vem ordenado por data (a última linha do arquivo é de 2007).
 * A varredura é de uma passada só, guardando apenas as linhas da maior data
 * vista até então e esvaziando o mapa quando aparece uma maior. É o que
 * mantém a memória em dezenas de linhas em vez de 175 mil, e é por isso que a
 * função recebe o texto e nunca um array já separado por `split('\n')`, que
 * sozinho aloca 175 mil strings.
 *
 * Só entram títulos com vencimento no futuro: papel vencido não tem preço de
 * recompra, e deixá-lo no catálogo faria o formulário oferecer coisa que não
 * dá para comprar. Medido em 2026-08-24: são 58, e todos os 58 tinham preço
 * na última data-base — não há título vivo sem cotação.
 */
export function parseTreasuryCsv(text: string, today: string): TreasuryParseResult {
  // O arquivo vem com BOM; sem tirar, o primeiro cabeçalho não casa.
  const body = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;

  const firstBreak = body.indexOf('\n');
  const header = (firstBreak === -1 ? body : body.slice(0, firstBreak)).trim();
  if (header !== CSV_HEADER) {
    throw new TreasuryFormatError(
      `O CSV do Tesouro mudou de formato. Cabeçalho recebido: "${header.slice(0, 200)}"`
    );
  }

  let referenceDate = '';
  let byCode = new Map<string, TreasuryBond>();
  // Guarda o vencimento que cada código já ocupou, para flagrar dois papéis do
  // mesmo tipo vencendo no mesmo ano.
  let maturityByCode = new Map<string, string>();
  let skipped = 0;

  let cursor = firstBreak + 1;
  while (cursor < body.length && firstBreak !== -1) {
    let lineEnd = body.indexOf('\n', cursor);
    if (lineEnd === -1) lineEnd = body.length;
    const line = body.slice(cursor, lineEnd).trim();
    cursor = lineEnd + 1;
    if (line === '') continue;

    const parts = line.split(';');
    if (parts.length < 7) {
      skipped += 1;
      continue;
    }

    const base = parseDate(parts[2]!);
    if (base === null || base < referenceDate) continue;

    const kind = TREASURY_KIND_BY_CSV[parts[0]!.trim()];
    const maturity = parseDate(parts[1]!);
    if (kind === undefined || maturity === null) {
      skipped += 1;
      continue;
    }

    // Data-base mais recente que tudo que veio antes: o que já estava no mapa
    // é história, e sai inteiro.
    if (base > referenceDate) {
      referenceDate = base;
      byCode = new Map();
      maturityByCode = new Map();
    }

    if (maturity <= today) continue;

    const code = bondCode(kind, maturity);
    const seen = maturityByCode.get(code);
    if (seen !== undefined && seen !== maturity) {
      throw new TreasuryFormatError(
        `Dois títulos vivos disputam o código ${code}: vencimentos ${seen} e ${maturity}. ` +
          'O código precisa deixar de ser tipo + ano antes de gravar este lote.'
      );
    }
    maturityByCode.set(code, maturity);

    byCode.set(code, {
      code,
      name: bondName(kind, maturity),
      kind,
      maturesOn: maturity,
      rateBuy: parseDecimal(parts[3]!),
      rateSell: parseDecimal(parts[4]!),
      unitPriceBuy: parseDecimal(parts[5]!),
      unitPriceSell: parseDecimal(parts[6]!),
      referenceDate: base,
    });
  }

  return {
    bonds: [...byCode.values()].sort((a, b) => a.code.localeCompare(b.code)),
    referenceDate,
    skipped,
  };
}

/**
 * Taxa de custódia da B3 sobre o Tesouro Direto: 0,20% ao ano sobre o valor
 * dos títulos, cobrada semestralmente.
 *
 * Não é descontada do saldo — é debitada da conta —, então NUNCA entra em
 * `netValue`. Aparece separada como custo anual estimado, que é o que ela é.
 */
export const CUSTODY_FEE_YEARLY = 0.002;

/**
 * Tesouro Selic é isento de custódia até este valor, somando TODAS as
 * posições em Selic do mesmo investidor.
 *
 * A isenção é por CPF e não por aplicação — daí o cálculo da custódia viver
 * no nível da carteira (`custodyFee`) e não dentro da avaliação de uma
 * posição isolada. Vale só para o Tesouro Selic; os outros pagam desde o
 * primeiro real.
 */
export const SELIC_CUSTODY_EXEMPTION = 10_000;

export interface TreasuryValuationInput {
  quantity: number;
  /** Preço médio pago por título, em reais. */
  avgUnitPrice: number;
  /** Preço de recompra de hoje. Nulo quando o Tesouro não divulgou. */
  unitPriceSell: number | null;
  purchasedOn: Date;
  maturesOn: Date;
  /** Injetado para manter a função pura e o resultado testável. */
  now: Date;
}

export interface TreasuryValuation {
  invested: number;
  /** Quantidade × preço de recompra. É a marcação a mercado de verdade. */
  grossValue: number;
  grossYield: number;
  taxRate: number;
  taxDue: number;
  /** O que cairia na conta vendendo hoje, já sem IR. Sem a custódia — ver `custodyFee`. */
  netValue: number;
  netYield: number;
  elapsedDays: number;
  daysToMaturity: number;
  isMatured: boolean;
}

/**
 * Quanto a posição vale hoje, a preço de recompra.
 *
 * A diferença para `fixed-income.ts` é o ponto da tela: lá o valor é de
 * CURVA, porque não existe preço público de um CDB; aqui é marcação a mercado
 * de verdade, porque o Tesouro publica o PU pelo qual ele recompra. Num IPCA+
 * longo os dois números divergem muito, e é o de recompra que a pessoa
 * recebe se vender antes.
 *
 * Título vencido é congelado no último preço conhecido, pela mesma razão que
 * o CDB vencido para de render: sem isso o patrimônio inflaria sozinho.
 */
export function valuateTreasury(
  input: TreasuryValuationInput
): TreasuryValuation | null {
  if (!(input.quantity > 0) || !(input.avgUnitPrice > 0)) return null;
  if (input.unitPriceSell === null || !(input.unitPriceSell > 0)) return null;

  const isMatured = input.maturesOn <= input.now;
  const endDate = isMatured ? input.maturesOn : input.now;

  const invested = input.quantity * input.avgUnitPrice;
  const grossValue = input.quantity * input.unitPriceSell;
  const grossYield = grossValue - invested;

  const elapsedDays = daysBetween(input.purchasedOn, endDate);
  const taxRate = regressiveTaxRate(elapsedDays);
  // Título público é sempre tributado — não há isenção como em LCI/LCA. O
  // imposto morde só o ganho, e prejuízo (que em prefixado longo acontece de
  // verdade) não gera imposto a pagar.
  const taxDue = grossYield > 0 ? grossYield * taxRate : 0;

  return {
    invested,
    grossValue,
    grossYield,
    taxRate,
    taxDue,
    netValue: grossValue - taxDue,
    netYield: grossYield - taxDue,
    elapsedDays,
    daysToMaturity: Math.ceil(
      (input.maturesOn.getTime() - input.now.getTime()) / 86_400_000
    ),
    isMatured,
  };
}

export interface CustodyInput {
  kind: TreasuryKind;
  grossValue: number;
}

export interface CustodyFee {
  /** Custo anual estimado, em reais. */
  yearly: number;
  /** Quanto em Tesouro Selic ficou dentro da isenção. */
  exemptValue: number;
  /** Soma sobre a qual a taxa incide. */
  taxableValue: number;
}

/**
 * Custódia anual da carteira inteira, com a isenção do Selic aplicada uma vez
 * só.
 *
 * Recebe a carteira e não uma posição porque a isenção é por CPF: quem tem
 * R$ 6.000 em Selic 2027 e R$ 6.000 em Selic 2029 tem R$ 12.000 em Selic, e
 * só os primeiros R$ 10.000 são isentos. Calcular posição a posição isentaria
 * os dois e subestimaria o custo.
 */
export function custodyFee(positions: CustodyInput[]): CustodyFee {
  let selicValue = 0;
  let otherValue = 0;
  for (const position of positions) {
    if (!Number.isFinite(position.grossValue) || position.grossValue <= 0) continue;
    if (position.kind === 'selic') selicValue += position.grossValue;
    else otherValue += position.grossValue;
  }

  const exemptValue = Math.min(selicValue, SELIC_CUSTODY_EXEMPTION);
  const taxableValue = selicValue - exemptValue + otherValue;

  return {
    yearly: taxableValue * CUSTODY_FEE_YEARLY,
    exemptValue,
    taxableValue,
  };
}
