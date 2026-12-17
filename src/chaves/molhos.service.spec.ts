import { ConflictException, NotFoundException } from '@nestjs/common';
import type { Ator, AuditoriaService } from '../auditoria/auditoria.service.js';
import type { Pessoa } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { MolhoDetalhado } from './molho.dto.js';
import { MolhosService } from './molhos.service.js';

const ATOR: Ator = { usuarioId: 7, canal: 'API' };
const DATAS = { criadoEm: new Date(0), atualizadoEm: new Date(0) };
const ONTEM = new Date(Date.now() - 86_400_000);
const AMANHA = new Date(Date.now() + 86_400_000);

function pessoa(id: number, nome: string, ativo = true): Pessoa {
  const telefone = '5511999999999';
  return { id, nome, telefone, observacao: null, ativo, ...DATAS };
}
const contato = ({ id, nome, telefone }: Pessoa) => ({ id, nome, telefone });
const MARIA = pessoa(1, 'Maria');
const JOSE = pessoa(2, 'José');

type Emprestimo = MolhoDetalhado['emprestimos'][number];
const emprestimo = (quem: Pessoa, devolucaoPrevista = AMANHA) =>
  ({
    id: 50,
    pessoa: quem,
    devolucaoPrevista,
    devolvidoEm: null,
  }) as Emprestimo;

type ChaveDetalhada = MolhoDetalhado['chaves'][number];
function chave(
  id: number,
  identificacao: string,
  extra: Partial<ChaveDetalhada> = {},
): ChaveDetalhada {
  return {
    id,
    molhoId: 1,
    identificacao,
    descricao: null,
    ativo: true,
    emprestimos: [],
    ...DATAS,
    ...extra,
  };
}

function molho(extra: Partial<MolhoDetalhado> = {}): MolhoDetalhado {
  return {
    id: 1,
    nome: 'Salão',
    descricao: null,
    donoId: MARIA.id,
    dono: MARIA,
    ativo: true,
    emprestimos: [],
    chaves: [],
    ...DATAS,
    ...extra,
  };
}

