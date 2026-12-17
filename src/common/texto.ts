/**
 * Normaliza um termo para busca e para gravação de apelidos:
 * minúsculas, sem acentos, sem espaços nas pontas e com espaços internos únicos.
 *
 * Ex.: "  Tomate  ITALIANO " -> "tomate italiano"; "Dúzias" -> "duzias".
 */
export function normalizarTermo(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}
