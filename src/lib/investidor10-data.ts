import 'server-only';

import type { WalletRef } from '@/lib/investidor10';

/**
 * Busca a carteira pública do Investidor 10.
 *
 * Separado do módulo puro pelo mesmo motivo de `treasury-data`/`treasury`: o
 * que dá para testar sem rede fica de um lado, e a única função que sai da
 * máquina fica do outro, sozinha e pequena.
 *
 * É ENDPOINT INTERNO DELES, não uma API publicada — o SPA da carteira pública
 * é quem o chama, e ele responde sem autenticação quando a carteira é pública
 * (medido em 2026-09-10). Consequências assumidas, e escritas aqui porque é
 * onde a próxima máquina vai procurar:
 *
 * - **Pode sumir sem aviso.** Nada aqui lança para cima; falhou, a tela diz o
 *   que houve em português e a aluna cadastra à mão ou traz o extrato da B3.
 * - **É requisição nossa no servidor deles.** Por isso a importação é um passo
 *   único disparado pela aluna, nunca um espelho que sincroniza sozinho: um
 *   cron batendo lá por 58 alunas seria tráfego recorrente em serviço de
 *   terceiro sem nenhum acordo.
 * - **Sem cache.** Ela importa logo depois de mexer na carteira de lá, e
 *   entregar a versão de dez minutos atrás faria a importação parecer quebrada.
 */

const BASE_URL = 'https://investidor10.com.br/wallet/api/proxy/wallet-app';

/** A carteira de exemplo, com 17 ativos, cabe em 15 kB. */
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;

const TIMEOUT_MS = 12_000;

export type WalletFetchResult =
  | { ok: true; payload: unknown }
  | { ok: false; reason: 'not_found' | 'private' | 'unavailable' };

export async function fetchPublicWallet(ref: WalletRef): Promise<WalletFetchResult> {
  // Revalidado aqui mesmo já tendo passado por `parseWalletLink`: é o valor que
  // entra numa URL, e a garantia não pode depender de quem chama ter feito a
  // sua parte.
  if (!/^\d{1,12}$/.test(ref.walletId)) {
    return { ok: false, reason: 'not_found' };
  }

  const query = new URLSearchParams({
    raw: '1',
    selected_wallet_currency: 'BRL',
    api_version: 'v2',
  });
  if (ref.hash) query.set('hash', ref.hash);

  const url = `${BASE_URL}/summary/actives/${ref.walletId}/all?${query.toString()}`;

  let response: Response;
  try {
    response = await fetch(url, {
      // Mesma lição do Yahoo: não fingir navegador. Os headers padrão do
      // runtime bastam, e User-Agent de Chrome vindo de servidor é o que faz
      // fonte pública começar a devolver 429.
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (cause) {
    console.error('Investidor 10 não respondeu', cause);
    return { ok: false, reason: 'unavailable' };
  }

  if (response.status === 404) return { ok: false, reason: 'not_found' };
  if (response.status === 401 || response.status === 403) {
    return { ok: false, reason: 'private' };
  }
  if (!response.ok) {
    console.error('Investidor 10 respondeu', response.status);
    return { ok: false, reason: 'unavailable' };
  }

  const text = await response.text();
  if (text.length > MAX_RESPONSE_BYTES) {
    console.error('Resposta do Investidor 10 grande demais', text.length);
    return { ok: false, reason: 'unavailable' };
  }

  try {
    return { ok: true, payload: JSON.parse(text) };
  } catch {
    // Resposta que não é JSON costuma ser página de erro ou de bloqueio — o
    // sinal de que o endpoint mudou de comportamento.
    console.error('Investidor 10 devolveu algo que não é JSON');
    return { ok: false, reason: 'unavailable' };
  }
}