describe('MolhosService', () => {
  const tx = {
    molho: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    pessoa: { findUnique: vi.fn() },
    emprestimoChave: { count: vi.fn() },
    $queryRaw: vi.fn(),
  };
  const auditoria = { registrar: vi.fn() };
  const prisma = {
    ...tx,
    $transaction: (fn: (t: typeof tx) => unknown) => fn(tx),
  };
  const servico = new MolhosService(
    prisma as unknown as PrismaService,
    auditoria as unknown as AuditoriaService,
  );

  beforeEach(() => {
    vi.resetAllMocks();
    tx.molho.findUnique.mockResolvedValue(molho());
    tx.emprestimoChave.count.mockResolvedValue(0);
  });

  const nadaGravado = () => {
    expect(tx.molho.create).not.toHaveBeenCalled();
    expect(tx.molho.update).not.toHaveBeenCalled();
    expect(auditoria.registrar).not.toHaveBeenCalled();
  };

  describe('com quem está o molho', () => {
    it('sem empréstimo: com o dono', async () => {
      await expect(servico.buscar(1)).resolves.toMatchObject({
        dono: contato(MARIA),
        comQuem: contato(MARIA),
        emprestimo: null,
      });
    });

    it('emprestado: com quem pegou, e o dono continua o mesmo', async () => {
      tx.molho.findUnique.mockResolvedValue(
        molho({ emprestimos: [emprestimo(JOSE, ONTEM)] }),
      );

      await expect(servico.buscar(1)).resolves.toMatchObject({
        dono: contato(MARIA),
        comQuem: contato(JOSE),
        emprestimo: { id: 50, pessoa: contato(JOSE), atrasado: true },
      });
    });

    it('chave avulsa emprestada não muda com quem está o molho', async () => {
      const porta = chave(5, 'Porta', { emprestimos: [emprestimo(JOSE)] });
      tx.molho.findUnique.mockResolvedValue(molho({ chaves: [porta] }));

      await expect(servico.buscar(1)).resolves.toMatchObject({
        comQuem: contato(MARIA),
        emprestimo: null,
        chaves: [{ id: 5, emprestimo: { pessoa: contato(JOSE) } }],
      });
    });

    it('sem dono e sem empréstimo: ninguém', async () => {
      tx.molho.findUnique.mockResolvedValue(
        molho({ donoId: null, dono: null }),
      );

      await expect(servico.buscar(1)).resolves.toMatchObject({
        dono: null,
        comQuem: null,
      });
    });
  });

  describe('listar', () => {
    beforeEach(() =>
      tx.molho.findMany.mockResolvedValue([
        molho({ id: 1, nome: 'Salão', chaves: [chave(1, 'Portão')] }),
        molho({
          id: 2,
          nome: 'Cozinha',
          chaves: [chave(2, 'Despensa'), chave(3, 'Freezer', { ativo: false })],
        }),
      ]),
    );

    it.each([
      ['pelo nome do molho, sem acento', 'SALAO', [1]],
      ['pela identificação da chave', 'despensa', [2]],
      ['ignora chaves excluídas', 'freezer', []],
      ['sem busca: todos', undefined, [1, 2]],
    ])('%s', async (_caso, busca, ids) => {
      const molhos = await servico.listar({ busca });
      expect(molhos.map((m) => m.id)).toEqual(ids);
    });

    it('por padrão, só os ativos', async () => {
      await servico.listar();
      expect(tx.molho.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { ativo: true } }),
      );
    });
  });

  it('buscar: 404 se não existir', async () => {
    tx.molho.findUnique.mockResolvedValue(null);
    await expect(servico.buscar(9)).rejects.toBeInstanceOf(NotFoundException);
  });

  describe('dono', () => {
    it.each([
      ['inexistente', null, NotFoundException],
      ['excluído', pessoa(3, 'Ana', false), ConflictException],
    ])('%s: recusa criar e alterar', async (_caso, dono, erro) => {
      tx.pessoa.findUnique.mockResolvedValue(dono);

      await expect(
        servico.criar(ATOR, { nome: 'X', donoId: 3 }),
      ).rejects.toBeInstanceOf(erro);
      await expect(
        servico.atualizar(ATOR, 1, { donoId: 3 }),
      ).rejects.toBeInstanceOf(erro);
      nadaGravado();
    });

    it('donoId nulo remove o dono', async () => {
      await servico.atualizar(ATOR, 1, { donoId: null });

      expect(tx.molho.update).toHaveBeenCalledWith({
        where: { id: 1 },
        data: { donoId: null },
      });
    });

    it('reativar: recusa se o dono foi excluído nesse meio-tempo', async () => {
      tx.molho.findUnique.mockResolvedValue(molho({ ativo: false }));
      tx.pessoa.findUnique.mockResolvedValue({ ...MARIA, ativo: false });

      await expect(servico.reativar(ATOR, 1)).rejects.toBeInstanceOf(
        ConflictException,
      );
      nadaGravado();
    });
  });

  it('criar: grava (descrição em branco vira nula) e audita', async () => {
    const criado = { id: 1, nome: 'Salão' };
    tx.molho.create.mockResolvedValue(criado);

    await servico.criar(ATOR, { nome: 'Salão', descricao: '' });

    expect(tx.molho.create).toHaveBeenCalledWith({
      data: { nome: 'Salão', descricao: null },
    });
    expect(auditoria.registrar).toHaveBeenCalledWith(
      ATOR,
      {
        acao: 'CRIAR',
        entidade: 'molhos',
        entidadeId: 1,
        dados: { depois: criado },
      },
      tx,
    );
  });

  describe('inativar', () => {
    it('sem empréstimos em aberto: exclusão lógica, auditada', async () => {
      await servico.inativar(ATOR, 1);

      expect(tx.molho.update).toHaveBeenCalledWith({
        where: { id: 1 },
        data: { ativo: false },
      });
      expect(auditoria.registrar).toHaveBeenCalledWith(
        ATOR,
        expect.objectContaining({ acao: 'EXCLUIR', entidade: 'molhos' }),
        tx,
      );
    });

    it('com empréstimo em aberto (molho ou chave): 409', async () => {
      tx.emprestimoChave.count.mockResolvedValue(1);

      await expect(servico.inativar(ATOR, 1)).rejects.toBeInstanceOf(
        ConflictException,
      );
      nadaGravado();
    });

    it('já excluído: não faz nada', async () => {
      tx.molho.findUnique.mockResolvedValue(molho({ ativo: false }));
      await servico.inativar(ATOR, 1);
      nadaGravado();
    });
  });

  it('reativar um molho já ativo não grava nada', async () => {
    await servico.reativar(ATOR, 1);
    nadaGravado();
  });
});
