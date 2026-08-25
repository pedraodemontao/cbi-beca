import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { anthropic } from '@ai-sdk/anthropic';
import {
  convertToModelMessages,
  createUIMessageStreamResponse,
  streamText,
  toUIMessageStream,
  validateUIMessages,
} from 'ai';
import { NextResponse } from 'next/server';
import { z } from 'zod';

import type { BrapiQuote } from '@/lib/brapi';
import { getPositionQuotes } from '@/lib/quotes';
import { getUpcomingDividends } from '@/lib/dividends';
import { formatBRL, formatPercent, formatPercentPlain, formatQuantity, formatTaxRate } from '@/lib/format';
import { buildPortfolioSummary } from '@/lib/portfolio';
import { createClient } from '@/lib/supabase/server';
import { buildDividendIncomeReport } from '@/lib/dividend-income';
import { fetchCeilingAssets, fetchAppliedOverrides } from '@/lib/ceiling-data';
import { fetchFixedIncome } from '@/lib/fixed-income-data';
import { fetchTreasury } from '@/lib/treasury-data';
import {
  bazinCeiling,
  buildCeilingProjection,
  chosenCeiling,
  gordonCeiling,
  safetyMargin,
  CEILING_METHOD_LABEL,
  DEFAULT_PAYOUT,
} from '@/lib/ceiling-price';

/** As mesmas premissas de Gordon do card da página de ativo. */
const CHAT_REQUIRED_RETURN = 0.1;
const CHAT_GROWTH = 0.04;
import { ASSET_TYPE_LABEL } from '@/lib/asset-type';
import { KIND_LABEL, indexLabel } from '@/lib/fixed-income';
import type { FixedIncomeSummary } from '@/types/fixed-income';
import type { TreasurySummary } from '@/types/treasury';
import type { AppliedOverride, CeilingAsset } from '@/types/ceiling';
import type {
  DividendIncomeReport,
  PortfolioSummary,
  PositionRow,
  UpcomingDividend,
} from '@/types/portfolio';

const CHAT_MODEL = 'claude-sonnet-5';

/**
 * O cliente só manda `user` e `assistant`.
 *
 * `system` estava na lista e o corpo vem do navegador: uma requisição com
 * `{"role":"system"}` injetava instrução com o mesmo peso do `prompts/system.md`
 * — e DEPOIS dele, o que sobrescreveria as regras de nunca recomendar compra e
 * venda e de nunca inventar número. O SDK aceita esse papel sem reclamar
 * (`convertToModelMessages` tem `case 'system'`), então quem tem que barrar é
 * este schema.
 */
const bodySchema = z.object({
  messages: z
    .array(z.looseObject({ role: z.enum(['user', 'assistant']) }))
    .min(1)
    .max(60),
});

/**
 * Teto de perguntas por hora, por conta.
 *
 * Cada pergunta remonta a carteira inteira mais o preço teto do catálogo no
 * prompt, e o histórico volta junto a cada turno — sem limite, uma conta grátis
 * (o cadastro é aberto) consegue consumir a chave da Anthropic em laço. A
 * contagem sai do próprio histórico gravado: não exige infraestrutura nova.
 */
const MAX_QUESTIONS_PER_HOUR = 40;

/** Pergunta acima disso não é uso legítimo — é tentativa de inflar o prompt. */
const MAX_QUESTION_CHARS = 4000;

/** Sem teto, uma resposta longa consome tokens sem limite e pode ser cortada. */
const MAX_OUTPUT_TOKENS = 1500;

const rateFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
  minimumFractionDigits: 2,
  maximumFractionDigits: 6,
});

const dateFormatter = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeZone: 'America/Sao_Paulo',
});

/**
 * Renda fixa no contexto do chat.
 *
 * Sem isto, perguntar "quanto eu tenho?" devolvia só a bolsa, e quem tem um
 * CDB grande ouviria um patrimônio muito menor que o real — o modelo não tem
 * como saber o que não foi mandado.
 *
 * Vai em bloco separado das POSIÇÕES porque a natureza é outra: não tem
 * cotação, não tem provento, e o valor é de curva.
 */
