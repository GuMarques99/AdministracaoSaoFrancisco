// Datas sem hora (colunas date), trafegadas como texto "2026-12-20".
import { applyDecorators } from '@nestjs/common';
import { IsISO8601, IsOptional, Matches } from 'class-validator';

/** Fuso da comunidade: define o que é "hoje". */
export const FUSO = 'America/Sao_Paulo';

const UM_DIA_MS = 24 * 60 * 60 * 1000;

/** Só a data, sem hora. Opcional; null limpa o campo. */
export const DataOpcional = () =>
  applyDecorators(
    IsOptional(),
    Matches(/^\d{4}-\d{2}-\d{2}$/, {
      message: '$property deve ser uma data (ex.: 2026-12-20)',
    }),
    IsISO8601({ strict: true }, { message: '$property não é uma data válida' }),
  );

/** "2026-12-20" → a data no banco (coluna date). undefined = não informada. */
export function paraData(texto: string): Date;
export function paraData(
  texto: string | null | undefined,
): Date | null | undefined;
export function paraData(texto: string | null | undefined) {
  if (texto === undefined) return undefined;
  return texto === null ? null : new Date(`${texto}T00:00:00Z`);
}

/** A data do banco (meia-noite em UTC) → "2026-12-20". */
export function textoDaData(data: Date): string {
  return data.toISOString().slice(0, 10);
}

/** "2026-12-20" → "20/12/2026", para mensagens. */
export function formatarData(texto: string): string {
  return texto.split('-').reverse().join('/');
}

/** O dia de hoje no fuso da comunidade, como "2026-12-20". */
export function hoje(agora = new Date()): string {
  // O formato do Canadá em inglês já é ano-mês-dia.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: FUSO,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(agora);
}

/** Quantos dias de `de` até `ate`; negativo se `ate` já passou. */
export function diasEntre(de: string, ate: string): number {
  return Math.round(
    (paraData(ate).getTime() - paraData(de).getTime()) / UM_DIA_MS,
  );
}
