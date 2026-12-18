import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Prisma } from '../../generated/prisma/client.js';
import type { DetalheErroDto, ErroRespostaDto } from './erro-resposta.dto.js';
import { ErroValidacao } from './erro-validacao.js';

interface ErroMapeado {
  statusCode: number;
  erro: string;
  mensagem: string;
  detalhes?: DetalheErroDto[];
}

const CODIGO_POR_STATUS: Record<number, string> = {
  400: 'REQUISICAO_INVALIDA',
  401: 'NAO_AUTENTICADO',
  403: 'ACESSO_NEGADO',
  404: 'NAO_ENCONTRADO',
  409: 'CONFLITO',
  413: 'GRANDE_DEMAIS',
  422: 'REGRA_VIOLADA',
  503: 'INDISPONIVEL',
};

/**
 * Filtro global (equivale a um middleware de exceções no ASP.NET Core):
 * toda exceção vira uma resposta no formato ErroRespostaDto.
 * Detalhes internos (SQL, stack, dados da linha) nunca vão para o cliente.
 */
@Catch()
export class FiltroExcecoes implements ExceptionFilter {
  private readonly logger = new Logger(FiltroExcecoes.name);

  catch(excecao: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const req = http.getRequest<Request>();
    const res = http.getResponse<Response>();

    const mapeado = this.mapear(excecao);
    if (mapeado.statusCode >= 500) {
      this.logger.error(
        `${req.method} ${req.url}`,
        excecao instanceof Error ? excecao.stack : String(excecao),
      );
    }

    const corpo: ErroRespostaDto = {
      ...mapeado,
      caminho: req.url,
      timestamp: new Date().toISOString(),
    };
    res.status(mapeado.statusCode).json(corpo);
  }

  mapear(excecao: unknown): ErroMapeado {
    if (excecao instanceof ErroValidacao) {
      return {
        statusCode: 400,
        erro: 'VALIDACAO',
        mensagem: 'Dados inválidos',
        detalhes: excecao.detalhes,
      };
    }
    if (excecao instanceof HttpException) {
      const status = excecao.getStatus();
      return {
        statusCode: status,
        erro: CODIGO_POR_STATUS[status] ?? 'ERRO_HTTP',
        mensagem: mensagemDe(excecao),
      };
    }
    if (excecao instanceof Prisma.PrismaClientKnownRequestError) {
      const prisma = mapearErroPrisma(excecao);
      if (prisma) return prisma;
    }
    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      erro: 'ERRO_INTERNO',
      mensagem: 'Erro interno. Tente novamente mais tarde.',
    };
  }
}

function mensagemDe(excecao: HttpException): string {
  // O upload (multer) responde em inglês.
  if (excecao.getStatus() === 413) return 'Arquivo grande demais';
  const resposta = excecao.getResponse();
  if (typeof resposta === 'string') return resposta;
  const { message } = resposta as { message?: string | string[] };
  if (Array.isArray(message)) return message.join('; ');
  return message ?? excecao.message;
}

/** Nome da constraint que o Postgres informou (sem expor o resto do erro). */
function constraintDe(
  erro: Prisma.PrismaClientKnownRequestError,
): string | undefined {
  const causa = (
    erro.meta as
      | {
          driverAdapterError?: {
            cause?: { constraint?: { index?: string }; message?: string };
          };
        }
      | undefined
  )?.driverAdapterError?.cause;
  return (
    causa?.constraint?.index ??
    /constraint "([^"]+)"/.exec(causa?.message ?? '')?.[1]
  );
}

function mapearErroPrisma(
  erro: Prisma.PrismaClientKnownRequestError,
): ErroMapeado | undefined {
  const constraint = constraintDe(erro);
  const detalhes = constraint
    ? [{ campo: constraint, problemas: ['restrição do banco violada'] }]
    : undefined;

  switch (erro.code) {
    case 'P2025': // registro não encontrado (update/delete)
      return {
        statusCode: 404,
        erro: 'NAO_ENCONTRADO',
        mensagem: 'Registro não encontrado',
      };
    case 'P2002': // unique
      return {
        statusCode: 409,
        erro: 'CONFLITO',
        mensagem: 'Já existe um registro com esses dados',
        detalhes,
      };
    case 'P2003': // foreign key
      return {
        statusCode: 409,
        erro: 'CONFLITO',
        mensagem:
          'O registro relacionado não existe ou ainda está em uso por outros registros',
        detalhes,
      };
    case 'P2039': // CHECK constraint (via driver adapter)
      return {
        statusCode: 422,
        erro: 'REGRA_VIOLADA',
        mensagem: 'Os dados violam uma regra do banco',
        detalhes,
      };
    default:
      return undefined;
  }
}