function buildFixedIncomeLines(fixedIncome: FixedIncomeSummary): string[] {
  if (fixedIncome.holdings.length === 0) return [];

  const lines = [
    '',
    'RENDA FIXA (valores de CURVA já calculados — não é preço de resgate antecipado):',
    `- Total aplicado: ${formatBRL(fixedIncome.totalPrincipal)}`,
    `- Valor bruto hoje: ${formatBRL(fixedIncome.totalGross)}`,
    `- Resgatando hoje, líquido de IR: ${formatBRL(fixedIncome.totalNet)}`,
    '- Esta parte NÃO paga provento: o rendimento é embutido no valor. Não some com os proventos acima.',
  ];

  for (const holding of fixedIncome.holdings) {
    const taxa = indexLabel(holding.indexKind, holding.indexPercent, holding.ratePercent);
    if (holding.valuation === null) {
      lines.push(
        `  · ${holding.name} (${KIND_LABEL[holding.kind]}, ${taxa}): aplicado ${formatBRL(holding.principal)} — valor de hoje indisponível, não cite número.`
      );
      continue;
    }
    lines.push(
      `  · ${holding.name} (${KIND_LABEL[holding.kind]}, ${taxa}): aplicado ${formatBRL(
        holding.principal
      )}, líquido hoje ${formatBRL(holding.valuation.netValue)}, IR de ${formatPercent(
        holding.valuation.taxRate * 100
      )}${holding.valuation.isMatured ? ' — JÁ VENCIDO, parou de render' : ''}`
    );
  }

  if (fixedIncome.hasIncomplete) {
    lines.push(
      '- ATENÇÃO: alguma aplicação ficou sem cálculo porque a série do Banco Central não respondeu; ela entra no total pelo valor aplicado e o rendimento dela não está somado.'
    );
  }

  return lines;
}

/**
 * Tesouro Direto para o contexto da assistente.
 *
 * Bloco separado da renda fixa porque a conta é OUTRA: aqui o valor é
 * marcação a mercado (preço de recompra do dia), não curva. Sem essa
 * distinção explícita o modelo trataria os dois como a mesma coisa e diria
 * que o valor de um IPCA+ longo "é o que você recebe no vencimento" — que é
 * justamente o que ele não é.
 */
function buildTreasuryLines(treasury: TreasurySummary): string[] {
  if (treasury.holdings.length === 0) return [];

  const lines = [
    '',
    'TESOURO DIRETO (marcação a MERCADO — preço de recompra do dia, é o que sai vendendo hoje; NÃO é valor de curva nem o do vencimento):',
    `- Total investido: ${formatBRL(treasury.totalInvested)}`,
    `- Valor bruto hoje: ${formatBRL(treasury.totalGross)}`,
    `- Vendendo hoje, líquido de IR: ${formatBRL(treasury.totalNet)}`,
    `- Taxa de custódia da B3 estimada: ${formatBRL(treasury.custodyYearly)} por ano (cobrada da conta, já NÃO descontada do líquido acima).`,
    '- Esta parte NÃO paga provento. Não some com os proventos acima.',
  ];

  for (const holding of treasury.holdings) {
    const invested = holding.quantity * holding.avgUnitPrice;
    if (holding.valuation === null) {
      lines.push(
        `  · ${holding.name}: investido ${formatBRL(invested)} — valor de hoje indisponível, não cite número.`
      );
      continue;
    }
    lines.push(
      `  · ${holding.name}: investido ${formatBRL(invested)}, líquido hoje ${formatBRL(
        holding.valuation.netValue
      )}, IR de ${formatTaxRate(holding.valuation.taxRate)}, vence em ${
        holding.maturesOn
      }${holding.valuation.isMatured ? ' — JÁ VENCIDO' : ''}`
    );
  }

  if (treasury.hasIncomplete) {
    lines.push(
      '- ATENÇÃO: algum título ficou sem preço de recompra; ele entra no total pelo valor investido e o resultado dele não está somado.'
    );
  }

  return lines;
}

