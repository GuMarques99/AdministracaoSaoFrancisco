// Leitor do formato de importação da dispensa: texto → linhas validadas.
// Função pura, sem banco: o bot usa a mesma, com arquivo ou texto colado.
//
//   item;quantidade;unidade;validade
//   Arroz;2,5;kg;10/01/2027
//
// Separador ";", decimal com vírgula e data dd/mm/aaaa, como no Excel em
// português. O cabeçalho é obrigatório. Linha sem quantidade é ignorada, para
// o modelo poder voltar preenchido só em parte.
import { normalizarTermo } from '../common/texto.js';
import { QUANTIDADE_MAXIMA } from './item-catalogo.dto.js';

export const COLUNAS = ['item', 'quantidade', 'unidade', 'validade'] as const;
export const SEPARADOR = ';';
/** Linhas com quantidade, como no inventário. */
export const LIMITE_DE_LINHAS = 500;

const CABECALHO = COLUNAS.join(SEPARADOR);
const TAMANHO_ITEM = 100;
const TAMANHO_UNIDADE = 30;

export interface LinhaEstoque {
  /** Número da linha no arquivo, a partir de 1 (o cabeçalho incluído). */
  numero: number;
  item: string;
  /** Pode ser zero: numa contagem, o item acabou. */
  quantidade: number;
  /** null = a unidade base do item. */
  unidade: string | null;
  /** "2027-01-10"; null = sem validade. */
  validade: string | null;
}

export interface ProblemaDeLinha {
  numero: number;
  problemas: string[];
}

export interface LeituraEstoque {
  linhas: LinhaEstoque[];
  /** Linhas com algo escrito, mas sem quantidade. */
  semQuantidade: number;
  problemas: ProblemaDeLinha[];
}

/**
 * Bytes do arquivo → texto. UTF-8, com ou sem BOM. Se não for UTF-8 válido,
 * lê como Windows-1252, o padrão do "CSV (separado por vírgulas)" do Excel.
 */
export function decodificar(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

export function lerEstoque(texto: string): LeituraEstoque {
  const leitura: LeituraEstoque = {
    linhas: [],
    semQuantidade: 0,
    problemas: [],
  };
  const linhas = texto.replace(/^\uFEFF/, '').split(/\r\n|\r|\n/);

  const inicio = linhas.findIndex((l) => !vazia(dividir(l)));
  if (inicio < 0) {
    leitura.problemas.push({
      numero: 1,
      problemas: [
        `O arquivo está vazio. A primeira linha deve ser ${CABECALHO}`,
      ],
    });
    return leitura;
  }
  const cabecalho = semVaziasNoFim(dividir(linhas[inicio])).map(
    normalizarTermo,
  );
  if (cabecalho.join(SEPARADOR) !== CABECALHO) {
    leitura.problemas.push({
      numero: inicio + 1,
      problemas: [
        `O cabeçalho deve ser ${CABECALHO}, nessa ordem e separado por ponto e vírgula`,
      ],
    });
    return leitura;
  }

  for (let i = inicio + 1; i < linhas.length; i++) {
    const campos = dividir(linhas[i]);
    if (vazia(campos)) continue;
    const numero = i + 1;
    const [item = '', quantidade = '', unidade = '', validade = ''] = campos;
    if (quantidade === '') {
      leitura.semQuantidade++;
      continue;
    }
    if (leitura.linhas.length === LIMITE_DE_LINHAS) {
      leitura.problemas.push({
        numero,
        problemas: [
          `Passou do limite de ${LIMITE_DE_LINHAS} linhas com quantidade: divida o arquivo`,
        ],
      });
      break;
    }

    const problemas: string[] = [];
    if (semVaziasNoFim(campos).length > COLUNAS.length) {
      problemas.push(`Colunas a mais: o formato é ${CABECALHO}`);
    }
    if (item === '') problemas.push('Falta o item');
    if (item.length > TAMANHO_ITEM) {
      problemas.push(`O item passa de ${TAMANHO_ITEM} caracteres`);
    }
    if (unidade.length > TAMANHO_UNIDADE) {
      problemas.push(`A unidade passa de ${TAMANHO_UNIDADE} caracteres`);
    }
    const numeroLido = lerQuantidade(quantidade, problemas);
    const dataLida = validade === '' ? null : lerData(validade, problemas);

    if (problemas.length > 0) {
      leitura.problemas.push({ numero, problemas });
      continue;
    }
    leitura.linhas.push({
      numero,
      item,
      quantidade: numeroLido!,
      unidade: unidade || null,
      validade: dataLida,
    });
  }
  return leitura;
}

/** "2,5" → 2.5. Ponto não vale: "1.500" seria mil e quinhentos ou 1,5? */
function lerQuantidade(texto: string, problemas: string[]): number | null {
  const casas = /^(\d+)(?:,(\d+))?$/.exec(texto);
  if (!casas) {
    const dica = texto.includes('.')
      ? ': use vírgula nos decimais (ex.: 2,5)'
      : '';
    problemas.push(`Quantidade "${texto}" inválida${dica}`);
    return null;
  }
  if ((casas[2]?.length ?? 0) > 3) {
    problemas.push(`Quantidade "${texto}" com mais de 3 casas decimais`);
    return null;
  }
  const valor = Number(texto.replace(',', '.'));
  if (valor > QUANTIDADE_MAXIMA) {
    problemas.push(`Quantidade "${texto}" grande demais`);
    return null;
  }
  return valor;
}

/** "10/01/2027" (ou "1/2/2027") → "2027-01-10". */
function lerData(texto: string, problemas: string[]): string | null {
  const partes = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(texto);
  const [dia, mes, ano] = partes ? partes.slice(1).map(Number) : [];
  const data = partes ? new Date(Date.UTC(ano, mes - 1, dia)) : null;
  const existe =
    data !== null &&
    data.getUTCFullYear() === ano &&
    data.getUTCMonth() === mes - 1 &&
    data.getUTCDate() === dia;
  if (!existe) {
    problemas.push(`Validade "${texto}" inválida: use dd/mm/aaaa`);
    return null;
  }
  return data.toISOString().slice(0, 10);
}

/**
 * Separa os campos de uma linha, sem os espaços das pontas. Aceita campos
 * entre aspas, como o Excel grava os que têm ";" ou aspas ("" = uma aspa).
 */
function dividir(linha: string): string[] {
  const campos: string[] = [];
  let atual = '';
  let entreAspas = false;
  for (let i = 0; i < linha.length; i++) {
    const c = linha[i];
    if (entreAspas) {
      if (c === '"' && linha[i + 1] === '"') {
        atual += '"';
        i++;
      } else if (c === '"') {
        entreAspas = false;
      } else {
        atual += c;
      }
    } else if (c === '"' && atual.trim() === '') {
      entreAspas = true;
      atual = '';
    } else if (c === SEPARADOR) {
      campos.push(atual.trim());
      atual = '';
    } else {
      atual += c;
    }
  }
  campos.push(atual.trim());
  return campos;
}

function vazia(campos: string[]): boolean {
  return campos.every((c) => c === '');
}

/** O Excel às vezes grava ";;" a mais no fim das linhas. */
function semVaziasNoFim(campos: string[]): string[] {
  const resultado = [...campos];
  while (resultado.length > 0 && resultado[resultado.length - 1] === '') {
    resultado.pop();
  }
  return resultado;
}

/** Um campo pronto para o arquivo: entre aspas se tiver ";" ou aspas. */
export function campoCsv(texto: string): string {
  return /[;"\r\n]/.test(texto) ? `"${texto.replace(/"/g, '""')}"` : texto;
}
