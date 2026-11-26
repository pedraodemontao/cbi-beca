<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# beca-carteira

Ferramenta web de acompanhamento de carteira de investimentos (ações B3 + FIIs) com chat de IA na persona da Beca Alcântara. Sem integração automática de custódia — a aluna cadastra as posições, à mão ou importando o extrato da B3.

## Stack

Next.js 16 (App Router, TypeScript, `src/`), Tailwind v4, Supabase (Auth + Postgres + RLS), brapi.dev (catálogo e cotação), bolsai (fundamentos da CVM), Anthropic (chat). Deploy: Vercel (**plano Hobby**).

## COMECE AQUI — o que está pendente (atualizado em 2026-08-26)

> **Quadro no Trello:** https://trello.com/b/eolDBsMM/roadmap-central-cbi
> Criado em 2026-08-19 a partir desta seção — é o índice consultável (feito ·
> backlog · ideias · QA), com uma coluna de **decisões de NÃO fazer**. Este
> arquivo continua sendo a fonte de verdade do PORQUÊ; o quadro responde
> "isso já tem?" sem abrir código. Ao fechar um item, atualizar os dois.


Lista viva, na ordem em que vale atacar. O detalhe de cada item está mais
abaixo neste arquivo, na seção indicada. **Ao fechar um item, risque aqui e
atualize a data do título** — é o que mantém a lista confiável para a próxima
máquina.

### A · Precisa do Pedro, não é código

1. ~~**SMTP próprio.**~~ Fechado em 2026-08-18: Resend, R$ 0, e-mails em
   pt-BR, limite 30/hora, convite e recuperação conferidos contra a produção.
   → *"SMTP próprio pela Resend"*
   - ~~**1b · Ligar o webhook da Kiwify.**~~ Feito em 2026-08-18: webhook
     criado no painel (URL `https://www.centralcbi.site/api/webhooks/kiwify`)
     e `KIWIFY_WEBHOOK_TOKEN` em produção na Vercel. **Fica de olho:** a
     primeira compra real vai mostrar o payload verdadeiro em `access_events`
     — se a linha sair `ignored` com "sem os campos de um evento de venda", o
     formato difere do reconstituído e `parseKiwifyEvent` precisa de ajuste.
     → *"Webhook da Kiwify"*
2. **Rotacionar o `SUPABASE_ACCESS_TOKEN`.** Está no ambiente do shell, é
   token de CONTA, e qualquer processo local reconfigura o Supabase inteiro.
   Vale mais ainda com duas máquinas. **Agora vale mais ainda:** com o Supabase
   Pro (assinado em 2026-08-24) a conta tem custo variável, e o token também
   cria projeto e muda plano. → *mesma seção*
3. **Lista de cripto:** 30 moedas, manual. Se aluna pedir uma que falta,
   ampliar são duas linhas em `lib/coingecko.ts`. Perguntar à Beca se alguém
   já reclamou. → *"Cripto, e a colisão de sigla"*
4. **`CPTS`** — ticker sem número cadastrado por uma aluna, não existe, sem
   cotação. Corrigir pra `CPTS11`, deixar, ou avisar? Decisão do Pedro.

### B · Feature — o que a Beca pediu e falta

5. ~~**IPCA+ na renda fixa.**~~ Fechado em 2026-08-19: terceiro valor do
   enum, composição mensal pro-rata com projeção do mês sem divulgação,
   migration 0021 em produção, 9 testes versionados. → *"IPCA+ na renda fixa"*
6. ~~**Tesouro Direto.**~~ Fechado em 2026-08-24: 58 títulos com marcação a
   mercado, IR regressivo e custódia da B3, migration 0022 em produção, 17
   testes versionados. O obstáculo dos crons foi resolvido encaixando a
   sincronização no `market` (custa 5s), não com `pg_cron`. → *"Tesouro Direto"*
7. ~~**Webhook da Kiwify.**~~ Código fechado em 2026-08-18: assinatura
   HMAC validada, idempotente por `(order_id, evento)`, trilha em
   `access_events`, testado ponta a ponta contra o dev server e o banco de
   produção. O que resta é o item 1b (painel + variável). → *"Webhook da Kiwify"*

### C · Dívida técnica que vai cobrar

8. ~~**`syncDividends` apaga antes de inserir, sem transação.**~~ Fechado em
   2026-08-18: função SQL `replace_dividend_payments` (migration 0020, em
   produção) faz delete+insert por ticker em subtransação; ticker recusado
   volta ao que era e sai nomeado em `paymentsFailed`. → *"Substituição atômica dos proventos"*
9. ~~**`/preco-teto` manda ~469 kB por pageview.**~~ Fechado em 2026-08-24. O
   número era o DESCOMPRIMIDO: na rede eram 62 kB, e o corte do `priceHistory`
   levou a 40 kB. → *"O payload do preço teto"*
10. **Snapshot e `getQuote` fazem fan-out sem limite de concorrência.** Não
    dói com 51 alunas; é o que aparece quando o tráfego chegar. → *mesma seção*
11. ~~**Setores da aba Ações em inglês.**~~ Fechado em 2026-08-24:
    `lib/sector.ts` traduz os 20 baldes da brapi, e o rótulo passou a valer
    também no resumo e na calculadora de ação. → *"Setor em português"*
12. ~~**A revogada não vê explicação.**~~ Fechado em 2026-08-18: `user_banned`
    no login vira "Este acesso está suspenso…". → *"Webhook da Kiwify"*

### D · Verificação — nunca visto em aparelho real

13. Notícias, radar, comparador, tema claro e o card mobile de Fundos com 3
    células: tudo QA em Chrome desktop + iframe de 375px. **Ninguém abriu num
    celular de verdade.** → *"Pendências conhecidas"*
14. **PWA instalado tem casca escura no tema claro.** Splash e barra de status
    não acompanham a escolha. → *mesma seção*

### E · Anotado, não urgente

15. Rampa categórica em 6 cores; a 7ª precisa remedir o conjunto inteiro.
16. Renda fixa PRIVADA sem marcação a mercado (só curva — a tela diz) e sem
    carência. O Tesouro Direto tem, porque para ele existe preço público.
17. Radar com fonte única (Yahoo), sem rede de segurança.
18. `syncCatalog` só upserta, nunca remove.
19. Fiagro e FI-Infra fora do catálogo da brapi.

**Sugestão de ordem para começar:** B está zerada. Sobrou **10** (fan-out sem
limite de concorrência) em C, e **13/14** em D — o QA em aparelho real, que
ninguém nunca fez e que agora tem mais telas para cobrir (Tesouro Direto,
Radar de Aporte e a importação da B3).

**Aberto desde 2026-08-26, e depende de terceiro:** nenhum extrato REAL da B3
passou pelo importador — o formato foi reconstituído de parser público. Pedir um
arquivo ao Pedro ou à Beca antes de anunciar a função para a turma. Ver "A
carteira vem da B3".

## Decisões registradas

- **Next 16 usa `src/proxy.ts`** (rename de middleware): export `proxy()` + **`config`**. Helper em `src/lib/supabase/proxy.ts`. Esta linha dizia `proxyConfig` até 2026-08-14, e estava errada — ver "O matcher do proxy nunca valeu".
- **Código em inglês, UI em português.** Colunas do banco em `snake_case` inglês (`avg_price`, `asset_type`), tipos TS em `camelCase`.
- **`asset_type` enum `('stock','fii')`** — 'fii' é nome próprio, mantido.
- **`profiles.id` = `auth.users.id`** (PK e FK juntas, convenção Supabase). Profile criado por trigger no signup.
- **`positions` sem unique(user_id, ticker)** — permite múltiplos lotes do mesmo ticker.
- **Preço/indicador de mercado NUNCA vai pro banco** — sempre ao vivo da brapi com cache via `fetch` + `next: { revalidate }` (quote 2min, statistics/historical 1h, dividends 6h, tickers 24h).
- **brapi só server-side** (`server-only` em `src/lib/brapi.ts`), token via header Bearer. Falha → retorna `null`, UI mostra "dado indisponível".
- **Shapes da brapi v2 validados com token real (2026-08-03):** payload vem em `results[0].data` (quote, statistics, historical) e em `results[0].data.cashDividends` (dividendos de ação); `/v2/fii/dividends` foge do padrão e devolve `{ dividends: [...] }` achatado. `/v2/tickers` devolve `results[]` com `assetType` (`stock` | `fund`) + `subType` (`fii`) — não existe campo `type`.
- **Limites do plano free da brapi (medidos em 2026-08-03):**
  - **1 ticker por requisição** (`QUOTES_PER_REQUEST_EXCEEDED` em lote). `getQuote` faz fan-out com `Promise.all`; ticker que falha some do resultado sem derrubar os demais.
  - **`historical` só aceita `1d`, `5d`, `1mo`, `3mo`** — daí o tipo `HistoricalRange` restrito. Pedir `6mo`+ dá `INVALID_RANGE`.
  - **`statistics` (módulo `defaultKeyStatistics`) devolve 403** para tickers comuns.
  - **PETR4, MGLU3, VALE3 e ITUB4 são tickers de sandbox** com acesso total (statistics e ranges longos funcionam). Ao testar indicadores, usar um deles — o resto do catálogo só responde `quote`, `historical` curto e `dividends`.
  - Consequência: `/carteira` e `/resumo` funcionam com qualquer ticker; a página de ativo mostra indicadores só nos de sandbox (ou com plano pago). Todos os componentes degradam com mensagem em pt-BR, sem quebrar.
- **Chaves:** anon key do Supabase é pública por design (RLS protege). `SUPABASE_SERVICE_ROLE_KEY`, `BRAPI_TOKEN`, `BOLSAI_API_KEY`, `ANTHROPIC_API_KEY`, `CRON_SECRET` só server-side.
- **Persona do chat** em `prompts/system.md` — derivada das seções VOZ + PROIBIDO de `beca-painel/api/_beca.js` (sem o FORMATO de Reels). Regra inegociável: IA nunca recomenda comprar/vender/manter; nunca calcula números (recebe prontos via `CONTEXTO_CARTEIRA`).
- **Formulários via Server Actions + `useActionState`** (validação Zod nos dois lados). React Hook Form entra só se algum form crescer em complexidade.
- **O produto se chama CENTRAL CBI** (rebrand de 2026-08-06, era "Carteira da Beca"). A **Beca continua sendo a voz** — chat, dicas e tom são dela; CBI é a marca do sistema. Por isso existem dois símbolos: `BrandMark` (a logo — hexágono em ouro com o monograma e a seta de alta, institucional) e `BecaAvatar` (disco cheio com "B", pessoa). O `BrandMark` era monograma em texto até a logo em arquivo chegar, em 2026-08-11.
- **Direção visual: preto, ouro e verde de detalhe.** Fundo `#08080A`, card `#141419`, ouro `#D6A93C` (marca), verde `#3FBF87` (alta), coral `#F0705F` (queda), texto `#F4F1E8`. Fonte **Plus Jakarta Sans** (mantida: serifa de luxo prejudica leitura de número). O escuro é a direção de origem; desde 2026-08-11 existe tema claro por escolha da usuária — mas **sem `light:`/`dark:` variants**, a troca é toda na camada semântica.
- **No escuro a separação de superfície NÃO vem da luz.** Preto e card diferem só 1,09:1 — abaixo do que o olho separa. Quem desenha o card é a **borda** (`#2E2E38`), e é por isso que `.card` e `.card-lg` ganharam `border` nesta direção. Sombra vira profundidade, não delimitação.
- **Contraste medido, não estimado:** todo texto sobre o fundo em que aparece está em 4,5:1 no mínimo, a maioria acima de 7:1. Ouro sobre preto 9,15:1; preto sobre ouro 9,15:1; verde 8,59:1; coral 6,85:1.
- **Design system em 3 camadas no `globals.css`**: primitivos `--cbi-*` → semânticos (`--background`, `--primary`…) → utilities via `@theme inline` do Tailwind v4. **Nunca usar hex solto em componente** — sempre classe de token (`bg-surface`, `text-positive`, `border-border`…).
- **Princípio da direção: didática embutida.** Todo número importante leva `.micro-label` (rótulo) + `.micro-hint` (explicação em voz de amiga: "quanto teu dinheiro vale hoje, tudo somado"). Posição em queda mostra acolhimento, não alarme.
- **Classes de componente:** `.card`, `.card-lg`, `.field`, `.btn-primary`, `.btn-ghost`, `.chip`/`.chip-up`/`.chip-down`, `.micro-label`, `.micro-hint`, `.num` (tabular-nums em todo número).
- **Navegação:** `BottomNav` fixa no mobile (Carteira · Resumo · Chat), vira pill bar centralizada no desktop. Páginas com bottom-nav precisam de `pb-28 sm:pb-8` no main.
- **Semântica de mercado é DESACOPLADA da marca.** Alta = `text-positive` (verde), queda = `text-negative` (coral). Enquanto o verde era a cor primária, `.chip-up` herdava `primary` — quando o ouro virou a marca, isso teria pintado "alta" de dourado. Hoje `.chip-up` sai de `positive-*` e nunca de `primary-*`.
- **Cor de marca nunca vira rótulo de categoria.** O badge de tipo de ativo era `chip-up` (verde) pra ação: ao lado de um número verde, "Ação" lia como "em alta". Ação virou `chip-neutral`, FII ficou no ouro.
- **Ouro tem DOIS tokens: `--primary` é tinta, `--primary-surface` é preenchimento.** Texto, borda e traço usam `text-primary`/`border-primary`; fundo de botão, chip ativo e barra de gráfico usam `bg-primary-surface` com `text-primary-surface-foreground` (preto, nos dois temas). Nunca `bg-primary` — ver "O ouro do tema claro era marrom".
- **Confirmação de e-mail:** rota `/auth/confirm` aceita os dois fluxos (`token_hash` do guia server-side E `?code=` do template padrão PKCE).

## Roadmap (ordem de prioridade)

1. ✅ Fase 1 — setup: scaffold, libs, migration, persona, schemas
2. ✅ Auth (cadastro/login Supabase, server actions, `/auth/confirm`)
3. Onboarding leve — resolvido pelo estado vazio da `/carteira` (BecaTip + CTA), sem tela dedicada
4. ✅ Minha Carteira (cards didáticos com preço ao vivo + form com autocomplete + remover)
5. ✅ Resumo (`/resumo`: KPIs, composição, próximos proventos)
6. ✅ Página de ativo (`/ativo/[ticker]`: gráfico SVG, indicadores traduzidos, proventos)
7. ✅ Chat de IA (`/chat` + `/api/chat`, streaming via `useChat`, disclaimer no topo)

8. ✅ Calculadoras (`/calculadoras`: juros compostos, renda passiva, renda de ação e renda de FII)
9. ✅ Proventos (`/proventos`: total já recebido, mês a mês, quem mais paga)
10. ✅ Notícias (`/noticias`: manchetes de 8 portais via RSS, filtro por carteira)
11. ✅ Radar (`/radar`: posição do Ibovespa na faixa de 252 pregões, gráfico e ponteiro)
12. ✅ Comparador (`/comparar`: 2 a 4 ativos lado a lado + simulação do mesmo aporte)

## Tese do produto (definida em 2026-08-03)

**Montar a carteira e ver os dividendos pingando.** O ângulo de dolarização foi
descartado — ficou fundo de funil demais pra comunicação da Beca. Toda decisão de
produto deve reforçar: cadastrar ativos é fácil, e o provento é a recompensa
visível de quem segura.

- **Proventos recebidos são CALCULADOS, nunca digitados** (`lib/dividend-income.ts`): para cada pagamento anunciado depois da compra, valor = `rate × quantity`. Zero trabalho manual pra usuária.
- Sem `purchase_date`, o cálculo cai no `created_at` — **subestimar é mais honesto que inflar**. A UI avisa e convida a preencher a data.
- `estimatedMonthlyIncome` = o que os ativos pagaram por cota nos últimos 12 meses aplicado à quantidade de hoje ÷ 12.

CRUD de posições completo: adicionar, **editar** e remover. `loading.tsx` em carteira/resumo/ativo; `error.tsx` e `not-found.tsx` na raiz.

- **Posições são consolidadas por ticker na UI** (`groupByTicker` em `lib/portfolio.ts`): duas compras de PETR4 viram um card só, com preço médio ponderado e os lotes expansíveis pra editar/remover individualmente. O banco continua guardando lote a lote.
- **Calculadoras não gravam nada e não chamam API externa.** A de FII recebe o
  catálogo do servidor: escolher o fundo já preenche cotação e rendimento, e é
  por isso que ela não precisa do token da brapi que a versão avulsa pede. As
  três trazem aviso de que simulação não é promessa de retorno.
- **A calculadora de FII NÃO aplica piso de liquidez**, ao contrário da tabela
  de preço teto. Lá o filtro protege um ranking que a usuária percorre sem
  escolher; aqui ela digita um ticker que já conhece, e esconder o fundo que ela
  tem seria pior que mostrar preço defasado — ainda mais com a cotação editável.
  São 285 fundos na lista contra 70 se o piso valesse.
- **O rendimento mensal sai da média de 12 meses, não do último pagamento.** FII
  tem mês gordo e mês magro; um mês isolado engana pros dois lados.
- **A calculadora de ação mostra o valor LÍQUIDO, e é o que nenhuma genérica
  consegue.** JCP tem 15% de IR na fonte e dividendo comum não tem; como
  `dividend_payments` guarda o tipo de cada pagamento, dá pra dizer quanto sobra
  de verdade. Não é detalhe: B3SA3, VBBR3, ABCB4 e HYPE3 pagaram **100% em JCP**
  nos últimos 12 meses, então o que cai na conta é 15% menor que o DY sugere.
  Gráfico e projeção usam o mesmo líquido do número em destaque — bruto num
  lugar e líquido no outro faria a usuária achar que a conta está errada.
- **Os selos de DY saem dos quartis reais do catálogo**, medidos em 2026-08-06
  sobre 134 ações líquidas: 3,11% / 5,59% / 8,20%. Não são faixas chutadas.
- **`getCurrentCdiYearly()` devolve PERCENTUAL (14,15), não razão.** Quem
  consome precisa saber — a primeira versão da calculadora multiplicou por 100 e
  ia anunciar CDI de 1.415%.
- **As logos da brapi são ladrilhos opacos 56×56 com fundo próprio** (a da B3 é
  um quadrado azul-marinho). Não precisam de placa clara atrás; `rounded-full`
  só recorta.
- **CDI/SELIC/IPCA vêm da API pública do Banco Central** (`lib/bcb.ts`, séries SGS 12/11/433) — grátis e sem chave. O `/v2/macro` da brapi é 403 no plano free. Taxas diárias são **compostas**, nunca somadas.
- **Snapshots de patrimônio** (`portfolio_snapshots`, migration 0002): o cron `/api/cron/snapshot` roda 22h UTC em dias úteis (`vercel.json`), usa service role e grava um registro por usuário/dia. RLS dá só SELECT ao dono — escrita é exclusiva do cron. Proteger com `CRON_SECRET` em produção.

## Preço Teto — a função principal (pivô de 2026-08-04)

A plataforma passa a girar em torno de **preço teto**, não da carteira. Referências
que a Beca mandou: aba "Preço Teto Projetado" do Adapta Valuer e o Financial Hub
do Felipe Eduardo. Carteira, resumo e proventos viram abas secundárias.

**Fórmula, decodificada do print e conferida no centavo:**

```
LPA  = lucro ÷ qtd de ações
DPA  = LPA × payout            (payout editável, padrão 60%)
PT   = DPA ÷ yield desejado    (6%, 8%, 10%) → arredonda pro múltiplo de R$ 0,50
margem = (PT − cotação) ÷ cotação
```

O arredondamento pra R$ 0,50 não é enfeite: sem ele as margens não batem com as
plataformas de referência. Graham = √(22,5 × LPA × VPA); Gordon = D₁ ÷ (k − g).

- **`lib/ceiling-price.ts` é 100% função pura** — sem rede, sem banco. É o que
  permite recalcular a tabela inteira no client quando a usuária mexe no payout.
  Empresa no prejuízo devolve `null`, nunca preço teto negativo.
- **Fonte de fundamentos é a bolsai** (`lib/bolsai.ts`), não a brapi. O plano free
  da brapi dá 403 em `defaultKeyStatistics` fora do sandbox, e o Startup (R$ 99,99)
  também não inclui o módulo — sem `sharesOutstanding` a única saída seria
  aproximar por `marketCap ÷ preço`, que **erra 7,67%** e move o preço teto de
  PETR4 de R$ 84,00 pra R$ 78,00. bolsai Pro custa R$ 49/mês contra R$ 116,66 da
  brapi Pro e cobre small cap (AXIA3 responde normal, sem sandbox).
- **Unidades da bolsai (medidas em 2026-08-04):** `net_income`, `equity`,
  `net_revenue`, `ebitda` vêm em **milhares de reais** (convenção CVM);
  `close_price` e `market_cap` vêm em **reais**. `lib/bolsai.ts` normaliza tudo
  pra reais na ingestão — nenhum consumidor deve reconverter.
- **`/fundamentals/{ticker}` não aceita lote**: uma requisição por ticker. Por isso
  a sincronização ordena por valor de mercado — se a cota do dia acabar no meio,
  as empresas que a usuária procura já estão no banco. Free = 200 req/dia,
  Pro = 10.000.
- **Exceção consciente à regra "preço nunca vai pro banco":** `companies` guarda
  cotação porque ranquear 400 ativos ao vivo a cada pageview é inviável. É cache
  com carimbo (`price_updated_at`), não verdade — a tela usa preço ao vivo e só
  cai pro valor gravado quando a brapi não responde.
- **`brapi /quote/list` é o catálogo** — endpoint v1 (não existe na v2), único que
  o plano free serve em lote: 2.000 ativos com setor, logo e cotação numa
  requisição só. 748 ações, 588 FIIs, 664 BDRs.
- **Vercel Hobby permite só 2 crons por projeto**, 1×/dia. Daí `/api/cron/market`
  rodar catálogo **e** fundamentos em sequência (`lib/market-sync.ts`), com
  `/api/cron/catalog` e `/api/cron/fundamentals` sobrando pra depuração manual.
- **Defasagem é inerente:** `reference_date` da CVM em 04/08/2026 ainda era
  2026-03-31. A UI **precisa** exibir a data do balanço, senão a usuária acha que
  o lucro é de hoje.
- **Lucro TTM distorce em cíclica e banco:** PETR4 projeta D/Y de 11,82% por causa
  de não-recorrente. Precisa de flag de outlier antes de a tabela ir pro ar.
- **`ceiling_overrides` usa `unique nulls not distinct (user_id, ticker)`** —
  `user_id` nulo é override global da Beca, visível pra todo mundo.
- **Fracionário (`PETR4F`) não entra no catálogo** (`FRACTIONAL_TICKER` em
  `lib/market-sync.ts`): é a mesma empresa do papel cheio e a bolsai devolve 422
  em todos. Medido em 2026-08-04: eles torraram 76 das 150 requisições diárias
  antes do filtro existir.
- **A sincronização pula quem tem fundamento gravado há menos de 7 dias.** O
  balanço só muda quando sai ITR novo — sem isso, todo dia a cota ia embora
  reconsultando as mesmas líderes de valor de mercado e a cauda nunca entrava.
- **A tabela usa a cotação gravada em `companies`, não preço ao vivo.** O free da
  brapi serve 1 ticker por requisição: ranquear centenas ao vivo é impossível.
  Preço ao vivo continua exclusivo de `/carteira`, `/resumo` e `/ativo`.
- **Piso de liquidez de R$ 1 milhão negociado no dia** (`volume × preço`,
  migration 0004). Sem ele o ranking por margem é lixo: EQPA7 e BNBR3 trocaram
  200 ações num pregão em que PETR4 trocou 25 milhões, e o preço parado deles
  inventava margem de +1.487%. O toggle vem ligado, mas desligar devolve tudo
  com selo "pouco negociada" — a tabela protege, não esconde.
- **Flag de lucro atípico é P/L < 6, não D/Y alto.** O D/Y projetado depende do
  payout, e o selo não pode piscar a cada arrasto do slider. PETR4 fica em 5,1 e
  é pega; JHSF3, CYRE4 e SUZB3 também.
- **Não existe ordenar por dividendo projetado:** como o teto é o DPA dividido
  pelo yield, margem e D/Y produzem exatamente a mesma lista. As ordenações são
  margem, valor de mercado e alfabética.
- **O ajuste manual é digitado em lucro POR AÇÃO, não lucro total.** Ninguém
  digita "107583000000" pra falar da Petrobras. A action multiplica pelas ações
  do banco antes de gravar `manual_profit` — a quantidade nunca vem do
  formulário, senão dava pra forjar o teto de qualquer empresa.
- **Ajuste salvo congela o payout daquela linha.** O slider global deixa de
  valer pra ela (é o que o selo "teu ajuste" comunica); "Voltar ao padrão"
  apaga o override e devolve a linha ao slider.
- **`clearCeilingOverride` filtra por `user_id` explícito** — a RLS deixa a
  usuária LER os ajustes globais da Beca, e sem o filtro um delete tentaria
  levá-los junto.
- **As abas trocam as colunas, não a tabela.** Cada método devolve uma lista de
  colunas (`buildColumns`) e a coluna marcada `strong` vira o teto que manda na
  margem, na ordenação e no número grande do card no mobile. Adicionar método
  novo é escrever um `case`, não outra tabela.
- **O slider de payout só aparece em Projetado e Gordon.** Graham parte de LPA e
  VPA — deixar o controle na tela sugeriria que mexer nele muda o resultado.
- **Gordon com crescimento ≥ retorno exigido não mostra teto:** a fórmula
  explodiria pro infinito. A tela avisa e as linhas viram "sem teto".
- **FII usa `/fiis/` da bolsai — UMA requisição pra lista inteira** (o endpoint
  aceita `limit` até 5.000). Por isso `syncFiis` roda ANTES de `syncFundamentals`
  no cron: se a cota acabar, o que fica pela metade é a cauda das ações.
- **O rendimento do FII é gravado em `company_fundamentals.dividends_12m`** —
  não precisou de tabela nova. Quando a bolsai só devolve o yield, o R$/cota sai
  de `yield × preço`; yield acima de 1 é tratado como percentual (FII com 100%
  ao ano não existe).
- **Os campos de `/fiis/` não são documentados** — `lib/bolsai.ts` aceita
  apelidos (`dy`, `dividend_yield`, `dy_12m`…) via `pickNumber`. Assim que a
  cota renovar, conferir o payload real e enxugar a lista.
