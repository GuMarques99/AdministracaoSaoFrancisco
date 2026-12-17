import { ConflictException, NotFoundException } from '@nestjs/common';
import type { Ator, AuditoriaService } from '../auditoria/auditoria.service.js';
import type { Pessoa } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { PessoasService } from './pessoas.service.js';

const ATOR: Ator = { usuarioId: 7, canal: 'API' };
const SEM_PENDENCIAS = { molhos: 0, emprestimosChave: 0, emprestimosItem: 0 };

function pessoa(sobrescrever: Partial<Pessoa> = {}): Pessoa {
  return {
    id: 1,
    nome: 'Maria',
    telefone: '5511999999999',
    observacao: null,
    ativo: true,
    criadoEm: new Date(0),
    atualizadoEm: new Date(0),
    ...sobrescrever,
  };
}

describe('PessoasService', () => {
  const tx = {
    pessoa: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
  };
  const auditoria = { registrar: vi.fn() };
  const prisma = {
    ...tx,
    $transaction: (fn: (t: typeof tx) => unknown) => fn(tx),
  };
  const servico = new PessoasService(
    prisma as unknown as PrismaService,
    auditoria as unknown as AuditoriaService,
  );

  beforeEach(() => {
    vi.resetAllMocks();
    tx.pessoa.update.mockImplementation(({ data }: { data: Partial<Pessoa> }) =>
      pessoa(data),
    );
  });

  describe('listar', () => {
    const jose = pessoa({ id: 1, nome: 'José Araújo' });
    const ana = pessoa({ id: 2, nome: 'Ana', telefone: '5521888887777' });

    beforeEach(() => tx.pessoa.findMany.mockResolvedValue([ana, jose]));

    it.each([
      [undefined, true],
      ['ATIVO' as const, true],
      ['INATIVO' as const, false],
      ['TODOS' as const, undefined],
    ])('situacao %s filtra ativo = %s', async (situacao, ativo) => {
      await servico.listar({ situacao });

      expect(tx.pessoa.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { ativo } }),
      );
    });

    it('sem busca, devolve todas', async () => {
      await expect(servico.listar()).resolves.toEqual([ana, jose]);
    });

    it.each(['jose', 'JOSÉ', 'se  arau'])(
      'busca por nome ignora acentos, maiúsculas e espaços: "%s"',
      async (busca) => {
        await expect(servico.listar({ busca })).resolves.toEqual([jose]);
      },
    );

    it.each(['88888', '(21) 88888-7777', '+55 21'])(
      'busca por telefone aceita máscara: "%s"',
      async (busca) => {
        await expect(servico.listar({ busca })).resolves.toEqual([ana]);
      },
    );

    it('texto com dígitos não é tratado como telefone', async () => {
      await expect(servico.listar({ busca: 'ana 2' })).resolves.toEqual([]);
    });
  });

  it('buscar: 404 se não existir', async () => {
    tx.pessoa.findUnique.mockResolvedValue(null);

    await expect(servico.buscar(9)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('criar: grava e audita na mesma transação', async () => {
    const criada = pessoa();
    tx.pessoa.create.mockResolvedValue(criada);
    const dados = { nome: 'Maria', telefone: '5511999999999' };

    await expect(servico.criar(ATOR, dados)).resolves.toBe(criada);

    expect(tx.pessoa.create).toHaveBeenCalledWith({ data: dados });
    expect(auditoria.registrar).toHaveBeenCalledWith(
      ATOR,
      {
        acao: 'CRIAR',
        entidade: 'pessoas',
        entidadeId: 1,
        dados: { depois: criada },
      },
      tx,
    );
  });

  describe('atualizar', () => {
    it('altera só os campos enviados e audita antes/depois', async () => {
      const antes = pessoa();
      tx.pessoa.findUnique.mockResolvedValue(antes);

      const depois = await servico.atualizar(ATOR, 1, { nome: 'Maria B.' });

      expect(tx.pessoa.update).toHaveBeenCalledWith({
        where: { id: 1 },
        data: { nome: 'Maria B.' },
      });
      expect(auditoria.registrar).toHaveBeenCalledWith(
        ATOR,
        expect.objectContaining({
          acao: 'ATUALIZAR',
          dados: { antes, depois },
        }),
        tx,
      );
    });

    it('observação em branco vira nula', async () => {
      tx.pessoa.findUnique.mockResolvedValue(pessoa({ observacao: 'x' }));

      await servico.atualizar(ATOR, 1, { observacao: '' });

      expect(tx.pessoa.update).toHaveBeenCalledWith({
        where: { id: 1 },
        data: { observacao: null },
      });
    });

    it('404 se não existir, sem gravar nem auditar', async () => {
      tx.pessoa.findUnique.mockResolvedValue(null);

      await expect(
        servico.atualizar(ATOR, 9, { nome: 'X' }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(tx.pessoa.update).not.toHaveBeenCalled();
      expect(auditoria.registrar).not.toHaveBeenCalled();
    });
  });

  describe('inativar', () => {
    const encontrar = (
      dados: Partial<Pessoa>,
      pendencias: Partial<typeof SEM_PENDENCIAS> = {},
    ) =>
      tx.pessoa.findUnique.mockResolvedValue({
        ...pessoa(dados),
        _count: { ...SEM_PENDENCIAS, ...pendencias },
      });

    it('marca ativo = false e audita como EXCLUIR', async () => {
      encontrar({});

      await servico.inativar(ATOR, 1);

      expect(tx.pessoa.update).toHaveBeenCalledWith({
        where: { id: 1 },
        data: { ativo: false },
      });
      expect(auditoria.registrar).toHaveBeenCalledWith(
        ATOR,
        expect.objectContaining({
          acao: 'EXCLUIR',
          dados: { antes: pessoa(), depois: pessoa({ ativo: false }) },
        }),
        tx,
      );
    });

    it.each([
      ['empréstimo de chave em aberto', { emprestimosChave: 1 }, /empréstimos/],
      ['empréstimo de item em aberto', { emprestimosItem: 1 }, /empréstimos/],
      ['molho ativo em seu nome', { molhos: 1 }, /dona de um molho/],
    ])('recusa quem tem %s', async (_caso, pendencias, mensagem) => {
      encontrar({}, pendencias);

      const erro: unknown = await servico
        .inativar(ATOR, 1)
        .catch((e: unknown) => e);

      expect(erro).toBeInstanceOf(ConflictException);
      expect((erro as Error).message).toMatch(mensagem);
      expect(tx.pessoa.update).not.toHaveBeenCalled();
    });

    it('já inativa: não faz nada', async () => {
      encontrar({ ativo: false });

      await servico.inativar(ATOR, 1);

      expect(tx.pessoa.update).not.toHaveBeenCalled();
      expect(auditoria.registrar).not.toHaveBeenCalled();
    });

    it('404 se não existir', async () => {
      tx.pessoa.findUnique.mockResolvedValue(null);

      await expect(servico.inativar(ATOR, 9)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('reativar', () => {
    it('marca ativo = true e audita', async () => {
      tx.pessoa.findUnique.mockResolvedValue(pessoa({ ativo: false }));

      await expect(servico.reativar(ATOR, 1)).resolves.toMatchObject({
        ativo: true,
      });
      expect(auditoria.registrar).toHaveBeenCalledTimes(1);
    });

    it('já ativa: não faz nada', async () => {
      tx.pessoa.findUnique.mockResolvedValue(pessoa());

      await servico.reativar(ATOR, 1);

      expect(tx.pessoa.update).not.toHaveBeenCalled();
      expect(auditoria.registrar).not.toHaveBeenCalled();
    });
  });
});
