import { applyDecorators } from '@nestjs/common';
import { IsInt, Max, Min, ValidateIf } from 'class-validator';

/** Teto contra erro de digitação; bem abaixo do limite da coluna. */
export const QUANTIDADE_MAXIMA = 1_000_000;

/** Quantidade de unidades: número inteiro a partir do mínimo. */
export const Quantidade = ({ minimo }: { minimo: number }) =>
  applyDecorators(IsInt(), Min(minimo), Max(QUANTIDADE_MAXIMA));

/**
 * O campo pode ser omitido, mas não nulo (o @IsOptional deixaria o null
 * chegar ao banco).
 */
export const QuantidadeOpcional = (opcoes: { minimo: number }) =>
  applyDecorators(
    ValidateIf((_objeto, valor) => valor !== undefined),
    Quantidade(opcoes),
  );
