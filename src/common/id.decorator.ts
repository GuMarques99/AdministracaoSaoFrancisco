import { applyDecorators } from '@nestjs/common';
import { IsInt, Max, Min } from 'class-validator';
import { ID_MAXIMO } from './parse-id.pipe.js';

/** Id de outro registro num DTO: inteiro positivo que cabe na coluna. */
export const IdValido = () => applyDecorators(IsInt(), Min(1), Max(ID_MAXIMO));
