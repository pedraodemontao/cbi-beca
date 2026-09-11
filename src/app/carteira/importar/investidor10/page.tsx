import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { BottomNav } from '@/components/layout/bottom-nav';
import { Investidor10ImportForm } from '@/components/carteira/investidor10-import-form';

export const metadata = {
  title: 'Importar do Investidor 10 · Central CBI',
};

/**
 * Trazer a carteira do Investidor 10 pelo link público.
 *
 * Pedido do Pedro em 2026-09-10: muita aluna já tem tudo cadastrado lá, e
 * refazer o cadastro aqui é o atrito que afasta. O caminho é o mesmo do
 * extrato da B3 — passo único, revisão no meio, nada de credencial de outra
 * plataforma —, e a importação é PARCIAL por construção: Tesouro, renda fixa e
 * ativo em dólar não têm lugar aqui, e a data de compra não vem no link
 * público. Os dois limites aparecem na tela antes de gravar.
 */
export default async function ImportarInvestidor10Page() {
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
            Importar do Investidor 10
          </h1>
          <p className="micro-hint">
            Cole o link da sua carteira pública e os ativos vêm para cá, com
            quantidade e preço médio.
          </p>
        </header>

        <Investidor10ImportForm />

        <p className="micro-hint">
          {/* Mesmo alvo de 36px do importador da B3: como link de texto puro
              ele mediria 17,5px, metade do necessário para o dedo. */}
          <Link
            href="/carteira/importar"
            className="inline-block py-2 font-bold text-primary underline"
          >
            Importar o extrato da B3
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
