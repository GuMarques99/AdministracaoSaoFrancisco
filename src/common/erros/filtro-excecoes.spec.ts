import {
  ArgumentsHost,
  ForbiddenException,
  NotFoundException,
  PayloadTooLargeException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { ErroValidacao } from './erro-validacao.js';
import { FiltroExcecoes } from './filtro-excecoes.js';

function erroPrisma(code: string, meta?: Record<string, unknown>) {
  return new Prisma.PrismaClientKnownRequestError('erro interno do banco', {
    code,
    clientVersion: 'teste',
    meta,
  });
}

function criarHost() {
  const res = { status: vi.fn(), json: vi.fn() };
  res.status.mockReturnValue(res);
  const host = {
    switchToHttp: () => ({
      getRequest: () => ({ method: 'GET', url: '/teste' }),
      getResponse: () => res,
    }),
  } as unknown as ArgumentsHost;
  return { host, res };
}

describe('FiltroExcecoes', () => {
  const filtro = new FiltroExcecoes();

  it('responde no formato padrão, com caminho e timestamp', () => {
    const { host, res } = criarHost();

    filtro.catch(new NotFoundException('Pessoa não encontrada'), host);

    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({
      statusCode: 404,
      erro: 'NAO_ENCONTRADO',
      mensagem: 'Pessoa não encontrada',
      caminho: '/teste',
      timestamp: expect.any(String) as string,
    });
  });

  it.each([
    [new UnauthorizedException('x'), 401, 'NAO_AUTENTICADO'],
    [new ForbiddenException('x'), 403, 'ACESSO_NEGADO'],
  ])('mapeia %s para %i %s', (excecao, status, erro) => {
    expect(filtro.mapear(excecao)).toMatchObject({ statusCode: status, erro });
  });

  it('arquivo grande demais (multer): mensagem em português', () => {
    expect(
      filtro.mapear(new PayloadTooLargeException('File too large')),
    ).toEqual({
      statusCode: 413,
      erro: 'GRANDE_DEMAIS',
      mensagem: 'Arquivo grande demais',
    });
  });

  it('erro de validação traz os detalhes por campo', () => {
    const detalhes = [{ campo: 'nome', problemas: ['nome é obrigatório'] }];

    expect(filtro.mapear(new ErroValidacao(detalhes))).toEqual({
      statusCode: 400,
      erro: 'VALIDACAO',
      mensagem: 'Dados inválidos',
      detalhes,
    });
  });

  it('P2002 (unique) vira 409 com o nome da constraint', () => {
    const erro = erroPrisma('P2002', {
      driverAdapterError: {
        cause: { constraint: { index: 'usuarios_telefone_key' } },
      },
    });

    expect(filtro.mapear(erro)).toMatchObject({
      statusCode: 409,
      erro: 'CONFLITO',
      detalhes: [{ campo: 'usuarios_telefone_key' }],
    });
  });

  it('P2039 (CHECK) vira 422 sem vazar os dados da linha', () => {
    const erro = erroPrisma('P2039', {
      driverAdapterError: {
        cause: {
          message:
            'new row for relation "pessoas" violates check constraint "pessoas_telefone_check"',
          detail: 'Failing row contains (1, Maria, abc)',
        },
      },
    });

    const mapeado = filtro.mapear(erro);

    expect(mapeado).toMatchObject({
      statusCode: 422,
      erro: 'REGRA_VIOLADA',
      detalhes: [{ campo: 'pessoas_telefone_check' }],
    });
    expect(JSON.stringify(mapeado)).not.toContain('Maria');
  });

  it('P2025 vira 404 e P2003 vira 409', () => {
    expect(filtro.mapear(erroPrisma('P2025')).statusCode).toBe(404);
    expect(filtro.mapear(erroPrisma('P2003')).statusCode).toBe(409);
  });

  it('erro desconhecido vira 500 genérico, sem a mensagem original', () => {
    const { host, res } = criarHost();
    vi.spyOn(
      (filtro as unknown as { logger: { error: () => void } }).logger,
      'error',
    ).mockImplementation(() => undefined);

    filtro.catch(new Error('senha=123 no SQL'), host);

    expect(res.status).toHaveBeenCalledWith(500);
    const corpo = JSON.stringify(res.json.mock.calls[0][0]);
    expect(corpo).toContain('ERRO_INTERNO');
    expect(corpo).not.toContain('senha');
  });
});
