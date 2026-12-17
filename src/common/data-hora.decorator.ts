import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsDate, isISO8601 } from 'class-validator';

const COM_HORA_E_FUSO = /T\d{2}:\d{2}.*(Z|[+-]\d{2}:\d{2})$/;

/**
 * Data e hora em ISO 8601, convertida para Date. O fuso é obrigatório: sem
 * ele, "2026-12-20" viraria meia-noite em UTC, ou seja, dia 19 às 21h aqui.
 */
export const DataHora = () =>
  applyDecorators(
    Transform(({ value }: { value: unknown }) =>
      typeof value === 'string' &&
      COM_HORA_E_FUSO.test(value) &&
      isISO8601(value, { strict: true, strictSeparator: true })
        ? new Date(value)
        : value,
    ),
    IsDate({
      message:
        '$property deve ter data, hora e fuso (ex.: 2026-12-20T18:00:00-03:00)',
    }),
  );
