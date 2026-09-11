import type { AssetType } from '@/types/portfolio';

/**
 * Lê a carteira PÚBLICA do Investidor 10 e devolve o que dá para cadastrar
 * aqui — módulo puro, sem rede.
 *
 * Pedido do Pedro em 2026-09-10: muita aluna já cadastrou tudo lá (o
 * Investidor 10 é parceiro homologado da B3 e puxa a custódia sozinho), e
 * refazer o cadastro aqui é o atrito que afasta. O link público que ela já
 * consegue gerar resolve, sem contrato e sem credencial.
 *
 * **A SENHA DO INVESTIDOR 10 NÃO PASSA POR AQUI**, pela mesma regra do
 * extrato da B3: a aluna gera o link público logada lá, e a Central CBI lê só
 * o que aquele link expõe. Qualquer desenho que peça login de outra
 * plataforma dentro daqui está errado.
 *
 * DE ONDE VEM O DADO, E O QUE ISSO CUSTA: a página pública é um SPA e o HTML
 * chega vazio; quem responde é o endpoint interno
 * `/wallet/api/proxy/wallet-app/summary/actives/{id}/all`, que serve a
 * carteira pública sem autenticação (medido em 2026-09-10). É API INTERNA,
 * não documentada e sem contrato — mesmo patamar do Yahoo e dos feeds RSS,
 * só que de um produto concorrente. Pode mudar de forma ou fechar sem aviso,
 * e por isso nada aqui é gravado como verdade permanente: a importação é um
 * passo único, a aluna revisa antes, e o link NÃO é guardado no banco.
 *
 * O QUE NÃO VEM, e é o limite honesto desta função:
 *
 * - **Data de compra.** O endpoint de lançamentos (`/entries/…`) responde 401;
 *   só o consolidado é público. Então `purchase_date` entra nulo e o cálculo
 *   de proventos cai no `created_at` (subestima, que é o lado honesto de
 *   errar). Quem quer a data traz o extrato da B3, que a tem.
 * - **Tesouro Direto e renda fixa.** Moram em tabelas próprias aqui, que
 *   exigem data de compra, taxa e indexador — e o Investidor 10 devolve essas
 *   posições sem preço médio sequer.
 * - **Ativo em moeda estrangeira.** Ação, REIT e ETF lá fora vêm em dólar, e
 *   a decisão de 2026-08-17 continua valendo: dólar puxaria câmbio para a
 *   carteira inteira. BDR é o caminho de exterior que existe aqui.
 *
 * Nada disso some da tela: o que não entra sai NOMEADO, com o motivo. Sumir
 * esconderia da aluna um ativo que ela tem — a mesma regra do Radar de Aporte.
 */

/** Como o Investidor 10 nomeia cada classe (extraído do bundle da carteira). */
const TYPE_MAP: Record<string, AssetType> = {
  Ticker: 'stock',
  Fii: 'fii',
  StockBdr: 'bdr',
  Etf: 'etf',
  Crypto: 'crypto',
  // Ação, REIT e ETF listados nos EUA entram desde 2026-09-10, quando exterior
  // virou classe da carteira. Antes saíam nomeados como "está em dólar".
  Stock: 'foreign',
  Reit: 'foreign',
  EtfInternational: 'foreign',
};

/** O que existe lá e não tem lugar aqui, com o motivo que vai pra tela. */
const SKIP_BY_TYPE: Record<string, SkipReason> = {
  Treasure: 'treasury',
  FixedIncome: 'fixed_income',
  Fund: 'fund',
  Other: 'unsupported',
};

/**
 * Rede de segurança para `ticker_type` ausente: o item traz a URL da página do
 * ativo, e o primeiro trecho dela é a classe. Serve só quando o campo falta —
 * o tipo declarado sempre vence.
 */
const TYPE_BY_URL_SEGMENT: Record<string, string> = {
  acoes: 'Ticker',
  fiis: 'Fii',
  bdrs: 'StockBdr',
  etfs: 'Etf',
  criptomoedas: 'Crypto',
  stocks: 'Stock',
  reits: 'Reit',
  'etfs-global': 'EtfInternational',
  'tesouro-direto': 'Treasure',
  'renda-fixa': 'FixedIncome',
  fundos: 'Fund',
};

/**
 * Mesmo padrão do casamento de notícias e da importação da B3: `[A-Z]{4}\d+`
 * PERDE a B3SA3, que tem dígito no meio do código.
 */
const B3_TICKER = /^[A-Z][A-Z0-9]{3}\d{1,2}$/;
const CRYPTO_SYMBOL = /^[A-Z0-9]{2,10}$/;
/** Símbolo americano: de uma a cinco letras (O, KO, VT, SCHD, GOOGL). */
const US_TICKER = /^[A-Z]{1,5}$/;