function buildPortfolioContext(
  summary: PortfolioSummary,
  upcomingDividends: UpcomingDividend[],
  areQuotesUnavailable: boolean,
  income: DividendIncomeReport,
  fixedIncome: FixedIncomeSummary,
  treasury: TreasurySummary
): string {
  const lines: string[] = ['<CONTEXTO_CARTEIRA>'];

  if (
    summary.totalPositionsCount === 0 &&
    fixedIncome.holdings.length === 0 &&
    treasury.holdings.length === 0
  ) {
    lines.push(
      'O usuário ainda não cadastrou nenhuma posição na carteira.',
      'Não há números para citar. Convide com leveza a cadastrar o primeiro ativo na página Minha Carteira.'
    );
    lines.push('</CONTEXTO_CARTEIRA>');
    return lines.join('\n');
  }

  if (areQuotesUnavailable) {
    lines.push(
      'ATENÇÃO: as cotações de mercado estão indisponíveis neste momento. Patrimônio atual, lucro e composição não puderam ser calculados — diga isso ao usuário se ele perguntar por esses números.'
    );
  } else if (summary.hasMissingQuotes) {
    lines.push(
      `ATENÇÃO: cobertura parcial de cotações (${summary.pricedPositionsCount} de ${summary.totalPositionsCount} posições com preço). Os totais abaixo consideram apenas as posições com cotação disponível.`
    );
  }

  if (summary.pricedPositionsCount > 0) {
    lines.push(
      '',
      'RESUMO (valores já calculados):',
      `- Patrimônio atual: ${formatBRL(summary.totalValue)}`,
      `- Total investido: ${formatBRL(summary.investedValue)}`,
      `- Resultado: ${formatBRL(summary.profit)}${
        summary.profitPercent === null ? '' : ` (${formatPercent(summary.profitPercent)})`
      }`
    );

    if (summary.allocation.length > 0) {
      lines.push('', 'COMPOSIÇÃO POR TIPO DE ATIVO:');
      for (const slice of summary.allocation) {
        lines.push(
          `- ${ASSET_TYPE_LABEL[slice.assetType]}: ${formatBRL(slice.value)} (${formatPercentPlain(
            slice.percentage
          )} da carteira)`
        );
      }
    }
  }

  lines.push('', 'POSIÇÕES:');
  for (const position of summary.positions) {
    const base = `- ${position.ticker} (${ASSET_TYPE_LABEL[position.assetType]}): ${formatQuantity(
      position.quantity
    )} cotas/ações, preço médio ${formatBRL(position.avgPrice)}, investido ${formatBRL(
      position.investedValue
    )}`;
    if (
      position.currentPrice === null ||
      position.currentValue === null ||
      position.profit === null
    ) {
      lines.push(`${base} — cotação indisponível no momento`);
      continue;
    }
    lines.push(
      `${base}, cotação atual ${formatBRL(position.currentPrice)}, valor atual ${formatBRL(
        position.currentValue
      )}, resultado ${formatBRL(position.profit)}${
        position.profitPercent === null ? '' : ` (${formatPercent(position.profitPercent)})`
      }`
    );
  }

  lines.push(
    '',
    'PROVENTOS JÁ RECEBIDOS (calculados a partir do histórico de pagamentos e da quantidade que ele tem):',
    `- Total recebido desde as compras (líquido de IR): ${formatBRL(income.netReceived)}`,
    `- Total bruto distribuído: ${formatBRL(income.totalReceived)}${
      income.taxWithheld > 0 ? ` (IR retido sobre JCP: ${formatBRL(income.taxWithheld)})` : ''
    }`,
    `- Média mensal recebida: ${formatBRL(income.monthlyAverage)}`,
    `- Renda mensal estimada da carteira atual: ${formatBRL(income.estimatedMonthlyIncome)}`
  );
  if (income.byTicker.length > 0) {
    lines.push('- Por ativo:');
    for (const entry of income.byTicker) {
      lines.push(
        `  · ${entry.ticker}: ${formatBRL(entry.total)} em ${entry.payments} pagamento(s)`
      );
    }
  }
  if (income.hasMissingPurchaseDates) {
    lines.push(
      '- ATENÇÃO: há posições sem data de compra informada; o total recebido pode estar subestimado. Se for relevante, sugira preencher a data de compra na página Minha Carteira.'
    );
  }
  if (income.tickersWithoutDividendData.length > 0) {
    // Sem esta linha o modelo lê zero como fato e responde que a empresa não
    // paga dividendo — inventando uma característica a partir de uma lacuna.
    lines.push(
      `- ATENÇÃO: ${income.tickersWithoutDividendData.join(', ')} ${
        income.tickersWithoutDividendData.length === 1 ? 'é BDR e ficou' : 'são BDRs e ficaram'
      } de fora de TODOS os números de provento acima, porque a plataforma não tem histórico de proventos de empresa estrangeira. NÃO afirme que esses ativos não pagam nem que renderam zero: o dado não existe aqui, e o BDR repassa o que a empresa distribui no exterior.`
    );
  }

  lines.push('', 'PRÓXIMOS PROVENTOS ANUNCIADOS:');
  if (upcomingDividends.length === 0) {
    lines.push('- Nenhum provento futuro encontrado para os ativos da carteira.');
  } else {
    for (const dividend of upcomingDividends) {
      const parts = [
        `- ${dividend.ticker}`,
        dividend.label ? `(${dividend.label})` : null,
        dividend.rate === null ? null : `${rateFormatter.format(dividend.rate)} por cota/ação`,
        `pagamento em ${dateFormatter.format(new Date(dividend.paymentDate))}`,
      ].filter(Boolean);
      lines.push(parts.join(' — '));
    }
  }

  lines.push(
    '',
    'Todos os valores acima já vieram calculados pelo sistema. Use-os exatamente como estão — nunca recalcule, some ou estime números.',
    ...buildFixedIncomeLines(fixedIncome),
    ...buildTreasuryLines(treasury),
    '</CONTEXTO_CARTEIRA>'
  );
  return lines.join('\n');
}

