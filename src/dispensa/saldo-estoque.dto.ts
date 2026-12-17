import { UnidadeResumoDto } from './unidade.dto.js';

export class ItemEstoqueDto {
  /** @example 1 */
  id: number;
  /** @example Arroz */
  nome: string;
}

/** Quantidades na unidade base do item. */
export class SaldoEstoqueDto {
  item: ItemEstoqueDto;
  unidadeBase: UnidadeResumoDto;
  /** O que consta na prateleira, incluindo o reservado. @example 10 */
  fisico: number;
  /** Separado para listas de necessidades. @example 4 */
  reservado: number;
  /** Físico menos reservado. Pode ser negativo. @example 6 */
  disponivel: number;
  /** @example 8 */
  estoqueMinimo: number | null;
  /** O disponível está abaixo do estoque mínimo do item. @example true */
  abaixoDoMinimo: boolean;
  /**
   * O disponível está negativo: saiu ou foi reservado mais do que consta. Uma
   * contagem ou uma entrada resolve. @example false
   */
  precisaAcerto: boolean;
}
