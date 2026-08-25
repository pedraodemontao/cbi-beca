import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getPositionQuotes } from '@/lib/quotes';
import {
  fetchCeilingAssets,
  fetchAppliedOverrides,
  fetchPriceHistory,
  buildCeilingMap,
} from '@/lib/ceiling-data';
import { readPortfolio } from '@/lib/contribution-radar';
import { BottomNav } from '@/components/layout/bottom-nav';
import { InfoNote } from '@/components/shared/info-note';
import { ContributionList } from '@/components/aporte/contribution-list';
import type { PositionRow } from '@/types/portfolio';

/**
 * Radar de Aporte: onde o próximo aporte encontra o melhor ponto de entrada
 * dentro da carteira que a pessoa já tem.
 *
 * Roda só sobre os ativos DELA, e não sobre o catálogo: a pergunta é "onde eu
 * ponho o dinheiro deste mês", que é de quem já tem posição. Quem procura
 * ativo novo tem a tabela de preço teto ordenada por margem.
 *
 * Fora da barra de navegação de propósito — com oito destinos sobram ~45px por
 * item a 375px, e um nono deixaria menos do que o rótulo "Notícias" ocupa.
 * Entra pela carteira, que é de onde a pergunta nasce.
 */
export default async function AportePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  const { data: rows } = await supabase.from('positions').select('*');
  const positions = (rows ?? []) as PositionRow[];

  // Cripto fica de fora: não tem preço teto (não há lucro nem distribuição), e
  // metade da leitura seria sempre nula. Renda fixa e Tesouro também não
  // entram — nem estão em `positions`.
  const eligible = positions.filter(
    (position) => position.asset_type === 'stock' || position.asset_type === 'fii'
  );
  const tickers = [...new Set(eligible.map((position) => position.ticker))];

  const [{ quoteMap }, ceilingAssets, overrides, histories] = await Promise.all([
    getPositionQuotes(eligible),
    fetchCeilingAssets(supabase, { tickers }),
    fetchAppliedOverrides(supabase),
    fetchPriceHistory(supabase, tickers),
  ]);

  const ceilings = buildCeilingMap(ceilingAssets, overrides);
  const byTicker = new Map(ceilingAssets.map((asset) => [asset.ticker, asset]));

  const readings = readPortfolio(
    tickers.map((ticker) => {
      const asset = byTicker.get(ticker);
      return {
        ticker,
        name: asset?.name ?? ticker,
        // Preço ao vivo; o do catálogo é o plano B, como no resto do app.
        price: quoteMap.get(ticker)?.regularMarketPrice ?? asset?.price ?? null,
        ceiling: ceilings.get(ticker) ?? null,
        priceHistory: histories.get(ticker) ?? null,
      };
    })
  );

  const logos = new Map(ceilingAssets.map((asset) => [asset.ticker, asset.logoUrl]));
  const curated = new Set(
    [...overrides.values()]
      .filter((override) => override.chosenMethod !== null)
      .map((override) => override.ticker)
  );

  return (
    <>
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-5 pb-28 pt-8 sm:pb-8">
        <header>
          <h1 className="text-[clamp(1.9rem,6.5vw,2.4rem)] font-extrabold tracking-tight">
            Radar de Aporte
          </h1>
          <p className="micro-hint">
            Entre os ativos que você já tem, quais estão com mais desconto sobre
            o preço teto e mais perto da mínima do último mês.
          </p>
        </header>

        {readings.length === 0 ? (
          <InfoNote>
            O radar compara ações e fundos listados da sua carteira. Cadastre
            seus ativos em{' '}
            <Link href="/carteira" className="font-bold underline">
              Carteira
            </Link>{' '}
            para ver a leitura.
          </InfoNote>
        ) : (
          <>
            <ContributionList readings={readings} logos={logos} curated={curated} />

            <InfoNote title="Como a nota é calculada">
              <p>
                Duas leituras, com o mesmo peso. O{' '}
                <strong className="font-bold text-foreground">desconto</strong> é
                a margem de segurança sobre o preço teto — quanto a cotação está
                abaixo dele. A{' '}
                <strong className="font-bold text-foreground">
                  posição no mês
                </strong>{' '}
                é onde o preço de hoje está entre a mínima e a máxima dos
                últimos 30 pregões: 0% significa fechar na mínima do período.
              </p>
              <p className="mt-2">
                Os pesos são iguais por decisão, não por otimização: nada nos
                dados justifica dizer que uma leitura vale mais que a outra, e
                um peso escolhido a dedo viraria um número com cara de ciência.
              </p>
              <p className="mt-2">
                {/* A limitação da janela precisa estar na tela, não só no
                    código: 30 pregões é o que `companies.price_history` guarda,
                    e janela curta satura nos extremos. */}
                <strong className="font-bold text-foreground">
                  A janela do momento é de 30 pregões
                </strong>{' '}
                — cerca de um mês e meio. Ela responde &ldquo;caiu
                recentemente?&rdquo;, e não &ldquo;está barata no ano?&rdquo;.
                Um papel que cai três dias seguidos marca perto de 0% sem estar
                descontado de verdade; é por isso que o desconto sobre o teto
                entra junto, e por isso que o Radar do Ibovespa usa 252 pregões
                para falar do índice.
              </p>
            </InfoNote>

            <p className="micro-hint">
              ⚠️{' '}
              <span aria-hidden="true" className="sr-only">
                Aviso.
              </span>
              A nota descreve desconto e posição de preço — nada além disso
              entra na conta. Não considera o resultado da empresa daqui para a
              frente, nem constitui recomendação de compra ou venda: a decisão é
              sempre de quem investe.
            </p>
          </>
        )}
      </main>
      <BottomNav />
    </>
  );
}
