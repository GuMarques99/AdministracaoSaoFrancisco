import { IsInt, IsOptional, Max, Min } from 'class-validator';
import type { Parametros } from '../generated/prisma/client.js';

/** Teto do prazo de alerta, igual ao do CHECK no banco. */
export const ALERTA_VENCIMENTO_MAXIMO = 365;

export class ParametrosDto {
  /**
   * Com quantos dias de antecedência a dispensa avisa do vencimento, quando o
   * item não tem prazo próprio. 0 = só no dia. @example 7
   */
  alertaVencimentoDias: number;
  atualizadoEm: Date;
}

/** Só os campos enviados são alterados. */
export class AtualizarParametrosDto {
  /** @example 5 */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(ALERTA_VENCIMENTO_MAXIMO)
  alertaVencimentoDias?: number;
}

export function paraParametrosDto({
  alertaVencimentoDias,
  atualizadoEm,
}: Parametros): ParametrosDto {
  return { alertaVencimentoDias, atualizadoEm };
}
