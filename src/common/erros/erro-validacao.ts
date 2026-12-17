import { BadRequestException, ValidationPipe } from '@nestjs/common';
import type { ValidationError } from 'class-validator';
import type { DetalheErroDto } from './erro-resposta.dto.js';

/** 400 com a lista de campos inválidos. */
export class ErroValidacao extends BadRequestException {
  constructor(readonly detalhes: DetalheErroDto[]) {
    super('Dados inválidos');
  }
}

/** Achata os erros do class-validator (inclusive de objetos aninhados). */
export function detalharErros(
  erros: ValidationError[],
  prefixo = '',
): DetalheErroDto[] {
  return erros.flatMap((erro) => {
    const campo = prefixo ? `${prefixo}.${erro.property}` : erro.property;
    const proprios = erro.constraints
      ? [{ campo, problemas: Object.values(erro.constraints) }]
      : [];
    return [...proprios, ...detalharErros(erro.children ?? [], campo)];
  });
}

/**
 * Pipe global de validação dos DTOs (equivale ao ModelState do ASP.NET Core).
 * - whitelist: descarta campos que não existem no DTO;
 * - forbidNonWhitelisted: e responde 400 se eles vierem;
 * - transform: converte o JSON na classe do DTO (e "10" em 10 nos params).
 */
export function criarValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    exceptionFactory: (erros) => new ErroValidacao(detalharErros(erros)),
  });
}
