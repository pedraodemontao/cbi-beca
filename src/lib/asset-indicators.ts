import { formatBRL, formatMultiple, formatPercentPlain, formatRatio } from '@/lib/format';
import { OUTLIER_DIVIDEND_YIELD } from '@/lib/comparison';
import type { AssetType } from '@/types/portfolio';

/**
 * "Os números da empresa" da página de ativo, montados a partir do que a
 * bolsai já deixou em `company_fundamentals`.
 *
 * Até 2026-09-06 esta seção vinha de `getStatistics` da brapi — o módulo
 * `defaultKeyStatistics`, que o plano gratuito nega fora dos quatro tickers de
 * sandbox. Na prática a Beca abria CPFE3, WEGE3, qualquer coisa, e lia
 * "indicadores não disponíveis" enquanto o banco tinha LPA, VPA, ROE e margem
 * daquela empresa desde a primeira carga. O `CeilingCard` logo acima já lia do
 * banco; esta seção era a única da página que ainda dependia do endpoint pago.
 *
 * Função pura, como `ceiling-price.ts`: recebe a linha e o preço, devolve a
 * lista pronta. É o que permite testar sem banco.
 */

/** O que a página precisa da linha de `company_fundamentals`. */
export interface AssetFundamentals {
  /** Data do balanço na CVM (ou da leitura do screener, em fundo). */
  referenceDate: string | null;
  lpa: number | null;
  vpa: number | null;
  /** Em escala 0-100, como a bolsai entrega (25,21 = 25,21%). */
  roe: number | null;
  /** Em escala 0-100. */
  netMargin: number | null;
  netDebtEbitda: number | null;
  /** R$ por ação/cota distribuídos nos últimos 12 meses. */
  dividends12m: number | null;
}

export interface Indicator {
  label: string;
  value: string;
  hint: string;
}

/**
 * P/L, P/VP e dividend yield saem do PREÇO RECEBIDO, não do que está gravado.
 *
 * As colunas `price_earnings` e `price_to_book` existem no banco, mas foram
 * calculadas com a cotação do dia da sincronização — e a página tem a cotação
 * ao vivo. Recalcular é a mesma regra do comparador ("P/VP é recalculado,
 * nunca copiado"), e mantém o múltiplo coerente com o "Preço agora" exibido
 * no topo da mesma tela.
 */
export function buildAssetIndicators(
  fundamentals: AssetFundamentals,
  price: number | null,
  assetType: AssetType
): Indicator[] {
  const list: Indicator[] = [];
  const hasPrice = price !== null && Number.isFinite(price) && price > 0;
  const { lpa, vpa, dividends12m } = fundamentals;

  if (assetType === 'stock') {
    if (lpa !== null) {
      if (lpa > 0 && hasPrice) {
        const pe = price / lpa;
        list.push({
          label: 'P/L',
          value: formatMultiple(pe),
          hint: `Preço da ação dividido pelo lucro por ação dos últimos 12 meses. O valor de ${formatMultiple(pe)} indica quantos anos do lucro atual seriam necessários para equivaler ao preço pago.`,
        });
      } else if (lpa <= 0) {
        list.push({
          label: 'P/L',
          value: '—',
          hint: 'A empresa teve prejuízo nos últimos 12 meses. O P/L não se aplica: não há lucro para dividir o preço.',
        });
      }
    }
  }

  if (vpa !== null && vpa > 0 && hasPrice) {
    const pb = price / vpa;
    list.push({
      label: 'P/VP',
      value: formatMultiple(pb),
      hint:
        assetType === 'fii'
          ? pb > 1
            ? 'Cotação acima do valor patrimonial por cota: o mercado paga mais que o patrimônio registrado do fundo.'
            : 'Cotação abaixo do valor patrimonial por cota. O indicador isolado não distingue fundo descontado de patrimônio superavaliado.'
          : pb > 1
            ? 'Cotação acima do valor patrimonial por ação. O mercado precifica a empresa acima do registrado em balanço.'
            : 'Cotação abaixo do valor patrimonial por ação. O indicador isolado não distingue ativo descontado de deterioração do negócio.',
    });
  }

  if (dividends12m !== null && dividends12m > 0 && hasPrice) {
    const dy = dividends12m / price;
    const unit = assetType === 'fii' ? 'cota' : 'ação';
    const outlier =
      dy > OUTLIER_DIVIDEND_YIELD
        ? ' Acima de 15% costuma incluir dividendo extraordinário ou devolução de capital, que não se repete.'
        : '';
    list.push({
      label: 'Dividend Yield',
      value: formatRatio(dy),
      hint:
        assetType === 'fii'
          ? `Rendimento distribuído nos últimos 12 meses (${formatBRL(dividends12m)} por cota) em relação à cotação atual.${outlier}`
          : `Proventos dos últimos 12 meses (${formatBRL(dividends12m)} por ${unit}) em relação à cotação atual. Valor bruto: a parte paga como JCP tem 15% de IR retido na fonte.${outlier}`,
    });
  }

  if (assetType === 'stock' && fundamentals.roe !== null) {
    list.push({
      label: 'ROE',
      value: formatPercentPlain(fundamentals.roe),
      hint: 'Lucro dos últimos 12 meses dividido pelo patrimônio líquido. Mede quanto a empresa gera para cada real que pertence aos acionistas.',
    });
  }

  if (assetType === 'stock' && fundamentals.netMargin !== null) {
    list.push({
      label: 'Margem líquida',
      value: formatPercentPlain(fundamentals.netMargin),
      hint: 'De cada real que a empresa vende, quanto sobra de lucro no fim.',
    });
  }

  // Zero exato é sentinela, não medida: a bolsai nunca manda nulo neste campo
  // (0 linhas nulas em 789) e devolve 0,00 onde a conta não se aplica — ITUB3,
  // ITUB4 e mais seis, banco não tem EBITDA. Mostrar "0,00 anos para quitar a
  // dívida" num banco seria inventar dado. Empresa com dívida líquida
  // exatamente zero perde uma linha, custo aceitável.
  if (
    assetType === 'stock' &&
    fundamentals.netDebtEbitda !== null &&
    fundamentals.netDebtEbitda !== 0
  ) {
    list.push({
      label: 'Dívida líquida / EBITDA',
      value: formatMultiple(fundamentals.netDebtEbitda),
      hint:
        fundamentals.netDebtEbitda < 0
          ? 'Negativo: a empresa tem mais caixa do que dívida.'
          : 'Quantos anos da geração de caixa operacional atual seriam necessários para quitar a dívida líquida.',
    });
  }

  if (assetType === 'stock' && lpa !== null) {
    list.push({
      label: 'Lucro por ação',
      value: formatBRL(lpa),
      hint: 'Quanto de lucro a empresa gerou nos últimos 12 meses para cada ação que existe. É a base do preço teto.',
    });
  }

  if (vpa !== null && vpa > 0) {
    list.push({
      label: assetType === 'fii' ? 'Valor patrimonial por cota' : 'Valor patrimonial por ação',
      value: formatBRL(vpa),
      hint:
        assetType === 'fii'
          ? 'Patrimônio do fundo dividido pelo número de cotas. É a referência do P/VP.'
          : 'Patrimônio líquido dividido pelo número de ações. É a referência do P/VP e da fórmula de Graham.',
    });
  }

  return list;
}
