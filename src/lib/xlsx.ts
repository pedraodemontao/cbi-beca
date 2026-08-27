/**
 * Leitor mínimo de XLSX — o suficiente para ler a primeira planilha como
 * linhas de texto.
 *
 * SEM DEPENDÊNCIA NOVA, e não por teimosia: as bibliotecas de planilha do
 * ecossistema passam de 1 MB e trazem gerador, estilos, fórmulas e formatos
 * que este projeto nunca vai usar. O que precisamos é ler uma tabela plana de
 * oito colunas que a B3 exporta. É o mesmo raciocínio que já escreveu o parser
 * de RSS à mão e montou o favicon ICO byte a byte.
 *
 * O que torna isso viável é o `DecompressionStream('deflate-raw')`, nativo no
 * Node 24 e nos navegadores atuais: um XLSX é um ZIP com XML dentro, e sem ele
 * seria preciso implementar o INFLATE também.
 *
 * O QUE ESTE LEITOR NÃO FAZ, de propósito: não escreve, não lê estilos, não
 * avalia fórmula (usa o último valor calculado, que é o que o Excel grava) e
 * não abre planilha protegida por senha.
 */

/** Assinaturas do formato ZIP (little-endian). */
const SIG_EOCD = 0x06054b50;
const SIG_CENTRAL = 0x02014b50;
const SIG_LOCAL = 0x04034b50;

const METHOD_STORE = 0;
const METHOD_DEFLATE = 8;

interface ZipEntry {
  name: string;
  method: number;
  compressedSize: number;
  localHeaderOffset: number;
}

/**
 * Acha o End of Central Directory, varrendo de trás para frente.
 *
 * O EOCD tem tamanho variável (pode carregar comentário no fim do arquivo),
 * então não dá para ler de um deslocamento fixo. O comentário cabe em 16 bits,
 * daí o teto de 64 kB + 22 bytes do registro.
 */
function findEndOfCentralDirectory(view: DataView): number {
  const maxComment = 0xffff + 22;
  const start = Math.max(0, view.byteLength - maxComment);
  for (let offset = view.byteLength - 22; offset >= start; offset--) {
    if (view.getUint32(offset, true) === SIG_EOCD) return offset;
  }
  throw new Error('Arquivo não é um ZIP válido (fim do índice não encontrado).');
}

function readCentralDirectory(view: DataView): ZipEntry[] {
  const eocd = findEndOfCentralDirectory(view);
  const total = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);

  const entries: ZipEntry[] = [];
  const decoder = new TextDecoder();

  for (let index = 0; index < total; index++) {
    if (view.getUint32(offset, true) !== SIG_CENTRAL) break;

    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const localHeaderOffset = view.getUint32(offset + 42, true);

    const name = decoder.decode(
      new Uint8Array(view.buffer, view.byteOffset + offset + 46, nameLength)
    );

    entries.push({ name, method, compressedSize, localHeaderOffset });
    offset += 46 + nameLength + extraLength + commentLength;
  }

  return entries;
}

async function readEntry(view: DataView, entry: ZipEntry): Promise<string> {
  const base = entry.localHeaderOffset;
  if (view.getUint32(base, true) !== SIG_LOCAL) {
    throw new Error(`Entrada corrompida no arquivo: ${entry.name}`);
  }

  // O cabeçalho local repete nome e extra com tamanhos PRÓPRIOS — o campo
  // extra costuma diferir do que está no índice central, então ler os tamanhos
  // daqui não é redundância, é obrigatório.
  const nameLength = view.getUint16(base + 26, true);
  const extraLength = view.getUint16(base + 28, true);
  const dataStart = base + 30 + nameLength + extraLength;

  const bytes = new Uint8Array(
    view.buffer,
    view.byteOffset + dataStart,
    entry.compressedSize
  );

  if (entry.method === METHOD_STORE) {
    return new TextDecoder().decode(bytes);
  }
  if (entry.method !== METHOD_DEFLATE) {
    throw new Error(`Compressão não suportada no arquivo (método ${entry.method}).`);
  }

  const stream = new Blob([bytes as BlobPart])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'));
  return new Response(stream).text();
}

/** Desfaz as entidades XML que aparecem em texto de célula. */
function unescapeXml(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&amp;/g, '&');
}

