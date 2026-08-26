import { NextResponse } from 'next/server';
import { isAuthorizedCron } from '@/lib/cron-auth';
import {
  syncCatalog,
  syncDividends,
  syncFiis,
  syncFundamentals,
  syncPriceHistory,
  DEFAULT_FUNDAMENTALS_LIMIT,
} from '@/lib/market-sync';
import { syncTreasury } from '@/lib/treasury-sync';

/**
 * Cron diário de mercado: Tesouro, catálogo, FIIs, proventos, histórico e
 * fundamentos, nesta ordem. O catálogo vem antes dos fundamentos porque a
 * segunda etapa lê os tickers que a primeira gravou.
 *
 * Todas moram no mesmo cron porque o plano Hobby da Vercel só permite dois por
 * projeto, e o outro já é o snapshot de patrimônio.
 *
 * Roda 21h UTC — 18h em São Paulo —, o que é depois do fechamento e depois de
 * o Tesouro publicar os preços do dia.
 */

export const maxDuration = 300;

/**
 * Quanto cabe nos 300s junto com as outras etapas.
 *
 * O provento cobre o catálogo inteiro desde que a fonte virou a bolsai: 700
 * ativos levaram 22s, contra os ~7 minutos que o Yahoo pedia pelo mesmo volume.
 * O histórico de preço continua curto porque ele SIM ainda vem do Yahoo, que
 * exige duas conexões e pausa entre chamadas.
 */
const CRON_DIVIDENDS_LIMIT = 700;
/*
 * 200 continua sendo o que cabe: medido em 2026-08-26, o catálogo inteiro (787
 * ativos) levou 192s de Yahoo, e o orçamento da função é 300s COM as outras
 * cinco etapas dentro. O que mudou não foi o número — foi a ordem: desde a
 * migration 0024 a sincronização pega os mais DESATUALIZADOS primeiro, então
 * estes 200 são 200 diferentes a cada dia e o catálogo roda inteiro em ~4
 * dias. Antes eram sempre os mesmos 200 mais líquidos.
 */
const CRON_PRICE_HISTORY_LIMIT = 200;

export async function GET(request: Request) {
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ error: 'Não autorizado.' }, { status: 401 });
  }

  const requested = Number(new URL(request.url).searchParams.get('limit'));
  const limit =
    Number.isFinite(requested) && requested > 0
      ? Math.floor(requested)
      : DEFAULT_FUNDAMENTALS_LIMIT;

  // O Tesouro vem PRIMEIRO, e não por importância: ele custa ~5s (3,5s de
  // download do CSV de 14 MB e 64ms de parse, medidos em 2026-08-24) e é a
  // única fonte de preço dos títulos públicos. Deixá-lo no fim significaria
  // perdê-lo justamente nos dias em que as outras etapas estouram os 300s —
  // mesmo raciocínio que já põe `syncFiis` antes de `syncFundamentals`.
  //
  // Não é cron próprio porque o Hobby da Vercel continua dando dois, e os dois
  // estão ocupados. O `pg_cron` do Supabase (destravado pelo plano Pro) seria a
  // alternativa, e foi descartado: exigiria o `CRON_SECRET` copiado para o
  // Vault e um agendamento invisível no repositório, para economizar 5s de um
  // orçamento de 300.
  const treasury = await syncTreasury();

  const catalog = await syncCatalog();
  if (!catalog.ok) {
    return NextResponse.json(
      {
        error: catalog.error,
        treasury: treasury.ok ? treasury.data : { error: treasury.error },
      },
      { status: catalog.status }
    );
  }

  // Os FIIs vêm antes das ações porque custam DUAS requisições pra lista
  // inteira: se algo estourar no meio, o que cai é a cauda das ações, não a aba
  // de FII.
  const fiis = await syncFiis();

  // Os limites existem por causa do teto de 300s da função, não mais por cota:
  // a chave Pro da bolsai dá 10.000 requisições por dia, mas o catálogo inteiro
  // não cabe em cinco minutos. Aqui entram os mais relevantes; pra cobrir tudo
  // existem `/api/cron/dividends` e `/api/cron/price-history`, sem aperto.
  const dividends = await syncDividends(CRON_DIVIDENDS_LIMIT);
  const priceHistory = await syncPriceHistory(CRON_PRICE_HISTORY_LIMIT);

  const fundamentals = await syncFundamentals(limit);
  if (!fundamentals.ok) {
    // O catálogo já entrou; devolvemos o que deu certo junto com o que falhou.
    return NextResponse.json(
      {
        error: fundamentals.error,
        treasury: treasury.ok ? treasury.data : { error: treasury.error },
        catalog: catalog.data,
        fiis: fiis.ok ? fiis.data : { error: fiis.error },
        dividends: dividends.ok ? dividends.data : { error: dividends.error },
        priceHistory: priceHistory.ok
          ? priceHistory.data
          : { error: priceHistory.error },
      },
      { status: fundamentals.status }
    );
  }

  return NextResponse.json({
    ok: true,
    treasury: treasury.ok ? treasury.data : { error: treasury.error },
    catalog: catalog.data,
    fiis: fiis.ok ? fiis.data : { error: fiis.error },
    dividends: dividends.ok ? dividends.data : { error: dividends.error },
    priceHistory: priceHistory.ok ? priceHistory.data : { error: priceHistory.error },
    fundamentals: fundamentals.data,
  });
}
