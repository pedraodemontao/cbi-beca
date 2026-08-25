/**
 * Resolve `@/…` fora do Next, para que os scripts de teste importem os
 * módulos puros do jeito que o resto do código importa.
 *
 * `scripts/testar-renda-fixa.mjs` não precisou disso porque
 * `lib/fixed-income.ts` não importa ninguém. `lib/treasury.ts` importa a
 * tabela regressiva do IR de lá — duplicá-la era a alternativa, e tabela de
 * imposto copiada é a forma mais barata de um lado ficar desatualizado do
 * outro.
 *
 * `registerHooks` é síncrono (estável no Node 24), então basta importar este
 * módulo ANTES de carregar o que usa alias — na prática, com `await import()`
 * depois dele.
 */

import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src');

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith('@/')) {
      const target = path.join(SRC, specifier.slice(2));
      return {
        // O projeto é todo TypeScript e o import vem sem extensão; nenhum
        // módulo puro tem par `.js`, então resolver direto para `.ts` basta.
        url: pathToFileURL(`${target}.ts`).href,
        shortCircuit: true,
      };
    }
    return nextResolve(specifier, context);
  },
});
