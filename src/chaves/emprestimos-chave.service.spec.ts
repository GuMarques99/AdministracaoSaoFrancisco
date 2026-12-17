import { ConflictException, NotFoundException } from '@nestjs/common';
import type { Ator, AuditoriaService } from '../auditoria/auditoria.service.js';
import { ErroValidacao } from '../common/erros/erro-validacao.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { EmprestarChaveDto } from './emprestimo-chave.dto.js';
import { EmprestimosChaveService } from './emprestimos-chave.service.js';

const ATOR: Ator = { usuarioId: 7, canal: 'API' };
const AMANHA = new Date(Date.now() + 86_400_000);
const ONTEM = new Date(Date.now() - 86_400_000);
const ANTEONTEM = new Date(Date.now() - 2 * 86_400_000);
const SALAO = { id: 1, nome: 'Salão' };
const PORTA = { id: 5, identificacao: 'Porta', molho: SALAO };
const JOSE = { id: 2, nome: 'José', telefone: '5511999999999', ativo: true };

/** Empréstimo (do molho inteiro) como o Prisma devolve, com as relações. */
const emprestimo = (extra: object = {}) => ({
  id: 50,
  molhoId: 1,
  chaveId: null,
  molho: SALAO,
  chave: null,
  pessoaId: 2,
  pessoa: JOSE,
  emprestadoEm: ONTEM,
  devolucaoPrevista: AMANHA,
  devolvidoEm: null,
  observacao: null,
  registradoPor: { id: 7, nome: 'Operador' },
  devolucaoRegistradaPor: null,
  ...extra,
});
const DA_CHAVE = { molhoId: null, molho: null, chaveId: 5, chave: PORTA };

