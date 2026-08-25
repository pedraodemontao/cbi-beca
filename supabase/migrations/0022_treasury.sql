-- Tesouro Direto: catálogo público de títulos + posições da aluna.
--
-- POR QUE DUAS TABELAS NOVAS, e não um valor a mais no que já existe.
--
-- `fixed_income_positions` guarda principal + taxa contratada e calcula o
-- saldo pela CURVA. É o modelo certo para CDB e LCI, que não têm preço
-- público. Título público tem: o Tesouro divulga o PU de compra e de recompra
-- de cada papel todo dia útil. Guardar um Tesouro como principal + taxa
-- jogaria fora exatamente o dado que existe — e num IPCA+ longo a curva e a
-- recompra divergem em dois dígitos percentuais, que é o número que decide se
-- vale vender antes.
--
-- `positions` tem ticker, quantidade e preço médio, que o Tesouro também tem
-- — mas lá a cotação vem da brapi ou da CoinGecko, e não há onde pôr
-- vencimento, IR regressivo nem taxa de custódia. Os três decidem quanto a
-- pessoa recebe de fato.
--
-- Aplicado em produção em 2026-08-24.

create type public.treasury_kind as enum (
  'selic',
  'prefixado',
  'prefixado_semestral',
  'ipca',
  'ipca_semestral',
  'igpm_semestral',
  'educa',
  'renda'
);

-- ---------------------------------------------------------------------------
-- Catálogo: um registro por título vivo, com o preço da última data-base.
-- ---------------------------------------------------------------------------

create table public.treasury_bonds (
  -- 'SELIC-2029', 'IPCAJS-2035'. Tipo + ano do vencimento, que é como o
  -- Tesouro nomeia o produto na plataforma e como a corretora mostra no
  -- extrato. Ver `bondCode` em `lib/treasury.ts` para o risco de colisão
  -- (dois vencimentos do mesmo tipo no mesmo ano) e como a ingestão o recusa.
  code text primary key check (code ~ '^[A-Z]+-[0-9]{4}$'),
  name text not null,
  kind public.treasury_kind not null,
  matures_on date not null,

  -- Taxas anuais em % (7.94 = 7,94% a.a.). O Selic vem perto de zero: ali a
  -- taxa é o ÁGIO sobre a Selic, não o rendimento.
  rate_buy numeric(8, 4),
  rate_sell numeric(8, 4),

  -- Preço unitário em reais. `unit_price_sell` é o de recompra — é ele que
  -- marca a posição a mercado.
  unit_price_buy numeric(18, 6),
  unit_price_sell numeric(18, 6),

  -- Dia a que os preços se referem. A tela PRECISA exibir: o Tesouro publica
  -- em dia útil, então na segunda de manhã o preço à vista é o de sexta, e
  -- sem a data a pessoa acha que é de agora.
  reference_date date not null,

  updated_at timestamptz not null default now(),

  -- Dois papéis do mesmo tipo não podem vencer no mesmo dia, e o par é a
  -- identidade real do título — o `code` é uma abreviação dela. Sem este
  -- unique, um `code` recalculado diferente criaria duplicata silenciosa.
  constraint treasury_bonds_kind_maturity_unique unique (kind, matures_on)
);

create index treasury_bonds_matures_on_idx on public.treasury_bonds (matures_on);

alter table public.treasury_bonds enable row level security;

-- Catálogo é público para quem está logado, como `companies`. Escrita é
-- exclusiva do cron, que usa service role e não passa por policy.
create policy "treasury_bonds_select" on public.treasury_bonds
  for select to authenticated using (true);

create trigger treasury_bonds_set_updated_at
  before update on public.treasury_bonds
  for each row
  execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Posições da aluna.
-- ---------------------------------------------------------------------------

create table public.treasury_positions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,

  -- RESTRICT e não CASCADE: o catálogo é reescrito pelo cron a cada rodada, e
  -- um título que saia da lista não pode levar junto a posição de quem o tem.
  -- Com RESTRICT, a tentativa falha alto em vez de apagar dado da aluna.
  bond_code text not null references public.treasury_bonds (code) on delete restrict,

  -- O Tesouro vende fração de título, mínimo 0,01. Daí a escala decimal.
  quantity numeric(18, 8) not null check (quantity > 0),

  -- Preço médio pago por título. Separado da quantidade porque é assim que a
  -- corretora informa, e porque é o que permite marcar a mercado depois.
  avg_unit_price numeric(18, 6) not null check (avg_unit_price > 0),

  -- OBRIGATÓRIA, ao contrário de `positions.purchase_date`. A alíquota do IR
  -- cai com o tempo de aplicação (22,5% até 180 dias, 15% depois de 720), e
  -- sem a data não há como dizer quanto sobra — que é justamente o número que
  -- esta tela existe para mostrar. Em `positions` a data é opcional porque
  -- ação não tem IR regressivo.
  purchased_on date not null,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- Comprar depois de hoje não existe; o resto da validação é do formulário.
  constraint treasury_positions_purchase_not_future check (purchased_on <= current_date)
);

create index treasury_positions_user_id_idx on public.treasury_positions (user_id);

alter table public.treasury_positions enable row level security;

create policy "treasury_positions_select" on public.treasury_positions
  for select to authenticated using (auth.uid() = user_id);

create policy "treasury_positions_insert" on public.treasury_positions
  for insert to authenticated with check (auth.uid() = user_id);

create policy "treasury_positions_update" on public.treasury_positions
  for update to authenticated using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "treasury_positions_delete" on public.treasury_positions
  for delete to authenticated using (auth.uid() = user_id);

create trigger treasury_positions_set_updated_at
  before update on public.treasury_positions
  for each row
  execute function public.set_updated_at();
