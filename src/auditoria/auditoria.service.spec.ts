import type { PrismaService } from '../prisma/prisma.service.js';
import { AuditoriaService, paraJson } from './auditoria.service.js';

describe('AuditoriaService', () => {
  const criarClient = () => ({ auditoria: { create: vi.fn() } });

  it('grava ator, ação e entidade, com o id como texto', async () => {
    const prisma = criarClient();
    const servico = new AuditoriaService(prisma as unknown as PrismaService);

    await servico.registrar(
      { usuarioId: 7, canal: 'API' },
      { acao: 'CRIAR', entidade: 'pessoas', entidadeId: 42 },
    );

    expect(prisma.auditoria.create).toHaveBeenCalledWith({
      data: {
        usuarioId: 7,
        canal: 'API',
        acao: 'CRIAR',
        entidade: 'pessoas',
        entidadeId: '42',
        dados: undefined,
      },
    });
  });

  it('usa a transação informada em vez do client padrão', async () => {
    const prisma = criarClient();
    const tx = criarClient();
    const servico = new AuditoriaService(prisma as unknown as PrismaService);

    await servico.registrar(
      { usuarioId: null, canal: 'SISTEMA' },
      { acao: 'EXCLUIR', entidade: 'molhos', entidadeId: 1 },
      tx as never,
    );

    expect(tx.auditoria.create).toHaveBeenCalledTimes(1);
    expect(prisma.auditoria.create).not.toHaveBeenCalled();
  });

  it('paraJson converte BigInt e Date para JSON', () => {
    expect(
      paraJson({
        antes: { id: 10n },
        depois: { em: new Date('2026-01-02T03:04:05.000Z') },
      }),
    ).toEqual({
      antes: { id: '10' },
      depois: { em: '2026-01-02T03:04:05.000Z' },
    });
  });
});