/**
 * Preço teto dos ativos que a usuária tem.
 *
 * Vai num bloco separado porque responde outra pergunta: o CONTEXTO_CARTEIRA
 * diz quanto ela tem, este diz se o preço de hoje ainda faz sentido. A regra de
 * nunca recomendar compra ou venda continua valendo — o teto é referência de
 * estudo, e a IA só pode repetir o número que já veio pronto.
 */
function buildCeilingContext(
  assets: CeilingAsset[],
  overrides: Map<string, AppliedOverride>,
  quoteMap: Map<string, BrapiQuote>
): string {
  if (assets.length === 0) return '';

  const lines: string[] = [
    '<CONTEXTO_PRECO_TETO>',
    'Preço teto é até quanto vale a pena pagar num ativo pra que o dividendo dele renda o percentual desejado ao ano. Os números abaixo já estão calculados.',
    '',
  ];

  for (const asset of assets) {
    const override = overrides.get(asset.ticker);
    const price = quoteMap.get(asset.ticker)?.regularMarketPrice ?? asset.price;

    if (asset.assetType === 'fii') {
      const ceiling = bazinCeiling(asset.dividends12m, 0.06);
      if (ceiling === null) continue;
      lines.push(
        `- ${asset.ticker} (FII): rendeu ${formatBRL(asset.dividends12m!)} por cota em 12 meses; teto pra render 6% ao ano = ${formatBRL(ceiling)}${
          price === null ? '' : `; cotação atual ${formatBRL(price)}`
        }`
      );
      continue;
    }

    const projection = buildCeilingProjection({
      price,
      reportedProfit: asset.netIncome,
      manualProfit: override?.manualProfit ?? null,
      sharesOutstanding: asset.sharesOutstanding,
      bookValuePerShare: asset.vpa,
      payout: override?.payout ?? DEFAULT_PAYOUT,
    });

    /**
     * Quando a curadoria elegeu um teto para o ativo, é ELE que vai para o
     * modelo — e nomeado como tal. Sem isso a assistente responderia com o de
     * 6% enquanto a tela da aluna mostra outro número, que é a pior forma de
     * errar: o chat existe para explicar o que está na tela.
     */
    const curated =
      override?.chosenMethod == null
        ? null
        : chosenCeiling({
            method: override.chosenMethod,
            projection,
            gordonValue: gordonCeiling(
              projection.dps === null ? null : projection.dps * (1 + CHAT_GROWTH),
              CHAT_REQUIRED_RETURN,
              CHAT_GROWTH
            ),
          });

    const ceiling = curated ?? projection.ceilings[0]?.ceiling;
    if (ceiling === null || ceiling === undefined) continue;

    const ceilingLabel =
      curated === null
        ? 'teto pra render 6% ao ano'
        : `PREÇO TETO COMUNIDADE CBI (${CEILING_METHOD_LABEL[override!.chosenMethod!]}), que é o teto oficial deste ativo na plataforma`;

    const margin = safetyMargin(ceiling, price);
    lines.push(
      `- ${asset.ticker}: lucro por ação ${formatBRL(projection.eps!)}, dividendo previsto ${formatBRL(
        projection.dps!
      )} (payout de ${Math.round(projection.payout * 100)}%); ${ceilingLabel} = ${formatBRL(ceiling)}${
        projection.graham === null ? '' : `; valor justo de Graham = ${formatBRL(projection.graham)}`
      }${
        margin === null
          ? ''
          : margin >= 0
            ? `; margem de segurança de ${formatPercent(margin * 100)} — ou seja, a cotação de hoje está esse tanto ABAIXO do teto`
            : `; SEM margem de segurança: a cotação está ACIMA do teto`
      }${
        // O ajuste global vale pra todo mundo: dizer "a usuária ajustou" seria
        // falso pra quem nunca mexeu em nada, e o assistente repetiria isso.
        override
          ? override.isGlobal
            ? ' — o payout ou o lucro desta empresa foi ajustado pela Beca e vale para todas as contas'
            : ' — o usuário ajustou o payout ou o lucro desta empresa'
          : ''
      }`
    );
  }

  if (lines.length === 3) return '';

  lines.push(
    '',
    'Margem de segurança é o desconto da cotação sobre o TETO — com 47% de margem, a ação custa 47% menos que o teto. Use o número como está aqui, não recalcule.',
    'O lucro vem do último balanço publicado na CVM e pode não se repetir. Preço teto é referência de estudo, NUNCA recomendação: não diga pra comprar, vender ou esperar.',
    '</CONTEXTO_PRECO_TETO>'
  );
  return lines.join('\n');
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'Não autorizado.' }, { status: 401 });
  }

  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json(
      { error: 'Assistente indisponível no momento. Tente novamente em instantes.' },
      { status: 503 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Corpo da requisição inválido.' }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Formato de mensagens inválido.' }, { status: 400 });
  }

  let messages;
  try {
    messages = await validateUIMessages({ messages: parsed.data.messages });
  } catch {
    return NextResponse.json({ error: 'Formato de mensagens inválido.' }, { status: 400 });
  }

  // `looseObject` não olha dentro de `parts`: sem este teto, uma pergunta de
  // megabytes entra inteira no prompt.
  const questionText = lastUserText(messages);
  if (questionText !== null && questionText.length > MAX_QUESTION_CHARS) {
    return NextResponse.json(
      { error: 'Pergunta muito longa. Reduza o texto e tente novamente.' },
      { status: 400 }
    );
  }

  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  const { count: recentQuestions } = await supabase
    .from('chat_messages')
    .select('id', { count: 'exact', head: true })
    .eq('role', 'user')
    .gte('created_at', oneHourAgo);

  if ((recentQuestions ?? 0) >= MAX_QUESTIONS_PER_HOUR) {
    return NextResponse.json(
      { error: 'Limite de perguntas por hora atingido. Tente novamente mais tarde.' },
      { status: 429 }
    );
  }

  const systemPrompt = await readFile(
    path.join(process.cwd(), 'prompts', 'system.md'),
    'utf-8'
  );

  const { data: rows } = await supabase
    .from('positions')
    .select('*')
    .order('created_at', { ascending: true });
  const positions = (rows ?? []) as PositionRow[];

  const tickers = [...new Set(positions.map((position) => position.ticker))];
  const [
    { quoteMap, marketUnavailable },
    upcomingDividends,
    income,
    ceilingAssets,
    ceilingOverrides,
    fixedIncome,
    treasury,
  ] =
    await Promise.all([
      getPositionQuotes(positions),
      getUpcomingDividends(supabase, positions),
      buildDividendIncomeReport(supabase, positions),
      fetchCeilingAssets(supabase, { tickers }),
      fetchAppliedOverrides(supabase),
      fetchFixedIncome(supabase),
      fetchTreasury(supabase),
    ]);

  const summary = buildPortfolioSummary(positions, quoteMap);
  const contextBlock = buildPortfolioContext(
    summary,
    upcomingDividends,
    marketUnavailable,
    income,
    fixedIncome,
    treasury
  );

  const ceilingBlock = buildCeilingContext(ceilingAssets, ceilingOverrides, quoteMap);

  // A pergunta é gravada antes de responder: se a resposta falhar no meio, a
  // usuária pelo menos reencontra o que perguntou.
  const question = questionText;
  if (question) {
    await supabase
      .from('chat_messages')
      .insert({ user_id: user.id, role: 'user', content: question });
  }

  const result = streamText({
    model: anthropic(CHAT_MODEL),
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    system: [systemPrompt, contextBlock, ceilingBlock].filter(Boolean).join('\n\n'),
    messages: await convertToModelMessages(messages),
    async onFinish({ text }) {
      if (!text.trim()) return;
      // Só a conversa vai pro banco. O prompt de sistema carrega a carteira
      // inteira dela e é remontado a cada pergunta — gravar seria guardar um
      // retrato financeiro desatualizado sem motivo.
      await supabase
        .from('chat_messages')
        .insert({ user_id: user.id, role: 'assistant', content: text });
    },
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream({ stream: result.stream }),
  });
}

/** Texto da última pergunta. As partes da mensagem podem vir fatiadas. */
function lastUserText(messages: { role: string; parts?: unknown[] }[]): string | null {
  const last = [...messages].reverse().find((message) => message.role === 'user');
  if (!last) return null;

  const text = (last.parts ?? [])
    .flatMap((part) =>
      part && typeof part === 'object' && 'text' in part && typeof part.text === 'string'
        ? [part.text]
        : []
    )
    .join('')
    .trim();
  return text || null;
}
