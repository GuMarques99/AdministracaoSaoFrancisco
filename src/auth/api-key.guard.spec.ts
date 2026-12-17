import {
  ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { PrismaService } from '../prisma/prisma.service.js';
import { ApiKeyGuard } from './api-key.guard.js';
import { PAPEIS_PERMITIDOS, ROTA_PUBLICA } from './auth.decorators.js';
import { hashChaveApi } from './chave-api.js';
import type { RequisicaoAutenticada } from './usuario-autenticado.dto.js';

const CHAVE = 'sf_chave-de-teste';

function registro(sobrescrever: Record<string, unknown> = {}) {
  return {
    id: 1,
    revogadaEm: null,
    ultimoUsoEm: null,
    usuario: { id: 7, nome: 'Maria', papel: 'OPERADOR', ativo: true },
    ...sobrescrever,
  };
}

describe('ApiKeyGuard', () => {
  let prisma: {
    chaveApi: {
      findUnique: ReturnType<typeof vi.fn>;
      update: ReturnType<typeof vi.fn>;
    };
  };
  let reflector: Reflector;
  let guard: ApiKeyGuard;
  let metadados: Record<string, unknown>;

  function contexto(headers: Record<string, string> = {}) {
    const req = {
      header: (nome: string) => headers[nome.toLowerCase()],
    } as unknown as RequisicaoAutenticada;
    const ctx = {
      getHandler: () => 'handler',
      getClass: () => 'classe',
      switchToHttp: () => ({ getRequest: () => req }),
    } as unknown as ExecutionContext;
    return { ctx, req };
  }

  beforeEach(() => {
    metadados = {};
    prisma = { chaveApi: { findUnique: vi.fn(), update: vi.fn() } };
    reflector = new Reflector();
    vi.spyOn(reflector, 'getAllAndOverride').mockImplementation(
      (chave: unknown) => metadados[chave as string],
    );
    guard = new ApiKeyGuard(reflector, prisma as unknown as PrismaService);
  });

  it('libera rota @Publico() sem consultar o banco', async () => {
    metadados[ROTA_PUBLICA] = true;

    await expect(guard.canActivate(contexto().ctx)).resolves.toBe(true);
    expect(prisma.chaveApi.findUnique).not.toHaveBeenCalled();
  });

  it('rejeita requisição sem API key (401)', async () => {
    await expect(guard.canActivate(contexto().ctx)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('rejeita API key desconhecida (401)', async () => {
    prisma.chaveApi.findUnique.mockResolvedValue(null);
    const { ctx } = contexto({ 'x-api-key': CHAVE });

    await expect(guard.canActivate(ctx)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(prisma.chaveApi.findUnique).toHaveBeenCalledWith({
      where: { hash: hashChaveApi(CHAVE) },
      include: { usuario: true },
    });
  });

  it.each([
    ['revogada', registro({ revogadaEm: new Date() })],
    [
      'de usuário inativo',
      registro({ usuario: { id: 7, nome: 'M', papel: 'ADMIN', ativo: false } }),
    ],
  ])('rejeita chave %s (401)', async (_caso, encontrado) => {
    prisma.chaveApi.findUnique.mockResolvedValue(encontrado);

    await expect(
      guard.canActivate(contexto({ 'x-api-key': CHAVE }).ctx),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('aceita chave válida, anexa o usuário e registra o último uso', async () => {
    prisma.chaveApi.findUnique.mockResolvedValue(registro());
    const { ctx, req } = contexto({ 'x-api-key': CHAVE });

    await expect(guard.canActivate(ctx)).resolves.toBe(true);
    expect(req.usuario).toEqual({ id: 7, nome: 'Maria', papel: 'OPERADOR' });
    expect(prisma.chaveApi.update).toHaveBeenCalledTimes(1);
  });

  it('não regrava o último uso se foi há menos de 1 minuto', async () => {
    prisma.chaveApi.findUnique.mockResolvedValue(
      registro({ ultimoUsoEm: new Date() }),
    );

    await guard.canActivate(contexto({ 'x-api-key': CHAVE }).ctx);
    expect(prisma.chaveApi.update).not.toHaveBeenCalled();
  });

  it('rejeita papel sem permissão na rota (403)', async () => {
    metadados[PAPEIS_PERMITIDOS] = ['ADMIN'];
    prisma.chaveApi.findUnique.mockResolvedValue(registro());

    await expect(
      guard.canActivate(contexto({ 'x-api-key': CHAVE }).ctx),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('aceita papel permitido na rota', async () => {
    metadados[PAPEIS_PERMITIDOS] = ['ADMIN', 'OPERADOR'];
    prisma.chaveApi.findUnique.mockResolvedValue(registro());

    await expect(
      guard.canActivate(contexto({ 'x-api-key': CHAVE }).ctx),
    ).resolves.toBe(true);
  });
});
