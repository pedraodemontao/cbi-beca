/**
 * O setor da empresa, em português.
 *
 * `companies.sector` guarda a taxonomia crua que a brapi entrega (FactSet
 * Economic Sectors), e ela vem em inglês: "Commercial Services",
 * "Non-Energy Minerals", "Miscellaneous". Isso contradizia a regra do projeto
 * — código em inglês, UI em português — em três telas ao mesmo tempo: o
 * dropdown da aba Ações do preço teto, a concentração por setor do resumo e o
 * cabeçalho da calculadora de renda de ação.
 *
 * Mora fora dos componentes pelo mesmo motivo de `lib/asset-type.ts`: enquanto
 * a tradução vivesse em cada tela, a mesma empresa apareceria como "Finance"
 * num lugar e "Financeiro" no outro assim que uma delas fosse corrigida.
 *
 * **A tradução é do RÓTULO, não da classificação.** Nenhuma empresa muda de
 * balde aqui — se a brapi põe a Embraer em "Electronic Technology", ela
 * continua em "Tecnologia eletrônica". Reclassificar seria inventar taxonomia
 * nossa, que é exatamente a decisão que a aba Fundos recusou em 2026-08-17 ao
 * manter "Multicategoria" em vez de repartir os fundos em tijolo e papel.
 *
 * Onde a tradução literal seria opaca em português, o rótulo é o nome
 * consagrado do setor — e a escolha se justifica pelo conteúdo real do balde,
 * conferido no banco em 2026-08-24:
 *
 * - `Energy Minerals` (PETR3, PETR4, PRIO3, BRAV3) → "Petróleo, gás e carvão".
 *   "Minerais energéticos" não diz nada para quem está começando, e as quatro
 *   maiores do balde são petroleiras.
 * - `Non-Energy Minerals` (VALE3, GGBR4, CMIN3) → "Mineração e siderurgia".
 * - `Process Industries` (SUZB3, SLCE3, UNIP6) → "Indústria de base" —
 *   química, celulose e agro, que é o termo usado no mercado brasileiro.
 * - `Producer Manufacturing` (WEGE3, FRAS3, POMO4) → "Bens de capital".
 * - `Utilities` (AXIA3, SBSP3, CPFE3) → "Energia e saneamento".
 * - `Health Technology` (HYPE3, BLAU3) → "Farmacêutica e equipamentos
 *   médicos"; na taxonomia é remédio e equipamento, não software de saúde.
 */

/**
 * Os 20 setores que a brapi entrega hoje, medidos no catálogo em 2026-08-24.
 *
 * NÃO é `Record<…>` de chave fechada como `ASSET_TYPE_LABEL`, e a diferença é
 * de origem do dado: `AssetType` é enum nosso, então valor novo sem rótulo
 * deve quebrar o build. A taxonomia da brapi é de terceiro e pode ganhar
 * balde sem aviso — quebrar a tabela inteira por causa disso seria pior que
 * exibir o rótulo cru daquela linha, que é o que `sectorLabel` faz.
 */
const SECTOR_LABEL: Record<string, string> = {
  'Commercial Services': 'Serviços empresariais',
  Communications: 'Telecomunicações',
  'Consumer Durables': 'Bens de consumo duráveis',
  'Consumer Non-Durables': 'Bens de consumo não duráveis',
  'Consumer Services': 'Serviços ao consumidor',
  'Distribution Services': 'Distribuição e atacado',
  'Electronic Technology': 'Tecnologia eletrônica',
  'Energy Minerals': 'Petróleo, gás e carvão',
  Finance: 'Financeiro',
  'Health Services': 'Serviços de saúde',
  'Health Technology': 'Farmacêutica e equipamentos médicos',
  'Industrial Services': 'Serviços industriais',
  Miscellaneous: 'Outros',
  'Non-Energy Minerals': 'Mineração e siderurgia',
  'Process Industries': 'Indústria de base',
  'Producer Manufacturing': 'Bens de capital',
  'Retail Trade': 'Comércio varejista',
  'Technology Services': 'Serviços de tecnologia',
  Transportation: 'Transporte e logística',
  Utilities: 'Energia e saneamento',
};

/**
 * O rótulo de tela. Setor desconhecido volta como veio — inglês na tela é
 * ruim, tela vazia é pior, e é assim que um balde novo da brapi aparece para
 * ser traduzido em vez de sumir em silêncio.
 */
export function sectorLabel(sector: string | null | undefined): string | null {
  if (!sector) return null;
  return SECTOR_LABEL[sector] ?? sector;
}
