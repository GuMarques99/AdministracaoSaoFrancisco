import { applyDecorators } from '@nestjs/common';
import { ApiResponse } from '@nestjs/swagger';
import { ErroRespostaDto } from './erro-resposta.dto.js';

const DESCRICOES = {
  400: 'Dados inválidos',
  401: 'API key ausente, inválida ou revogada',
  403: 'Papel sem permissão para esta rota',
  404: 'Registro não encontrado',
  409: 'Conflito com outros registros',
  413: 'Arquivo grande demais',
  422: 'Regra de negócio violada',
} as const;

/** Documenta no Swagger os erros que a rota (ou o controller) pode devolver. */
export const ApiErros = (...status: (keyof typeof DESCRICOES)[]) =>
  applyDecorators(
    ...status.map((s) =>
      ApiResponse({
        status: s,
        description: DESCRICOES[s],
        type: ErroRespostaDto,
      }),
    ),
  );