- **O Yahoo (`lib/yahoo.ts`) virou rede de segurança**, não fonte primária: desde
  a assinatura Pro o dividendo vem da bolsai. Ele ainda serve o histórico de
  preço da sparkline e o provento de ativo que a bolsai não conhece. **Não mandar
  User-Agent de navegador:** fingir Chrome a partir do servidor faz o Yahoo
  devolver 429 em toda chamada; com os headers padrão do runtime volta 200.
  Rajada também leva 429, daí duas conexões e pausa de 250ms.
- **A data que o Yahoo devolve é a data-com, não a do depósito.** Pro cálculo de
  "quanto já pingou desde a compra" isso é mais correto, porque é ela que decide
  quem tem direito ao pagamento.
- **Uma requisição ao Yahoo devolve 12 meses E 5 anos de dividendo**
  (`range=5y&interval=1mo` — o intervalo mensal corta o payload sem perder
  nenhum evento de dividendo). A média de 5 anos é a base do Bazin original, e
  as duas divergem bastante: BBAS3 pagou R$ 0,55 no último ano contra média de
  R$ 1,63, e PETR4 o oposto (R$ 2,99 contra R$ 7,99 da bonança de 2022-23).
- **Sparkline de 30 dias vem de `companies.price_history`** (migration 0005,
  `numeric[]`): 30 números sempre lidos juntos e sempre substituídos por
  inteiro — tabela de série temporal só traria join sem ganho. O Postgres
  devolve `numeric[]` como string, daí o `Number()` na leitura.
- **`syncPriceHistory` reenvia `name` e `asset_type` no upsert** porque o
  PostgREST monta um INSERT antes de cair no ON CONFLICT, e as duas são NOT NULL.
- **O cron combinado limita dividendos a 250 e histórico a 100** — o catálogo
  inteiro leva ~7 minutos no ritmo que o Yahoo tolera, e a função morre em 300s.
  Cobertura total é pelas rotas dedicadas.
- **O ranking de dividendos exclui quem pagou mais de 15% do preço em 12 meses**
  e diz quantos tirou. Sem isso o topo inteiro vira venda de ativo e devolução
  de capital — chegava a 63% ao ano, que ninguém recebe duas vezes.
- **Existe UMA conta de margem no app: `safetyMargin` = (teto − preço) ÷ TETO.**
  Enquanto a conta era ÷ preço, "a ação está X% abaixo do teto" era falso (com
  +96%, o TETO é 96% maior que a cotação — a ação não está 96% abaixo dele) e o
  chat chegou a errar isso. Dividindo pelo teto a frase fica correta, e é a
  definição clássica de margem de segurança. **Não reintroduzir a variante ÷
  preço** com o mesmo rótulo: a ambiguidade é que causava o erro.

### Etapas do Preço Teto

1. ✅ Migrations 0003, `lib/bolsai.ts`, `lib/ceiling-price.ts`, `lib/market-sync.ts`, crons
2. ✅ `/preco-teto` — tabela do print (Projetado), payout em slider recalculando
   no client, busca, ordenação, flag de lucro atípico e data do balanço à vista
3. ✅ Payout e lucro manual salvando por usuária (`ceiling_overrides`)
4. ✅ Abas: Graham, Gordon e Bazin — destravado pela chave Pro em 2026-08-05
5. ✅ FII — 280 dos 310 fundos do catálogo com rendimento de 12 meses gravado
6. ✅ Sparkline de 30 dias (migration 0005) + ranking de dividendos (`/proventos`)
7. ✅ Preço Teto vira a home

### bolsai Pro (assinada em 2026-08-05) — o que mudou

A chave passou pro tier Pro: **10.000 requisições/dia** contra 200 (o header
`x-ratelimit-tier` confirma). Isso destravou de uma vez o Bazin, o preço teto de
FII e os proventos de qualquer ticker.

- **`/dividends/{ticker}` é a fonte primária de provento agora**, no lugar do
  Yahoo. Traz data-com, **data de pagamento** e tipo (JCP × Dividendo, que têm
  tributação diferente). A data futura é o que o Yahoo nunca teve: 251 pagamentos
  já anunciados em 99 ativos. O Yahoo continua como rede pra quem a bolsai não
  conhece, marcado em `company_fundamentals.dividends_source`.
- **`dividend_payments` (migration 0006) guarda pagamento a pagamento.** É por
  isso que "próximos proventos" e "quanto já pingou" pararam de chamar API na
  renderização — e passaram a funcionar fora dos quatro tickers de sandbox da
  brapi. 15.841 linhas cobrindo 484 ativos.
- **A média do Bazin usa os ANOS FECHADOS, com buraco valendo zero.** Ano sem
  pagamento some do `annual_summary`, e sem preencher com zero quem parou de
  pagar em 2023 apareceria com a média de quem nunca parou. Empresa que abriu
  capital depois não carrega zeros de antes de existir, e abaixo de 3 anos a
  média não é exibida — `dividends_years` diz quantos anos entraram.
- **`/fiis/` (o endpoint free) foi abandonado**: devolve nome, segmento e número
  de cotistas, zero dado financeiro. Quem vale é `/fiis/screener` (2 requisições
  pros 551 fundos, com VPA, P/VP, NAV e segmento).
- **O `dividend_yield_ttm` do screener vem CORROMPIDO** — RURA11 devolveu
  3,4e15 e `dy_month_pct` chega a 254% ao mês. O rendimento tem que sair de
  `/fiis/{ticker}/distributions`, que é confiável (HGLG11: R$ 11,96/cota, 8,1%).
- **Flag de lucro atípico agora compara com a mediana histórica**, via
  `/fundamentals/{ticker}/history` (até 40 trimestres). O critério antigo era
  P/L < 6, um proxy — e o dado desmentiu ele: PETR4 tem P/L 5,09 mas lucro TTM
  de 0,98× a mediana de 5 anos (é o normal dela, não pode levar selo), enquanto
  TEND3 tem P/L 8,12 e está com 9,5× o lucro de sempre. Corte em 2× pra cima ou
  pra baixo, mínimo de 8 trimestres. O selo tem texto diferente pros dois lados:
  lucro deprimido afunda o teto e faz a ação parecer cara sem estar.
- **A unidade da bolsai NÃO é consistente por ticker** (`profitScale` em
  `lib/bolsai.ts`). A convenção é milhares, mas em VIVA3, MTSA4, RVEE3, HAGA3/4 e
  ESTR4 o valor vem em reais — e a bolsai calcula o `lpa` dela como se fosse
  milhares, então os campos derivados vêm corrompidos na origem: a Vivara
  aparecia com LPA de R$ 2.477,84 (o certo é R$ 2,48) e liderava a tabela com
  margem de +111.114%. Como o artefato é sempre fator 1.000, dá pra escolher a
  leitura plausível: lucro anual acima de 5× o valor de mercado da empresa não
  existe. Por isso `lpa`, `vpa`, `pl` e `pvp` são **recalculados aqui**, nunca
  copiados da resposta.
- **`fundamentals_updated_at` (migration 0007) existe porque três sincronizações
  escrevem em `company_fundamentals`** e todas bumpavam o `updated_at`. A regra
  "não reconsultar quem está fresco" passou a olhar o carimbo errado: bastava a
  sincronização de proventos tocar a linha pro balanço parecer recém-buscado. 270
  das 382 ações estavam nesse estado.
- **Fracionário é detectado por dois sinais** (`isFractional`): o formato pega o
  caso comum, mas erra `MRSA6BF` (fracionário de `MRSA6B`); a presença do papel
  cheio no catálogo pega esse, mas erra quando a brapi lista SÓ o fracionário
  (`AHEB5F`). O regex antigo de quatro letras deixava passar `B3SA3F`.
- **`BOLSAI_TICKER` filtra classe especial da B3** (`MRSA5B`, `EQMA3B`): o
  endpoint só aceita `^[A-Za-z][A-Za-z0-9]{3}\d{0,2}$` e devolve 422 no resto.
- **A ordenação por margem joga o atípico pro fim.** VCJR11 amortizou R$ 165 por
  cota em dois meses (cota de R$ 69) e a conta devolvia margem de +4.080% —
  número real, evento que não se repete. A linha continua na tabela e achável
  pela busca; ela só não lidera. O rótulo virou "Maior margem recorrente".

Cobertura depois da primeira carga completa (2026-08-05): 380 ações e 296 FIIs no
catálogo, 376 ações com balanço, 261 com provento, 280 FIIs com rendimento.

### Pedidos da Beca em 2026-08-06

- **Margem virou MARGEM DE SEGURANÇA: (teto − preço) ÷ TETO**, não ÷ preço.
  É a definição do Graham — desconto sobre o valor justo — e resolve de vez a
  armadilha que a regra antiga tentava contornar com aviso: agora "a ação está
  47,7% abaixo do teto" é literalmente correto. A ordenação não muda (as duas
  contas são monotônicas no mesmo par), só a escala: BRSR6 saiu de +198,0% pra
  +66,6%. O `CONTEXTO_PRECO_TETO` do chat manda o número pronto e proíbe
  recalcular.
- **Cada teto mostra a própria margem** no card do ativo — era o pedido do
  print. `Item` recebe `margin` opcional; LPA e dividendo previsto não são teto
  e ficam sem.
- **FII usa a calculadora da Comunidade da Riqueza**
  (`comunidadedariqueza.com/calculadora-de-preco-teto-de-fundos-imobiliarios`):
  um slider de yield desejado começando em **9% a.a.**, um teto só. Os três
  tetos fixos de 6/8/10 vieram de ação e não separavam fundo nenhum — como FII
  paga 11-13%, todo mundo aparecia com margem parecida contra a régua de 6%.
- **Teto de FII NÃO arredonda pra R$ 0,50** (`fiiCeiling`, separada de
  `bazinCeiling`). O passo de meio real foi calibrado pra ação e distorce cota
  barata: MXRF11 custa R$ 9,43 e o teto de 10% dela sai R$ 10,77, que
  arredondado viraria R$ 11,00 — 2,1% de erro inventado pela régua.
- **A página do ativo tem card próprio de FII** (`FiiCeilingCard`). Antes dizia
  "ainda não tenho o lucro dessa empresa", o que é errado duas vezes: FII não
  tem lucro por cota e o dado não falta. A carteira também passou a usar
  `fiiCeiling` pros fundos, em vez de `buildCeilingProjection` (que devolve nulo).
- **Logo de cada ativo** (`components/shared/asset-logo.tsx`) na tabela, nos
  cards mobile, na carteira e no cabeçalho do ativo. Vem de `logo_url`, que a
  brapi já preenchia pra 100% do catálogo e nunca tinha sido usado. Vai
  `unoptimized`: são ícones de 32px e o plano Hobby tem cota de otimização de
  imagem — passar centenas por pageview queimaria a cota sem economizar byte.
  Iniciais do ticker como fallback, resolvido no client porque a URL só se
  revela quebrada lá.
- **`/preco-teto` é `max-w-7xl`, as outras telas seguem `max-w-5xl`.** Com dez
  colunas num container de 1024px a coluna de margem — que é a que decide tudo —
  ficava escondida no scroll horizontal.

  **Corrigido em 2026-08-12:** esta linha estava certa na intenção e errada no
  código — as outras telas eram todas `max-w-3xl` (768px), e num monitor de
  1455px sobrava mais espaço vazio do que conteúdo. A Beca reclamou disso na
  tela de calculadoras. Larguras hoje: `/preco-teto` 7xl; `/noticias` e
  `/calculadoras` 6xl (as duas que são grade de coisas); o resto 5xl.
- **Alargar o container não basta — o conteúdo precisa de mais colunas.** Nas
  calculadoras, só esticar deixaria quatro cartões empilhados com os campos
  largos no meio de muito branco; o que preenche a tela é a grade de duas
  colunas a partir do `lg`, com `items-start` pra cartão curto não esticar até
  a altura do vizinho. Nas notícias, o masonry ganhou uma quarta coluna no
  `xl`. Carteira e resumo já tinham grade própria e só precisaram do espaço.
- **O chat cresceu por fora e não por dentro.** O container foi pra 5xl junto
  com o resto, mas o balão ganhou `sm:max-w-[38rem]`: 85% de 1024px daria
  linha de ~140 caracteres. Interface acompanha a tela, texto para onde se lê.

### Feito além do roadmap (para a demo)

- **Preço teto na página do ativo** (`components/ativo/ceiling-card.tsx`): os
  quatro números do ticker aberto, com preço ao vivo da brapi.
- **Carteira ↔ preço teto**: cada posição mostra se a cotação está abaixo do
  teto, com link pra página do ativo.
- **Filtros da tabela**: setor, "só abaixo do teto" e "só o que eu tenho"
  (marca as posições da usuária com selo).
- **Chat sabe do preço teto** (`CONTEXTO_PRECO_TETO` em `/api/chat`): a Beca
  responde "a PETR4 está abaixo do teto?" com o número já calculado.

## Funcionalidades de 2026-08-06 (segunda leva)

- **Calendário de proventos** (`/proventos`): o que já foi ANUNCIADO, mês a mês.
  Não é grade de dias de propósito — provento é esparso, e 31 quadradinhos
  vazios no celular não respondem "quanto cai em setembro". A quantidade sai dos
  lotes comprados **até a data-com**: comprar hoje não dá direito a provento cuja
  data-com já passou.
- **Meta de renda** (`profiles.income_goal`, migration 0008): o quanto falta é
  calculado com o rendimento REAL da carteira dela, não com média de mercado.
  Sem carteira ou sem provento a tela diz que não dá pra projetar em vez de
  chutar 8%.
- **Concentração por setor** (`buildSectorConcentration`): o selo de "muito
  concentrada" só aparece a partir de **três ativos distintos**. Quem tem dois
  SEMPRE vai estar concentrada, e ouvir isso no primeiro mês desanima em vez de
  ensinar. O corte é 40% — não é regra de mercado, é o ponto em que a informação
  passa a ser útil pra quem começa.
- **IR de JCP** (`/proventos`): pagamento sem tipo conhecido (o que vem do
  Yahoo) conta como dividendo comum. Supor imposto onde não se sabe seria
  inventar desconto.
- **`companies.fund_type`** (migration 0009) separa **balde de rótulo**:
  `asset_type = 'fii'` é a categoria que agrupa fundo listado, `fund_type` diz o
  que a coisa é (FII, Fiagro, FI-Infra). Foi o que permitiu incluir 33 Fiagro e
  15 FI-Infra sem mexer no enum `positions.asset_type` e sem chamar Fiagro de
  fundo imobiliário na tela. A aba virou "Fundos".
- **`companies.last_seen_at`** (migration 0010): cada sincronização carimba quem
  a brapi ainda lista; quem some por 10 dias sai das telas. **Marcar em vez de
  apagar** — `ceiling_overrides` tem FK pra `companies` e um DELETE levaria junto
  o ajuste da usuária. Saíram 124 ativos, entre eles o EQPA7.
- **`chat_messages`** (migration 0011): só a conversa vai pro banco. O prompt de
  sistema carrega a carteira inteira dela e é remontado a cada pergunta — gravar
  seria guardar um retrato financeiro desatualizado sem motivo.

### Duas armadilhas que custaram caro

- **`min` + `step` em `<input type="number">` invalidam valores no meio.** A meta
  de renda tinha `min="1" step="100"`, o que torna 2000 inválido (válidos seriam
  1, 101, 201…). O browser bloqueia o submit **em silêncio**: `requestSubmit()`
  nem dispara o evento, não aparece requisição na rede e não há erro no console.
  Pra campo de dinheiro, `step="any"`.
- **Rendimento corrompido derruba o lote inteiro.** Parte dos Fiagro devolve
  `dividend_yield_ttm` absurdo em `/distributions` (mesmo defeito do screener);
  o número estourava o `numeric(12,6)` e o PostgREST rejeitava o INSERT todo,
  levando junto os fundos certos. Valor acima de 500% ao ano vira null na
  ingestão (`MAX_PLAUSIBLE_YIELD` em `lib/bolsai.ts`).

## Ajuste da Beca valendo pra todo mundo (2026-08-10)

Pedido dela em áudio: "eu ajusto de tempos em tempos, e quando a pessoa procura
já vê o meu preço teto". Metade já existia desde a migration 0003 — `user_id`
nulo em `ceiling_overrides` é ajuste global e a policy de SELECT já entregava
pra todas. Faltava a escrita: `with check (auth.uid() = user_id)` barrava a
linha com nulo, então a Beca ajustando pela tela salvava algo que só ela via.

- **`profiles.is_curator`** (migration 0012) é o papel de curadora. A policy
  precisa ler `profiles` de dentro de uma policy, e leitura direta com RLS
  ligada entra em recursão — daí `public.is_curator()` ser `security definer`
  com `search_path` fixo.
- **A checagem existe em dois lugares de propósito.** A RLS é a que protege; a
  do `saveCeilingOverride` existe pra devolver português em vez de erro do
  Postgres, e pra que mexer no HTML não publique em nome da Beca.
- **Publicar global apaga o ajuste pessoal da curadora no mesmo ticker.** Como
  o pessoal vence o global na hora de aplicar, deixar os dois faria a Beca
  publicar e continuar vendo o número velho — exatamente a confusão que o
  pedido dela descreve.
- **O pessoal continua vencendo o global.** A Beca dá o palpite, a usuária
  decide; o selo já separava os dois ("ajuste da Beca" × "teu ajuste"). Efeito:
  quem mexeu naquela empresa não recebe a atualização da Beca até clicar em
  "Voltar ao padrão".
- **`clearCeilingOverride` recebe escopo.** Apagar global usa `.is('user_id',
  null)` — no PostgREST `eq` com nulo não casa linha nenhuma.
- **`AppliedOverride.hasGlobal`** diz se existe ajuste da Beca naquele ticker
  mesmo quando o pessoal está vencendo. Serve só pro formulário da curadora
  saber se o botão é "Publicar" ou "Despublicar".
- **Verificado no banco (2026-08-10):** upsert com `user_id` nulo casa no
  índice `unique nulls not distinct` e atualiza em vez de duplicar; usuária
  comum lê o global, mas insert global e delete do global são barrados pela RLS.

## Voz do produto: de persona para ferramenta (2026-08-11)

A copy do sistema inteiro passou de "amiga que ensina" para voz de ferramenta.
Sem gíria, sem tratamento por "teu/tua", sem primeira pessoa, sem bordão. A
clareza continua sendo requisito — termo técnico aparece definido em uma frase
objetiva, não traduzido por analogia.

- **A Beca sai de dentro do produto e continua sendo a marca fora dele.** O
  chat virou "Assistente", `prompts/system.md` foi reescrito como assistente
  neutro, e `BecaTip`/`BecaAvatar` deixaram de existir. As regras inegociáveis
  do prompt não mudaram: nunca recomendar compra ou venda, nunca calcular
  número.
- **`InfoNote` substituiu `BecaTip`**: mesma informação, sem avatar e sem
  assinatura. A barra em ouro à esquerda é o que sobrou de marca — identifica
  sem personificar.
- **O ajuste global virou "ajuste da curadoria" na interface** — e **voltou a
  ser "ajuste da Beca" em 2026-08-12**, a pedido dela. Foi a única parte da
  despersonalização revertida: o selo diz de quem é o palpite, e "curadoria"
  não tem cara nem responsável. No banco e no código o papel continua sendo
  `is_curator`/`curator` (código em inglês).
- **`AppHeader.greeting` virou `title`.** A carteira não cumprimenta mais pelo
  nome, então o cálculo do primeiro nome saiu junto.

## Correções de segurança e de cálculo (2026-08-11)

Duas varreduras — uma de segurança no Supabase, outra técnica no código —
rodaram antes de a ferramenta receber usuárias de verdade. O que elas acharam
e o que foi feito:

- **Escalação de privilégio via `profiles` (migration 0013).** `is_curator`
  entrou numa tabela cuja policy de UPDATE libera a LINHA inteira, e o grant do
  Supabase cobre todas as colunas. Um `PATCH /rest/v1/profiles` direto — sem
  passar por Server Action — promovia qualquer conta a curadora, e a partir daí
  ela publicava preço teto para todas as usuárias. Corrigido com privilégio por
  coluna (`grant update (display_name, income_goal)`) mais trigger de defesa em
  profundidade. **A checagem na Server Action nunca protegeu isso**: quem
  protege coluna é o banco.
- **Injeção de prompt pelo `role: 'system'`.** O schema do `/api/chat` aceitava
  o papel `system` vindo do cliente, e o SDK o repassa como instrução de mesmo
  peso que o `prompts/system.md` — e depois dele. Qualquer conta logada podia
  desligar a regra de não recomendar compra e venda. Hoje o schema aceita só
  `user` e `assistant`.
- **`/api/chat` sem teto.** Sem limite por conta, sem `maxOutputTokens`, sem
  teto de tamanho de pergunta, e cada requisição remonta a carteira inteira
  mais o catálogo de preço teto. Agora são 40 perguntas por hora (contadas no
  próprio `chat_messages`, sem infra nova), 4.000 caracteres por pergunta e
  1.500 tokens de resposta.
- **`isAuthorizedCron` falhava em ABERTO.** Sem `CRON_SECRET`, as sete rotas de
  cron liberavam — e todas escrevem com service role. Hoje falha fechada em
  produção e continua aberta só em desenvolvimento. `CRON_SECRET` e
  `BOLSAI_API_KEY` entraram no `.env.example`.
- **O proxy virou portão.** A proteção morava só nas páginas, e todas
  acertavam — mas isso depende de lembrar. `src/lib/supabase/proxy.ts` agora
  redireciona quem não tem sessão, com allowlist de rotas públicas.
- **73% dos proventos caíam no mês errado.** `ex_date` é coluna `date`, e
  `new Date("2026-08-01")` é meia-noite UTC: convertido para São Paulo voltava
  para 31/07. Como a bolsai usa a competência mensal como data-com dos fundos,
  a maioria dos pagamentos cai no dia 1 e ia inteira para o mês anterior. Data
  pura agora é fatiada, nunca convertida. **Este é o mesmo defeito do eixo do
  gráfico de evolução**, corrigido junto.
- **O PostgREST corta em 1.000 linhas e o supabase-js não avisa.**
  `lib/supabase/paginate.ts` existe por isso. Duas consultas estavam sendo
  truncadas em silêncio: o histórico de proventos (ordenado por data-com
  ascendente, então o corte comia os pagamentos MAIS RECENTES, subestimando o
  total e zerando a renda estimada) e a proporção de JCP por ticker (1.000
  linhas cobriam 158 dos ~500 tickers, e o resto exibia o valor BRUTO rotulado
  como líquido).
- **O total recebido era bruto com o imposto explicado logo abaixo.** As duas
  frases não podiam ser verdade juntas. O relatório passou a ter `netReceived`,
  e é ele que aparece em destaque na carteira e em proventos.
- **O selo do CDI comparava DY bruto** enquanto o resto da tela usava líquido —
  numa ação 100% JCP, dizia "acima do CDI" quando o líquido estava abaixo.
- **O yield efetivo do FII dividia pelo valor digitado**, não pelo investido: o
  troco das cotas não compradas entrava no denominador.
- **Rendimento zerado na calculadora de renda passiva** anunciava patrimônio
  necessário de R$ 0,00 e meta atingida em 0 meses.
- **`NumberField` (novo) substituiu as quatro cópias do campo numérico.** O
  padrão `value={numero}` + `Number(e.target.value) || 0` zerava o campo em todo
  estado intermediário: digitar "9,43" resultava em "43". O texto agora vive em
  estado local e só vira número quando é finito.
- **`step="0.01"` no preço médio** barrava o submit em silêncio — mesma família
  do bug de `min`/`step` da meta de renda já documentado. Preço médio real tem
  mais casas (38,443333).
- **Sem teto de anos, os juros compostos imprimiam "R$ ∞"**. `formatBRL` ganhou
  guarda de valor não finito, e o campo, `max`.
- **O rótulo da média de Bazin dizia "(5a)" sempre.** 91 tickers têm 3 ou 4
  anos de histórico. `dividends_years` já existia no banco e nenhum componente
  lia.
- **Contagem de pagamentos inflava por lote:** duas compras de PETR4
  transformavam 8 pagamentos em 16. Agora conta eventos distintos.
- **`normalizePayment` não aplicava `sane()`** — e como `syncDividends` apaga
  antes de inserir, um único valor corrompido da bolsai (já houve 3,4e15)
  deixaria os tickers do bloco sem histórico nenhum.

### O que ficou pendente das varreduras

- **Rotacionar o `SUPABASE_ACCESS_TOKEN`**: ele está exportado no ambiente do
  shell, legível por qualquer processo local. É token de CONTA, não de projeto.
  Foi usado em 2026-08-13 para corrigir `site_url` pela Management API — o que
  reforça o ponto, não o enfraquece: qualquer processo na máquina consegue
  reconfigurar a autenticação do projeto inteiro.
- ~~**SMTP próprio é o que falta para o acesso ficar autossuficiente.**~~
  Fechado em 2026-08-18 — ver "SMTP próprio pela Resend". O script continua
  sendo o caminho de criar conta em lote, mas agora o convite por e-mail é
  alternativa que funciona.
- ~~**O webhook da Kiwify ainda não existe.**~~ Existe desde 2026-08-18
  (`/api/webhooks/kiwify`); falta ligar no painel. Os scripts continuam para
  quem entra por fora da Kiwify.
- ~~**A revogação não tem trilha de auditoria nem motivo.**~~ `access_events`
  (migration 0019) guarda evento, decisão e payload bruto de cada mudança
  vinda do webhook. Os scripts ainda NÃO escrevem lá — se um dia importar,
  `source = 'script'` já está previsto na coluna.
- ~~**A aluna revogada não vê explicação nenhuma.**~~ Fechado em 2026-08-18 —
  ver "Webhook da Kiwify".
- ~~**`.mcp.json` está versionado com `read_only=false` e feature `account`.**~~
  Fechado em 2026-08-12: `read_only=true` e as features reduzidas a
  `docs,database,debugging,development`. Saíram `account` (administração da
  conta inteira, não só deste projeto), `branching` (cria e destrói branch de
  banco, e custa) e `functions` — o projeto nunca teve edge function nem
  branch, só as migrations em `supabase/migrations`. Aplicar migration passa a
  ser pelo SQL Editor ou pela CLI, que é onde já estava documentado.
  **Isso NÃO fecha o risco de verdade:** quem dá o poder é o
  `SUPABASE_ACCESS_TOKEN` no ambiente do shell, e ele continua sendo token de
  conta. A mudança limita o que ESTE servidor MCP pode fazer, não o que outro
  processo na máquina consegue com o mesmo token.
- ~~**Proteção contra senha vazada** (HaveIBeenPwned) está desligada.~~ Ligada
  em 2026-08-24, com o plano Pro. Ver "Supabase Pro".
- ~~**`syncDividends` continua apagando antes de inserir**, sem transação.~~
  Fechado em 2026-08-18 — ver "Substituição atômica dos proventos".