const WALLET_ID = /^\d{1,12}$/;
const WALLET_HASH = /^[A-Za-z0-9_-]{1,128}$/;
const INVESTIDOR10_HOST = /(^|\.)investidor10\.com\.br$/i;

export type SkipReason =
  | 'other_currency'
  | 'treasury'
  | 'fixed_income'
  | 'fund'
  | 'crypto_unknown'
  | 'missing_avg_price'
  | 'unsupported';

/**
 * `Record` de chave fechada de propósito, como `ASSET_TYPE_LABEL`: motivo novo
 * sem texto vira erro de compilação, não linha muda na tela.
 */
export const SKIP_REASON_LABEL: Record<SkipReason, string> = {
  other_currency: 'está numa moeda que não é real nem dólar, e a Central CBI só converte dólar',
  treasury: 'é Tesouro Direto, que aqui tem seção própria e precisa da data de compra',
  fixed_income: 'é renda fixa, que aqui precisa de taxa, indexador e vencimento',
  fund: 'é fundo de investimento, que a Central CBI ainda não acompanha',
  crypto_unknown: 'é uma cripto fora da nossa lista de cotação',
  missing_avg_price: 'veio sem preço médio no Investidor 10',
  unsupported: 'veio num formato que não reconheci',
};

export interface WalletRef {
  walletId: string;
  /** Presente quando o link carrega `?hash=` — carteira compartilhada. */
  hash: string | null;
}

export interface Investidor10Position {
  ticker: string;
  name: string;
  assetType: AssetType;
  quantity: number;
  /** Na moeda de `priceCurrency` — quem converte é quem tem rede. */
  avgPrice: number;
  /**
   * Ativo em dólar chega com o custo em dólar, e o módulo puro não converte:
   * câmbio é rede. Quem lê a carteira (`readWallet`) converte antes de mostrar
   * a revisão, para que a tela e o banco falem a mesma moeda que o resto do app.
   */
  priceCurrency: 'BRL' | 'USD';
}

export interface Investidor10Skipped {
  /** Como o ativo aparece lá — "Tesouro Selic 2031", "SCHD". */
  label: string;
  reason: SkipReason;
}

export interface Investidor10Import {
  positions: Investidor10Position[];
  skipped: Investidor10Skipped[];
}

/**
 * Aceita o link que a aluna copiou ou só o número da carteira.
 *
 * Recusar host de fora não é paranoia de sobra: o número é o ÚNICO pedaço do
 * que ela cola que chega a virar requisição — a URL é montada aqui —, e é isso
 * que impede o campo de virar um buscador de URL arbitrária a partir do nosso
 * servidor.
 */
export function parseWalletLink(input: string): WalletRef | null {
  const text = input.trim();
  if (!text) return null;
  if (WALLET_ID.test(text)) return { walletId: text, hash: null };

  let url: URL;
  try {
    url = new URL(text.includes('://') ? text : `https://${text}`);
  } catch {
    return null;
  }

  if (!INVESTIDOR10_HOST.test(url.hostname)) return null;

  const match = url.pathname.match(/\/public\/(\d{1,12})(?:\/|$)/);
  if (!match) return null;

  const hash = url.searchParams.get('hash');
  return {
    walletId: match[1]!,
    hash: hash && WALLET_HASH.test(hash) ? hash : null,
  };
}

/**
 * Número do JSON cru da API.
 *
 * NÃO é o parser do extrato da B3, e a diferença importa: lá "1.500" é
 * ambíguo e a regra é a vírgula; aqui o JSON vem no formato da máquina, com
 * ponto decimal e às vezes como string ("7.61000000"). Aplicar a regra de
 * milhar aqui transformaria 7,61 cotas em sete mil e seiscentas.
 */
function toNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : null;
}

function typeFromUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  for (const [segment, type] of Object.entries(TYPE_BY_URL_SEGMENT)) {
    if (value.includes(`/${segment}/`)) return type;
  }
  return null;
}

/**
 * Normaliza a moeda da linha.
 *
 * Ela chega em duas grafias para a mesma coisa — "USD" num ETF e "US$" num
 * REIT, medido na MESMA resposta. Moeda ausente é lida como real, que é a do
 * app e a da carteira padrão; qualquer outra coisa devolve `null` e a linha
 * sai nomeada em vez de entrar com o custo numa moeda errada.
 */
function currencyOf(value: unknown): 'BRL' | 'USD' | null {
  if (typeof value !== 'string' || value.trim() === '') return 'BRL';
  const normalized = value.trim().toUpperCase();
  if (normalized === 'BRL' || normalized === 'R$') return 'BRL';
  if (normalized === 'USD' || normalized === 'US$') return 'USD';
  return null;
}