/**
 * A tabela de textos compartilhados.
 *
 * O Excel não repete string na planilha: grava cada texto uma vez aqui e
 * referencia por índice. Uma célula de texto tem `t="s"` e o `<v>` dela é a
 * POSIÇÃO nesta lista, não o conteúdo — ler o número como se fosse o valor é o
 * erro clássico de quem escreve esse parser pela primeira vez.
 *
 * Cada item pode ter vários `<t>` (o Excel quebra o texto quando parte dele
 * tem formatação própria), e todos precisam ser concatenados.
 */
function parseSharedStrings(xml: string): string[] {
  const items: string[] = [];
  for (const match of xml.matchAll(/<si>([\s\S]*?)<\/si>/g)) {
    const parts = [...match[1]!.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((m) =>
      unescapeXml(m[1]!)
    );
    items.push(parts.join(''));
  }
  return items;
}

/** "BC12" → 54 (índice da coluna, base 0). */
function columnIndexOf(reference: string): number {
  const letters = reference.match(/^[A-Z]+/)?.[0] ?? 'A';
  let index = 0;
  for (const letter of letters) {
    index = index * 26 + (letter.charCodeAt(0) - 64);
  }
  return index - 1;
}

function parseSheet(xml: string, shared: string[]): string[][] {
  const rows: string[][] = [];

  for (const rowMatch of xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells: string[] = [];

    for (const cellMatch of rowMatch[1]!.matchAll(/<c([^>]*)\/?>([\s\S]*?)<\/c>/g)) {
      const attrs = cellMatch[1]!;
      const body = cellMatch[2]!;
      const reference = attrs.match(/r="([A-Z]+\d+)"/)?.[1];
      const type = attrs.match(/t="([^"]+)"/)?.[1];

      let value = '';
      if (type === 'inlineStr') {
        value = [...body.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)]
          .map((m) => unescapeXml(m[1]!))
          .join('');
      } else {
        const raw = body.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? '';
        value = type === 's' ? (shared[Number(raw)] ?? '') : unescapeXml(raw);
      }

      // A célula vazia é OMITIDA do XML, não gravada em branco: sem respeitar a
      // referência (`r="D7"`), uma linha com buraco no meio deslocaria todas as
      // colunas seguintes para a esquerda e os valores cairiam no campo errado.
      const index = reference ? columnIndexOf(reference) : cells.length;
      while (cells.length < index) cells.push('');
      cells[index] = value;
    }

    rows.push(cells);
  }

  return rows;
}

/**
 * Lê a primeira planilha de um XLSX como matriz de texto.
 *
 * Devolve o valor CRU de cada célula: data vira o número de série do Excel e
 * decimal vem com ponto. Converter é responsabilidade de quem conhece o
 * significado da coluna.
 */
export async function readFirstSheet(data: ArrayBuffer): Promise<string[][]> {
  const view = new DataView(data);
  const entries = readCentralDirectory(view);
  const byName = new Map(entries.map((entry) => [entry.name, entry]));

  // O nome do arquivo da primeira planilha não é garantido: quase sempre é
  // `sheet1.xml`, mas o Excel renomeia quando a pasta é editada por outras
  // ferramentas. Cair no primeiro `worksheets/*.xml` cobre os dois casos.
  const sheetEntry =
    byName.get('xl/worksheets/sheet1.xml') ??
    entries.find((entry) => /^xl\/worksheets\/[^/]+\.xml$/.test(entry.name));

  if (!sheetEntry) {
    throw new Error('O arquivo não tem planilha — confira se é mesmo um Excel.');
  }

  const sharedEntry = byName.get('xl/sharedStrings.xml');
  const shared = sharedEntry
    ? parseSharedStrings(await readEntry(view, sharedEntry))
    : [];

  return parseSheet(await readEntry(view, sheetEntry), shared);
}

/**
 * O número de série do Excel virado data (`AAAA-MM-DD`).
 *
 * A época é 1899-12-30, e não 1900-01-01, porque o Excel herdou do Lotus 1-2-3
 * a crença de que 1900 foi bissexto. O deslocamento de dois dias é o que faz
 * as contas baterem para qualquer data depois de fevereiro de 1900.
 *
 * Monta a data em UTC e fatia: `new Date(...)` com fuso local devolveria o dia
 * anterior a oeste de Greenwich, que é o mesmo defeito de data pura já
 * corrigido nos proventos em 2026-08-11.
 */
export function excelSerialToDate(serial: number): string | null {
  if (!Number.isFinite(serial) || serial <= 0) return null;
  const millis = Math.round(serial) * 86_400_000;
  const epoch = Date.UTC(1899, 11, 30);
  return new Date(epoch + millis).toISOString().slice(0, 10);
}