- **Snapshot e `getQuote` fazem fan-out sem limite de concorrência** — não dói
  com uma usuária, é o que aparece quando o tráfego chegar.
- ~~**`/preco-teto` manda ~469 kB de JSON por pageview.**~~ Fechado em
  2026-08-24 — e o número era o descomprimido. Ver "O payload do preço teto".
- A escala da bolsai **diverge entre `/fundamentals` e `/fundamentals/history`**
  no mesmo ticker (ESTR4): o `market_cap` que serve de régua vem diferente dos
  dois lados do corte. Hoje não produz selo errado porque a mediana do caso é
  negativa, mas o mecanismo está armado.

## Tema claro (2026-08-11)

Botão fixo no canto superior direito, em todas as telas. Na primeira visita o
tema **segue o aparelho**; a partir do primeiro clique, a escolha dela manda e
fica salva (`localStorage`, chave `cbi-theme`).

- **Nenhum componente mudou.** Foi o design system em 3 camadas que pagou por
  si: como não havia hex solto em componente, trocar o tema é redefinir a
  camada 2. As duas paletas moram inteiras no `:root`, com nomes honestos
  (`--cbi-black` continua preto, o claro tem `--cbi-paper-*`).
- **`light-dark()` em vez de media query duplicada:** `color-scheme: light dark`
  no `:root` faz o CSS seguir o aparelho sozinho, e `[data-theme]` trava um dos
  dois. Uma definição por token.
- **Mas `light-dark()` tem um limite medido no Chrome:** dentro de custom
  property herdada ele é resolvido UMA vez no `:root` e não recalcula quando só
  o `color-scheme` muda (testado: `color-scheme: light` no root com o valor já
  computado continua devolvendo preto; `light-dark()` direto no elemento
  funciona). Mudança de ATRIBUTO recalcula — por isso o `ThemeToggle` espelha a
  preferência do aparelho em `data-theme` e escuta `matchMedia`. Sem isso, quem
  troca o tema do celular com o app aberto ficaria na cor antiga (navegar pelo
  app não bastaria: o App Router não repinta o CSS).
- **O ouro do escuro NÃO sobrevive no claro COMO TEXTO:** `#D6A93C` sobre branco
  dá 1,9:1 — rótulo some. Como tinta ele vira `#83600F` (5,4:1 sobre o papel).
  Isso vale pro `--primary`, que é o token de TINTA.

  **Esta linha dizia "vale pro `--primary` inteiro" e estava errada** — ver
  "O ouro do tema claro era marrom", logo abaixo.
- **"deep" quer dizer MAIS FORTE, não mais escuro.** No preto o ouro forte
  clareia; no papel, escurece. Quem consome o token quer destaque.
- **Contraste do claro medido, não estimado** (mesma régua do escuro): 22 pares
  conferidos, nenhum texto abaixo de 4,5:1. Texto 16,8:1 sobre o papel; muted
  7,2:1; ouro 5,4:1; verde 5,1:1; coral 5,7:1.
- **Sombra virou variável de cor.** No escuro ela quase não aparece e a borda
  desenha o card; no claro ela volta a delimitar — mas preto puro suja o papel,
  daí o tom quente (`--shadow-tone`).
- **O ícone do botão é decidido em CSS** (`.theme-icon-to-*`), não em React: o
  servidor não tem como saber o tema do aparelho, e um ícone escolhido em JS
  piscaria o errado até a hidratação.
- **`suppressHydrationWarning` no `<html>`** é obrigatório: o script inline
  escreve `data-theme` antes do React, então o atributo SEMPRE difere do
  servidor.
- **Armadilha que custou o primeiro teste:** constante exportada de módulo
  `'use client'` **não chega ao servidor como valor**. `THEME_STORAGE_KEY` vivia
  no `theme-toggle.tsx`, e o script inline do layout saiu com
  `localStorage.getItem('function() { throw new Error("Attempted to call
  THEME_STORAGE_KEY() from the server…") }')` — procurando a mensagem de erro
  inteira como chave, sem erro no console. Por isso `lib/theme.ts` é um módulo
  neutro.
- **`meta[name=theme-color]`: o `media` atrapalha depois da escolha.** O Next
  emite duas (claro e escuro) e a hidratação reinsere uma terceira; sobrava uma
  escura casando com o aparelho e a barra do navegador ficava preta num app
  claro. `apply()` remove o `media` e iguala o `content` de todas, e reafirma a
  cada rota (a navegação client-side reinsere as metas).
- **`AppHeader` ganhou `pr-14`** pra reservar a faixa do botão fixo — sem isso
  ele cai em cima do "Sair" da carteira.

## A logo em arquivo (2026-08-11)

A Beca mandou a marca desenhada: hexágono em ouro com o monograma e a seta de
alta. Entrou no `BrandMark` (que já existia prevendo isso), nos ícones do PWA,
no favicon e numa faixa nova no topo de todas as telas.

- **A arte veio em JPEG com fundo preto chapado** — sem alfa, sem vetor. O
  recorte é por luminância (`scripts/build-brand-assets.mjs`): o desenho é ouro
  claro, o fundo é quase preto, então a luz do pixel vira o alfa. Os pixels de
  borda são **desmultiplicados** (cor ÷ alfa); sem isso a logo carrega um halo
  escuro pro tema claro.
- **`sharp` já vem com o Next** — foi o que permitiu fazer isso sem dependência
  nova. A máquina não tem ImageMagick nem Pillow, e o `sips` não faz alfa nem
  ICO.
- **Duas versões da marca, não uma.** O ouro da arte mede 1,43:1 sobre o papel
  do tema claro: some. A versão clara nasce em `modulate({ brightness: 0.55,
  saturation: 1.3 })` e fica com tom médio #856B0A, 4,82:1 sobre o papel —
  praticamente o `--cbi-gold-ink` do CSS. `linear` (multiplicar os canais) foi
  tentado antes e lava a cor junto: deu um marrom acinzentado de 4,17:1.
- **200px de altura, com paleta.** A marca aparece em 34px (faixa) e 56px
  (login e erro); em 512px o arquivo ia a 174 kB e era baixado em toda página.
  Hoje são 11 kB.
- **A faixa do topo existe porque logo fixa não cabia.** O botão de tema era
  `fixed` no canto; pôr a marca no canto oposto a jogaria em cima do `<h1>` de
  toda página no celular, onde o container tem 20px de respiro. A faixa resolve
  os dois — e o `pr-14` que o `AppHeader` tinha ganhado pôde sair.
- **Símbolo + nome, não só o símbolo.** Em 30px o monograma dentro do hexágono
  vira borrão e quem não conhece a marca não lê "CBI". O texto carrega o nome.
- **A faixa esconde a marca em login e cadastro** — essas telas já mostram a
  logo grande no meio; repetir no topo seria a mesma arte duas vezes na mesma
  dobra. O botão de tema fica.

## App instalável (PWA, 2026-08-07)

`src/app/manifest.ts` + ícones em `public/`. A usuária adiciona à tela de início
e abre em tela cheia, com ícone próprio — antes só dava pra abrir pela barra do
navegador, com a URL comendo uma faixa da tela.

- **Ícones são arquivo fixo em `public/`, não rota gerada.** O Next serve
  `app/icon.tsx` com hash na URL, e tanto o manifesto quanto o iOS querem
  caminho estável. A primeira leva saiu do `next/og` (Satori); desde a logo de
  2026-08-11 quem gera é `scripts/build-brand-assets.mjs`.
- **O `maskable` tem 20% de folga em volta.** O Android recorta o ícone em
  círculo, losango ou squircle dependendo do aparelho; sem a margem o "CBI"
  perde as pontas.
- **`favicon.ico` era o logo do Next.** Veio do scaffold e ninguém tinha trocado
  — a aba do navegador mostrava a marca errada. O atual é um ICO com PNG de
  256px dentro (o formato aceita desde o Vista), montado byte a byte no script
  porque não há ferramenta de imagem que monte ICO nesta máquina.
- **O iOS ignora o manifesto.** Quem manda ele abrir em tela cheia é
  `metadata.appleWebApp`. O Next emite só `mobile-web-app-capable`, que o iOS
  entende a partir do 16.4 — o `apple-mobile-web-app-capable` legado entra à mão
  em `metadata.other` pra iPhone mais velho.
- **NÃO existe service worker, de propósito.** O Chrome não exige mais um pra
  considerar o app instalável, e cache num app de investimento é ativamente
  perigoso: mostrar cotação velha achando que é a de agora é pior que não
  mostrar nada. Se um dia entrar, tem que ser só pro casco da interface, nunca
  pros dados.

## Notícias do mercado (2026-08-12)

Aba `/noticias`: manchetes de oito portais, com filtro "meus ativos" que casa a
matéria com os papéis da carteira. Referências que a Beca mandou: `arevista.com.br`,
`infomoney.com.br` e `bloomberglinea.com.br`.

- **Nenhuma das duas fontes pagas tem notícia.** A brapi v2 já era 404
  documentado; a bolsai também (`/news`, `/news/{ticker}`, `/market/news`,
  conferidos em 2026-08-12). Sobrou RSS — grátis, sem chave, sem limite.
- **Não vai pro banco, e não por preferência:** o Hobby dá 2 crons e os 2 estão
  ocupados (`market` e `snapshot`). Sem cron sobrando, ingerir notícia exigiria
  escrever na renderização. Fica em `fetch` com `next: { revalidate: 900 }` —
  mesma regra do preço, dado de fora vive no cache.
- **Parser de RSS escrito à mão, sem dependência nova.** É RSS 2.0 de
  WordPress mais o Arc da Bloomberg; regex resolve. `sharp` já tinha aberto
  esse precedente na logo.
- **A regra que decidiu a lista de fontes: feed de SEÇÃO sempre que existir.**
  A capa de um portal é o portal inteiro, e portal de economia publica loteria,
  vinho e casamento de jogador.
- **O caso que provou a regra foi a referência dela.** A capa da A Revista
  devolveu 10 de 10 itens sobre automóvel ("Honda WN7 tem 67 cv"), tudo na
  categoria "Mercados" — que lá é guarda-chuva de 2.841 posts. Pelas categorias
  reais (`/acoes`, `/fiis`, `/dividendos`, `/bolsa-hoje`) ela vira a **melhor
  fonte do conjunto**: 10/10, 10/10, 9/10 e 4/10 com ticker. Seu Dinheiro fez o
  mesmo caminho — `/empresas` dá 10/10 contra 5/10 da capa.
- **InfoMoney e E-Investidor não têm feed de seção que funcione:** as URLs de
  categoria respondem 200 com zero item e `?cat=…&feed=rss2` devolve a capa
  ignorando o filtro. Entram inteiros, podados por allowlist de seção.
- **Allowlist, não blocklist.** Com blocklist a aba abria com "Cristiano
  Ronaldo e Georgina se casam" e o E-Investidor entregava 3 loterias em 8
  itens: não dá pra enumerar tudo que um portal publica fora de economia, dá
  pra enumerar o que interessa. Custo assumido: cai "política" (o presidente do
  BC falando de precatórios) e "mundo" (Irã mexendo na projeção de petróleo).
- **A seção sai da primeira `<category>` OU do primeiro trecho da URL**, e
  basta uma casar — a Bloomberg não manda categoria nenhuma, e no E-Investidor
  a categoria de uma matéria é "Citibank" enquanto o caminho é "ultimas".
- **O filtro não é curadoria:** o InfoMoney carimbou uma matéria sobre o PCC
  como "Mercados" e ela passa. Limpa o óbvio, e só.
- **`[A-Z]{4}\d{1,2}` PERDE A B3SA3** — a própria bolsa tem dígito no meio do
  código. Dos 1.463 ativos listados, 368 não casam com a versão de quatro
  letras; fora BDR sobram B3SA3, B1003, as classes especiais da MRS e a EQMA3B.
  O padrão é `[A-Z][A-Z0-9]{3}\d{1,2}`, sempre conferido contra `companies` —
  casar o formato nunca basta, e é a conferência que impede código inventado de
  virar link pra página que não existe.
- **O texto que casa ticker é maior que o exibido** (leva as tags do item) e
  morre no servidor: `fetchMarketNews` recebe o catálogo e devolve os tickers
  já carimbados, em vez de mandar o texto extra dentro de cada card.
- **`Date.now()` no corpo de um Server Component é reprovado pelo
  `react-hooks/purity`.** O rótulo "há 2 h" nasce dentro de `lib/news.ts`, que
  não é componente — e de quebra a lista inteira usa um instante só.
- **Sem imagem, de propósito.** Os feeds trazem foto, mas cada portal serve de
  um host diferente: liberar todos em `remotePatterns` abriria o otimizador pra
  domínio de terceiro, e servir sem otimizar torraria a cota do Hobby.
- **O rodapé do WordPress vazava pro card.** Todo `description` termina em "The
  post {título} appeared first on {portal}", então o resumo repetia a manchete
  logo acima dele. `stripFeedBoilerplate` exige a frase inteira pra cortar —
  só "The post" derrubaria uma matéria que comece com essas palavras.
- **Dedupe por título normalizado**: matéria de agência sai igual em vários
  portais no mesmo minuto.
- Medido ao vivo em 2026-08-12: 122 coletadas → 13 cortadas por seção → **44%
  com ticker**, 46 kB de payload.

### O feed: 15 do dia, em colunas (referência: biblioteca de anúncios do Meta)

- **A tela mostra 15, não a lista inteira.** Feed curto é feed que se lê até o
  fim; o pool maior (`MAX_ITEMS`) continua existindo só pra sustentar o filtro
  por carteira.
- **"Vira todo dia": o corte é por DIA CIVIL de Brasília**, com piso. O pedido
  era "só as de hoje, o de ontem sai", e a medição mostrou por que não pode ser
  regra pura: em 2026-08-12 o dia corrente tinha 41 matérias, mas o sábado e o
  domingo anteriores tinham **2 cada** — bolsa fechada, portal não publica. Sem
  o piso a tela abriria vazia no fim de semana, que é quando sobra tempo pra
  ler. `selectDailyFeed` completa com as anteriores e a UI diz quantas são de
  hoje; card de outro dia troca "há 2 h" pela data.
- **`toDayKey` usa `en-CA` e `timeZone: America/Sao_Paulo`** — é o único locale
  que já imprime `AAAA-MM-DD`. Comparar dia por `toISOString` daria o dia em
  UTC, e depois das 21h em São Paulo o dia UTC já virou.
- **O filtro "meus ativos" olha 7 dias, o feed olha 1.** É filtro, não a mesma
  lista cortada: 13 das 41 matérias do dia citavam ALGUM papel, e o recorte da
  carteira dela é bem menor. Aba que abre vazia todo dia ensina a não clicar.
- **A grade é `columns` do CSS, não `grid`.** Com `grid` toda célula de uma
  linha assume a altura da mais alta, e manchete tem tamanho irregular — cada
  card curto abriria um buraco embaixo. `columns` deixa o card seguinte subir e
  encostar, que é o que a referência faz. Custo: a leitura desce uma coluna
  antes de ir pra próxima. Em quinze itens isso é leitura de jornal.
  `gap` não vale em coluna — o respiro é `mb-4` em cada card, com
  `break-inside-avoid` pra ninguém ser cortado na virada.
- **A faixa de topo com o portal é estrutura, não enfeite**: é o primeiro dado
  que decide se vale ler (o papel que a URL do anunciante tem na referência) e
  é a âncora visual que impede a coluna de virar parede de texto.
- **A foto é opcional em dois níveis.** Metade das fontes não manda nenhuma
  (A Revista, Suno e E-Investidor: 0 de 10; InfoMoney, Bloomberg e Valor: 10 de
  10), e parte das que manda aponta pra host que não serve —
  `s2-valorinveste.glbimg.com` devolve **NXDOMAIN**. É o layout de coluna que
  torna isso viável: altura já é livre, card sem foto não desalinha ninguém.
- **`onError` sozinho NÃO remove a imagem quebrada.** Medido: duas
  continuavam no DOM com `naturalWidth === 0`. A `<img>` vai no HTML do
  servidor e começa a carregar antes de o React hidratar; falhando nessa
  janela, o evento acontece sem ninguém escutando. `NewsImage` fecha isso com
  um ref que, na montagem, trata `complete && naturalWidth === 0` como falha.
- **`<img>` nativo, não `next/image`**: cada portal é um host diferente, e
  liberar todos em `remotePatterns` abriria o otimizador pra domínio de
  terceiro — além de queimar a cota do Hobby com foto de matéria.
  `referrerPolicy="no-referrer"` porque parte dos portais recusa requisição de
  fora.
- QA a 375, 820 e 1470px: 1, 2 e 3 colunas, `scrollWidth === clientWidth` nos
  três, zero imagem quebrada no DOM.

### A barra de navegação virou fixa (mesma leva)

- **No desktop ela era `static` e ia embora no scroll** — navegar exigia rolar
  até o fim da página. Hoje é `fixed` em toda largura: o `nav` é a faixa, e
  quem desenha a cápsula é o `ul`.
- **A cápsula tem `w-fit`, não `max-w-3xl`.** Com o sétimo destino o conteúdo
  passou dos 768px e vazava pra fora do arredondado — o "Chat" ficava do lado
  de fora e o item ativo estourava pela esquerda.
- **Os rótulos do desktop são curtos por requisito, não por estilo:** como a
  pílula cresce com o conteúdo, "Preço Teto" e "Calculadoras" empurravam a
  largura além da tela. "Teto" e "Contas" já eram as abreviações de antes.
- **`short` é o rótulo do celular**: a 375px sobram ~51px por item e
  "Carteira"/"Proventos" não cabem em uma linha — um rótulo quebrando desalinha
  a barra inteira. Conferido em iframe de 375px: sete rótulos em uma linha,
  `scrollWidth === clientWidth`.
- **A folga da barra mora no `<footer>` do layout**, não em cada página: o
  rodapé é o último elemento do documento em todas elas, e sem o `pb-28` o
  aviso educacional nascia embaixo da barra.
- **A cápsula só aparece a partir de `lg` (1024px), não de `sm` (640px)** —
  corrigido em 2026-08-13, junto com o radar. Com os rótulos longos a pílula
  precisa de ~825px de conteúdo, então entre 640 e 880px ela estourava o
  `max-w-[calc(100vw-2rem)]` e os últimos destinos ficavam fora do arredondado.
  **O defeito não veio do oitavo destino:** medido no iframe, com sete a barra
  já estourava de 640 a ~800px, e o iPad em retrato (768px) pegava em cheio —
  o radar só empurrou o ponto de quebra. Quem cobre a faixa do meio agora é a
  barra de largura inteira, que distribui em `justify-around` e aguenta oito
  rótulos até a 375px. O `pb-28` do rodapé é incondicional, então nenhuma
  página precisou mudar.

## Radar do Ibovespa (2026-08-13)

Aba `/radar`: onde o índice fechou dentro da própria faixa de 252 pregões, numa
régua de 0 a 100. Referência que a Beca mandou foi um HTML avulso chamado
"Radar de Sentimento", que serviu de briefing visual — a implementação é nova.

- **A conta é o Estocástico %K com janela de 252**, não um índice de sentimento.
  Fear & Greed mistura volatilidade, amplitude e put/call; aqui só entra preço.
  O nome da tela e o texto dizem "posição de preço" por isso.
- **`lib/market-radar.ts` é 100% função pura**, como `ceiling-price.ts`. Quem
  busca o dado é `lib/yahoo.ts`.
- **O gráfico só mostra pregão com janela CHEIA.** A referência calculava com
  janela crescente (`start = max(0, i − 252 + 1)`), o que mede o primeiro ano
  contra uma régua menor: um ponto com 40 pregões de histórico disputa a mínima
  com 40 candidatos, não com 252, e os dois trechos ficam lado a lado parecendo
  comparáveis. Buscar 2 anos e exibir 1 resolve sem nota de rodapé — dos 500
  pregões que o Yahoo devolve, 249 vão pra tela.
- **A fonte é o Yahoo (`^BVSP`), sem sufixo `.SA`** — o `^` já marca índice. A
  brapi não serve: `historical` do plano free para em `3mo` e a conta precisa de
  252 pregões. Medido em 2026-08-13: 500 pontos, zero nulo, 2 anos.
  **`curl` leva 429 nesse endpoint e o `fetch` do runtime volta 200** — é a
  mesma pegadinha de User-Agent já registrada, e vale pro UA do curl também.
- **O fallback de dado falso da referência foi removido, e era o problema mais
  grave dela.** Sem planilha configurada o HTML gerava um random walk calibrado
  pra cair em "Extrema Oportunidade" (`targetScore = 15 + Math.random()*8`):
  um app de investimento abrindo com sinal de compra inventado, atrás de um selo
  discreto de "demonstração". Aqui a fonte falha em `null` e a tela diz que o
  dado está indisponível.
- **Esse dado falso já gerou um "nosso radar está errado", e vai gerar de
  novo.** Em 13/08/2026 a referência mostrava "✅ Boa Oportunidade" em verde
  enquanto a nossa tela dizia 50,9% · Condição Neutra, e a conclusão natural foi
  que a nossa estava quebrada. **Estava certa.** O `CSV_URL` do HTML continua
  vazio, então ele roda `generateDemoSeries()` e sorteia o resultado entre 15% e
  23% a cada carregamento — seis reloads seguidos deram 21,5 / 22,7 / 22,2 /
  22,1 / 19,8 / 21,2%, com o "IBOV" variando de 150.426 a 166.342 no mesmo dia.
  **Como conferir em 5 segundos, sem abrir código:** recarregar a página; se o
  número muda, é sorteio. A janela dela é a MESMA (`LOOKBACK_DAYS: 252`) e a
  fórmula é idêntica — com planilha conectada ela daria exatamente o nosso
  número. Nunca calibrar o radar por comparação com ela.
- **A régua de 252 pregões foi reconfirmada em 2026-08-13**, com o número de
  cada alternativa medido: 6 meses dava 0,0% (Extrema Oportunidade), 9 meses
  34,2% (Boa Oportunidade), 12 meses 50,9% (Neutra). O caso é instrutivo porque
  as três leituras são honestas e a intuição de mercado estava certa — o índice
  fechou o dia na mínima de 6 meses, caindo 4,81% em 5 pregões. O que segurava o
  número no meio era a mínima de **19/08/2025** (134.432 pts), ainda dentro da
  janela por 6 pregões. **Janela curta satura nos extremos** (bate 0% e 100% o
  tempo todo, porque o fechamento do dia vira a própria mínima ou máxima), e é
  isso que a de 52 semanas evita.
