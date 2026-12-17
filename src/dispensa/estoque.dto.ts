import { IsIn, IsOptional } from 'class-validator';
import { FiltroItensCatalogoDto } from './item-catalogo.dto.js';

const ALERTAS = ['ABAIXO_DO_MINIMO', 'PRECISA_ACERTO'] as const;
export type AlertaEstoque = (typeof ALERTAS)[number];

export class FiltroEstoqueDto extends FiltroItensCatalogoDto {
  /** Só os itens com o alerta. PRECISA_ACERTO = disponível negativo. */
  @IsOptional()
  @IsIn(ALERTAS)
  alerta?: AlertaEstoque;
}
