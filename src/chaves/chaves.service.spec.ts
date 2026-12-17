import { ConflictException, NotFoundException } from '@nestjs/common';
import type { Ator, AuditoriaService } from '../auditoria/auditoria.service.js';
import type { Chave } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { ChavesService } from './chaves.service.js';

const ATOR: Ator = { usuarioId: 7, canal: 'API' };

function chave(extra: Partial<Chave> = {}): Chave {
  return {
    id: 5,
    molhoId: 1,
    identificacao: 'Porta',
    descricao: null,
    ativo: true,
    criadoEm: new Date(0),
    atualizadoEm: new Date(0),
    ...extra,
  };
}

describe('ChavesService', () => {
  const tx = {
    molho: { findUnique: vi.fn() },
    chave: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
    emprestimoChave: { count: vi.fn() },
    $queryRaw: vi.fn(),
  };
  const auditoria = { registrar: vi.fn() };
  const servico = new ChavesService(
    {
      $transaction: (fn: (t: typeof tx) => unknown) => fn(tx),
    } as unknown as PrismaService,
    auditoria as unknown as AuditoriaService,
  );

  beforeEach(() => {
    vi.resetAllMocks();
    tx.chave.findUnique.mockResolvedValue(chave());
    tx.chave.update.mockImplementation(({ data }: { data: Partial<Chave> }) =>
      chave(data),
    );
    tx.emprestimoChave.count.mockResolvedValue(0);
  });

  const nadaGravado = () => {
    expect(tx.chave.create).not.toHaveBeenCalled();
    expect(tx.chave.update).not.toHaveBeenCalled();
    expect(auditoria.registrar).not.toHaveBeenCalled();
  };

  describe('criar', () => {
    it('vincula ao molho e audita', async () => {
      tx.molho.findUnique.mockResolvedValue({ id: 1, ativo: true });
      tx.chave.create.mockResolvedValue(chave());

      await servico.criar(ATOR, 1, { identificacao: 'Porta', descricao: '' });

      expect(tx.chave.create).toHaveBeenCalledWith({
        data: { molhoId: 1, identificacao: 'Porta', descricao: null },
      });
      expect(auditoria.registrar).toHaveBeenCalledWith(
        ATOR,
        expect.objectContaining({ acao: 'CRIAR', entidade: 'chaves' }),
        tx,
      );
    });

    it.each([
      ['inexistente', null, NotFoundException],
      ['excluído', { id: 1, ativo: false }, ConflictException],
    ])('recusa molho %s', async (_caso, molho, erro) => {
      tx.molho.findUnique.mockResolvedValue(molho);

      await expect(
        servico.criar(ATOR, 1, { identificacao: 'Porta' }),
      ).rejects.toBeInstanceOf(erro);
      nadaGravado();
    });
  });

  it('atualizar: audita antes e depois', async () => {
    await servico.atualizar(ATOR, 5, { identificacao: 'Portão' });

    expect(auditoria.registrar).toHaveBeenCalledWith(
      ATOR,
      expect.objectContaining({
        acao: 'ATUALIZAR',
        dados: { antes: chave(), depois: chave({ identificacao: 'Portão' }) },
      }),
      tx,
    );
  });

  describe('inativar', () => {
    it('disponível: exclusão lógica', async () => {
      await servico.inativar(ATOR, 5);

      expect(tx.chave.update).toHaveBeenCalledWith({
        where: { id: 5 },
        data: { ativo: false },
      });
    });

    it('emprestada: 409', async () => {
      tx.emprestimoChave.count.mockResolvedValue(1);

      await expect(servico.inativar(ATOR, 5)).rejects.toBeInstanceOf(
        ConflictException,
      );
      nadaGravado();
    });

    it('já excluída: não faz nada', async () => {
      tx.chave.findUnique.mockResolvedValue(chave({ ativo: false }));
      await servico.inativar(ATOR, 5);
      nadaGravado();
    });

    it('inexistente: 404', async () => {
      tx.chave.findUnique.mockResolvedValue(null);
      await expect(servico.inativar(ATOR, 9)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  it('reativar: volta a ficar ativa', async () => {
    tx.chave.findUnique.mockResolvedValue(chave({ ativo: false }));

    await expect(servico.reativar(ATOR, 5)).resolves.toMatchObject({
      ativo: true,
    });
  });
});
