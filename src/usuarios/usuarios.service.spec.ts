import { NotFoundException } from '@nestjs/common';
import type { PrismaService } from '../prisma/prisma.service.js';
import { UsuariosService } from './usuarios.service.js';

const USUARIO = {
  id: 1,
  nome: 'Maria',
  telefone: '5511999999999',
  telegramId: 123n,
  papel: 'ADMIN',
  ativo: true,
  criadoEm: new Date(0),
  atualizadoEm: new Date(0),
};

describe('UsuariosService', () => {
  const prisma = { usuario: { findMany: vi.fn(), findUnique: vi.fn() } };
  const servico = new UsuariosService(prisma as unknown as PrismaService);

  beforeEach(() => vi.resetAllMocks());

  it('lista só os ativos por padrão, sem expor o telegram_id', async () => {
    prisma.usuario.findMany.mockResolvedValue([
      USUARIO,
      { ...USUARIO, id: 2, telegramId: null },
    ]);

    const usuarios = await servico.listar();

    expect(prisma.usuario.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { papel: undefined, ativo: true } }),
    );
    expect(usuarios[0]).toEqual({
      id: 1,
      nome: 'Maria',
      telefone: '5511999999999',
      papel: 'ADMIN',
      ativo: true,
      telegramVinculado: true,
    });
    expect(usuarios[1].telegramVinculado).toBe(false);
  });

  it('filtra por papel e situação', async () => {
    prisma.usuario.findMany.mockResolvedValue([]);

    await servico.listar({ papel: 'OPERADOR', situacao: 'INATIVO' });

    expect(prisma.usuario.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { papel: 'OPERADOR', ativo: false } }),
    );
  });

  it('buscar: 404 se não existir', async () => {
    prisma.usuario.findUnique.mockResolvedValue(null);

    await expect(servico.buscar(9)).rejects.toBeInstanceOf(NotFoundException);
  });
});
