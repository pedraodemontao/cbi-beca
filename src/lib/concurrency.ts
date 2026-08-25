/**
 * Executa uma função sobre uma lista com um teto de chamadas simultâneas.
 *
 * Existe porque `Promise.all(lista.map(fn))` dispara TUDO de uma vez, e com
 * fonte externa isso vira rajada: a brapi serve 1 ticker por requisição, então
 * uma carteira de 40 ativos abria 40 conexões ao mesmo tempo, e o cron de
 * snapshot fazia isso com os tickers de todas as usuárias somados. Rajada
 * grande leva 429, e a função da Vercel tem 300s para terminar.
 *
 * O padrão de pool já existia em `lib/market-sync.ts` (três cópias, uma delas
 * com concorrência 2 para o Yahoo, que é mais sensível). Este módulo é o lugar
 * para onde essas cópias devem migrar quando forem tocadas — não foram
 * refatoradas junto porque funcionam, e mexer nelas sem necessidade é risco
 * sem ganho.
 *
 * A ORDEM DO RESULTADO É A DA ENTRADA, mesmo com as tarefas terminando fora de
 * ordem. Quem consome monta mapa por símbolo e não dependeria disso, mas um
 * pool que embaralha silenciosamente é a espécie de detalhe que morde depois.
 */
export async function mapWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  fn: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  if (items.length === 0) return [];

  const results = new Array<R>(items.length);
  let cursor = 0;

  async function worker(): Promise<void> {
    while (true) {
      const index = cursor;
      cursor += 1;
      if (index >= items.length) return;
      results[index] = await fn(items[index]!, index);
    }
  }

  // Nunca mais workers que itens: com 3 tickers e limite 6, três dos workers
  // nasceriam só para encontrar a fila vazia.
  const workers = Math.max(1, Math.min(limit, items.length));
  await Promise.all(Array.from({ length: workers }, () => worker()));

  return results;
}
