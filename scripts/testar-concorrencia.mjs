#!/usr/bin/env node
/**
 * Testes do limitador de concorrência (`src/lib/concurrency.ts`).
 *
 *   node scripts/testar-concorrencia.mjs
 *
 * Sem rede. O que precisa ficar provado é o que dói em produção: o teto de
 * simultâneas é respeitado (senão a rajada volta) e a ordem do resultado
 * acompanha a da entrada (senão um consumidor que casa por índice passa a
 * receber o dado do vizinho, em silêncio).
 */

import './alias.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { mapWithConcurrency } = await import('../src/lib/concurrency.ts');

test('nunca passa do teto de simultâneas', async () => {
  let ativos = 0;
  let pico = 0;
  await mapWithConcurrency(Array.from({ length: 40 }, (_, i) => i), 6, async () => {
    ativos += 1;
    pico = Math.max(pico, ativos);
    await new Promise((r) => setTimeout(r, 3));
    ativos -= 1;
  });
  assert.equal(pico, 6);
});

test('a ordem do resultado é a da entrada, mesmo terminando fora de ordem', async () => {
  const itens = Array.from({ length: 25 }, (_, i) => i);
  // Os primeiros demoram MUITO mais: sem guardar por índice, eles chegariam
  // ao fim do array e o resultado sairia embaralhado.
  const out = await mapWithConcurrency(itens, 6, async (n) => {
    await new Promise((r) => setTimeout(r, n < 6 ? 40 : 1));
    return n * 2;
  });
  assert.deepEqual(out, itens.map((n) => n * 2));
});

test('lista vazia devolve vazio sem chamar a função', async () => {
  let chamadas = 0;
  const out = await mapWithConcurrency([], 6, async () => {
    chamadas += 1;
    return 1;
  });
  assert.deepEqual(out, []);
  assert.equal(chamadas, 0);
});

test('limite maior que a lista não cria worker sobrando', async () => {
  let ativos = 0;
  let pico = 0;
  await mapWithConcurrency([1, 2, 3], 50, async () => {
    ativos += 1;
    pico = Math.max(pico, ativos);
    await new Promise((r) => setTimeout(r, 5));
    ativos -= 1;
  });
  assert.equal(pico, 3);
});

test('limite zero ou negativo ainda roda, em série', async () => {
  // Vale mais rodar devagar que não rodar: um limite inválido vindo de
  // configuração não pode deixar a carteira sem cotação nenhuma.
  const out = await mapWithConcurrency([1, 2, 3], 0, async (n) => n * 10);
  assert.deepEqual(out, [10, 20, 30]);
});

test('cada item recebe o próprio índice', async () => {
  const vistos = await mapWithConcurrency(['a', 'b', 'c'], 2, async (item, index) =>
    `${index}:${item}`
  );
  assert.deepEqual(vistos, ['0:a', '1:b', '2:c']);
});
