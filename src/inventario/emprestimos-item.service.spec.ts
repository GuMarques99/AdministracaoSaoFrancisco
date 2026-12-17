import { ConflictException, NotFoundException } from '@nestjs/common';
import type { Ator, AuditoriaService } from '../auditoria/auditoria.service.js';
import { ErroValidacao } from '../common/erros/erro-validacao.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { EmprestarItemDto } from './emprestimo-item.dto.js';
import { EmprestimosItemService } from './emprestimos-item.service.js';

const ATOR: Ator = { usuarioId: 7, canal: 'API' };
const AMANHA = new Date(Date.now() + 86_400_000);
const ONTEM = new Date(Date.now() - 86_400_000);
const ANTEONTEM = new Date(Date.now() - 2 * 86_400_000);
const CADEIRA = { id: 1, nome: 'Cadeira', ativo: true };
const JOSE = { id: 2, nome: 'José', telefone: '5511999999999', ativo: true };

/** Empréstimo como o Prisma devolve, com as relações. */
const emprestimo = (extra: object = {}) => ({
  id: 50,
  itemPatrimonioId: 1,
  itemPatrimonio: { id: 1, nome: 'Cadeira' },
  quantidade: 10,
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

describe('EmprestimosItemService', () => {
  const tx = {
    itemPatrimonio: { findUnique: vi.fn() },
    pessoa: { findUnique: vi.fn() },
    emprestimoItem: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      findUniqueOrThrow: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    $queryRaw: vi.fn(),
  };
  const auditoria = { registrar: vi.fn() };
  const servico = new EmprestimosItemService(
    {
      ...tx,
      $transaction: (fn: (t: typeof tx) => unknown) => fn(tx),
    } as unknown as PrismaService,
    auditoria as unknown as AuditoriaService,
  );

  // Cenário padrão: item e pessoa ativos.
  beforeEach(() => {
    vi.resetAllMocks();
    tx.itemPatrimonio.findUnique.mockResolvedValue(CADEIRA);
    tx.pessoa.findUnique.mockResolvedValue(JOSE);
    tx.emprestimoItem.create.mockResolvedValue({ id: 50 });
    tx.emprestimoItem.findUniqueOrThrow.mockResolvedValue(emprestimo());
  });

  const emprestar = (extra: Partial<EmprestarItemDto> = {}) =>
    servico.emprestar(ATOR, {
      itemId: 1,
      pessoaId: 2,
      devolucaoPrevista: AMANHA,
      ...extra,
    });

  const recusa = async (
    extra: Partial<EmprestarItemDto>,
    tipo: new (...args: never[]) => Error,
    mensagem = /./,
  ) => {
    const erro: unknown = await emprestar(extra).catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(tipo);
    expect((erro as Error).message).toMatch(mensagem);
    expect(tx.emprestimoItem.create).not.toHaveBeenCalled();
    expect(auditoria.registrar).not.toHaveBeenCalled();
  };

  describe('emprestar', () => {
    it('grava a quantidade e quem registrou, e audita', async () => {
      await expect(emprestar({ quantidade: 10 })).resolves.toMatchObject({
        id: 50,
        item: { id: 1, nome: 'Cadeira' },
        quantidade: 10,
        pessoa: { id: 2, nome: 'José', telefone: '5511999999999' },
        atrasado: false,
      });

      expect(tx.emprestimoItem.create).toHaveBeenCalledWith({
        data: {
          itemPatrimonioId: 1,
          pessoaId: 2,
          quantidade: 10,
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
          entidade: 'emprestimos_item',
          entidadeId: 50,
        }),
        tx,
      );
    });

    it('sem quantidade: 1 unidade', async () => {
      await emprestar();
      expect(tx.emprestimoItem.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ quantidade: 1 }) as object,
      });
    });

    it('não confere o saldo: registra o que já aconteceu', async () => {
      await emprestar({ quantidade: 51 });
      expect(tx.emprestimoItem.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ quantidade: 51 }) as object,
      });
    });

    it('trava o item antes de conferir se está ativo', async () => {
      await emprestar();

      expect(tx.$queryRaw.mock.calls[0]?.[1]).toBe(1);
      expect(tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
        tx.itemPatrimonio.findUnique.mock.invocationCallOrder[0],
      );
    });

    it('registro atrasado: grava a data informada, mesmo com prazo vencido', async () => {
      await emprestar({ emprestadoEm: ANTEONTEM, devolucaoPrevista: ONTEM });
      expect(tx.emprestimoItem.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          emprestadoEm: ANTEONTEM,
          devolucaoPrevista: ONTEM,
        }) as object,
      });
    });

    it.each([
      ['início no futuro', { emprestadoEm: AMANHA }],
      ['prazo vencido sem data de início', { devolucaoPrevista: ONTEM }],
    ])('400: %s', (_caso, extra) => recusa(extra, ErroValidacao));

    it('409: item ou pessoa excluídos', async () => {
      tx.pessoa.findUnique.mockResolvedValue({ ...JOSE, ativo: false });
      await recusa({}, ConflictException, /José/);

      tx.itemPatrimonio.findUnique.mockResolvedValue({
        ...CADEIRA,
        ativo: false,
      });
      await recusa({}, ConflictException, /item está excluído/);
    });

    it('404: item ou pessoa inexistentes', async () => {
      tx.pessoa.findUnique.mockResolvedValue(null);
      await recusa({}, NotFoundException, /Pessoa/);

      tx.itemPatrimonio.findUnique.mockResolvedValue(null);
      await recusa({}, NotFoundException, /Item/);
    });
  });

  describe('devolver', () => {
    it('registra data e usuário, e audita', async () => {
      tx.emprestimoItem.findUnique.mockResolvedValue(emprestimo());

      await servico.devolver(ATOR, 50);

      expect(tx.emprestimoItem.update).toHaveBeenCalledWith({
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
      tx.emprestimoItem.findUnique.mockResolvedValue(encontrado);

      await expect(servico.devolver(ATOR, 50)).rejects.toBeInstanceOf(erro);
      expect(tx.emprestimoItem.update).not.toHaveBeenCalled();
    });
  });

  it('extrato: por padrão, só os em aberto, com o atraso calculado', async () => {
    tx.emprestimoItem.findMany.mockResolvedValue([
      emprestimo({ devolucaoPrevista: ONTEM }),
    ]);

    const extrato = await servico.listar({ itemId: 1, pessoaId: 2 });

    expect(extrato).toMatchObject([{ id: 50, atrasado: true }]);
    expect(tx.emprestimoItem.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { devolvidoEm: null, pessoaId: 2, itemPatrimonioId: 1 },
      }),
    );
  });
});