type Row = Record<string, unknown>;

function extractRows(payload: unknown): Row[] {
  const data = (payload as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) {
    throw new Error(
      'O Investidor 10 respondeu num formato que não reconheço. Confira se o link é o da carteira pública e tente de novo mais tarde.'
    );
  }
  return data.filter((row): row is Row => typeof row === 'object' && row !== null);
}

/**
 * Converte a resposta da carteira pública nas posições prontas para cadastrar.
 *
 * `knownCrypto` é injetado em vez de importado porque `lib/coingecko.ts` é
 * `server-only` — importá-lo aqui tiraria este módulo do alcance dos testes,
 * que é justamente onde ele precisa rodar.
 */
export function mapWalletAssets(
  payload: unknown,
  knownCrypto: ReadonlySet<string>
): Investidor10Import {
  const positions: Investidor10Position[] = [];
  const skipped: Investidor10Skipped[] = [];

  for (const row of extractRows(payload)) {
    const ticker = typeof row.ticker === 'string' ? row.ticker.trim().toUpperCase() : '';
    const name = typeof row.ticker_name === 'string' ? row.ticker_name.trim() : '';
    const label = name || ticker || 'ativo sem nome';

    const quantity = toNumber(row.quantity);
    // Posição zerada não é ativo que ela tem — some sem nota, como no extrato
    // da B3. Só desaparece daqui o que não existe na carteira.
    if (quantity === null || quantity <= 0) continue;

    const declared = typeof row.ticker_type === 'string' ? row.ticker_type : null;
    const kind = declared ?? typeFromUrl(row.url);

    if (kind && kind in SKIP_BY_TYPE) {
      skipped.push({ label, reason: SKIP_BY_TYPE[kind]! });
      continue;
    }

    const assetType = kind ? TYPE_MAP[kind] : undefined;
    if (!assetType) {
      skipped.push({ label, reason: 'unsupported' });
      continue;
    }

    /*
     * A moeda tem que BATER com a classe, e não basta ser conhecida.
     *
     * O Investidor 10 devolve a moeda em duas grafias para a mesma coisa —
     * "USD" no ETF e "US$" no REIT, na mesma resposta —, e uma carteira
     * configurada em dólar devolve tudo em USD. Aceitar dólar num ativo da B3
     * gravaria o custo de PETR4 multiplicado por cinco, que é o tipo de erro
     * que ninguém percebe olhando a tela.
     */
    const priceCurrency: 'BRL' | 'USD' =
      assetType === 'foreign' ? 'USD' : 'BRL';
    if (currencyOf(row.currency) !== priceCurrency) {
      skipped.push({ label, reason: 'other_currency' });
      continue;
    }

    // O preço médio que a pessoa digitou lá vence o calculado: se ela corrigiu
    // o custo no Investidor 10, é aquele que ela reconhece como dela.
    const avgPrice = toNumber(row.user_avg_price) ?? toNumber(row.avg_price);
    if (avgPrice === null || avgPrice <= 0) {
      skipped.push({ label, reason: 'missing_avg_price' });
      continue;
    }

    if (assetType === 'crypto') {
      if (!CRYPTO_SYMBOL.test(ticker) || !knownCrypto.has(ticker)) {
        skipped.push({ label, reason: 'crypto_unknown' });
        continue;
      }
    } else if (assetType === 'foreign') {
      if (!US_TICKER.test(ticker)) {
        skipped.push({ label, reason: 'unsupported' });
        continue;
      }
    } else if (!B3_TICKER.test(ticker)) {
      skipped.push({ label, reason: 'unsupported' });
      continue;
    }

    positions.push({
      ticker,
      name: name || ticker,
      assetType,
      quantity,
      avgPrice,
      priceCurrency,
    });
  }

  return { positions: merge(positions), skipped };
}

/**
 * Junta ticker repetido num lote só, com preço médio ponderado.
 *
 * Uma carteira do Investidor 10 traz uma linha por ativo, então na prática
 * isto não dispara. Está aqui porque a tela usa o ticker como chave de lista e
 * de seleção: linha duplicada viraria checkbox que marca dois cards de uma vez.
 */
function merge(positions: readonly Investidor10Position[]): Investidor10Position[] {
  const byTicker = new Map<string, Investidor10Position>();

  for (const position of positions) {
    const current = byTicker.get(position.ticker);
    if (!current) {
      byTicker.set(position.ticker, { ...position });
      continue;
    }
    const quantity = current.quantity + position.quantity;
    current.avgPrice =
      (current.avgPrice * current.quantity + position.avgPrice * position.quantity) / quantity;
    current.quantity = quantity;
  }

  return [...byTicker.values()];
}
