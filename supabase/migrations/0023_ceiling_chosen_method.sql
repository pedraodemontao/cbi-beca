-- O método de preço teto escolhido pela curadoria, por ativo.
--
-- Pedido do Pedro em 2026-08-24: a Beca abre a página de um ativo, vê os
-- tetos lado a lado (6%, 8%, 10%, Graham, Gordon) e marca qual deles é O teto
-- daquela empresa. A escolha vira o número em destaque para todas as alunas,
-- com o selo "Preço Teto Comunidade CBI".
--
-- POR QUE AQUI, e não em tabela nova: `ceiling_overrides` já é a tabela do
-- "palpite sobre este ticker", já tem o escopo global da Beca (`user_id` nulo,
-- migration 0012) e já tem o unique que faz o upsert cair na linha certa. Um
-- ajuste de payout e uma escolha de método são a mesma natureza de dado — a
-- opinião da curadoria sobre um ativo — e separar exigiria resolver
-- precedência entre duas tabelas na hora de aplicar.
--
-- A coluna é NULA por padrão: sem escolha, vale o método padrão do app (o
-- yield de 6%, que é por onde `headlineMargin` ordena a tabela hoje). Ou seja,
-- nada muda para os ~690 ativos sem marcação.

create type public.ceiling_method as enum (
  -- Os três yields que a tabela e o card exibem lado a lado (TARGET_YIELDS).
  'yield_6',
  'yield_8',
  'yield_10',
  'graham',
  'gordon',
  -- Fundo não tem lucro por cota: o teto dele sai da distribuição paga, num
  -- yield só. Fica no mesmo enum porque a escolha é sobre o MESMO conceito —
  -- qual número é o teto — e um enum por tipo de ativo obrigaria toda leitura
  -- a saber de qual coluna ler.
  'fii_yield'
);

alter table public.ceiling_overrides
  add column chosen_method public.ceiling_method;

comment on column public.ceiling_overrides.chosen_method is
  'Qual teto a curadoria considera O teto deste ativo. Nulo = usa o padrão do app (yield de 6%). Só tem efeito de "Preço Teto Comunidade CBI" quando user_id é nulo (escopo global).';

-- Uma linha existe para ajustar alguma coisa. Antes desta coluna, uma linha
-- com payout, manual_profit e manual_dividends_12m todos nulos não fazia
-- sentido e não era criada; agora `chosen_method` sozinho é motivo válido, e a
-- constraint impede que a limpeza de um ajuste deixe linha órfã sem nenhum
-- conteúdo.
alter table public.ceiling_overrides
  add constraint ceiling_overrides_not_empty check (
    payout is not null
    or manual_profit is not null
    or manual_dividends_12m is not null
    or chosen_method is not null
  );