- **Rótulos e cores seguem a referência, e o radar é a ÚNICA tela onde verde
  não quer dizer "subiu"** (decidido em 2026-08-13, revertendo a direção de
  origem). As faixas são 🔥 Extrema Oportunidade, ✅ Boa Oportunidade,
  ⚖️ Condição Neutra, ⚠️ Momento de Cautela e 💀 Risco Máximo, com verde no
  fundo e vermelho no topo. A direção anterior descrevia só posição ("Fundo da
  faixa", "Topo da faixa") pintada com verde = alta, por dois motivos que
  continuam verdadeiros e viraram custo assumido: cor de aprovação sobre a
  mínima é recomendação sem texto, e verde significa "subiu" em toda posição da
  carteira. **Trocar um sem o outro produz o pior dos dois** — rótulo de
  oportunidade em cima de cor de queda —, então rótulo e cor andam juntos.
- **A troca é de uma constante só.** `RADAR_BANDS` em `lib/market-radar.ts`
  alimenta a legenda de 5 cards, os arcos do gauge, a cor da linha do gráfico e
  o rótulo embaixo do número em destaque. Não há segunda lista em lugar nenhum.
- **`emoji` é campo separado de `label`** porque `label` também monta o
  `aria-label` do gauge: leitor de tela anunciando "fogo" antes do nome da
  faixa atrapalha. Na tela o emoji entra com `aria-hidden`.
- **O aviso do rodapé teve de ser reescrito junto.** Ele dizia "não é indicação
  de compra nem de venda" a três dedos de um rótulo escrito "Extrema
  Oportunidade" — contradição literal na mesma dobra. Hoje diz que os rótulos
  nomeiam onde o preço fechou na faixa e que a decisão é de quem investe, o que
  mantém a proteção sem desmentir a tela.
- **O número em destaque fica no `foreground`, não na cor da faixa.** A faixa do
  meio é `--muted-fg`, a mesma cor de texto secundário: o número principal da
  tela pintado nela lia como campo desabilitado. A cor vive no ponteiro, na
  legenda e na linha.
- **O SVG da linha não tem texto nenhum.** Com `preserveAspectRatio="none"` a
  caixa estica na horizontal e letra esticada fica torta — os rótulos são HTML
  em volta, como no gráfico de evolução. De quebra, sem recuo lateral a posição
  do cursor vira a fração exata do índice do ponto, e o hover não mede `rect`.
  O ponto e o balão também são HTML: dentro do SVG esticado o círculo viraria
  elipse.
- **O gauge é o oposto**: `preserveAspectRatio` padrão, porque meia-lua não pode
  esticar — e é por isso que os números do eixo podem viver dentro dele.
- **Pregões consecutivos da mesma faixa viram uma `polyline` só** (20 no dado de
  hoje, contra as 248 `<line>` que a referência desenhava). Cada segmento novo
  começa no ponto ANTERIOR à virada, senão a troca de cor abre um buraco.
- **A 375px as três legendas do eixo se encostavam** ("15/08/2025134.432"). A
  faixa desce pra própria linha no celular e volta pro meio a partir do `sm`.

## Comparador de ativos (2026-08-13)

Rota `/comparar`: de dois a quatro tickers lado a lado — cotação, preço teto,
margem de segurança, rendimento líquido e P/VP — mais a simulação do mesmo
aporte em cada um. Referência foi outro HTML avulso da Beca.

- **A referência buscava tudo na brapi e caía em campo manual; aqui não existe
  nada pra digitar além do aporte.** Os cinco números já estão no banco, e o
  teto já é calculado com o ajuste da Beca aplicado. Mais que desnecessária, a
  busca dela não funcionaria: `defaultKeyStatistics` é 403 fora do sandbox no
  nosso plano, então DY e P/VP falhariam em tudo que não fosse PETR4, VALE3,
  ITUB4 ou MGLU3 — como o próprio aviso do arquivo admitia.
- **P/VP é recalculado (`preço ÷ VPA`), nunca copiado.** Copiar de API é
  exatamente a armadilha que a escala inconsistente da bolsai já criou uma vez.
- **O teto sai do MESMO método que manda no resto do app**: yield de 6% pra ação
  (o que `headlineMargin` usa e por onde `/preco-teto` ordena) e
  `DEFAULT_FII_YIELD` pra fundo. Escolher outro método aqui faria o comparador
  discordar da tabela sobre o mesmo ticker.
- **O rendimento exibido é LÍQUIDO.** `fetchJcpShares` traz a proporção de JCP
  dos tickers escolhidos e o comparador desconta os 15%. Mostrar bruto
  contradiria `/calculadoras` e `/proventos`, que já mostram líquido — BBAS3
  aparece com 2,5% aqui contra 2,9% de DY bruto, porque 99% do que ela pagou em
  12 meses foi JCP.
- **Não existe "melhor" nem troféu, e a ausência é o ponto.** A referência
  pintava de verde a melhor célula de cada linha e coroava um vencedor com 🏆.
  Isso é recomendação de compra em forma de cor: o produto não recomenda, e
  "maior rendimento" não é "melhor ativo" — o próprio app exclui do ranking de
  proventos quem pagou mais de 15% em 12 meses, porque quase sempre aquilo é
  devolução de capital. Ficou o extremo marcado e NOMEADO: o selo diz "maior" e
  "menor", que são fatos, e não "melhor", que é conselho.
- **`extremeIndex` devolve -1 no empate.** Com duas colunas no mesmo valor,
  apontar uma delas seria escolha arbitrária apresentada como resultado. Com um
  valor só também não marca: comparar um número com nada não compara.
- **A simulação divide pelo INVESTIDO, não pelo digitado** — o defeito que a
  calculadora de FII já teve e que a referência repete (`valor × dy`). Medido:
  dois ativos com DY idêntico de 10% e aporte de R$ 5.000, um com cota de
  R$ 1.200 e outro de R$ 10, rendem R$ 480 e R$ 500. Pela conta ingênua os dois
  dariam R$ 500 e pareceriam iguais — escondendo justamente a diferença que a
  tela existe pra mostrar. O troco aparece como "sobra parada" porque é ele que
  explica o número.
- **A seleção vive na URL (`?ativos=PETR4,VALE3`), não em estado.** Assim o
  servidor busca só os dois a quatro escolhidos — contra os ~690 que
  `/preco-teto` embarca por pageview — e a comparação montada vira link. O
  parser sanitiza formato, remove repetido e corta no limite: o valor vem da
  URL, que qualquer um edita.
- **Ticker fora do catálogo é barrado no seletor.** Aceitar produziria uma
  coluna vazia, que se lê como "esse ativo não tem dado" em vez de "esse código
  não existe".
- **A largura mínima da tabela acompanha o número de colunas.** Com o piso fixo
  de 34rem que a referência usa, comparar DOIS ativos num celular já obrigava a
  rolar de lado pra ver a segunda coluna — e comparação em que só um lado
  aparece não compara. O que impedia as duas colunas de caberem não eram os
  valores: era o selo "maior" INLINE, que somava ~55px. Selo e nota foram pra
  baixo do número e o caso de dois ativos passou a caber inteiro a 375px.
- **`formatMultiple` nasceu aqui**: `toFixed(2)` imprime "1.20", que em
  português se lê como mil e duzentos. `/preco-teto` não exibe P/VP, então não
  havia formatador de múltiplo no projeto.
- **Entra pelas calculadoras, não pela barra de navegação.** Com oito destinos
  sobram ~45px por item a 375px e um nono deixaria menos do que o rótulo
  "Notícias" ocupa. `/calculadoras` é a tela de ferramentas, que é o que ele é.

## Caminho de acesso, para receber alunas (2026-08-13)

Auditoria antes de abrir a plataforma. **O login estava quebrado para qualquer
conta nova**, e a causa não estava no código: `site_url` do projeto Supabase era
`http://localhost:3000`, então o link de confirmação de todo e-mail mandava a
pessoa para a máquina dela. `uri_allow_list` estava vazia. Ninguém tinha
percebido porque só existia uma conta, criada antes de a confirmação importar.

- **Config aplicada pela Management API em 2026-08-13:** `site_url` →
  `https://www.centralcbi.site`, `uri_allow_list` → os domínios que respondem
  (www, apex, vercel.app e localhost), `password_min_length` 6 → 8. O mínimo de
  8 já era o do Zod; com o banco em 6, senha aceita pelo painel era recusada
  pelo formulário sem explicação.
- **O domínio canônico é `www.centralcbi.site`, não o apex.** O apex responde
  308 pro www, e isso quebrava a recuperação de senha em silêncio: o
  `redirectTo` que a action monta a partir do cabeçalho `Host` saía como
  `https://www.centralcbi.site/auth/confirm?next=/nova-senha`, o Supabase não
  achava esse domínio na allow list e **substituía pelo `site_url` sem avisar**
  — o link do e-mail levava pra home, sem o `/auth/confirm` e sem o `next`. A
  aluna clicaria em "redefinir senha" e cairia numa tela qualquer.
- **`POST /auth/v1/admin/generate_link` é como se testa isso sem enviar
  e-mail**: devolve o link que iria na mensagem, com o `redirect_to` já
  resolvido. Foi assim que o defeito acima apareceu, e assim que a correção foi
  conferida. Confirmado no mesmo teste que destino fora da allow list é
  recusado e cai no `site_url` — a lista é o que impede o link de um domínio
  confiável apontar pra fora.
- **O plano gratuito recusa duas coisas que foram tentadas:** traduzir os
  templates de e-mail (HTTP 400 — exige SMTP próprio) e ligar a proteção contra
  senha vazada (HTTP 402 — exige Pro). ~~Os e-mails continuam em inglês.~~
  Com o SMTP próprio de 2026-08-18 os templates foram traduzidos; a proteção
  contra senha vazada continua exigindo Pro.
- **`rate_limit_email_sent` ERA 2 POR HORA e `smtp_host` era nulo.** O
  remetente embutido do Supabase é declaradamente de teste — da terceira aluna
  da hora em diante o e-mail não saía. Desde 2026-08-18 é a Resend, com 30 por
  hora.
- **`scripts/criar-alunos.mjs` é a saída disso.** Cria as contas em lote pelo
  admin API já com `email_confirm: true` — nenhum e-mail é disparado e a aluna
  entra na hora com uma senha provisória de 12 caracteres. Reexecutar é seguro:
  quem já existe é PULADA, nunca sobrescrita, senão rodar de novo trocaria a
  senha de quem já escolheu a dela. O alfabeto da senha não tem `O/0` nem
  `I/l/1` — ela vai ser lida de uma tela e digitada em outra.
- **O CSV de senhas sai com modo 0600 e entrou no `.gitignore`.** É credencial
  em texto puro: entregar e apagar.
- **`/conta` existe por causa da senha provisória.** É o único caminho de troca
  que NÃO depende de e-mail, e é o que fecha o ciclo do onboarding em lote. O
  link mora ao lado de "Sair" no `AppHeader` porque a aluna não pode precisar
  adivinhar a URL.
- **`/recuperar` + `/nova-senha` fecham o fluxo por e-mail** (o limite de
  2/hora que os travava caiu em 2026-08-18). O pedido responde a MESMA coisa
  para e-mail existente e inexistente — resposta diferente transformaria o
  formulário em consulta de quem tem conta.
- **`/auth/confirm` ganhou `next`**, que é o que separa confirmação de cadastro
  (vai pra carteira) de redefinição de senha (vai pro formulário). O valor é
  validado: só caminho relativo com uma barra. Sem isso, `?next=https://…`
  faria a rota virar redirecionador aberto, levando pra fora alguém que acabou
  de se autenticar — e a partir de um domínio confiável.
- **`/recuperar` entrou na allowlist do proxy; `/nova-senha` NÃO.** Quem chega
  na segunda vem do link, que passa antes por `/auth/confirm` e já sai com
  sessão. Deixá-la pública abriria um formulário de trocar senha pra quem não
  provou ser dona da conta.
- **A mensagem de erro de confirmação estava truncada** desde sempre: "Tente
  fazer login; se o acesso cria a conta de novo." Faltava pedaço, e ela aparece
  exatamente na tela em que a aluna cai quando o link falha.
### A plataforma é fechada: acesso só por autorização

Decisão da mesma data. Não existe cadastro aberto — só entram os e-mails que nós
liberamos. Hoje pelo script; o plano é liberar pelo **webhook da Kiwify**, com a
compra virando conta.

- **`disable_signup: true` no projeto Supabase.** É o servidor que fecha a
  porta, não a interface: `POST /auth/v1/signup` responde 422 "Signups not
  allowed for this instance" mesmo chamado direto, sem passar pela tela.
- **O admin API NÃO é afetado por isso**, e é o que faz o modelo funcionar:
  verificado em 2026-08-13 que `POST /auth/v1/admin/users` continua criando
  conta com `disable_signup` ligado, e que a conta criada loga normalmente. É
  por aí que o script entra, e é por aí que o webhook vai entrar.
- **A action de cadastro e o `signupSchema` foram REMOVIDOS**, não desativados.
  Com o servidor recusando `signUp()` por definição, deixá-los seria um caminho
  que só produz erro em inglês depois de a pessoa preencher o formulário.
- **`/cadastro` continua existindo, sem formulário.** A URL já circulou; quem
  chegar por link antigo precisa entender por que não consegue se cadastrar, em
  vez de bater num 404. O link no login virou "Ainda não tem acesso? Como
  conseguir".
- **Revogar acesso é `scripts/acesso.mjs`, e usa o banimento nativo do
  Supabase (`ban_duration`), não uma coluna nossa.** Medido em 2026-08-13: o
  login passa a responder "User is banned" E **o token já emitido passa a
  responder 403** — a sessão aberta cai na hora, em vez de valer até expirar.
  Revogação que só vale na próxima hora não é revogação. De quebra não precisa
  de migration nem de consulta ao banco em toda requisição, que é o que uma
  coluna própria obrigaria o proxy a fazer.
- **Revogar NÃO apaga nada.** Carteira, proventos e ajustes ficam intactos, e
  restaurar é uma chamada. Era esse o problema de usar "apagar a conta" como
  revogação: estorno pode ser revertido, exclusão não.
- **`scripts/supabase-admin.mjs` existe porque os dois scripts liam as chaves
  do mesmo jeito.** Duas cópias de código que carrega credencial saem caras: se
  uma errar o nome da variável, o sintoma aparece como "não achei a aluna" em
  vez de "falta a chave". O `listUsers` de lá pagina — o admin API devolve 50
  por página e não avisa que cortou, então a turma passar de 50 faria a busca
  por e-mail não achar quem está na página 2.
- **O webhook da Kiwify entrou em 2026-08-18** — ver a seção própria. Na
  compra ele CONVIDA (`admin/invite`, não `admin/users` com senha), no
  reembolso usa o mesmo `ban_duration` do script.

- **Verificado ponta a ponta em 2026-08-13** com uma conta descartável, depois
  apagada: login com a provisória, troca em `/conta`, senha antiga recusada
  (HTTP 400), senha nova aceita, senha de 7 caracteres recusada pelo BANCO
  (HTTP 422, "Password should be at least 8 characters") — ou seja, o novo
  mínimo está valendo do lado do servidor, não só no formulário. O gatilho de
  perfil preenche `display_name` a partir do `user_metadata` e nasce com
  `is_curator` false.

## SMTP próprio pela Resend (2026-08-18)

Fecha o item 1 da lista. Custo R$ 0 (faixa grátis: 100 e-mails/dia, 3.000/mês).
Tudo aplicado pela Management API (`PATCH /v1/projects/{ref}/config/auth`);
nada disso vive no código nem no `.env`.

- **Config:** `smtp_host smtp.resend.com`, `smtp_port "465"` (a API quer
  STRING — com número devolve 400 `expected string, received number`),
  `smtp_user resend`, `smtp_pass` = a chave da Resend, remetente
  `Central CBI <nao-responda@centralcbi.site>`, `rate_limit_email_sent` 2 → 30.
- **A chave da Resend é send-only e mora SÓ na config de auth do Supabase.**
  Não lista domínios (`GET /domains` devolve 401 `restricted_api_key`) e não
  serve pra mais nada — se vazar, o dano é alguém mandar e-mail em nome do
  domínio, e a rotação é gerar outra no painel da Resend e repetir o PATCH.
  Como conferir se o domínio está verificado sem essa permissão: enviar pra
  `delivered@resend.dev` (endereço de teste da Resend, não chega a ninguém) —
  domínio não verificado leva 403 antes de sair.
- **Os seis templates estão em pt-BR e na forma `token_hash`**, não
  `{{ .ConfirmationURL }}`:
  `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=…&next=…`.
  Confirmação `type=email`; recuperação `type=recovery&next=/nova-senha`;
  convite `type=invite&next=/nova-senha`; magic link `type=magiclink`; troca
  de e-mail `type=email_change&next=/conta`; reautenticação mostra `{{ .Token }}`.
- **Por que `token_hash` e não o link padrão:** `ConfirmationURL` passa pelo
  `/auth/v1/verify` do Supabase e, no convite e no magic link, devolve os
  tokens no `#hash` da URL de destino. Este app não tem client de browser
  montado em lugar nenhum (`lib/supabase/client.ts` existe e ninguém importa),
  então o hash morria no `/login` — **o convite nunca teria funcionado**. A
  rota `/auth/confirm` já sabia verificar `token_hash` (`verifyOtp`) desde o
  início; só faltava o e-mail apontar pra ela.
- **Custo assumido:** `{{ .SiteURL }}` é fixo em `https://www.centralcbi.site`.
  Recuperação pedida a partir do `localhost` manda link pra produção — o
  `redirectTo` da action deixou de importar pro destino do link (continua
  sendo enviado, é inofensivo).
- **Conferido contra a PRODUÇÃO em 2026-08-18** com `generate_link` (devolve
  o `hashed_token` sem enviar e-mail) numa conta descartável, depois apagada:
  convite → 307 `/nova-senha` com cookie `sb-*`; recuperação → idem; o mesmo
  token de novo → `/login?erro=confirmacao` (uso único). E um convite real
  chegou na caixa do Pedro pelo SMTP novo — o GoTrue responde 500 quando o
  SMTP recusa, então o 200 com `invited_at` já é prova de aceite.
- **O que isso muda pro webhook da Kiwify (item 7):** o caminho vira
  `POST /auth/v1/invite` — a compra dispara o e-mail "Acesso liberado", a aluna
  clica, cai em `/nova-senha` com sessão e escolhe a senha. Sem CSV, sem senha
  provisória. `admin/users` + `ban_duration` continuam sendo o reembolso.
- **`/nova-senha` agora serve DOIS fluxos** (recuperação e convite). O texto da
  tela fala em "nova senha", que cabe nos dois; se um dia diferenciar, o `type`
  não chega até ela — só o `next`.

## Webhook da Kiwify (2026-08-18)

Fecha os itens 7 e 12 da lista, e é a segunda metade do item 1: com o SMTP a
compra pode virar acesso sem ninguém rodar script. Rota
`POST /api/webhooks/kiwify`, lógica pura em `lib/kiwify.ts`, ações de acesso
em `lib/access.ts`, trilha em `access_events` (migration 0019, aplicada em
produção pela Management API no mesmo dia).

- **O payload do webhook NÃO está documentado em docs.kiwify.com.br** — o
  site cobre a API REST (`/sales`, `/webhooks`) e o OpenAPI confirma só os
  gatilhos (`compra_aprovada`, `compra_reembolsada`, `chargeback`,
  `subscription_canceled/late/renewed`, `boleto_gerado`, `pix_gerado`,
  `carrinho_abandonado`, `compra_recusada`) e que cada webhook tem um `token`.
  O formato entregue foi cruzado entre quatro implementações públicas
  independentes, e coincide em todas: `order_id`, `order_status`
  (`paid`/`waiting_payment`/`refused`/`refunded`/`chargedback`),
  `webhook_event_type` (`order_approved`, `order_refunded`,
  `subscription_canceled`…), `Customer.{email,full_name}`,
  `Product.product_id`, `Subscription.status`. **Por isso a rota grava o
  payload bruto** e aceita apelidos (`customer` minúsculo, `product.id`): a
  primeira entrega real é a fonte de verdade.
- **Assinatura: HMAC-SHA1 com o token do webhook, mensagem
  `JSON.stringify(body)`, hex em `?signature=`.** A rota confere contra o
  corpo bruto E contra o re-serializado — se a Kiwify mandar JSON com espaço,
  só o segundo bate. Comparação em `timingSafeEqual`. Sem
  `KIWIFY_WEBHOOK_TOKEN` a rota responde 503 para tudo (falha fechada, mesma
  regra do `CRON_SECRET`).
- **A decisão lê o TIPO do evento antes do status**, e isso não é estilo:
  `subscription_late` chega com o `order_status` da compra original (`paid`);
  olhar só o status liberaria acesso para quem está com a renovação atrasada.
  Reembolso e chargeback vencem tudo; `subscription_late` só é registrado (a
  Kiwify manda `subscription_canceled` quando desiste de cobrar, e é aí que
  revoga); boleto, pix, recusada e carrinho abandonado são ignorados com 200.
- **Idempotente por `(source, order_id, event_type)`.** A Kiwify reenvia o
  evento quando não recebe 2xx; a segunda entrega responde 200 `duplicate`
  sem tocar em nada. Evento que terminou em `error` NÃO conta como tratado —
  a retentativa dela é a nossa retentativa. Corrida entre duas entregas
  simultâneas é aceita: convidar duas vezes e banir duas vezes são operações
  idempotentes por natureza.
- **Na compra ele CONVIDA, não cria com senha.** `grantAccess`: conta não
  existe → `inviteUserByEmail` (e-mail "Acesso liberado" → `/nova-senha`);
  existe e revogada → tira o banimento; existe e nunca confirmou → reenvia o
  convite (o link vale 1 hora e some); existe e ativa → nada. **Restaurar
  quem nunca confirmou também reenvia** — foi o passo 7 do teste que mostrou:
  reembolsada antes de aceitar e comprando de novo ficaria sem banimento e
  sem caminho para dentro.
- **`KIWIFY_PRODUCT_IDS` (opcional) filtra por produto**; vazio reage a tudo
  que o webhook mandar. `KIWIFY_DRY_RUN=1` grava a decisão sem executar — é
  para o primeiro contato com o payload real e para o botão "Testar webhook"
  do painel, que dispara um evento de amostra assinado com o mesmo token (e
  convidaria o e-mail de amostra, se não fosse o dry run).
- **Erro nosso responde 500** (banco, admin API) e fica em `access_events`
  com `action = 'error'`; falha ao GRAVAR a trilha não derruba a resposta,
  porque o acesso já foi alterado e um 500 aí faria a Kiwify reaplicar.
- **`/api/webhooks` entrou na allowlist do proxy.** Sem isso o portão
  respondia 307 para `/login` e a Kiwify registraria o webhook como falho.
- **O login agora explica a revogação.** `signInWithPassword` devolve
  `user_banned`, e a tela dizia "e-mail ou senha incorretos". Medido em
  2026-08-18: o GoTrue devolve `user_banned` ANTES de conferir a senha, então
  esconder na tela não protegia nada — quem chamar a API com a anon key já
  descobre. A mensagem diz que o acesso está suspenso e por que costuma estar.
- **`acesso.mjs convidar`** faz à mão o que o webhook faz na compra — para
  cortesia, turma antiga e teste. Aceita `email "Nome"` e pula quem já tem
  acesso; revogada é avisada, não restaurada.
- **Testado em 2026-08-18:** `node scripts/testar-kiwify.mjs` (12 casos do
  módulo puro: assinatura bruta e re-serializada, token errado, apelidos,
  cada tipo de evento, filtro de produto) e ponta a ponta contra o dev server
  + banco de produção com `delivered@resend.dev` (caixa de teste da Resend):
  assinatura errada 401 → compra `invited` → mesma compra `duplicate` → pix
  `ignored` → reembolso `revoked` (banida) → compra `restored` (+ convite
  reenviado) → payload sem cara de venda `ignored` com 200. Descartável e
  linhas da trilha apagadas depois.
- **Ligado em produção em 2026-08-18** (webhook no painel + variável na
  Vercel), sem dry run: por construção, payload que não se entende vira
  `ignored` — nunca ação errada —, e o dry run só atrasaria quem comprasse no
  dia. `KIWIFY_DRY_RUN` continua existindo para investigar sem agir. Rate: 30
  e-mails por hora no Supabase e 100 por dia na Resend grátis — um lançamento
  com mais de 100 compras num dia estoura a Resend; o plano pago é US$ 20/mês.

## Substituição atômica dos proventos (2026-08-18)

Fecha o item 8. `syncDividends` precisa SUBSTITUIR o histórico de cada ticker
(o valor faz parte da chave primária de `dividend_payments`, então upsert
duplicaria pagamento revisado). Até aqui isso era `delete … in (tickers)` e
depois `insert` em blocos de 500, em duas requisições PostgREST sem transação:
um único valor recusado pelo banco — 3,4e15 estourando `numeric(18,8)`, zero
no `check > 0`, duplicata na chave — derrubava o bloco inteiro do insert, e
todos os tickers dele e dos blocos seguintes ficavam sem nenhum pagamento até
a próxima rodada. O `sane()` fechou o gatilho conhecido; isto fecha o desenho.

- **`public.replace_dividend_payments(batch jsonb)`** (migration 0020) recebe
  `[{ticker, payments:[…]}]` e, para cada ticker, faz o delete e o insert
  dentro de `begin … exception` — que o Postgres executa como subtransação.
  Falhou o insert daquele ticker, só ele volta ao estado anterior; o motivo
  vai no retorno (`failed: [{ticker, error}]`) e os outros seguem. Uma
  chamada a cada 100 tickers (`REPLACE_BATCH`), não uma por ticker.
- **`revoke execute … from public, anon, authenticated`.** RPC em `public`
  nasce executável por qualquer papel do PostgREST, e esta escreve numa tabela
  cuja RLS só dá SELECT. Conferido: anon recebe `42501 permission denied`;
  só `postgres` e `service_role` têm EXECUTE.
- **`DividendsSyncSummary.paymentsFailed`** lista os tickers mantidos como
  estavam, e cada um vai pro log com o erro do banco. `payments` passou a ser
  o que a função de fato inseriu, não o tamanho do array montado.
- **Verificado em produção em 2026-08-18** com duas empresas descartáveis
  (`ZZZA3`, `ZZZB3`, apagadas depois — o cascade levou os pagamentos): lote
  com A válida e B com valor de 3,4e15 → A substituída, B `numeric field
  overflow` e o histórico antigo de B intacto. Depois `syncDividends(5)` pelo
  dev server: 149 pagamentos substituídos, `paymentsFailed: []`, contagem
  total de linhas idêntica antes e depois.
- **Não é transação do lote inteiro de propósito.** Uma transação única
  protegeria tudo-ou-nada, mas um ticker corrompido bloquearia a atualização
  dos outros 99 — pior que o defeito original, que ao menos gravava a maioria.
  Subtransação por ticker isola o ruim sem punir o resto.

## Cor quebrada no radar e no login (2026-08-14)

Origem: vídeo da Beca de 13/08 às 18:37, filmando a tela do notebook com o
radar da referência ao lado do nosso. O que ela apontava era a divergência de
número; o que o vídeo REVELOU foi um defeito de cor, visível justamente porque
os dois gauges apareciam lado a lado.

### O gauge tinha cinco faixas e três cores

- **A rampa gastava três famílias pra cinco degraus** — `positive-deep`,
  `positive`, `muted-fg`, `negative`, `negative-deep`. No arco os pares quase
  se fundiam: dois verdes vizinhos, dois vermelhos vizinhos. A legenda
  prometia cinco faixas e o desenho entregava três blocos.
- **O meio era `--muted-fg`, a cor de texto secundário.** Num gauge, cinza lê
  como "sem dado / desabilitado" — e é a faixa mais comum da escala, então o
  estado normal da tela vinha pintado de desligado. O `CurrentReading` já
  tinha tirado o cinza do número em destaque pelo mesmo motivo; o arco ficou.
- **Entraram `--scale-caution` (âmbar) e `--scale-warn` (laranja)**, com
  primitivos próprios nas duas paletas. Ficam fora de `--primary-*` (não são
  marca) e fora de `positive`/`negative` (não são alta nem queda): são posição
  numa régua. Hoje só `RADAR_BANDS` consome, e por `var()` direto — não há
  utility no `@theme` porque não há classe pra criar.
- **O matiz do âmbar foi escolhido LONGE do ouro de propósito:** 97° contra os
  ~60° da marca, ΔE 18,9 no escuro. Reusar `--primary` era a alternativa
  barata, e produziria um arco institucional no tema claro — onde o ouro é
  `#83600F`, o mesmo marrom do botão que este mesmo commit consertou.
- **Medido, não estimado.** Rampa final e contraste sobre o painel (a cor da
  faixa também é texto no balão do gráfico, daí a régua de 4,5:1):

  | faixa | escuro | painel | claro | painel |
  | --- | --- | --- | --- | --- |
  | 0–20 | `#5BD3A0` | 8,89 | `#0F5F47` | 6,48 |
  | 20–40 | `#3FBF87` | 7,11 | `#15795A` | 4,55 |
  | 40–60 | `#E6D24F` | 10,80 | `#6B6413` | 4,92 |
  | 60–80 | `#F2985A` | 7,43 | `#A25211` | 4,75 |
  | 80–100 | `#FF8A78` | 7,22 | `#8F2820` | 7,15 |

  Matiz progride 160° → 97° → 59° → 35° nos dois temas, e o ΔE entre degraus
  vizinhos nunca fica abaixo de 8,3.
- **Sobre papel todo matiz saturado escurece** — o âmbar vira oliva e o
  laranja vira terracota. Isso é limite da superfície, não escolha: amarelo
  claro sobre branco não tem contraste pra ser texto. O que se preserva é a
  PROGRESSÃO, e é ela que faz a régua parecer régua.

### O ouro do tema claro era marrom

- **`--primary` fazia dois trabalhos incompatíveis.** Como tinta precisa de
  4,5:1 e por isso escurece até `#83600F` no claro; como preenchimento de
  botão isso vira um marrom de lama com texto branco, que lê como
  desabilitado. Foi a segunda coisa que o vídeo deixou óbvia.
- **A régua do preenchimento é OUTRA: 3:1** (contorno de controle, WCAG
  1.4.11), e quem precisa de 4,5:1 é o texto EM CIMA dele. Com isso o claro
  sobe pro `--cbi-gold-deep` (`#A87F22`): 3,46:1 sobre o papel, 5,45:1 pro
  preto que fica em cima. Continua sendo ouro.
- **`--primary-surface` / `--primary-surface-deep` / `--primary-surface-fg`.**
  O terceiro é `--cbi-black` nos DOIS temas — some a inversão que o
  `--primary-fg` fazia (branco no claro, preto no escuro), porque agora o
  fundo é ouro dos dois lados.
- **`--primary-fg` foi REMOVIDO, não deixado de lado.** Todos os 17 sítios de
  `bg-primary` eram preenchimento e viraram `bg-primary-surface`; o token
  ficou sem consumidor. O `AGENTS.md` dizia que separar os papéis "seria mexer
  em 29 arquivos pra ganhar nada" — foram 14 arquivos, quase todos por
  substituição mecânica, e o ganho é o botão principal do app.
- **`::selection` foi junto:** realce dourado com texto preto, no lugar do
  marrom com branco.

### O login abria com chrome de aplicativo

- **A faixa do topo virava 56px de nada.** `AppTopBar` esconde a marca em
  `/login` e `/cadastro`, mas continuava pintando fundo, `backdrop-blur` e
  `border-b` — e a borda cortava o degradê do fundo com um risco duro logo
  abaixo. Sem marca não há faixa: sobra o botão de tema, e o `header` fica
  transparente e `pointer-events-none` (com `pointer-events-auto` no botão,
  senão ele para de receber clique).
- **`--glow-green` não existe mais no tema claro.** 5% de verde espalhado por
  680px sobre papel quase branco não tem passos de 8 bits pra virar degradê:
  virava anel concêntrico visível no terço esquerdo da tela. Sobre preto o
  mesmo valor tem escala de sobra e continua valendo. O brilho de ouro caiu de
  0,10 pra 0,07 pelo mesmo motivo.
- **O `⚠️` do rodapé não abria espaço** mesmo com espaço no JSX. Virou `span`
  com `mr-1.5` e `aria-hidden` — mesma separação que `RADAR_BANDS` já fazia
  entre `emoji` e `label`, e pelo mesmo motivo: leitor de tela não deve
  anunciar "sinal de aviso" antes da frase. Vale no rodapé global e no `/chat`.
- **Campo de senha ganhou "Exibir".** A senha do primeiro acesso é provisória,
  tem 12 caracteres e sai de um CSV — é lida numa tela e digitada em outra.
  Sem conferir o que digitou, a aluna recebe "e-mail ou senha inválidos" sem
  saber se errou a senha ou se não tem acesso. Alvo de 56×36 e `pr-20` no
  campo (medido: a caixa do botão ocupa 68px com o rótulo maior, "Ocultar").
- Placeholders nos dois campos e `autoFocus` no e-mail.

### O matcher do proxy nunca valeu

Achado ao tentar rodar o QA local: o dev server devolvia **307 pra `/login` em
todo CSS, JS e imagem**, e a tela abria sem estilo nenhum.

- **O export tem que se chamar `config`.** Conferido na doc do Next instalado
  (16.2.12, `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/proxy.md`):
  o codemod de `middleware` pra `proxy` renomeia o arquivo e a função, e só —
  `proxyConfig` não existe na API. Sem achar o objeto, o Next assume que não
  há matcher e, nas palavras da doc, roda o proxy em toda requisição
  *"including static files (`_next/static`), image optimizations
  (`_next/image`), and assets in the `public/` folder"*.
- **Em produção o defeito estava MASCARADO, não ausente.** A Vercel serve
  estático pela CDN, antes da função — então o CSS nunca passava pelo portão.
  O que passava era todo o resto, pagando um `getUser()` no Supabase por
  requisição que o matcher deveria ter dispensado.
- **`/_next/data` roda mesmo excluído**, e é intencional: a doc diz que é pra
  evitar proteger a página e esquecer a rota de dados.
- Conferido depois da correção: `_next/static` e `public/` passam direto,
  `/radar` continua redirecionando pra `/login` sem sessão.

## A aba Fundos usava régua de ação (2026-08-17)

A Beca reclamou que "o cálculo de FII está puxando dado como se fosse ação".
**O cálculo estava certo** — `fiiCeiling` é `distribuído12m ÷ yield` e nunca
tocou em LPA nem payout. Mas o sintoma que ela viu era real, em dois
parâmetros herdados da aba de ações.

- **O filtro de categoria lia `sector`, que só descreve empresa.** Nos 373
  fundos ele vem vazio em 221 e como "Miscellaneous" em 145 — o dropdown da
  aba Fundos oferecia literalmente *Miscellaneous* e *Finance*, em inglês.
  Quem descreve fundo é `segment`, preenchido em 334. Hoje existe
  `categoryOf(asset)`, e as opções saem só do tipo que está na aba: antes
  vinham do universo inteiro, então escolher um setor de empresa esvaziava a
  tabela de fundos.
- **Os nomes de segmento são os que a bolsai dá, não os do mercado.**
  Multicategoria (130), Outros (85), Logística (33), Escritórios (26),
  Shoppings (24), Residencial (16), Hospital (7), Títulos e Val. Mob. (7),
  Varejo (4), Hotel (2), 39 sem segmento. A Beca pediu Tijolo/Papel/Híbrido/
  FoF; traduzir exigiria decidir em que balde caem os 215 de
  "Multicategoria"+"Outros", o que seria classificação inventada por nós.
  Decisão do Pedro em 2026-08-17: usar o dado real.
- **O piso de liquidez virou função do tipo** (`minDailyTraded`): ação
  R$ 1 milhão, fundo R$ 100 mil. Com a régua de ação, 284 dos 373 fundos
  entravam como "pouco negociada" — 76%, contra 48% das ações. Nessa proporção
  o toggle deixa de filtrar e passa a esconder a aba. Em R$ 100 mil os dois
  empatam em ~44%, e o número na tela caiu de 274 para 149.
- **`P/VP` virou coluna da aba Fundos**, recalculado (`preço ÷ VPA`) e nunca
  copiado — cobertura de 338 dos 373, com 2 outliers. Fica ANTES do teto pra
  que teto e margem sigam lado a lado. Sem ele, o conselho da Beca de "não
  comprar fundo de papel acima de 1" ficava teórico numa tela que não mostrava
  o número.
- **`MethodColumn` ganhou `format`.** Toda coluna era dinheiro até o P/VP
  entrar, e `formatBRL(0.79)` imprimiria "R$ 0,79" num múltiplo. O `Cell` do
  card mobile passou a receber a coluna inteira pelo mesmo motivo, e a grade
  ganhou o caso de 3 células — antes a terceira sobrava sozinha numa grade de
  duas.
- **Sobrou vocabulário de ação em dois lugares menores**, corrigidos junto: o
  cabeçalho dizia "Empresa" na aba de fundos e a contagem dizia "Outras 25"
  (concordância vinda de "empresas").

### O que veio do HTML da Beca e o que não veio

Ela mandou uma página inteira redesenhada. Entraram a ideia do P/VP e os
blocos didáticos. **Não entraram**, e o motivo importa:

- **A margem dela é `÷ cotação`.** É exatamente a variante que este arquivo
  proíbe reintroduzir — foi ela que fez o chat afirmar "a ação está 96% abaixo
  do teto". A nossa continua `÷ teto`.
- **O fallback de dados de demonstração** (`DEMO_FUNDS`, HGLG11 a R$ 168,50
  inventado). Mesmo defeito do radar de referência, que já gerou um "nosso
  radar está errado".
- **A planilha Google + Apps Script + brapi paga.** O dado já está no nosso
  banco pela bolsai Pro, e o `.gs` dela chama `/api/v2/fii/dividends` da
  brapi, que no nosso plano só responde no sandbox.

## BDR: investir no exterior sem fonte nova (2026-08-17)

Um aluno reclamou que só conseguia cadastrar ação e FII. A Beca pediu ETF,
exterior, renda fixa, Tesouro e cripto. BDR foi o primeiro porque é o único
que **não custa fonte de dado nenhuma**.

- **A capacidade já existia.** `AAPL34` responde na brapi contratada a
  R$ 79,17, em reais (medido em 2026-08-17), e o catálogo tem 794 BDRs com
  cotação gravada. Quem digitasse `AAPL34` no formulário já salvava — só que
  classificado como 'stock', porque o enum não tinha outra opção. O trabalho
  foi de RÓTULO, não de capacidade: sem `bdr`, o exterior entrava na
  composição do resumo como "Ações".
- **Migration 0014 aplicada em produção em 2026-08-17**, pela Management API
  (`POST /v1/projects/{ref}/database/query`), porque o MCP está em
  `read_only` e a CLI do Supabase não está instalada nesta máquina. Antes:
  `stock, fii`. Depois: `stock, fii, bdr`. Operação aditiva — as 227 posições
  existentes não foram tocadas.
- **`lib/asset-type.ts` nasceu porque o rótulo estava em três lugares**
  (selo do card, composição do resumo, contexto do chat). Com dois tipos isso
  era barato; com o terceiro, um deles ia ficar pra trás e a mesma posição
  apareceria como "BDR" na carteira e "Ação" na resposta da assistente. É
  `Record<AssetType, …>` de propósito: valor novo no enum sem rótulo passa a
  ser erro de compilação.
- **`lib/brapi.ts` tinha uma segunda cópia de `AssetType`**, e foi ela que
  quebrou o build ao acrescentar 'bdr'. Apagada — o tipo agora vem de
  `types/portfolio`.
- **A brapi MARCA o BDR no `/tickers`** (`assetType: "bdr"`), ao contrário do
  que a primeira versão deste código supôs. A detecção usa o sinal dela; o
  regex `^[A-Z]{4}3\d$` ficou de rede pro caso de a busca vir sem tipo, e não
  colide com o resto da B3 — papel comum tem um dígito (PETR4), unit e FII têm
  dois começando em 1 (KLBN11, MXRF11).
- **BDR ficou no verde na composição** por eliminação: ouro e cinza já estavam
  ocupados, e uma terceira tonalidade de ouro viraria a mesma barra repetida.
  Aqui verde é categoria, não alta — a barra não fala de direção de preço.
- **Nenhum dos 794 BDRs tem provento gravado**, e isso precisou de campo
  próprio (`DividendIncomeReport.tickersWithoutDividendData`). A bolsai não
  cobre empresa estrangeira e o dividendo da brapi só responde no sandbox —
  mas o recibo REPASSA o que a empresa distribui lá fora. Sem o aviso, quem
  cadastra AAPL34 lê "R$ 0,00 recebido" e conclui que a Apple não paga. A
  lista é restrita a BDR de propósito: ação brasileira sem provento gravado
  provavelmente não pagou mesmo, e avisar ali viraria ruído em cima de um fato
  correto. O mesmo aviso vai pro `CONTEXTO_CARTEIRA` do chat, proibindo o
  modelo de afirmar que esses ativos renderam zero.
- **O que BDR NÃO resolve:** quem tem conta em corretora lá fora e compra AAPL
  direto na Nasdaq. Aquilo é ativo em dólar e puxaria câmbio pra carteira
  inteira.

## Renda fixa, ETF e a rampa categórica (2026-08-17)

- **Renda fixa ganhou TABELA PRÓPRIA** (`fixed_income_positions`, migration
  0017), e não mais um valor no enum de `positions`. Aquela tabela exige
  `ticker`, `quantity` e `avg_price` como NOT NULL; um CDB não tem nenhum dos
  três. Forçar faria o banco guardar `quantity = 1` de coisa nenhuma, e toda
  tela precisaria do caso especial de qualquer jeito.
- **Nenhuma fonte de dado nova.** `lib/bcb.ts` já buscava a série 12 do SGS de
  graça. Ganhou `getCdiAccrual`, que devolve o fator acumulado E a contagem de
  pregões — a segunda de brinde, porque a série publica um ponto por DIA ÚTIL,
  o que exclui feriado bancário sem calendário da B3. É o expoente `dias/252`
  do prefixado.
- **O percentual do CDI é aplicado a CADA TAXA DIÁRIA antes de compor**, nunca
  ao acumulado depois. Medido com a diária de 0,052531% e 252 pregões: 15,6703%
  contra 15,5650%, ou 0,105 ponto percentual em um ano. Num CDB de R$ 10.000 a
  110% isso é R$ 11,21 — e cresce com o prazo, porque é juro sobre juro que
  deixa de existir.
- **`lib/fixed-income.ts` é 100% puro** e foi testado ANTES de existir tela: 15
  asserções cobrindo as quatro faixas do IR, a isenção de LCI/LCA, as duas
  fórmulas de curva e o congelamento no vencimento.
- **Papel vencido para de render.** Sem isso o patrimônio inflaria sozinho para
  sempre: um CDB de 2024 continuaria acumulando CDI até hoje. Quem busca o CDI
  corta o intervalo no vencimento; `valuate` sinaliza.
- **O valor é de CURVA, não preço de resgate antecipado.** Prefixado oscila com
  marcação a mercado se vendido antes; a curva ignora de propósito, porque é o
  saldo que a corretora mostra e que a pessoa reconhece. A tela diz isso.
- **O card mostra quantos dias faltam para o IR cair de faixa.** Resgatar três
  dias antes de completar 721 custa 2,5 pontos sobre todo o rendimento, e
  nenhuma corretora avisa.
- **Conferido em produção contra o BCB, no centavo:** R$ 10.000 a 110% do CDI
  desde 18/08/2025 → R$ 11.618,44 bruto, IR de 17,5% (364 dias) de R$ 283,23,
  líquido R$ 11.335,22, com 251 pregões na janela. E LCI prefixada de 12%
  vencida em 10/01/2024 → R$ 5.594,97, imposto isento, prazo congelado.

### A rampa categórica, e por que ela precisou existir

`--cat-1` a `--cat-5` no `globals.css`. Emprestar token de mercado parou de
escalar: com três classes dava pra usar ouro, cinza e verde; na quarta entrou
coral e a barra passou a ter verde e vermelho lado a lado parecendo alta e
queda; na quinta não havia mais o que emprestar.

- **Azul e roxo são hues NOVOS na identidade**, e entram só na composição —
  não viram cor de texto, de botão nem de estado.
- **Medido:** todas ≥3:1 sobre o card (régua de forma cheia, WCAG 1.4.11) e
  ΔE ≥ 47 entre quaisquer duas, nos dois temas.
- `AllocationClass` é `AssetType` mais `fixed_income`, porque renda fixa não é
  `AssetType` — não mora em `positions`.

### Três lugares que mentiriam sem integração

- **O card de patrimônio ignorava a renda fixa**, então quem tem R$ 50 mil em
  CDB veria só a bolsa. A variação do dia virou "hoje em bolsa": CDB não
  oscila, e diluir a variação no total faria o mercado parecer mais parado do
  que foi.
- **Os três cards do topo do `/resumo` falavam de dinheiros diferentes.** Somar
  a renda fixa só no patrimônio deixava Investido e Resultado com a bolsa — com
  R$ 15.000 em CDB e R$ 196 em ações, a tela mostrava um ganho de 8.600% que
  não existe. Defeito meu, introduzido e corrigido no mesmo dia.
- **O snapshot contava só a bolsa**, e o gráfico de evolução subestimaria em
  silêncio, crescendo com o tempo. Entra com cuidado de escala: uma chamada ao
  BCB por posição seriam ~100 requisições numa rodada, então `getCdiSeries`
  traz a série inteira uma vez e `accrueBetween` fatia em memória.
- **Os estados vazios de carteira e resumo** mandavam para "cadastre seus
  ativos" quem só tinha aplicação cadastrada.

### O defeito de Zod que só aparece em formulário que troca de campo

`z.string()` recebendo `undefined` estoura com **"Invalid input: expected
string, received undefined"** — em inglês, na cara da usuária. E `undefined` é
o que chega quando o campo NÃO É RENDERIZADO: fundo não tem payout, ação não
tem distribuição mensal, CDI não tem taxa prefixada, então metade das chaves
não existe no `FormData`.

`optionalNumber` em `lib/schemas.ts` centraliza o padrão com `.optional()`
ANTES do transform. **Compilava perfeitamente** — só apareceu ao cadastrar de
verdade em produção, e atingia também o ajuste de preço teto nos dois tipos de
ativo.

## IPCA+ na renda fixa (2026-08-19)

Fecha o item 5 da lista. "CDB IPCA + 6%", LCI/LCA/CRI/debênture IPCA+ entram
no mesmo formulário, sem fonte nova: a série 433 do SGS já estava em
`lib/bcb.ts` desde a primeira versão. Migration 0021 aplicada em produção
pela Management API no mesmo dia (enum `{cdi, prefixado, ipca}`, constraint
refeita).

- **`rate_percent` é a mesma coluna do prefixado.** "IPCA + 6%" é uma taxa
  real ao ano; o que muda é só o rótulo do enum. A constraint
  `fixed_income_rate_matches_index` compara `index_kind::text` de propósito:
  `alter type … add value` não deixa o valor novo ser USADO como literal do
  enum na mesma transação, e como texto os dois comandos rodam juntos.
- **A conta é MULTIPLICATIVA: `principal × fator IPCA × (1 + real)^(du/252)`.**
  "IPCA + 6%" não é soma de percentuais — é correção do principal e juro real
  sobre o corrigido. A perna do juro real é a MESMA do prefixado (`fixedLeg`
  em `curveValue`), em dias úteis da série do CDI.
- **O IPCA é composto mês a mês com pro-rata por DIAS CORRIDOS**
  (`accrueIpca`): cada mês entra como `(1 + IPCA_m)^(dias no mês ÷ dias do
  mês)`. Quem aplicou dia 20 leva um terço do IPCA daquele mês, não o mês
  inteiro. Intervalo meio-aberto `[from, to)` — aplicar e consultar no mesmo
  dia dá fator 1. É o que o VNA do Tesouro faz; inventar dia útil para índice
  mensal seria precisão falsa.
- **Mês sem IPCA divulgado entra PROJETADO com o último publicado — e a tela
  diz quantos.** O IBGE solta o índice por volta do dia 10 do mês seguinte,
  então o mês corrente é sempre projeção e o anterior também até lá. Zerar o
  mês corrente deixaria o saldo abaixo do que a corretora mostra e a pessoa
  leria como erro nosso. `IpcaAccrual.publishedThrough` e `projectedMonths`
  alimentam o `micro-hint` do card ("IPCA oficial até jul/2026; o mês
  seguinte entra com o último IPCA divulgado…").
- **Buraco no MEIO da série devolve `null`, não projeção.** Mês anterior ao
  último publicado sem ponto é dado faltando; chutar ali seria inventar. O
  card cai em "dado indisponível", o mesmo caminho do CDI que não respondeu.
- **`getIpcaSeries` começa no PRIMEIRO dia do mês de aplicação**, porque o
  SGS carimba cada mês em `01/MM/AAAA` e o pro-rata do mês de entrada precisa
  do IPCA daquele mês inteiro — pedir a partir do dia 20 devolveria a série
  sem ele.
- **Uma leitura da série por rodada no snapshot, só se houver IPCA+.** Mesma
  regra do `getCdiSeries`: `valuateFixedByUser` busca a 433 uma vez e
  `accrueIpca` fatia em memória por posição. Na tela (`fetchFixedIncome`)
  continua uma chamada por posição, coberta pelo `revalidate` de 6h.
- **`indexLabel` nasceu porque a taxa era descrita em dois lugares** (card da
  carteira e `CONTEXTO_CARTEIRA` do chat), cada um com o próprio ternário. Com
  o terceiro indexador um ia ficar para trás e a mesma aplicação apareceria
  "IPCA + 6%" num e "6% ao ano prefixado" no outro. `format` é injetado: o
  card usa vírgula `pt-BR`, o chat manda o número cru.
- **O formulário mostra "IPCA +" dentro do campo** e troca o rótulo para
  "Taxa acima do IPCA" — digitar "6" no campo "Taxa ao ano" de um IPCA+ lê
  como 6% nominal. Os prefixos/sufixos ganharam `flex-none whitespace-nowrap`
  para não quebrar a 375px.
- **`scripts/testar-renda-fixa.mjs` versiona o que antes era avulso.** As 15
  asserções da primeira versão (2026-08-17) rodaram soltas e sumiram; agora
  são 9 testes `node:test` cobrindo CDI, prefixado, IPCA+ (mês cheio,
  pro-rata, projeção, buraco), IR regressivo, isenção, vencimento e os três
  rótulos. Node 24 importa `.ts` direto.
- **Conferido contra a série real em 2026-08-19:** a 433 devolve janeiro a
  julho de 2026 (0,33 · 0,70 · 0,88 · 0,67 · 0,58 · 0,16 · 0,07), agosto
  ainda não — exatamente a fixture do teste. R$ 10.000 IPCA + 6% desde
  02/01/2026: fator IPCA 1,03468 com 1 mês projetado, curva ≈ R$ 10.731,78.
- **O que continua valendo da primeira versão:** curva, não marcação a
  mercado (IPCA+ prefixado longo oscila MUITO se vendido antes — o aviso do
  card fala disso); vencido congela; IR regressivo por dias corridos; sem
  carência. Tesouro IPCA+ **não** entra por aqui: é o item 6, com fonte
  própria (CSV do Tesouro Transparente) e VNA oficial.

## Cripto, e a colisão de sigla que quase virou preço errado (2026-08-17)

Decisão de produto: cripto entra na **mesma carteira**, não em aba separada.
Soma no patrimônio e ocupa uma fatia da composição.

- **Cripto CABE em `positions`** (migration 0018), diferente da renda fixa: tem
  símbolo, quantidade e preço médio, que são as três colunas obrigatórias.
- **A fonte é a CoinGecko, de graça.** A brapi devolve 403 e cobra R$ 119,99/mês
  pelo Startup. A API pública serve BRL sem chave e aceita LOTE — 15 moedas
  numa requisição, então a carteira inteira cabe numa chamada.
- **O limite é apertado e não morde:** medido, quatro requisições e a quinta
  leva 429 com `retry-after: 60`. Sobrevive porque o preço vive em `fetch` com
  `revalidate` de 2 min — uma chamada serve TODAS as usuárias, não uma por
  pessoa. Chave demo gratuita sobe pra 30/min e entra em `COINGECKO_API_KEY`;
  o código já manda o header quando a variável existe.
- **O mapa símbolo → id é CURADO (30 moedas), e isso é correção.** O
  `/coins/list` traz ~17 mil moedas e as siglas colidem: dezenas de tokens sem
  liquidez reaproveitam siglas conhecidas, e casar por símbolo pegaria o
  primeiro que aparecesse. Moeda fora da lista é recusada no cadastro.

### `BTC` na brapi é um ETF americano

**A armadilha desta leva, e vale ler antes de acrescentar qualquer classe
nova.** A brapi responde a sigla `BTC` com **"Grayscale Bitcoin Mini Trust ETF"
a R$ 28,43** (medido em 2026-08-17). Não é "não encontrado" — é outro ativo,
com a mesma sigla, sem nenhum sinal de erro.

`/carteira` separava as fontes porque foi onde cripto nasceu. `/resumo`,
`/api/chat` e o cron de snapshot **não separavam**: a composição exibiu
"Ações 99,27%" numa carteira que era 99% cripto, e o snapshot teria gravado
esse número no histórico — errado e permanente, porque snapshot não se
recalcula.

**`lib/quotes.ts` é hoje o único lugar que monta o mapa de cotação.** Nenhuma
tela deve chamar `getQuote` direto com tickers de posição. Foi a duplicação
que criou o buraco; copiar o remendo em mais três lugares repetiria o erro na
próxima tela.

De quebra, `marketUnavailable` só olha a bolsa: falha da CoinGecko não deve
fazer o chat alegar que "as cotações de mercado estão indisponíveis".

### `--cat-6` cobrou o aviso deixado no dia anterior

O próprio comentário da rampa mandava medir contra TODAS as anteriores, e a
sexta cor provou por quê: um verde-acinzentado batia **ΔE 19** contra o verde
de FII no tema claro — distinguível de perto, indistinguível numa faixa de
4px. O rosa escolhido fica em ΔE 38 no pior par. Rampa completa: 85° · 159° ·
261° · 314° · 35° · 349°.

### Cripto não é como BDR na tela de proventos

BDR precisou de aviso porque zero ali é lacuna nossa. **Cripto mostra R$ 0,00 e
está certo** — não distribui. Nada a avisar.

Cripto também não linka para `/ativo/[ticker]`: aquela página vive do catálogo
da B3 e dos fundamentos da bolsai, e nenhum dos dois conhece BTC.

## Supabase Pro (assinado em 2026-08-24)

O que mudou de fato para este projeto, medido no dia:

- **Proteção contra senha vazada LIGADA** (`password_hibp_enabled: true`). Era
  HTTP 402 no plano gratuito; o PATCH agora responde 200 — é a prova de que o
  Pro está valendo. Só incide ao DEFINIR senha (cadastro, convite, troca em
  `/conta`): quem já entra com a senha atual não é afetado, e é por isso que
  ligar no meio da turma é seguro. Efeito prático: a aluna que trocar a senha
  não consegue mais escolher uma que já vazou — inclusive a provisória.
- **`pg_cron` e `pg_net` disponíveis** (conferido em `pg_available_extensions`,
  nenhuma instalada). Seriam a saída para o limite de dois crons do Hobby da
  Vercel. **Não foram usados no Tesouro Direto**, e o motivo está na seção
  dele: encaixar 5s no cron `market` custa menos que copiar o `CRON_SECRET`
  para o Vault e esconder um agendamento fora do repositório. Ficam para
  quando aparecer trabalho periódico que não caiba nos 300s do `market`.
- **O projeto não pausa mais por inatividade**, os backups diários passam a
  existir e a retenção de log vai de 1 para 7 dias. Nada disso exigiu código.
- O que o Pro **não** resolve: o limite de crons é da Vercel, não do Supabase,
  e continua em dois.

## Tesouro Direto (2026-08-24)

Fecha o item 6 e a última classe que a Beca tinha pedido. Sem fonte paga: o
CSV do Tesouro Transparente responde 200 `text/csv`, 14,4 MB, 175.288 linhas
desde 2004, sem chave e sem limite. Migration 0022 aplicada em produção no
mesmo dia; 58 títulos vivos gravados.

- **TABELAS PRÓPRIAS (`treasury_bonds` + `treasury_positions`), e o motivo é o
  dado que existe.** `fixed_income_positions` guarda principal + taxa e calcula
  o saldo pela CURVA — certo para CDB e LCI, que não têm preço público. Título
  público tem: o Tesouro divulga o PU de compra e de recompra todo dia útil.
  Guardar um Tesouro como principal + taxa jogaria fora exatamente esse dado, e
  a diferença entre curva e recompra num IPCA+ longo passa de dois dígitos
  percentuais — é ela que decide se vale vender antes. `positions` também não
  serve: lá a cotação vem da brapi ou da CoinGecko e não há onde pôr
  vencimento, IR regressivo nem custódia.
- **O valor é MARCAÇÃO A MERCADO, ao contrário da renda fixa.** As duas seções
  ficam lado a lado na carteira de propósito e nunca no mesmo bloco: uma
  responde "quanto recebo se vender hoje", a outra "quanto rendeu pela taxa
  contratada". Juntá-las faria parecer que o app usa uma régua só.
- **O parser varre o texto de uma passada, sem `split('\n')`.** O arquivo NÃO
  vem ordenado por data-base (a última linha é de 2007), então a varredura
  guarda só as linhas da maior data vista e esvazia o mapa quando aparece uma
  maior. Medido: 64 ms e **+1,0 MB de heap** para 14 MB de entrada. Um
  `split('\n')` sozinho alocaria 175 mil strings.
- **Cabeçalho é validado antes de qualquer linha.** As colunas são posicionais;
  uma coluna nova no meio gravaria taxa no lugar de preço sem erro nenhum.
  Formato diferente lança e não grava NADA — catálogo velho com
  `reference_date` denunciando a idade é melhor que meio catálogo errado.
- **O código é tipo + ano (`SELIC-2029`, `IPCAJS-2035`)**, que é como o Tesouro
  nomeia o produto e como a corretora mostra no extrato. O risco é colisão:
  dois vencimentos do mesmo tipo no mesmo ano. Medido no histórico inteiro —
  aconteceu **10 vezes, todas em papéis de até 2013 e já vencidos** (Prefixado
  trimestral de 2005 a 2009), e nenhuma entre os 58 vivos. A ingestão detecta e
  **recusa o lote**, em vez de deixar uma linha sobrescrever a outra.
- **Só entram títulos com vencimento futuro.** Medido: são 58, e os 58 tinham
  preço na última data-base — não existe título vivo sem cotação.
- **`purchased_on` é NOT NULL, a única data obrigatória do app.** A alíquota do
  IR cai com o tempo de aplicação (22,5% até 180 dias, 15% depois de 720); sem
  a data não dá para dizer quanto sobra, que é o número que a tela existe para
  mostrar. Em `positions` ela é opcional porque ação não tem IR regressivo.
- **A FK das posições é `ON DELETE RESTRICT`.** O cron reescreve o catálogo a
  cada rodada, e um título que saia da lista não pode levar junto a posição de
  quem o tem. Por isso `syncTreasury` também não apaga nada: reporta em
  `missing` e segue.
- **A tabela regressiva do IR NÃO foi duplicada.** `regressiveTaxRate` saiu de
  `lib/fixed-income.ts` e é importada — tabela de imposto copiada é a forma
  mais barata de um lado ficar desatualizado do outro. `incomeTaxRate` continua
  lá, porque isenção (LCI/LCA) é conceito de renda fixa privada; título público
  é sempre tributado.
- **A custódia da B3 é calculada no nível da CARTEIRA, não da posição.** São
  0,20% ao ano, e o Tesouro Selic é isento até R$ 10.000 **por CPF**: quem tem
  R$ 6.000 em Selic 2027 e R$ 6.000 em Selic 2029 tem R$ 12.000 em Selic, e só
  os primeiros R$ 10.000 são isentos. Isentar posição a posição zeraria o custo
  e subestimaria. Ela **nunca entra em `netValue`** — é debitada da conta, não
  do saldo do título, e aparece separada como custo anual.
- **Cupom não é modelado, e a tela diz.** Prefixado/IPCA+ com Juros Semestrais,
  Educa+ e Renda+ pagam no meio do caminho; o que já caiu na conta não está no
  número. Avisar é mais honesto que somar um fluxo que não temos.
- **Educa+ e Renda+ são NTN-B por dentro** — entram como indexador `ipca`
  mesmo tendo nome comercial próprio, e é por isso que anunciam "IPCA + 7,89%".
- **A taxa do Tesouro Selic é ÁGIO, não rendimento**, e isso virou defeito de
  tela: o formulário oferecia "Tesouro Selic 2027 — 0% a.a.", que lê como
  título que não rende — quando ele rende a Selic inteira. `rateLabel` resolve
  por indexador ("Selic", "Selic + 0,04%", "IPCA + 7,90%", "13,71% a.a."), e
  ágio zero ou negativo some do rótulo.
- **Entra na fatia RENDA FIXA da composição, não numa sétima cor.** Título
  público é renda fixa; separar CDB de Tesouro Selic na barra fragmentaria a
  leitura sem dizer nada que a seção própria da carteira já não diga — e
  custaria remedir o ΔE das seis cores, que a sexta já reprovou uma vez.
- **Integrado em quatro lugares, e cada um mentiria sem isso:** o card de
  patrimônio, os três números do `/resumo`, o snapshot (que grava permanente) e
  o `CONTEXTO_CARTEIRA` do chat — onde vai em bloco separado da renda fixa,
  dizendo explicitamente que é marcação a mercado, senão o modelo afirmaria que
  o valor de um IPCA+ longo é o que ela recebe no vencimento.
- **Sem chamada externa na renderização nem no snapshot.** O preço já está
  gravado; o CSV de 14 MB é buscado uma vez por dia pelo cron.
- **Roda dentro de `/api/cron/market`, como PRIMEIRA etapa.** Custa ~5s de um
  orçamento de 300s, e vir primeiro é o mesmo raciocínio que já põe `syncFiis`
  antes de `syncFundamentals`: o que fica para o fim é o que se perde nos dias
  em que o cron estoura. **`pg_cron` foi descartado** mesmo estando disponível
  pelo Pro — exigiria o `CRON_SECRET` copiado para o Vault e um agendamento
  invisível no repositório, para economizar 5s. `/api/cron/treasury` continua
  existindo para depuração manual, como `catalog` e `fundamentals`.
- **Verificado ponta a ponta em 2026-08-24**, com conta descartável depois
  apagada: sincronização real (58 títulos, 0 descartados), RLS conferida nos
  quatro vetores (anon não lê posição, não lê catálogo, não insere posição e
  não escreve no catálogo — os dois últimos com `42501`), quatro posições
  cobrindo ganho, prejuízo, cupom e IR na menor faixa, cadastro pelo formulário
  e os totais batendo no centavo com `scripts/testar-tesouro.mjs`.
- **O que ficou de fora:** cupom (acima), venda parcial e histórico de
  operações — a posição é preço médio, como em `positions`. E `/proventos` não
  menciona o Tesouro, pelo mesmo motivo da renda fixa: ele não está em
  `positions` e não quebra nada, mas uma linha ajudaria.

## O payload do preço teto (2026-08-24)

Fecha o item 9 — e a medição mudou o diagnóstico. O AGENTS.md registrava "~469
kB por pageview", que era o número **descomprimido**. O que trafega é o gzip:

| forma | bruto | gzip (o que trafega) |
| --- | --- | --- |
| objetos + `priceHistory` (era assim) | 399 kB | **61,7 kB** |
| objetos, sem `priceHistory` (é assim) | 338 kB | **40,5 kB** |
| tuplas + `priceHistory` | 208 kB | 55,3 kB |
| tuplas, sem `priceHistory` | 158 kB | 35,3 kB |

- **48% do payload BRUTO eram nomes de campo repetidos 743 vezes** (20 chaves,
  285 bytes por linha). Isso torna sedutor serializar em tuplas — e a medição
  desmente: chave repetida é exatamente o que o LZ77 mata, então a economia
  comprimida seria de 5 kB. **Não vale a reidratação.** `priceHistory` é o
  oposto: 9.060 números de alta entropia que quase não comprimem, e sozinhos
  respondem por 21 kB dos 62 kB que iam pela rede.
- **O corte não podia ser "mandar o histórico das 30 primeiras linhas".** A
  tabela ordena e filtra no client, então quem está na primeira página depende
  do método, do payout e da ordenação escolhidos — o servidor não tem como
  saber. A sparkline passou a ser buscada por Server Action
  (`loadPriceHistory`) com os tickers que estão na tela, e o que já veio fica
  em memória enquanto a aba estiver aberta.
- **Ticker que volta sem histórico é gravado como lista vazia.** Sem isso ele
  continuaria "faltando" e o efeito pediria de novo a cada mudança de página.
- **`logoUrl` NÃO é derivável do ticker**, e essa era a outra economia óbvia:
  medido, 429 dos 743 fogem do padrão `icons.brapi.dev/icons/{TICKER}.svg`.
  Descartado.
- A action tem teto de 120 tickers por chamada: o valor vem do client, e sem
  limite daria para pedir por ali o catálogo inteiro que o corte tirou da
  página.

## Setor em português (2026-08-24)

Fecha o item 11. `lib/sector.ts` traduz os 20 baldes que a brapi entrega
(taxonomia FactSet), e nasceu fora dos componentes pelo mesmo motivo de
`lib/asset-type.ts`: o rótulo aparecia em três telas — o dropdown da aba Ações,
a concentração por setor do resumo e o cabeçalho da calculadora de renda de
ação — e corrigir uma deixaria as outras discordando.

- **Traduz o RÓTULO, nunca a classificação.** Se a brapi põe a Embraer em
  "Electronic Technology", ela continua em "Tecnologia eletrônica".
  Reclassificar seria inventar taxonomia nossa — a mesma decisão que a aba
  Fundos recusou em 2026-08-17 ao manter "Multicategoria".
- **Onde a tradução literal seria opaca, vale o nome consagrado**, justificado
  pelo conteúdo real do balde (conferido no banco): `Energy Minerals` (PETR3,
  PETR4, PRIO3) → "Petróleo, gás e carvão"; `Non-Energy Minerals` (VALE3,
  GGBR4) → "Mineração e siderurgia"; `Process Industries` (SUZB3, SLCE3) →
  "Indústria de base"; `Producer Manufacturing` (WEGE3, POMO4) → "Bens de
  capital"; `Utilities` (AXIA3, SBSP3) → "Energia e saneamento".
- **NÃO é `Record<>` de chave fechada como `ASSET_TYPE_LABEL`**, e a diferença
  é de origem do dado: `AssetType` é enum nosso, então valor novo sem rótulo
  DEVE quebrar o build. A taxonomia da brapi é de terceiro e pode ganhar balde
  sem aviso — quebrar a tabela por isso seria pior que exibir o rótulo cru
  daquela linha, que é o que `sectorLabel` faz.
- **A tradução acontece em `categoryOf`, não na hora de desenhar a opção**: o
  dropdown filtra comparando o valor escolhido com o retorno da função, e
  traduzir num lugar só faria a escolha nunca casar com linha nenhuma. Mesma
  razão em `buildSectorConcentration`, onde o rótulo é a CHAVE da fatia —
  traduzir depois deixaria "Outros" e "Miscellaneous" como dois baldes.

## O "+" que não podia estar ali (2026-08-24)

Achado ao ver o Tesouro Direto renderizado, e maior que ele: **`formatPercent`
carrega `signDisplay: 'exceptZero'`** porque nasceu para variação de preço,
onde a direção é a informação. Quatro telas usavam o mesmo formatador onde não
há direção nenhuma — três dos casos já estavam em produção antes desta leva.

- **"IR +15,00%"** no card de renda fixa, desde 2026-08-17. Alíquota não sobe
  nem desce. Virou `formatTaxRate` (sem sinal, sem zero à direita: "15%",
  "17,5%" — a tabela regressiva tem no máximo uma casa).
- **"Renda fixa · +100,00%"** na composição do resumo. Participação não tem
  direção; o "+" sugere que a fatia cresceu.
- **"O CDI está em aproximadamente +14,15% ao ano"**, que lê como reajuste.
- **"++3,07%" no radar** — este é o pior: a página somava um `+` manual ao `+`
  do formatador. Estava em produção desde 2026-08-13.

Os três últimos viraram `formatPercentPlain`. **O menos continua aparecendo**
em valor negativo: sem `signDisplay`, o `Intl` ainda imprime o "−". O que some
é só o mais. `formatPercent` fica onde a alta é a mensagem: variação do dia,
resultado não realizado e margem de segurança.

## Três dívidas do backlog (2026-08-24)

### A página de ativo chamava a Apple de FII

O card do quadro dizia que `/ativo/AAPL34` caía em "ainda não tenho o lucro
dessa empresa". **Não era isso** — medido: os 870 BDRs do catálogo não têm
NENHUMA linha em `company_fundamentals` (a bolsai não cobre empresa
estrangeira), então `fetchCeilingAssets` os descarta e o `CeilingCard` nem
renderiza. O sintoma real era outro, e pior:

- **"Os indicadores desse ativo não estão disponíveis agora. FIIs quase nunca
  têm esses números — eles se avaliam por outros critérios, como o rendimento
  mensal ali embaixo."** na página da Apple. O texto de fallback era um só e
  presumia fundo; quem mais cai nele é BDR. E mandava olhar um rendimento
  mensal que não existe naquela página.
- **"Nenhum pagamento registrado. Nem todo ativo distribui proventos"** — a
  Apple paga dividendo. É o mesmo cuidado que a tela de proventos já tinha
  (`tickersWithoutDividendData`) e que a página de ativo não tinha.
- **Silêncio total sobre o preço teto**, sem dizer por quê.

Os três ganharam texto por tipo de ativo, e a página passou a ter um
`BdrCeilingNote` no espírito do `FiiCeilingCard` — a ausência do número precisa
de explicação, senão lê como defeito.

**O tipo do ativo passou a vir do CATÁLOGO, não da posição.** Enquanto saía de
`positions[0]?.asset_type ?? 'stock'`, quem abrisse um ativo que não tem na
carteira caía em 'stock' — e um BDR era tratado como ação brasileira, que é a
origem das mensagens erradas. A posição ficou de reserva, para ticker fora do
catálogo.

### `getQuote` disparava tudo de uma vez

`lib/concurrency.ts` nasceu aqui. A brapi serve 1 ticker por requisição, então
`Promise.all(tickers.map(...))` abria uma conexão por ativo: 40 numa carteira
grande, e no cron de snapshot os tickers de TODAS as usuárias somados. O teto é
6, o mesmo que `market-sync.ts` já usava para brapi e bolsai (o Yahoo, mais
sensível, usa 2).

**A ordem do resultado é a da entrada**, mesmo com as tarefas terminando fora de
ordem — um pool que embaralha em silêncio é a espécie de detalhe que morde
depois. 6 testes em `scripts/testar-concorrencia.mjs`.

As três cópias do padrão em `market-sync.ts` NÃO foram refatoradas: funcionam, e
mexer nelas sem necessidade é risco sem ganho. O módulo é para onde elas devem
migrar quando forem tocadas.

### A queda do preço mudava a unidade do lucro

Era o card "escala da bolsai diverge entre /fundamentals e /history", descrito
como "armadilha armada, ainda sem sintoma". **Estava ativo**, e o banco provava:
ESTR4 com `net_income` 142.138 e `net_income_median` −20.089.000 — 141× de
diferença de escala entre dois números que existem para serem comparados.

A causa medida em 2026-08-24: `profitScale` decide se o valor está em milhares
ou em reais usando o valor de mercado como régua, e **o valor de mercado oscila
com o preço, enquanto a unidade contábil não**. O MESMO lucro do ESTR4 de
dez/2025 (142.138) era lido como milhares no histórico — cap de R$ 41,9 mi na
época, razão 3,39 — e como reais no TTM, onde o cap caiu para R$ 24,2 mi e a
razão passou de 5. A ação caiu e mudou a leitura da unidade.

**Não é bug da bolsai.** O `/fundamentals` traz o cap de hoje e o `/history` o
de cada trimestre; os dois estão certos, e usar cada um como régua própria é
que produzia leituras divergentes. Conferido: PETR4 570 bi hoje contra
487/627/397 bi nos trimestres — variação normal.

Dois consertos:

1. **A escala da série é decidida UMA vez, por maioria dos trimestres**, e não
   ponto a ponto. No ESTR4 eram 35 votos para milhares contra 5 para reais, e a
   mediana misturava os dois.
2. **Quando a escala do TTM discorda da do histórico, a mediana NÃO é gravada** e
   o selo de lucro atípico desliga naquele ticker. Não dá para saber qual está
   certa sem abrir o demonstrativo: em reais o lucro do ESTR4 é R$ 142 mil
   (plausível), em milhares é R$ 142 milhões numa empresa de ~R$ 10 milhões
   (absurdo), mas 35 dos 40 trimestres apontam milhares. Comparação sem sentido
   é pior que selo ausente.

`FundamentalsSyncSummary.scaleMismatches` lista os tickers afetados e eles vão
para o log — se um nome novo aparecer ali, vale abrir o demonstrativo. Medido
depois da correção: só o ESTR4 em 380 ações, e a mediana dele ficou nula.

### O que NÃO foi mexido, e por quê

- **`syncCatalog` só faz upsert.** O próprio card registra a decisão: marcar em
  vez de apagar, porque `ceiling_overrides` tem FK para `companies` e um DELETE
  levaria junto o ajuste da usuária (e os globais da Beca). `last_seen_at` já
  tira das telas quem some por 10 dias. O card existe para registrar que a
  tabela cresce, não para pedir conserto.
- **PWA com casca escura no tema claro.** A barra superior JÁ acompanha o tema —
  o script inline do layout e o `ThemeToggle` reescrevem
  `meta[name=theme-color]`. O que não acompanha é a **splash do Android**
  (`background_color` do manifesto) e a **barra de status do iOS**
  (`statusBarStyle`), e os dois são decididos ANTES de o app abrir, quando
  ninguém leu o `localStorage`. Fazer o manifesto acompanhar exigiria mover a
  preferência de tema para cookie — e ainda assim só valeria para instalações
  novas, porque o manifesto é buscado na instalação. No iOS não existe opção
  neutra: `black-translucent` quebra no claro (texto branco invisível) e
  `default` quebra no escuro (barra branca num app preto). É escolha de produto
  e precisa de aparelho real; não foi mexido às cegas.

## Preço Teto Comunidade CBI (2026-08-24)

Pedido do Pedro: a Beca abre a página de um ativo, vê os tetos lado a lado
(6%, 8%, 10%, Graham, Gordon) e **marca qual deles é O teto daquela empresa**.
A escolha vira o número em destaque para todas as alunas, com o selo "Preço
Teto Comunidade CBI". Migration 0023 aplicada em produção no mesmo dia.

- **A escolha mora em `ceiling_overrides`, não em tabela nova.** Aquela tabela
  já é o "palpite sobre este ticker", já tem o escopo global da Beca (`user_id`
  nulo, migration 0012) e já tem o unique que faz o upsert cair na linha certa.
  Ajuste de payout e escolha de método são a mesma natureza — a opinião da
  curadoria sobre um ativo — e separar exigiria resolver precedência entre duas
  tabelas na hora de aplicar.
- **Vale EM TODO LUGAR, e essa foi a decisão do Pedro:** o destaque do card na
  página de ativo, a margem e a ordenação da tabela, o alerta "abaixo do teto"
  da carteira e o `CONTEXTO_PRECO_TETO` do chat. Um número só no app inteiro —
  duas telas discordando sobre a mesma ação é pior que não ter a feature.
- **No chat ele vai NOMEADO** ("PREÇO TETO COMUNIDADE CBI (Rendimento de 8% ao
  ano), que é o teto oficial deste ativo"). Sem isso a assistente responderia
  com o de 6% enquanto a tela mostra outro número — a pior forma de errar, já
  que o chat existe para explicar o que está na tela.
- **A escolha NÃO é pessoal, só global.** Não existe versão da aluna: por
  definição é a régua que a comunidade adota. Quem quiser outro número continua
  com os outros tetos na tela e com o ajuste de payout, que é pessoal.
- **E ela sobrevive ao ajuste pessoal.** `AppliedOverride.chosenMethod` vem
  SEMPRE do global, mesmo quando a usuária tem ajuste pessoal vencendo nas
  outras dimensões. O pessoal dela é sobre a PREMISSA (qual payout, qual
  lucro); o método é sobre qual régua a comunidade adotou. Deixar um ajuste de
  payout apagar o selo seria perder a escolha da Beca sem ninguém ter pedido.
- **Na tabela, a escolha só manda na aba PROJETADO.** Nas abas Bazin, Graham e
  Gordon a usuária pediu explicitamente aquele método, e sobrepor quebraria a
  aba. O selo `teto CBI` continua aparecendo em todas — a informação não some,
  só não sequestra a régua que ela escolheu. O `title` do selo diz qual dos dois
  casos é.
- **Método eleito que não produz número cai de volta no padrão.** Gordon sem
  dividendo projetado, Graham em empresa que entrou no prejuízo: `chosenCeiling`
  devolve `null` e o `??` leva ao yield de 6%. Uma preferência que deixou de se
  aplicar não pode apagar o teto que existia.
- **Desmarcar tem dois caminhos, e os dois foram testados.** Se a linha carrega
  payout ou lucro da Beca, só a coluna é limpa e o resto fica de pé (conferido:
  PETR4 manteve o payout de 45%). Se a linha existia SÓ pela escolha, a
  constraint `ceiling_overrides_not_empty` recusa o update e a action apaga a
  linha — sem isso o banco acumularia linha vazia (conferido em ITUB4: 0 linhas
  depois de desmarcar).
- **Fundo ficou de fora desta versão.** O card de FII oferece quatro yields (8,
  9, 10 e 12%) e o enum reserva um só (`fii_yield`). Para fundo a Beca já move
  o teto pela distribuição manual, que é a premissa de verdade. O valor fica no
  enum para quando isso mudar.
- **O controle vive DENTRO do card**, no fim, e não numa tela de administração:
  a escolha é sobre os números que estão ali na frente, e uma tela à parte
  obrigaria a Beca a decorar valores e trocar de contexto. Cada opção do
  `<select>` mostra o valor ("Graham — R$ 94,00"), porque escolher entre nomes
  de método é escolher às cegas.
- **A frase de ajuda da tabela precisou mudar junto.** Ela afirmava que a
  margem é sempre o desconto sobre o teto de 6% — o que deixou de ser verdade
  nas linhas com selo.
- **Verificado ponta a ponta em 2026-08-24**, logado como curador: marcar 8% na
  PETR4 mudou o destaque de R$ 79,00 para R$ 59,50 com o selo, e a margem da
  tabela de 46,7% para 29,2%; desmarcar voltou tudo. 8 testes em
  `scripts/testar-preco-teto.mjs`.

## Radar de Aporte (2026-08-24)

Rota `/aporte`. Entre os ativos que a aluna JÁ TEM, quais estão com mais
desconto sobre o preço teto e mais perto da mínima do último mês.

- **A ideia veio do DESCONTEX do Scanner da Bolsa**, que a Beca usa: "quais
  ações da sua carteira valem a compra, do ponto de vista fundamentalista e
  técnico". A metodologia deles é PROPRIETÁRIA e não é publicada — o que
  replicamos é o CONCEITO (cruzar desconto com momento), com a conta escrita
  aqui e explicada na tela. Nada foi copiado, e o nome é outro por decisão do
  Pedro.
- **Duas leituras, exibidas SEPARADAS e nunca fundidas num número mágico.**
  Desconto = a margem de segurança sobre o preço teto (já com o Preço Teto
  Comunidade CBI aplicado, quando existe). Momento = onde o preço de hoje está
  entre a mínima e a máxima dos últimos 30 pregões — o mesmo Estocástico %K do
  radar do Ibovespa, em janela curta. A nota é a média das duas.
- **Os pesos são iguais por DECISÃO, não por otimização**, e a tela diz isso.
  Nada nos nossos dados justifica dizer que o desconto vale mais que o momento,
  e um peso escolhido a dedo viraria número com cara de ciência.
- **A janela de 30 pregões é limitação conhecida, e está NA TELA.** É o que
  `companies.price_history` guarda; o Pedro escolheu usá-la em vez de buscar
  252 pregões por ativo no Yahoo. Ela responde "caiu recentemente?", não "está
  barata no ano?" — um papel que cai três dias seguidos marca perto de 0% sem
  estar descontado. É por isso que o desconto entra junto, e é por isso que o
  radar do Ibovespa usa 252 para falar do índice.
- **É a média que segura o caso enganoso, e isso apareceu no teste real:**
  PETR4 tinha o maior desconto da carteira (+46,7%) e fechou na MÁXIMA do mês
  (100%) — nota 47, atrás do MXRF11 (75), que tinha menos desconto mas fechou
  a 8% da faixa.
- **As faixas descrevem posição e NUNCA recomendam compra** — "Descontado e
  perto da mínima do mês", não "oportunidade". A regra é a mesma que proíbe a
  assistente de recomendar, e aqui aperta mais que no radar do Ibovespa: lá o
  rótulo fala de um índice, aqui falaria de um ativo específico da carteira de
  alguém. Um teste versionado varre os rótulos por "compr|vend|oportunidade|
  barganha|recomend" e falha se algum aparecer.
- **Cripto fica de fora**, e renda fixa e Tesouro nem entram: não têm preço
  teto (não há lucro nem distribuição por cota), e metade da leitura seria
  sempre nula.
- **Ativo sem leitura NÃO some da lista** — vai para o fim dizendo o que falta.
  Sumir esconderia da pessoa um ativo que ela tem. E nota feita com metade da
  informação (`componentsUsed === 1`) diz isso, senão competiria de igual para
  igual com as completas.
- **Fora da barra de navegação**, como o comparador: com oito destinos sobram
  ~45px por item a 375px. Entra por um card na `/carteira`, que é de onde a
  pergunta nasce.
- **`buildCeilingMap` nasceu aqui**, em `ceiling-data.ts`. A carteira, o radar
  e o chat resolviam o mesmo teto cada um do seu jeito, e o Preço Teto
  Comunidade CBI precisa ser o MESMO número nos três — dois deles discordando
  é o defeito que aquela feature existe para não ter.
- 13 testes em `scripts/testar-radar-aporte.mjs`. Conferido na tela com uma
  carteira de 5 ativos + 1 cripto (a cripto não aparece).

## A bolsai manda o SALDO junto das parcelas (2026-09-06)

Achado ao olhar o DY de 26,8% que a página recém-consertada da CPFE3 passou a
exibir. O número vinha de `dividends_12m` = R$ 12,54 por ação, copiado do
`ttm_per_share` da bolsai — e a CPFL distribui cerca de R$ 3,70.

- **A data-com de 30/04/2026 chegava com SETE "pagamentos".** Quatro eram
  parcelas de verdade (1,13 em maio, 0,13 em junho, 0,22 em agosto, 2,26 em
  dezembro); as outras três eram o **saldo a pagar depois de cada parcela**:
  3,73 (total declarado) → 2,60 → 2,47. A bolsai soma tudo no `ttm_per_share`
  e no `annual_summary`, e nada no payload separa saldo de parcela
  (`adjusted` é falso em todas, os campos são só `ex_date`, `payment_date`,
  `type`, `value_per_share`). O Yahoo, para a mesma data-com, traz UM
  pagamento de R$ 3,7315 — a prova independente.
- **A regra que detecta é estrutural** (`lib/dividend-balances.ts`, puro): uma
  linha cujo valor é a soma de duas ou mais OUTRAS linhas da mesma data-com,
  com datas de pagamento DIFERENTES entre si, e cuja própria data de pagamento
  é nula ou igual à da última parcela somada. As três condições existem por
  causa de dois casos reais:
  - **Sem exigir datas diferentes, a Petrobras seria mutilada.** Ela paga em
    duas parcelas iguais e a primeira vem dividida em JCP + dividendo na MESMA
    data: 1,8577 = 1,4276 + 0,4302 é aritmética legítima, em 13 datas-com.
  - **Sem exigir a data da candidata, a CPFE3 de 2025 perderia parcela.** Por
    coincidência de proporção, 0,7811 (junho) = 0,6075 (novembro) + 0,1736
    (outubro) — mas quem paga em junho não é saldo de novembro.
- **Medido no banco inteiro antes de aplicar:** 135 datas-com com três ou mais
  linhas, e a regra pega exatamente TRÊS tickers — CPFE3 (12,54 → 3,73), HBTS5
  (21,65 → 14,43, DY de 67% que a régua de liquidez escondia) e ABEV3 (1,04 →
  0,85: a Ambev, que todo mundo tem, exibia DY de 6,6% no lugar de 5,4%).
  Ninguém notou porque o ranking de proventos já excluía quem paga mais de 15%
  e a CPFE3 caía nesse corte em silêncio.
- **TTM, yield e resumo anual são REFEITOS só quando alguma linha caiu.** No
  resto do catálogo os agregados continuam copiados da bolsai como sempre. A
  janela foi conferida em cinco tickers: `ttm_per_share` é a soma por data-com
  dos últimos 12 meses inclusive o dia, `annual_summary` é a soma por ano da
  data-com, e `dividend_yield_ttm` é TTM ÷ preço.
- **Subconjunto por máscara de bits, com teto de 14 linhas por data-com.**
  Acima disso a busca não roda: PINE3 tem 54 micro-JCP numa data-com só, e ali
  não há saldo a achar. Saldos encadeados caem um por vez, do maior pro menor.
- **`DividendsSyncSummary.balanceRowsDropped`** lista os tickers afetados e
  eles vão pro log da sincronização, no espírito do `scaleMismatches`: nome
  novo aparecendo ali é caso pra abrir o payload e conferir se a regra acertou.
- 10 testes em `scripts/testar-linhas-de-saldo.mjs`, com as fixtures reais dos
  cinco casos (os três que caem e os dois que não podem cair).
- **Re-sincronizado contra a produção em 2026-09-06** pelo dev server
  (`/api/cron/dividends?limit=900`, 28 s): 796 tickers, 18.767 pagamentos,
  `paymentsFailed: []`, `balanceRowsDropped: [ABEV3, CPFE3, HBTS5]` — só os
  três previstos. Depois: CPFE3 `dividends_12m` 3,7315 (DY 7,99%), ABEV3
  0,8464 (5,37%), HBTS5 14,4318; PETR4 igual a antes (3,0281); a data-com de
  30/04/2026 da CPFE3 ficou com as quatro parcelas.

## A página do ativo lia da brapi o que o banco já tinha (2026-09-06)

Origem: print da Beca na página de CPFE3. "Os números da empresa" dizia
"indicadores não disponíveis… aparecem assim que o balanço for sincronizado" e
"Histórico de proventos" dizia "Nenhum pagamento registrado" — numa empresa com
balanço de 30/06/2026 gravado (LPA 4,97, VPA 19,72, ROE 25%) e 36 pagamentos
desde 2021 em `dividend_payments`.

- **A causa era a FONTE, não o dado.** As duas seções chamavam `getStatistics`
  e `getDividends` da brapi, e o plano gratuito responde
  `MODULES_NOT_AVAILABLE` (`defaultKeyStatistics`) e `FEATURE_NOT_AVAILABLE`
  (dividendos) para tudo fora do sandbox. Na prática funcionavam em PETR4,
  VALE3, ITUB4 e MGLU3 — quatro de ~1.400 ativos. O `CeilingCard` da MESMA
  página já lia do banco desde 2026-08-04; as seções abaixo dele ficaram para
  trás quando a bolsai entrou. Este arquivo registrava o sintoma desde
  2026-08-03 ("a página de ativo mostra indicadores só nos de sandbox") e
  ninguém fechou.
- **Da brapi ficaram só cotação e histórico de preço.** `getStatistics`,
  `getDividends`, `BrapiStatistics` e `BrapiDividend` foram REMOVIDOS, não
  deixados de lado — sem consumidor, virariam a próxima armadilha.
- **`lib/asset-indicators.ts` e `lib/payment-history.ts` são puros**, como
  `ceiling-price.ts`: recebem a linha e o preço, devolvem a lista pronta. Quem
  busca é `fetchAssetFundamentals` (em `ceiling-data.ts`) e
  `fetchPaymentHistory` (em `dividends.ts`).
- **P/L, P/VP e dividend yield saem do preço AO VIVO, nunca das colunas
  `price_earnings`/`price_to_book`.** Elas foram calculadas com a cotação do
  dia da sincronização: CPFE3 tinha 8,96 gravado e 9,42 com o preço de hoje. É
  a mesma regra do comparador ("P/VP é recalculado, nunca copiado"), e mantém
  o múltiplo coerente com o "Preço agora" no topo da tela.
- **`fetchAssetFundamentals` é separado de `fetchCeilingAssets` de propósito.**
  ROE, margem líquida e dívida/EBITDA só interessam à página de um ativo;
  pô-los em `CeilingAsset` engordaria o payload do `/preco-teto` que
  2026-08-24 acabou de enxugar.
- **O histórico ordena por DATA-COM e não descarta pagamento sem data de
  pagamento.** A versão da brapi ordenava por `paymentDate` e exigia o campo —
  e 13.477 dos 18.802 pagamentos gravados não têm `payment_date` (a bolsai
  informa só a competência mensal dos fundos). Manter a regra deixaria todo
  FII de novo com lista vazia. Na mesma data-com, o pagamento datado vem
  antes do sem data; os 12 mais recentes na tela, com "mostrando X de Y desde
  AAAA" quando há mais.
- **'Provento' vira "Rendimento" na tela**, JCP carrega "IR de 15% na fonte" e
  DY acima de 15% ganha o aviso de evento extraordinário —
  `OUTLIER_DIVIDEND_YIELD` passou a ser exportado de `comparison.ts` para não
  duplicar a régua do ranking de proventos.
- **A data do balanço aparece no `micro-hint` da seção** ("Balanço de
  30/06/2026, o mais recente publicado na CVM"), pela regra de sempre: a CVM
  publica com meses de defasagem e sem a data a aluna lê o lucro como de hoje.
  Em fundo é "Dados de DD/MM/AAAA" (data do screener).
- **O que a conferência revelou de DADO:** o DY de 26,8% da CPFE3 era saldo
  contado como pagamento pela bolsai. Resolvido no mesmo dia — ver "A bolsai
  manda o SALDO junto das parcelas", logo acima.
- **`net_debt_ebitda` igual a ZERO é sentinela, não medida.** A bolsai nunca
  manda nulo nesse campo (0 nulos em 789 linhas) e devolve 0,00 onde a conta
  não se aplica — ITUB3, ITUB4, CCTY3, EZTC3, MAPT3, NEXP3, RCSL3, RCSL4. A
  primeira versão desta tela mostrou "Dívida líquida / EBITDA 0,00" no Itaú,
  com a frase "quantos anos para quitar a dívida". Zero exato some da lista;
  negativo (WEGE3, mais caixa que dívida) fica.
- **SMTO3, RAIZ4 e JALL3 têm balanço agora** (30/06/2026; as duas últimas no
  prejuízo) — a nota de "3 ações sem fundamento na bolsai" venceu.
- 11 testes em `scripts/testar-indicadores.mjs`. Verificado no dev server com
  conta descartável, apagada depois: CPFE3 (8 indicadores, 12 de 36
  pagamentos), HGLG11 (P/VP 0,89, DY 8,1%, 12 de 67 rendimentos), ITUB4 (JCP
  marcado), AAPL34 (textos de BDR intactos), SMTO3. O único aviso do console
  era `cz-shortcut-listen` — atributo injetado por extensão do Chrome, não é
  nosso.

## Pendências conhecidas

- **A aba de notícias não foi vista em aparelho real** — o QA foi Chrome
  desktop mais iframe de 375px, nos dois temas.
- **A seção do Tesouro Direto passou no QA de 375px e nos dois temas**
  (2026-08-24, iframe em Chrome desktop): zero elemento vazando
  (`scrollWidth === clientWidth === 360`), a grade de quatro células vira 2×2, o
  `<select>` de 58 opções em 8 grupos não estoura o layout (o controle nativo
  trunca por dentro), e os alvos ficam em 36–38px, o padrão do resto do app.
  Contraste medido em 82 elementos: pior caso **5,76:1 no claro** e **6,79:1 no
  escuro**, nenhum abaixo de 4,5:1. Continua valendo o que NÃO foi feito:
  aparelho real e toque de verdade.

  **Armadilha ao medir contraste:** as cores do tema têm transição CSS, e duas
  medições seguidas ao clique do `ThemeToggle` saíram erradas — "Editar" apareceu
  em 2,39:1 no meio do caminho, quando o valor real é 7,53:1. Esperar ~1s depois
  de trocar o tema antes de ler `getComputedStyle`.
- **O radar também não foi visto em aparelho real** — mesmo QA: Chrome desktop
  a 1470px, iframe a 375, 690 e 768px, nos dois temas. Falta conferir o toque de
  verdade no gráfico: o scrub por `pointermove` funciona no mouse, e o
  `touch-pan-y` deixa o scroll vertical passar, mas isso não foi testado em
  tela sensível.
- **A rampa nova do gauge foi conferida na rota `/radar` em 2026-08-17**, com
  sessão, nos dois temas: gauge, os cinco cards da legenda, a linha do gráfico
  e o balão de hover (que usa a cor da faixa como TEXTO sobre o painel — o caso
  mais frágil, e o âmbar do claro a 4,92:1 lê bem). Continua valendo o que NÃO
  foi visto: aparelho real e toque de verdade.
- **Índice em alta deixa a linha do gráfico quase monocromática, e está
  certo.** Cada pregão é medido contra a PRÓPRIA janela de 252 sessões, então um
  mercado que faz máxima nova todo dia fica em ~100% da própria faixa todo dia —
  linha vermelha do começo ao fim do trecho de alta. Em 17/08/2026 só o trecho
  recente de queda aparecia em âmbar. Não confundir com faixa quebrada.
- **A primeira visita depois de um período parado mostra o fechamento VELHO.**
  `getIbovHistory` usa `revalidate: 3600`, e `revalidate` no Next é
  stale-while-revalidate: a requisição que encontra a entrada vencida recebe o
  valor antigo e dispara a atualização atrás dela. Medido em 17/08/2026: a
  primeira carga trouxe o fechamento de 13/08 (167.101, 50,9%) e a segunda o de
  17/08 (166.823, 50,4%). Não é defeito de fonte — o Yahoo tinha 17/08 em todos
  os ranges. O que impede a tela de mentir é ela exibir "Fechamento de
  DD/MM/AAAA"; se esse rótulo sair, o número passa a poder ser de dias atrás sem
  aviso.
- **`/login` e `/cadastro` são as únicas rotas sem faixa de topo.** Se alguma
  tela pública nova aparecer, ela herda o `header` transparente — e com ele o
  `pointer-events-none`, que cobre os 56px do topo. Qualquer coisa clicável
  ali precisa de `pointer-events-auto`, como o botão de tema já tem.
- **O comparador não foi visto em aparelho real** — QA em Chrome desktop a
  1568px e iframe a 375px, nos dois temas. Com três ou quatro ativos a tabela
  rola de lado no celular, e a única pista disso é a barra de rolagem: não há
  aviso de "arraste para ver mais".
- **O `<datalist>` do seletor carrega o catálogo inteiro** (~690 ativos, só
  ticker e nome). É leve perto dos 469 kB de `/preco-teto`, mas ainda é a maior
  parte do payload da tela. Se incomodar, o corte é uma rota de busca.
- **O card mobile da aba Fundos com 3 células não foi visto rodando.** A
  grade ganhou o caso de `grid-cols-3` por raciocínio; três tentativas de
  dirigir o iframe de 375px falharam (o clique na aba não registra). A
  formatação do P/VP em si está conferida — é o mesmo `formatColumn` do
  desktop.
- **BDR não aparece em `/preco-teto`, e está certo:** os 794 não têm balanço
  (a bolsai não cobre empresa estrangeira), então não há LPA, VPA nem teto. A
  aba filtra por `stock`/`fii` e nunca os inclui. Mas a **página de ativo** de
  um BDR vai cair no card de "ainda não tenho o lucro dessa empresa", que é a
  mensagem de dado faltando de ação — não de "esse tipo de ativo não tem
  teto".
- ~~**Os setores da aba Ações estão em inglês.**~~ Traduzidos em 2026-08-24
  (`lib/sector.ts`). Ver "Setor em português".
- **O que falta das classes que a Beca pediu:**
  - ~~**IPCA+**~~ — feito em 2026-08-19. Ver "IPCA+ na renda fixa".
  - ~~**Tesouro Direto**~~ — feito em 2026-08-24, com tabela própria e
    marcação a mercado. Ver a seção própria.
  - ~~**Cripto**~~ — feito em 2026-08-17, na mesma carteira. Ver a seção
    própria.
- **Renda fixa: o que ficou de fora da primeira versão.** Não há marcação a
  mercado (só curva — o Tesouro Direto tem, porque para ele existe preço
  público), não há carência nem liquidez modelada (só a data de vencimento, e a
  leitura fica com a aluna). ~~E `/proventos` não menciona que renda fixa nem
  Tesouro pagam provento.~~ A linha entrou no bloco "Como funciona" em
  2026-08-24: a ausência era silenciosa, e quem tem CDB podia ler o total da
  tela como se fosse a carteira inteira.
- **A rampa categórica está em SEIS cores para seis classes, e continua.** O
  Tesouro Direto (2026-08-24) NÃO virou classe própria: soma na fatia de renda
  fixa, que é o que ele é. Uma sétima cor ainda exigiria `--cat-7` e reconferir
  o ΔE do conjunto inteiro — a sexta já falhou na primeira tentativa.
- **A lista de cripto tem 30 moedas e é manual.** Quem tiver algo fora dela
  não consegue cadastrar. Ampliar é acrescentar duas linhas em
  `lib/coingecko.ts`; automatizar pelo `/coins/list` não vale, porque as
  siglas colidem.
- **O radar tem uma fonte só, sem rede de segurança.** Se o Yahoo parar de
  responder o `^BVSP`, a tela inteira cai pro estado "dado indisponível" — não
  há segunda fonte, porque nem a brapi nem a bolsai servem 252 pregões de
  índice no plano contratado.
- **O casamento de ticker é só pelo CÓDIGO, nunca pelo nome da empresa.**
  Matéria que diz "Petrobras" sem escrever PETR4 não entra no filtro "meus
  ativos". Casar por nome exigiria derivar a marca da razão social da CVM
  ("PETROLEO BRASILEIRO S.A. PETROBRAS", "BCO BRADESCO S.A."), e o token mais
  longo dela é "BRASILEIRO" — que casaria com "mercado brasileiro". Falso
  positivo aqui é pior que ausência.
- **Nenhuma fonte de notícia tem contrato.** São feeds RSS públicos, e um
  portal pode fechar, mudar de caminho ou parar de responder sem aviso. A tela
  degrada (o feed some da rodada, os outros seguem), mas ninguém é avisado —
  não há alerta, só `console.error`.

- **O PWA instalado continua com casca escura no tema claro.** `manifest.ts`
  tem `theme_color`/`background_color` fixos (a splash) e o
  `appleWebApp.statusBarStyle` é `black-translucent`, lido só na instalação —
  nenhum dos dois acompanha a escolha da usuária. Quem instalar e usar no claro
  vê a splash preta e, no iPhone, texto claro na barra de status. Não foi
  testado em aparelho real.
- **Tema claro não foi visto em aparelho de verdade** — o QA foi Chrome
  desktop, com iframe de 375px pro mobile.
- ~~**3 ações não têm fundamento na bolsai**: SMTO3, RAIZ4 e JALL3 devolvem 404
  com `"Insufficient data for calculation"`.~~ Em 2026-09-06 as três tinham
  balanço de 30/06/2026 gravado. Eram sucroenergéticas com exercício fechando
  em março — a lacuna era sazonal.
- **DIVIDENDOS SÓ EXISTEM NO SANDBOX DA BRAPI (medido em 2026-08-04).**
  `/v2/stocks/dividends?symbols=PETR4` responde; o mesmo endpoint com ITSA4 dá
  `FEATURE_NOT_AVAILABLE`, e o módulo `dividends` do `/quote` foi removido do
  free até pros tickers de sandbox. `defaultKeyStatistics` idem: só sandbox.
  **Resolvido pela bolsai Pro** — a brapi hoje serve só catálogo e cotação.
- **Fiagro e FI-Infra ficaram de fora do catálogo.** A brapi separa `subType`
  em `fii` (294), `fi-agro` (35) e `fi-infra` (14), e só o primeiro entra. Os
  outros 49 pagam renda mensal e a bolsai cobre todos (o screener devolve 551
  fundos contra os 310 do nosso catálogo), mas entrariam rotulados "FII", que é
  nome errado. Decidir se vale uma etiqueta própria antes de incluir.
- **`syncCatalog` só faz upsert, nunca remove.** `companies` tem 1.418 linhas
  contra as 1.337 da última sincronização: são tickers que a brapi listou um dia
  e parou de listar. Ficam com preço velho, e o piso de liquidez não pega porque
  o volume antigo também ficou gravado. Limpar exige marcar "visto nesta rodada"
  — e cuidado, `ceiling_overrides` tem FK pra `companies`.
- **Confirmação de e-mail está LIGADA no Supabase** — signup não devolve sessão até o usuário confirmar. Desligar em Authentication → Sign In/Up → Email para agilizar o desenvolvimento.
- **Usuário de teste criado em 2026-08-03:** `qa.carteira.teste@gmail.com` (não confirmado). Apagar em Authentication → Users quando quiser.
- Chat não persiste histórico entre recarregamentos (não estava no escopo).
- **A cotação de `companies` é do fechamento do dia da sincronização.** Papel
  ilíquido fica com preço de dias atrás mesmo assim — daí o piso de liquidez.
- **Gráfico de evolução só ganha forma depois de 2+ dias de cron** — e o cron da Vercel só roda em produção.

## Fora do alcance da brapi (verificado em 2026-08-03)

- `/v2/macro`, `/v2/prime-rate`, `/v2/inflation` → **403 no plano free** (resolvido via API do Banco Central).
- **Tesouro Direto e notícias não existem na brapi v2** (404). Tesouro exigiria o CSV do Tesouro Transparente; notícias, outra fonte inteiramente.
- **Open Finance** exige contrato com agregador certificado (Pluggy/Belvo) —
  custo recorrente, não é tarefa de código. **Esta linha dizia que exigia
  habilitação no Banco Central e que essa era a única via, e as duas coisas
  estavam erradas** — ver "A carteira vem da B3" abaixo.

### QA de mobile (feito em 2026-08-06, a 375px)

A janela do Chrome não desce de 500px — pra testar 375 de verdade, carregar a
rota num `<iframe>` de 375px: media query resolve contra a largura dele.

Três coisas que só apareceram no celular:

- **A saudação estourava a tela na `/carteira`.** Sem nome cadastrado sobra o
  e-mail, e `split(' ')` não corta e-mail nenhum — "Oi,
  fulana.sobrenome@provedor.com!" empurrava a página pra 454px de largura. Hoje
  usa o que vem antes do @, e o `<h1>` tem `break-words` de rede.
- **O slider de payout tinha 8px de alvo.** A área de arraste de um
  `input[type=range]` é a caixa do input, não o traço desenhado: `h-2` deixava
  8px pro dedo na interação principal da tela. `h-6` triplica sem mudar o
  desenho.
- **"Editar" e "Remover" tinham 28px.** Pouco pra qualquer botão, ainda mais
  pra um destrutivo. Foram pra 36px.

- **Faltava `viewport-fit=cover`.** O Next declara o viewport padrão, mas sem
  essa peça `env(safe-area-inset-*)` devolve 0 — e a barra de navegação fixa
  ficava embaixo do home indicator do iPhone. O `padding-bottom` dela agora é
  `max(0.5rem, env(safe-area-inset-bottom))`, que não muda nada em aparelho sem
  entalhe.

O resto dos alvos fica entre 36 e 40px. Abaixo dos 44px que a diretriz pede,
mas subir tudo incharia a interface — se for mexer, medir antes.

**O que NÃO foi verificado:** aparelho real (iOS/Android de verdade), 3G,
leitor de tela e paisagem. O teste foi iframe em Chrome desktop.

**Peso do `/preco-teto`:** 690 ativos viram ~213 kB de dado antes do gzip. É o
preço de recalcular a tabela inteira no client quando a usuária mexe no slider.
Se virar problema em rede ruim, o corte é paginar do servidor — mas aí o slider
deixa de ser instantâneo.

## QA obrigatório antes de entregar

Responsivo mobile · loading states nas chamadas brapi · nenhuma chave secreta no bundle (`next build` + conferir) · disclaimer educacional em 3 lugares (rodapé, chat, página de ativo).

## Repositório e deploy

- **Código:** `github.com/pedraodemontao/cbi-beca` (branch `main`). O repositório
  antigo `beca-carteira` tem só o commit inicial e ficou como `origin-antigo` —
  não é mais o lugar do projeto.
- **Produção:** `centralcbi.site` (domínio próprio, em uso desde 2026-08-12);
  `beca-carteira.vercel.app` continua respondendo. O projeto na Vercel ainda se
  chama `beca-carteira` por dentro; só o produto virou Central CBI.
- **Produção e desenvolvimento apontam para o MESMO Supabase.** Não existe
  banco de teste: o que a `.env.local` acessa é o banco de verdade, com os
  dados de quem está usando o app. Antes de qualquer escrita fora da
  interface, lembrar disso.
- **Deploy sai de push na `main`.** Durante a construção os deploys foram por
  upload da CLI (`vercel deploy --prod`), o que deixou o repositório 17 commits
  atrás do que estava no ar. Com o Git conectado isso não acontece mais — mas se
  alguém rodar `vercel deploy` na mão, volta a acontecer.
- **Variável de ambiente nova não sobe com o código.** Precisa de
  `vercel env add NOME production` antes do deploy que depende dela.
- **`vercel env pull` NÃO devolve os valores** — todas as variáveis do projeto
  estão marcadas como *Sensitive* na Vercel, e valor sensível não pode ser lido
  de volta nem pela CLI nem pelo painel. Só o runtime da função enxerga.
  Medido em 2026-08-24: o arquivo baixado traz `NEXT_PUBLIC_SUPABASE_URL=
  "[SENSITIVE]"` no lugar da URL. **A armadilha é numa máquina nova:** rodar
  `vercel env pull .env.local` produz um arquivo com cara de completo e o app
  quebra sem dizer por quê. O `.env.local` desta máquina foi montado à mão, e é
  assim que se faz — `.env.example` diz o que precisa.

  Consequência prática: **ninguém tem o `CRON_SECRET`.** Para disparar um cron à
  mão é preciso rotacioná-lo (`vercel env rm` + `add` com um valor guardado, e
  um redeploy) ou usar o painel. Rodar sozinho ele roda: a Vercel injeta o
  header no cron agendado.

## Comandos

- `npm run dev` / `npm run build` / `npm run lint`
- `node scripts/testar-kiwify.mjs` — testes do módulo puro do webhook (sem rede).
- `node scripts/testar-renda-fixa.mjs` — testes do módulo puro da renda fixa (CDI, prefixado, IPCA+, IR; sem rede).
- `node scripts/testar-exterior.mjs` — testes da classe exterior (piso de
  caracteres por tipo, moeda do preço, fatia única de Exterior na composição;
  sem rede).
- `node scripts/testar-investidor10.mjs` — testes da importação da carteira
  pública do Investidor 10 (link, mapeamento de classe, moeda, o que fica de
  fora; sem rede).
- `node scripts/testar-b3-import.mjs` — testes da importação do extrato da B3
  (leitura de XLSX real com ZIP e deflate, preço médio, eventos societários;
  sem rede).
- `node scripts/testar-radar-aporte.mjs` — testes do Radar de Aporte (as duas
  leituras, a nota e os rótulos que não podem recomendar compra; sem rede).
- `node scripts/testar-preco-teto.mjs` — testes do teto eleito pela curadoria
  (resolução por método e o fallback quando o método não se aplica; sem rede).
- `node scripts/testar-concorrencia.mjs` — testes do limitador de concorrência
  (teto de simultâneas e ordem do resultado; sem rede).
- `node scripts/testar-indicadores.mjs` — testes da página de ativo lendo do
  banco (indicadores pelo preço ao vivo, histórico de proventos por data-com;
  sem rede).
- `node scripts/testar-linhas-de-saldo.mjs` — testes da limpeza das linhas de
  saldo que a bolsai mistura aos pagamentos (CPFE3, HBTS5, ABEV3 caem;
  Petrobras não; sem rede).
- `node scripts/testar-tesouro.mjs` — testes do módulo puro do Tesouro Direto
  (parser do CSV, marcação a mercado, IR regressivo, custódia; sem rede).
  Depende de `scripts/alias.mjs`, que resolve `@/…` fora do Next — existe
  porque `lib/treasury.ts` importa a tabela do IR de `lib/fixed-income.ts` em
  vez de duplicá-la.
- Migrations: aplicar os `supabase/migrations/*.sql` em ordem no SQL Editor do projeto Supabase (ou `supabase db push` se CLI vinculada).
- **Acesso das alunas** (a plataforma é fechada — ver "Caminho de acesso"):

  ```
  node scripts/criar-alunos.mjs turma.txt --simular   # confere o arquivo
  node scripts/criar-alunos.mjs turma.txt             # cria e gera o CSV de senhas
  node scripts/acesso.mjs listar                      # quem tem acesso, quem foi revogada
  node scripts/acesso.mjs convidar maria@x.com "Maria Silva"  # e-mail "Acesso liberado" → /nova-senha
  node scripts/acesso.mjs revogar maria@exemplo.com   # derruba a sessão na hora
  node scripts/acesso.mjs restaurar maria@exemplo.com
  node scripts/acesso.mjs senha maria@exemplo.com     # gera e imprime uma nova
  node scripts/acesso.mjs senha --nova <senha> a@x b@x  # define a MESMA em várias
  ```

  `senha` é o atalho de quem esqueceu a dela e não quer esperar e-mail — desde
  2026-08-18 o "Esqueci minha senha" funciona de verdade (Resend, 30 por hora),
  então este comando virou plano B. Sem `--nova` cada conta recebe uma senha
  diferente, que é o certo para
  esse caso. **`--nova` dá a MESMA senha para todas**, e aí o script avisa: quem
  souber a senha entra em qualquer uma dessas contas, bastando saber o e-mail —
  e numa turma os e-mails são conhecidos entre si. Só faz sentido como senha de
  primeiro acesso, com a troca em `/conta` pedida junto.

  `turma.txt` é `email` ou `email,Nome Sobrenome` por linha. O CSV de senhas
  sai com modo 0600 e está no `.gitignore`: entregar e apagar.
- **Carga completa do zero, nesta ordem** (leva uns 2 minutos com a chave Pro):

  ```
  curl "localhost:3000/api/cron/catalog"                  # 1 req à brapi
  curl "localhost:3000/api/cron/fiis"                     # 2 reqs (screener)
  curl "localhost:3000/api/cron/fundamentals?limit=500"   # 2 reqs por ação
  curl "localhost:3000/api/cron/dividends?limit=700"      # 1 req por ativo
  curl "localhost:3000/api/cron/price-history?limit=300"  # Yahoo, mais lento
  curl "localhost:3000/api/cron/treasury"                 # CSV de 14 MB, ~5s
  ```

  O Tesouro é independente dos outros — não lê o catálogo da B3 e ninguém lê o
  dele —, então a ordem dele não importa. No cron diário ele roda primeiro,
  pelo motivo explicado na seção própria.

  O catálogo vem primeiro porque as outras leem os tickers que ele grava, e
  `fundamentals` antes de `dividends` porque a segunda também escreve em
  `company_fundamentals`. Rodar de novo é barato: quem tem balanço com menos de
  7 dias é pulado (`fundamentals_updated_at`).
- **Pra forçar re-sincronização de um ticker:** `update company_fundamentals set
  fundamentals_updated_at = null where ticker = 'XXXX'`. É o que tira ele do
  filtro de frescor.

## A carteira vem da B3 (2026-08-26)

Pedido da Beca em áudio: "a própria pessoa puxar a carteira dela, os ativos que
ela tem cadastrados no CPF, que está tudo na B3... o Investidor 10 já faz isso".

**A integração automática existe e é oficial.** A B3 tem API de Área do
Investidor (`developers.b3.com.br/apis/api-area-do-investidor`), com posição,
movimentação, eventos provisionados e negociação até D-1; a autorização é dada
pela investidora na área logada DELA e vale 12 meses; existe ambiente de
certificação. O Investidor 10 é parceiro homologado — não é scraping.

**E não vamos atrás dela**, decisão do Pedro no mesmo dia: "se o Investidor 10 é
homologado, é muito difícil a gente conseguir. Não precisa disso tudo — é mais
uma forma do aluno construir a carteira dele e usar a nossa ferramenta". O que
barra não é técnica, é contrato: a B3 só licencia B2B e não publica preço
(comercial 11 2565-5080), e o atalho pelo agregador custa a partir de
R$ 2.500/mês na Pluggy (R$ 6.000 na Belvo) — com as 58 contas de hoje, R$ 43 por
aluna só de infraestrutura.

O que entrou no lugar é a **importação do extrato**, e ela resolve a dor real —
cadastrar ativo por ativo — com custo zero.

- **A SENHA DA B3 NUNCA PASSA PELA CENTRAL CBI.** A aluna baixa o arquivo já
  logada no site da B3 e sobe em `/carteira/importar`. Se algum dia aparecer a
  ideia de pedir CPF e senha da B3 na nossa tela, é para recusar: é coleta de
  credencial financeira, e nem a API oficial funciona assim.
- **Extrato de MOVIMENTAÇÃO, não o de posição.** O relatório de posição traz
  quantidade e preço de fechamento e **não traz preço médio** — a B3 não o
  conhece, ela conhece as operações. Da movimentação saem o preço médio
  ponderado e a **data da primeira compra**, que é o campo que ninguém preenche
  à mão e de que `lib/dividend-income.ts` depende (sem ele cai no `created_at` e
  subestima o que já pingou).
- **`lib/xlsx.ts` lê XLSX sem dependência nova.** As bibliotecas de planilha
  passam de 1 MB e trazem gerador, estilos e fórmulas que este projeto nunca vai
  usar. Um XLSX é um ZIP com XML dentro, e o `DecompressionStream('deflate-raw')`
  nativo fecha a conta — mesmo raciocínio do parser de RSS à mão e do ICO
  montado byte a byte. Ele NÃO escreve, não lê estilo e não avalia fórmula.
- **Célula vazia é OMITIDA do XML pelo Excel.** Sem respeitar o `r="D7"` da
  célula, uma linha com buraco no meio desloca todas as colunas seguintes para a
  esquerda e os valores caem no campo errado, sem erro nenhum.
- **"1.500" sem vírgula é AMBÍGUO** — mil e quinhentos em pt-BR, um e meio no
  formato cru do Excel. A regra é a vírgula: havendo, o ponto é milhar; não
  havendo, o ponto é decimal. Adivinhar pelo número de dígitos resolveria a
  quantidade e **corromperia o preço**, porque "9.430" viraria nove mil e
  quatrocentos em vez de R$ 9,43.
- **Colunas localizadas por NOME, nunca por posição**, e o cabeçalho é
  procurado (a B3 às vezes abre o arquivo com linha de título). Mesma proteção
  do cabeçalho do CSV do Tesouro: uma coluna nova no meio gravaria preço no
  lugar de quantidade em silêncio.
- **O ticker sai de `Produto`** ("PETR4 - PETROLEO BRASILEIRO S.A."), com o
  mesmo padrão do casamento de notícias — `[A-Z]{4}\d{1,2}` **perde a B3SA3**.
- **Eventos societários NÃO são reconstruídos, e a tela diz.** Desdobro e
  bonificação mudam a quantidade sem mudar o custo, e o extrato não traz o valor
  do evento. A quantidade entra (as ações existem de verdade); o preço médio
  ganha o selo "confira o preço". Errar em silêncio um custo é pior que admitir
  que não dá para calcular.
- **Dois passos, com revisão no meio.** Gravar 30 posições sem a pessoa ver
  seria irreversível na prática — ela teria de apagar uma a uma.
- **INSERT, não upsert:** `positions` não tem unique por (user_id, ticker) desde
  o início, e é isso que permite lotes. Importar duas vezes duplica, e a tela
  avisa antes; sobrescrever apagaria o lote cadastrado à mão.
- **O tipo do ativo é corrigido pelo catálogo**: o palpite pelo final "11" erra
  em unit (SAPR11 é unit de ação, não fundo).
- **Verificado em 2026-08-26** com extrato de teste e conta descartável: PETR4
  com duas compras virou 200 × R$ 35,00 (dividendo de R$ 250 ignorado), VALE3
  comprada e vendida não virou posição, WEGE3 somou o desdobro com o aviso,
  MXRF11 saiu como fundo e B3SA3 foi reconhecida; `purchase_date` em 4 de 4. QA
  a 375px: sem rolagem lateral, contraste 4,89:1, alvos de 36 a 48px.
- **O que FALTA conferir:** nenhum extrato REAL passou por aqui. As colunas
  vieram de parser público (`Entrada/Saída`, `Data`, `Movimentação`, `Produto`,
  `Instituição`, `Quantidade`, `Preço unitário`, `Valor da Operação`) e o teste
  usa um XLSX montado por nós. É a mesma situação do payload da Kiwify antes da
  primeira compra: o arquivo verdadeiro é a fonte de verdade, e se o formato
  divergir é `lib/b3-import.ts` que ajusta.


## A carteira vem do Investidor 10 (2026-09-10)

Pedido do Pedro: muita aluna já cadastrou tudo no Investidor 10 — que É
parceiro homologado da B3 e puxa a custódia sozinho — e refazer o cadastro
aqui é o atrito que afasta. O link de carteira pública que ela já consegue
gerar lá resolve, sem contrato e sem credencial. Rota
`/carteira/importar/investidor10`, módulo puro em `lib/investidor10.ts`, a
única chamada de rede em `lib/investidor10-data.ts`.

- **Duas ideias foram descartadas antes de escrever código.** "Espelhar
  continuamente" viraria dependência permanente da API de um concorrente, com
  tráfego recorrente no servidor deles; e "só um botão que leva pro Investidor
  10" manda a aluna embora, contra a tese do produto. O que entrou é o formato
  do extrato da B3: passo único disparado por ela, revisão no meio, INSERT.
- **A SENHA DO INVESTIDOR 10 NÃO PASSA POR AQUI**, mesma regra da B3. Ela gera
  o link logado lá; lemos só o que aquele link já mostra a quem o abre.
- **O LINK NÃO É GUARDADO NO BANCO.** Ele abre a carteira inteira dela para
  quem o tiver — não há motivo para existir aqui depois da importação.
- **A página pública é SPA e o HTML chega vazio.** Quem responde é
  `/wallet/api/proxy/wallet-app/summary/actives/{walletId}/all?raw=1&selected_wallet_currency=BRL&api_version=v2`,
  sem autenticação quando a carteira é pública (medido em 2026-09-10). É **API
  INTERNA deles**, não documentada e sem contrato — mesmo patamar do Yahoo e
  dos feeds RSS, só que de um produto concorrente. Pode fechar sem aviso, e
  falha vira mensagem em português, nunca exceção.
- **Só o número da carteira vira requisição.** `parseWalletLink` aceita o link
  ou o id cru, recusa host que não seja `investidor10.com.br` e a URL é montada
  aqui — é isso que impede o campo de virar buscador de URL arbitrária a partir
  do nosso servidor. `fetchPublicWallet` revalida o id mesmo já tendo passado
  por lá.
- **A DATA DE COMPRA NÃO VEM, e é o limite que mais dói.** O endpoint de
  lançamentos (`/entries/…`) responde **401**: só o consolidado é público.
  `purchase_date` entra nulo, o cálculo de proventos cai no `created_at` e
  subestima — o lado honesto de errar, já documentado. A tela diz isso ANTES de
  gravar e manda quem quer a data pro extrato da B3.
- **A importação é PARCIAL por construção, e o que não entra sai NOMEADO.** Da
  carteira de exemplo do Pedro (17 ativos) entram 11: 6 ações, 4 FIIs e 1
  cripto. Ficam de fora 2 títulos do Tesouro (tabela própria, e o Investidor 10
  devolve `avg_price: null` neles) e 4 ativos em dólar — SCHD, SPY, O e KO —,
  cada um com o motivo na tela. Sumir esconderia da aluna um ativo que ela tem,
  a mesma regra do Radar de Aporte.
- **A moeda é conferida ANTES do tipo**, e vem em duas grafias na mesma
  resposta ("USD" no ETF, "US$" no REIT). Por isso a regra é pelo que É BRL,
  nunca por lista do que não é — e numa carteira configurada em dólar o motivo
  que a aluna lê passa a ser a moeda, não a classe.
- **Os tipos saem do enum deles** (`Ticker`, `Fii`, `StockBdr`, `Etf`,
  `Crypto`, `Stock`, `Reit`, `EtfInternational`, `Treasure`, `FixedIncome`,
  `Fund`, `Other`, extraído do bundle da carteira). Tipo ausente cai no primeiro
  trecho da URL do ativo, que também nomeia a classe. Depois o catálogo
  corrige, como no extrato da B3 — ETF fica de fora dessa conferência porque
  `companies` não tem ETF (`/quote/list?type=etf` da brapi devolve 400).
- **Número em string usa PONTO decimal, e NÃO a regra da vírgula do extrato da
  B3.** Lá "1.500" é ambíguo; aqui o JSON é da máquina e "7.61000000" é 7,61
  cotas. Aplicar a regra de milhar transformaria 7,61 em sete mil e seiscentas.
- **`user_avg_price` vence `avg_price`:** se ela corrigiu o custo lá, é aquele
  que ela reconhece como dela. Sem nenhum dos dois a posição não grava — a
  mesma decisão do extrato da B3, inventar custo é pior que admitir a falta.
- **Posição zerada some sem nota** (não é ativo que ela tem); cripto fora das 30
  moedas de `lib/coingecko.ts` sai nomeada, porque ali a ausência é nossa.
- **`knownCrypto` é injetado, não importado.** `lib/coingecko.ts` é
  `server-only`, e importá-lo tiraria o módulo puro do alcance dos testes.
- **Verificado ponta a ponta em 2026-09-10**, com conta descartável depois
  apagada: link real → 11 posições gravadas, carteira renderizando com cotação
  ao vivo (BTC pela CoinGecko a R$ 392.157,00) e comparação com o preço teto.
  20 testes em `scripts/testar-investidor10.mjs`, com fixtures recortadas da
  resposta real. QA a 375px nos dois temas: `scrollWidth === clientWidth ===
  360`, zero elemento vazando, alvo de 60px no card e 48px no botão, pior
  contraste 5,45:1 no escuro e 4,89:1 no claro.
- **O que FALTA conferir:** aparelho real, e uma carteira pública de aluna DE
  VERDADE. A de exemplo tem 17 ativos e cobriu seis classes, mas é uma só — se
  aparecer campo diferente, é `lib/investidor10.ts` que ajusta. E vale a leitura
  dos termos de uso do Investidor 10 antes de anunciar a função para a turma:
  quem decide se nosso servidor pode bater no deles é o Pedro, não o código.

## Exterior: ativo em dólar entra na carteira (2026-09-10)

Origem: vídeo do Pedro gravando a tela de uma aluna em
`centralcbi.site/carteira`, tentando cadastrar o **VT** (ETF da Vanguard,
comprado pela Quantfury). A tela respondia **"Ticker inválido"** e ela não
tinha como saber por quê — três coisas concorriam:

1. O campo Ativo estava com o nome inteiro do fundo, "VT ETF VANGUARD TOTAL
   WORLD STOCK". Veio de digitação ou cópia, não do autocomplete: a sugestão
   preenche só a sigla.
2. Mesmo com "VT" sozinho falhava. O piso do `positionFormSchema` era de três
   caracteres e o VT tem dois.
3. O ativo não existe no catálogo. Conferido no banco: VT, VTI, VOO, SPY e
   SCHD não estão em `companies`, e nenhuma fonte contratada cota papel
   americano.

**A decisão de 2026-08-17 caiu, e o argumento dela é que caiu.** Ela dizia que
exterior ficava de fora porque "dólar puxaria câmbio pra carteira inteira", e
o custo era o motivo. Medido em 2026-09-10, o **Yahoo — fonte que o projeto já
usa** — serve VT (US$ 158,53), SCHD, O, KO e AAPL mais o par `USDBRL=X`
(R$ 5,1012), de graça e sem chave. Sobrava escopo, e o Pedro escolheu pagá-lo.

- **`asset_type = 'foreign'`** (migration 0025, aplicada em produção no mesmo
  dia). Um balde só, não `us_stock` + `us_etf` + `us_reit`: é a decisão da
  0009 — o enum guarda a CATEGORIA, e quem investe quer saber quanto do
  patrimônio está lá fora, não por qual instrumento.
- **`foreign` IMPLICA DÓLAR.** Não há coluna de moeda, e isso é limite
  conhecido: ativo em euro ou libra exige criá-la.
- **O CUSTO É CONVERTIDO UMA VEZ, NO CADASTRO, e grava REAL.** O formulário
  pede o preço em US$ (é o que a corretora mostra) e a action multiplica pelo
  dólar da DATA DA COMPRA. É o que mantém o resto do app cego a câmbio:
  `avg_price` chega na moeda de todos, nenhum agregado precisa saber de
  conversão, e o resultado não realizado passa a incluir a variação do dólar —
  que para quem investe daqui é parte do ganho, não ruído. Sem data, cai no
  dólar de hoje e a tela avisa que o câmbio ficou de fora.
- **`priceCurrency` existe por causa da EDIÇÃO.** O valor gravado já é real; a
  edição manda `BRL` e a action não converte de novo. Sem esse campo, corrigir
  a quantidade multiplicaria o custo por cinco a cada salvamento.
- **A conversão do preço de AGORA acontece só em `lib/quotes.ts`**, o módulo
  que já era o único a montar o mapa de cotação. Espalhar a multiplicação pelas
  telas é exatamente como a colisão do `BTC` começou. Câmbio indisponível
  deixa a posição SEM cotação: exibir US$ 158 como R$ 158 seria errar por três
  vezes, em silêncio.
- **A variação do dia é a do ATIVO, em dólar.** Somar câmbio faria o chip dizer
  que a ação subiu num dia em que só o dólar se mexeu.
- **A existência do símbolo é conferida no Yahoo ANTES de gravar.** Mesma
  proteção do `rejectUnknownCrypto`: código digitado errado viraria posição que
  nunca ganha preço, e a aluna leria isso como patrimônio menor.
- **O piso de caracteres virou função do tipo** (`TICKER_MIN`): 1 para
  exterior, 3 para cripto, 4 para a B3. E a mensagem parou de ser "Ticker
  inválido" — hoje ela nomeia o erro que de fato acontece ("Digite só o código
  do ativo, sem o nome nem espaços").
- **NA COMPOSIÇÃO NÃO GANHOU COR NOVA, e isso é medição, não economia.** O
  comentário da rampa categórica manda medir a sétima contra TODAS as
  anteriores. Varrendo o cubo RGB em 2026-09-10: com as seis já colocadas,
  nenhuma cor com 3:1 sobre o card fica a ΔE 28 de todas elas — as únicas
  regiões livres são preto (tema claro) e cinza médio (escuro), e cinza numa
  composição lê como "sem dado". **BDR e exterior viraram a MESMA fatia,
  "Exterior"**, porque economicamente são a mesma exposição: AAPL34 é recibo de
  AAPL. `allocationClassOf` faz o mapeamento e `buildAllocation` passou a SOMAR
  por classe — sem isso, quem tem os dois veria duas fatias de mesmo nome e
  mesma cor. O selo do card continua separando ("BDR" × "Exterior"), que é onde
  a diferença importa.
- **`AllocationClass` exclui `foreign` no nível do tipo.** Deixá-lo obrigaria a
  inventar uma cor que nunca seria desenhada.
- **Fica fora de `/preco-teto`** (sem balanço na bolsai), **de `/aporte`** (que
  já filtra o catálogo por `stock`/`fii`) e **de `/ativo/[ticker]`**, que vive
  do catálogo da B3 — o card não linka, como já não linkava cripto.
- **Em `/proventos` entra no aviso que era só de BDR.** Zero ali é lacuna
  nossa, não característica: a Apple paga dividendo.
- **O fallback do Yahoo em `loadHistories` é BLOQUEADO para exterior**, e esta
  é a armadilha mais silenciosa da leva. Ele pede `TICKER.SA`, que é a B3: no
  melhor caso não acha nada, no pior acha um papel brasileiro de sigla parecida
  e credita o provento dele. E mesmo achando o papel certo, o valor viria em
  DÓLAR — a função multiplica por quantidade e soma em reais, então o provento
  entraria cinco vezes menor, sem sinal de erro. Mesma família da colisão do
  `BTC`.
- **A importação do Investidor 10 passou a TRAZER esses ativos** em vez de
  descartá-los: `Stock`, `Reit` e `EtfInternational` viram `foreign`. A moeda
  agora precisa BATER com a classe — papel da B3 chegando em dólar grava o
  custo multiplicado por cinco —, e moeda que não é real nem dólar sai nomeada.
  A conversão usa o dólar de HOJE, porque o link público não expõe a data da
  compra, e a tela diz isso. Na carteira de exemplo do Pedro passaram de 11
  para 15 ativos importados, e só os 2 títulos do Tesouro ficam de fora.
- **Verificado ponta a ponta em 2026-09-10**, com conta descartável depois
  apagada, repetindo o vídeo: VT, 0,3144 cotas, US$ 256, data de 10/09/2026 →
  gravou `avg_price` 1306,4705 (US$ 256 × 5,1034, o fechamento do dia), R$
  254,25 de patrimônio contra R$ 808,69 de cotação atual. Com AAPL34 e PETR4
  na mesma carteira, a composição mostrou **uma** fatia "Exterior" somando os
  dois (R$ 1.084,95 · 18,1%), o card não oferece página de ativo e `/proventos`
  nomeou o VT no aviso. 8 testes em `scripts/testar-exterior.mjs` e 23 em
  `scripts/testar-investidor10.mjs`. QA a 375px nos dois temas: sem rolagem
  lateral, zero elemento vazando, pior contraste 5,36:1 no claro e 6,41:1 no
  escuro.
- **O que NÃO entrou:** provento de ativo em dólar (o valor viria em dólar e
  exigiria converter pagamento a pagamento, pela data de cada um), imposto
  sobre ganho de capital lá fora, e qualquer moeda que não seja o dólar. A
  primeira medição de contraste depois de trocar o tema saiu errada de novo —
  esperar ~1s antes de ler `getComputedStyle` continua valendo.

## O que a Beca pediu no áudio de 2026-09-11

Relato dela a partir de um aluno da comunidade. Três coisas, e duas já
estavam resolvidas do dia anterior:

1. **"Investimento no exterior não consegue colocar no manual, dá erro."** É o
   VT do vídeo — resolvido em 2026-09-10, ver "Exterior: ativo em dólar entra
   na carteira".
2. **"O melhor seria o link do Investidor 10, ter um espaço pro pessoal botar
   o link."** Existe desde 2026-09-10, em `/carteira/importar/investidor10`. A
   fala dela descreve só um link que leva pra lá; o que foi construído importa
   as posições de verdade.
3. **"Quando ele estava puxando, não vinha a renda fixa."** Este era real, e
   não era defeito do parser: CDB, LCI e Tesouro Direto têm tabela própria
   aqui (taxa, indexador, vencimento) e nunca viraram `positions`. O problema
   era a TELA — ela dizia só "N linhas não eram compra e foram ignoradas", que
   não distingue "não trouxe porque não era compra" de "não trouxe porque tem
   outro caminho". Quem tinha CDB lia aquilo como falha da importação.

- **`classifyUnknownProducts` separa por família** o que apareceu no extrato e
  não virou posição: Tesouro (nome começando em "tesouro"), renda fixa (CDB,
  LCI, LCA, CRI, CRA, debênture, LF, RDB) e o resto. Os nomes já estavam em
  `unknownTickers` desde a primeira versão do parser — faltava contar à aluna
  o que eram.
- **A tela diz ANTES e DEPOIS.** Antes do envio, a nota de instrução declara o
  que o extrato cobre. Depois, a revisão NOMEIA o que ficou de fora e explica
  que aquilo tem seção própria.
- **Extrato só de renda fixa deixou de dizer "não encontrei nenhuma compra".**
  Esse era o caminho exato da reclamação: a mensagem agora nomeia os títulos
  encontrados e manda para a seção certa.
- 17 testes em `scripts/testar-b3-import.mjs` (dois novos), e o caminho
  conferido com um XLSX real montado para o teste: PETR4 e MXRF11 viram
  posição, "Tesouro Selic 2029" e "CDB BANCO EXEMPLO 110% CDI" saem nomeados,
  e o dividendo continua ignorado.

### O `InfoNote` gerava erro de hidratação em quatro telas

Achado ao conferir o console dessa mesma tela. `InfoNote` embrulhava os filhos
em `<p>`, e quase toda chamada passa mais de um parágrafo — `<p>` dentro de
`<p>` é aninhamento inválido, o browser fecha o primeiro sozinho e a árvore do
servidor deixa de bater com a do cliente:

```
In HTML, <p> cannot be a descendant of <p>. This will cause a hydration error.
Hydration failed because the server rendered HTML didn't match the client.
```

Estava em `/carteira/importar`, `/aporte`, `/preco-teto` e na tabela de preço
teto, e é anterior a esta leva. O conteúdo aparecia certo, então ninguém viu —
o custo era React remontar a seção inteira no cliente. O filho virou `<div>`
no próprio `InfoNote`: uma linha fecha as quatro telas, e `p` e `div` renderizam
igual aqui porque as classes são explícitas e o preflight do Tailwind zera a
margem. Conferido depois: console limpo nas três rotas, só sobra o erro de uma
extensão do Chrome.

## O robô do e-mail gastava o link antes da aluna (2026-11-26)

Origem: um aluno com conta @hotmail.com clicava no link de "Esqueci minha
senha" e caía em `/login?erro=confirmacao`. Pedia outro link e caía de novo.

- **O token do e-mail é de uso único, e o GET de `/auth/confirm` o gastava.**
  Hotmail, Outlook e e-mail corporativo abrem sozinhos os links da mensagem
  para checar se são seguros (a prévia de link do WhatsApp faz o mesmo). O robô
  chegava primeiro, o `verifyOtp` rodava para ele, e a pessoa encontrava o
  token já usado. Pedir outro link repetia o ciclo — não havia saída pela tela.
- **`last_sign_in_at` mente nesse cenário.** `acesso.mjs listar` mostrava
  "último acesso: hoje" para quem nunca conseguiu entrar: quem "entrou" foi o
  robô. Não usar esse campo como prova de que o link funcionou.
- **O GET agora só redireciona para `/confirmar`**, que mostra um botão. Quem
  gasta o token é a Server Action `confirmEmailLink` (POST). Robô abre página;
  não aperta botão. **Não trocar o botão por auto-submit em JavaScript:** parte
  dos scanners executa JS, e o defeito voltaria.
- **Os templates do Supabase não mudaram** — continuam apontando para
  `/auth/confirm?token_hash=…`. O link de quem já tinha e-mail na caixa segue
  válido (dentro da 1 hora), agora pelo caminho novo.
- **`/confirmar` entrou na allowlist do proxy; `/nova-senha` continua fora.** A
  página não expõe nada: sem token válido o botão só devolve "link expirado".
  `referrer: 'no-referrer'` na página porque o token está na URL.
- **`safeNext` virou `lib/safe-next.ts`** e roda nos DOIS lados (no GET e na
  action): o `next` volta por campo oculto de formulário, que qualquer um
  edita. Passou a barrar também `/\host`.
- **`type` é enum fechado no Zod** (`emailLinkSchema`). Antes era um cast de
  string da URL para `EmailOtpType`.
- **O fluxo `?code=` (PKCE) não foi mexido**: depende de cookie do navegador
  que pediu o link, então robô não consegue gastá-lo.
- **Verificado em 2026-11-26** contra o build local e o banco de produção, com
  contas descartáveis apagadas depois: três GETs seguidos no link (o robô) não
  criam sessão nem gastam o token; o botão depois deles devolve 303 para
  `/nova-senha` com cookie `sb-*`; o mesmo token de novo mostra "link
  expirado"; convite idem; `next` externo vira `/carteira` no GET e no POST;
  `/nova-senha` sem sessão continua 307. O formulário funciona sem JavaScript
  (os campos `$ACTION_*` do React vão no HTML).
