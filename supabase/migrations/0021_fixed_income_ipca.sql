-- IPCA+ entra no indexador da renda fixa.
--
-- É o modelo que a migration 0017 previu ("daí o enum já nascer enum"): CDB,
-- LCI, CRI e debênture "IPCA + X% ao ano" usam a MESMA coluna do prefixado
-- (`rate_percent`) — a taxa contratada é a real, e o IPCA vem da série 433 do
-- Banco Central em tempo de leitura, como o CDI. Nada novo para gravar.
--
-- ATENÇÃO AO APLICAR: `alter type ... add value` não pode ter o valor novo
-- USADO na mesma transação que o criou. A constraint abaixo compara
-- `index_kind::text` de propósito — como texto, `'ipca'` nunca vira literal do
-- enum, e os dois comandos passam a poder rodar juntos. Se preferir, rodar em
-- dois passos.

alter type public.fixed_income_index add value if not exists 'ipca';

alter table public.fixed_income_positions
  drop constraint fixed_income_rate_matches_index;

-- IPCA+ exige a taxa real e não aceita percentual do CDI — mesma forma do
-- prefixado. O que muda é só o rótulo do enum.
alter table public.fixed_income_positions
  add constraint fixed_income_rate_matches_index check (
    (index_kind::text = 'cdi' and index_percent is not null and rate_percent is null)
    or
    (index_kind::text in ('prefixado', 'ipca') and rate_percent is not null and index_percent is null)
  );
