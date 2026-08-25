import { NextResponse } from 'next/server';
import { isAuthorizedCron } from '@/lib/cron-auth';
import { syncTreasury } from '@/lib/treasury-sync';

/**
 * Catálogo e preços do Tesouro Direto, do CSV do Tesouro Transparente.
 *
 * Rota de DEPURAÇÃO, como `/api/cron/catalog` e `/api/cron/fundamentals`:
 * quem roda isto todo dia é `/api/cron/market`, que chama `syncTreasury`
 * como primeira etapa. Existe em separado para dar para ressincronizar o
 * catálogo do Tesouro sem esperar o cron nem disparar as outras cinco
 * sincronizações junto.
 */

export const maxDuration = 300;

export async function GET(request: Request) {
  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ error: 'Não autorizado.' }, { status: 401 });
  }

  const result = await syncTreasury();
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json({ ok: true, treasury: result.data });
}
