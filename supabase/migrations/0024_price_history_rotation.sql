-- Carimbo de quando o histórico de 30 pregões de cada ativo foi buscado.
--
-- `syncPriceHistory` sempre ordenou por `volume desc` e pegou os N primeiros.
-- Com o cron em 200 e o catálogo em 787, isso quer dizer que os MESMOS 200
-- ativos mais líquidos eram rebuscados todo dia e os outros 587 nunca — quem
-- ficou com histórico veio de execuções manuais e foi envelhecendo em silêncio.
--
-- Não incomodava enquanto o histórico servia só à sparkline da tabela de preço
-- teto, que é enfeite de linha. Passou a incomodar em 2026-08-26, quando o
-- Radar de Aporte passou a varrer o catálogo: metade da nota dele é a posição
-- do preço na faixa dos 30 pregões, e faixa velha é leitura errada — não
-- ausente, ERRADA, que é pior, porque a tela não tem como saber.
--
-- Com o carimbo a sincronização passa a pegar os mais DESATUALIZADOS primeiro,
-- e o catálogo inteiro roda em ~4 dias no limite atual. É o mesmo remédio que
-- `fundamentals_updated_at` (migration 0007) aplicou ao mesmo problema: lá três
-- sincronizações escreviam na mesma tabela e o `updated_at` deixou de dizer o
-- que a regra de frescor precisava saber.
alter table public.companies
  add column if not exists price_history_updated_at timestamptz;

comment on column public.companies.price_history_updated_at is
  'Quando price_history foi buscado pela última vez. Ordena a rotação da sincronização: nulo primeiro, depois o mais antigo.';

-- Quem já tem histórico recebe o carimbo de agora: foi buscado hoje, na carga
-- que cobriu 771 dos 787 ativos. Sem isso a primeira rodada com a ordenação
-- nova trataria todo mundo como igualmente velho e a rotação começaria torta.
update public.companies
   set price_history_updated_at = now()
 where price_history is not null
   and price_history_updated_at is null;

-- O índice serve exatamente à consulta da sincronização: os mais velhos
-- primeiro, com os que nunca foram buscados na frente de todos.
create index if not exists companies_price_history_rotation_idx
  on public.companies (price_history_updated_at nulls first)
  where asset_type in ('stock', 'fii');
