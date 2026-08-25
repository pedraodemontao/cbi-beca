import 'server-only';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  parseTreasuryCsv,
  TreasuryFormatError,
  type TreasuryBond,
} from '@/lib/treasury';
import type { SyncResult } from '@/lib/market-sync';

/**
 * Ingestão do catálogo do Tesouro Direto.
 *
 * A fonte é o CSV do Tesouro Transparente — aberto, sem chave, sem limite de
 * requisição. Conferido em 2026-08-24: HTTP 200 `text/csv`, 14,4 MB, 175.288
 * linhas cobrindo desde 2004, com os 58 títulos vivos todos presentes na
 * última data-base.
 *
 * Uma requisição por rodada traz o arquivo inteiro. Não existe endpoint que
 * devolva só o dia corrente, e baixar 14 MB uma vez por dia sai mais barato
 * que qualquer alternativa — a alocação fica em ~1 MB porque
 * `parseTreasuryCsv` varre o texto de uma passada, sem `split('\n')`.
 */

const CSV_URL =
  'https://www.tesourotransparente.gov.br/ckan/dataset/df56aa42-484a-4a59-8184-7676580c81e3/resource/796d2059-14e9-44e3-80c9-2d9e30b405c1/download/PrecoTaxaTesouroDireto.csv';

/**
 * O download leva ~3,5s numa rede boa; o teto existe para o caso de a fonte
 * ficar lenta e a função da Vercel morrer nos 300s dela sem dizer por quê.
 */
const FETCH_TIMEOUT_MS = 120_000;

export interface TreasurySyncSummary {
  /** Data-base dos preços gravados, ISO. */
  referenceDate: string;
  bonds: number;
  /** Linhas do CSV descartadas por tipo desconhecido ou campo inválido. */
  skipped: number;
  /**
   * Títulos que estavam no catálogo e não vieram nesta rodada — venceram ou
   * saíram de circulação. Não são apagados: `treasury_positions` referencia
   * `code` com ON DELETE RESTRICT justamente para que o cron nunca leve junto
   * a posição de quem tem o papel.
   */
  missing: string[];
}

function toRow(bond: TreasuryBond) {
  return {
    code: bond.code,
    name: bond.name,
    kind: bond.kind,
    matures_on: bond.maturesOn,
    rate_buy: bond.rateBuy,
    rate_sell: bond.rateSell,
    unit_price_buy: bond.unitPriceBuy,
    unit_price_sell: bond.unitPriceSell,
    reference_date: bond.referenceDate,
  };
}

export async function syncTreasury(): Promise<SyncResult<TreasurySyncSummary>> {
  let text: string;
  try {
    const response = await fetch(CSV_URL, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      // Dado de fora nunca vai pro banco sem carimbo, mas aqui o cache do Next
      // atrapalharia: o cron É o momento de buscar a versão nova.
      cache: 'no-store',
    });
    if (!response.ok) {
      return {
        ok: false,
        status: 502,
        error: `Tesouro Transparente respondeu ${response.status}.`,
      };
    }
    text = await response.text();
  } catch (error) {
    return {
      ok: false,
      status: 502,
      error: `Falha ao baixar o CSV do Tesouro: ${(error as Error).message}`,
    };
  }

  // `toLocaleDateString('en-CA')` é o único locale que já imprime AAAA-MM-DD,
  // e o fuso importa: perto da meia-noite o dia UTC já virou e um título que
  // vence hoje sairia do catálogo cedo demais.
  const today = new Date().toLocaleDateString('en-CA', {
    timeZone: 'America/Sao_Paulo',
  });

  let parsed;
  try {
    parsed = parseTreasuryCsv(text, today);
  } catch (error) {
    // Formato mudou ou dois títulos disputam o mesmo código. Falha ALTA e não
    // grava nada: meio catálogo com preço errado é pior que catálogo velho,
    // que ao menos vem com `reference_date` denunciando a idade.
    if (error instanceof TreasuryFormatError) {
      return { ok: false, status: 502, error: error.message };
    }
    throw error;
  }

  if (parsed.bonds.length === 0) {
    return {
      ok: false,
      status: 502,
      error: 'O CSV do Tesouro não trouxe nenhum título vivo.',
    };
  }

  const supabase = createAdminClient();

  const { error } = await supabase
    .from('treasury_bonds')
    .upsert(parsed.bonds.map(toRow), { onConflict: 'code' });

  if (error) {
    return { ok: false, status: 500, error: error.message };
  }

  const { data: stored } = await supabase.from('treasury_bonds').select('code');
  const arrived = new Set(parsed.bonds.map((bond) => bond.code));
  const missing = ((stored ?? []) as { code: string }[])
    .map((row) => row.code)
    .filter((code) => !arrived.has(code))
    .sort();

  return {
    ok: true,
    data: {
      referenceDate: parsed.referenceDate,
      bonds: parsed.bonds.length,
      skipped: parsed.skipped,
      missing,
    },
  };
}
