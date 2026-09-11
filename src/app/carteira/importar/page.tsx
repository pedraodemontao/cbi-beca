import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { BottomNav } from '@/components/layout/bottom-nav';
import { B3ImportForm } from '@/components/carteira/b3-import-form';

export const metadata = {
  title: 'Importar da B3 · Central CBI',
};

/**
 * Importar a carteira do extrato da B3.
 *
 * Pedido da Beca em 2026-08-26: "a própria pessoa puxar a carteira dela, os
 * ativos que ela tem cadastrados no CPF". A integração automática existe — a
 * B3 tem API de Área do Investidor, é o que o Investidor 10 usa — mas é
 * contrato B2B com licença paga, decisão comercial e não de código. Isto
 * resolve a dor real (cadastrar ativo por ativo) sem contrato, sem mensalidade
 * e sem tocar em credencial.
 */
export default async function ImportarPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  return (
    <>
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-5 pb-28 pt-8 sm:pb-8">
        <header>
          <h1 className="text-[clamp(1.9rem,6.5vw,2.4rem)] font-extrabold tracking-tight">
            Importar da B3
          </h1>
          <p className="micro-hint">
            Envie o extrato de movimentação e as compras viram posições na
            carteira, com preço médio e data já calculados.
          </p>
        </header>

        <B3ImportForm />

        <p className="micro-hint">
          {/* `inline-block py-2` põe o alvo em 36px, o piso do app: como link de
              texto puro ele media 17,5px, metade do necessário para o dedo. */}
          <Link
            href="/carteira/importar/investidor10"
            className="inline-block py-2 font-bold text-primary underline"
          >
            Importar do Investidor 10
          </Link>{' '}
          ·{' '}
          <Link
            href="/carteira"
            className="inline-block py-2 font-bold text-primary underline"
          >
            Voltar para a carteira
          </Link>
        </p>
      </main>
      <BottomNav />
    </>
  );
}