describe('EmprestimosChaveService', () => {
  const tx = {
    molho: { findUnique: vi.fn() },
    chave: { findUnique: vi.fn() },
    pessoa: { findUnique: vi.fn() },
    emprestimoChave: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    $queryRaw: vi.fn(),
  };
  const auditoria = { registrar: vi.fn() };
  const servico = new EmprestimosChaveService(
    {
      ...tx,
      $transaction: (fn: (t: typeof tx) => unknown) => fn(tx),
    } as unknown as PrismaService,
    auditoria as unknown as AuditoriaService,
  );

  // Cenário padrão: tudo ativo e disponível.
  beforeEach(() => {
    vi.resetAllMocks();
    tx.molho.findUnique.mockResolvedValue({ ...SALAO, ativo: true });
    tx.chave.findUnique.mockResolvedValue({
      id: 5,
      molhoId: 1,
      ativo: true,
      molho: { ...SALAO, ativo: true },
    });
    tx.pessoa.findUnique.mockResolvedValue(JOSE);
    tx.emprestimoChave.findFirst.mockResolvedValue(null);
    tx.emprestimoChave.create.mockResolvedValue({ id: 50 });
    tx.emprestimoChave.findUniqueOrThrow.mockResolvedValue(emprestimo());
  });

  const emprestar = (extra: Partial<EmprestarChaveDto>) =>
    servico.emprestar(ATOR, {
      pessoaId: 2,
      devolucaoPrevista: AMANHA,
      ...extra,
    });

  const recusa = async (
    extra: Partial<EmprestarChaveDto>,
    tipo: new (...args: never[]) => Error,
    mensagem = /./,
  ) => {
    const erro: unknown = await emprestar(extra).catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(tipo);
    expect((erro as Error).message).toMatch(mensagem);
    expect(tx.emprestimoChave.create).not.toHaveBeenCalled();
    expect(auditoria.registrar).not.toHaveBeenCalled();
  };

  describe('emprestar', () => {
    it('molho inteiro: grava quem registrou e audita', async () => {
      await expect(emprestar({ molhoId: 1 })).resolves.toMatchObject({
        id: 50,
        molho: SALAO,
        chave: null,
        atrasado: false,
      });

      expect(tx.emprestimoChave.create).toHaveBeenCalledWith({
        data: {
          molhoId: 1,
          chaveId: undefined,
          pessoaId: 2,
          registradoPorId: 7,
          emprestadoEm: expect.any(Date) as Date,
          devolucaoPrevista: AMANHA,
          observacao: null,
        },
      });
      expect(auditoria.registrar).toHaveBeenCalledWith(
        ATOR,
        expect.objectContaining({
          acao: 'CRIAR',
          entidade: 'emprestimos_chave',
          entidadeId: 50,
        }),
        tx,
      );
    });

    it('chave avulsa: a resposta traz também o molho dela', async () => {
      tx.emprestimoChave.findUniqueOrThrow.mockResolvedValue(
        emprestimo(DA_CHAVE),
      );

      await expect(emprestar({ chaveId: 5 })).resolves.toMatchObject({
        molho: SALAO,
        chave: { id: 5, identificacao: 'Porta' },
      });
    });

    it.each([
      ['molho', { molhoId: 1 }, { devolvidoEm: null, molhoId: 1 }],
      ['chave', { chaveId: 5 }, { devolvidoEm: null, chaveId: 5 }],
    ])(
      '%s: só procura empréstimo da mesma coisa (chave e molho não se misturam)',
      async (_caso, alvo, where) => {
        await emprestar(alvo);
        expect(tx.emprestimoChave.findFirst).toHaveBeenCalledWith({ where });
        expect(tx.emprestimoChave.update).not.toHaveBeenCalled();
      },
    );

    it('registro atrasado: grava a data informada, mesmo com prazo vencido', async () => {
      await emprestar({
        molhoId: 1,
        emprestadoEm: ANTEONTEM,
        devolucaoPrevista: ONTEM,
      });
      expect(tx.emprestimoChave.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          emprestadoEm: ANTEONTEM,
          devolucaoPrevista: ONTEM,
        }) as object,
      });
    });

    describe('já emprestado a outra pessoa', () => {
      const anterior = { id: 40, molhoId: 1, emprestadoEm: ONTEM };
      beforeEach(() =>
        tx.emprestimoChave.findFirst.mockResolvedValue(anterior),
      );

      it('repasse: encerra o anterior, audita e só depois abre o novo', async () => {
        await emprestar({ molhoId: 1 });

        const { data } = tx.emprestimoChave.create.mock.calls[0][0] as {
          data: { emprestadoEm: Date; devolvidoEm?: Date };
        };
        expect(data.devolvidoEm).toBeUndefined();
        expect(tx.emprestimoChave.update).toHaveBeenCalledWith({
          where: { id: 40 },
          data: { devolvidoEm: data.emprestadoEm, devolucaoRegistradaPorId: 7 },
        });
        // O índice único do banco não aceita os dois em aberto.
        expect(
          tx.emprestimoChave.update.mock.invocationCallOrder[0],
        ).toBeLessThan(tx.emprestimoChave.create.mock.invocationCallOrder[0]);
        expect(auditoria.registrar).toHaveBeenNthCalledWith(
          1,
          ATOR,
          expect.objectContaining({ acao: 'ATUALIZAR', entidadeId: 40 }),
          tx,
        );
        expect(auditoria.registrar).toHaveBeenNthCalledWith(
          2,
          ATOR,
          expect.objectContaining({ acao: 'CRIAR', entidadeId: 50 }),
          tx,
        );
      });

      it('registro de algo anterior: nasce encerrado, e o atual não muda', async () => {
        await emprestar({ molhoId: 1, emprestadoEm: ANTEONTEM });

        expect(tx.emprestimoChave.update).not.toHaveBeenCalled();
        expect(tx.emprestimoChave.create).toHaveBeenCalledWith({
          data: expect.objectContaining({
            emprestadoEm: ANTEONTEM,
            devolvidoEm: ONTEM,
            devolucaoRegistradaPorId: 7,
          }) as object,
        });
      });
    });

    it('trava o molho antes de procurar o empréstimo em aberto', async () => {
      await emprestar({ chaveId: 5 });

      expect(tx.$queryRaw.mock.calls[0]?.[1]).toBe(1);
      expect(tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
        tx.emprestimoChave.findFirst.mock.invocationCallOrder[0],
      );
    });

    it.each([
      ['nem molho nem chave', {}],
      ['molho e chave juntos', { molhoId: 1, chaveId: 5 }],
      [
        'prazo vencido sem data de início',
        { molhoId: 1, devolucaoPrevista: ONTEM },
      ],
      ['início no futuro', { molhoId: 1, emprestadoEm: AMANHA }],
    ])('400: %s', (_caso, extra) => recusa(extra, ErroValidacao));

    it('409: pessoa excluída', async () => {
      tx.pessoa.findUnique.mockResolvedValue({ ...JOSE, ativo: false });
      await recusa({ molhoId: 1 }, ConflictException, /José/);
    });

    it('409: molho excluído', async () => {
      tx.molho.findUnique.mockResolvedValue({ ...SALAO, ativo: false });
      await recusa({ molhoId: 1 }, ConflictException, /molho está excluído/);
    });

    it.each([
      ['chave excluída', false, true, /chave está excluída/],
      ['molho da chave excluído', true, false, /molho da chave/],
    ])('409: %s', async (_caso, ativo, molhoAtivo, mensagem) => {
      tx.chave.findUnique.mockResolvedValue({
        id: 5,
        molhoId: 1,
        ativo,
        molho: { ...SALAO, ativo: molhoAtivo },
      });
      await recusa({ chaveId: 5 }, ConflictException, mensagem);
    });

    it('404: pessoa, molho ou chave inexistentes', async () => {
      tx.pessoa.findUnique.mockResolvedValue(null);
      await recusa({ molhoId: 1 }, NotFoundException, /Pessoa/);

      tx.molho.findUnique.mockResolvedValue(null);
      await recusa({ molhoId: 9 }, NotFoundException, /Molho/);

      tx.chave.findUnique.mockResolvedValue(null);
      await recusa({ chaveId: 9 }, NotFoundException, /Chave/);
    });
  });

  describe('devolver', () => {
    it('registra data e usuário, e audita', async () => {
      tx.emprestimoChave.findUnique.mockResolvedValue(emprestimo());

      await servico.devolver(ATOR, 50);

      expect(tx.emprestimoChave.update).toHaveBeenCalledWith({
        where: { id: 50 },
        data: {
          devolvidoEm: expect.any(Date) as Date,
          devolucaoRegistradaPorId: 7,
        },
      });
      expect(auditoria.registrar).toHaveBeenCalledWith(
        ATOR,
        expect.objectContaining({ acao: 'ATUALIZAR', entidadeId: 50 }),
        tx,
      );
    });

    it.each([
      ['já devolvido', emprestimo({ devolvidoEm: ONTEM }), ConflictException],
      ['inexistente', null, NotFoundException],
    ])('recusa %s', async (_caso, encontrado, erro) => {
      tx.emprestimoChave.findUnique.mockResolvedValue(encontrado);

      await expect(servico.devolver(ATOR, 50)).rejects.toBeInstanceOf(erro);
      expect(tx.emprestimoChave.update).not.toHaveBeenCalled();
    });
  });

  it('listar por molho inclui as chaves avulsas dele', async () => {
    tx.emprestimoChave.findMany.mockResolvedValue([
      emprestimo({ devolucaoPrevista: ONTEM }),
    ]);

    const lista = await servico.listar({ molhoId: 1 });

    expect(lista).toMatchObject([{ id: 50, atrasado: true }]);
    expect(tx.emprestimoChave.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          devolvidoEm: null,
          pessoaId: undefined,
          OR: [{ molhoId: 1 }, { chave: { molhoId: 1 } }],
        },
      }),
    );
  });
});
