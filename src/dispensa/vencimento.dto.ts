import { IsIn, IsOptional } from 'class-validator';
import { ItemEstoqueDto } from './saldo-estoque.dto.js';
import { UnidadeResumoDto } from './unidade.dto.js';

const SITUACOES_VENCIMENTO = ['VENCENDO', 'VENCIDO'] as const;
export type SituacaoVencimento = (typeof SITUACOES_VENCIMENTO)[number];

export class FiltroVencimentosDto {
  /** Padrão: as duas. */
  @IsOptional()
  @IsIn(SITUACOES_VENCIMENTO)
  situacao?: SituacaoVencimento;
}

/** O que resta de uma validade de um item. */
export class VencimentoDto {
  item: ItemEstoqueDto;
  unidadeBase: UnidadeResumoDto;
  /** @example '2027-01-10' */
  validade: string;
  /** Na unidade base. @example 5 */
  quantidade: number;
  /** Negativo se já venceu; 0 = vence hoje. @example 3 */
  diasParaVencer: number;
  /** VENCIDO = a data já passou. @example VENCENDO */
  situacao: SituacaoVencimento;
  /** O prazo usado: o do item ou, sem ele, o global. @example 7 */
  alertaVencimentoDias: number;
}
