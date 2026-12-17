import { ConflictException, NotFoundException } from '@nestjs/common';
import type { Ator, AuditoriaService } from '../auditoria/auditoria.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { MovimentacaoDetalhada } from './movimentacao-patrimonio.dto.js';
import { MovimentacoesPatrimonioService } from './movimentacoes-patrimonio.service.js';

const ATOR: Ator = { usuarioId: 7, canal: 'API' };
const CADEIRA = { id: 1, nome: 'Cadeira', ativo: true };
const EXTRAVIADO = {
  id: 6,
  codigo: 'EXTRAVIADO',
  nome: 'Extraviado',
  tipo: 'SAIDA' as const,
  ativo: true,
};
const ENCONTRADO = {
  id: 4,
  codigo: 'ENCONTRADO',
  nome: 'Encontrado',
  tipo: 'ENTRADA' as const,
  ativo: true,
};

/** Movimentação como o Prisma devolve, com as relações. */
const movimentacao = (
  extra: Partial<MovimentacaoDetalhada> = {},
): MovimentacaoDetalhada => ({
  id: 10n,
  itemPatrimonioId: 1,
  itemPatrimonio: { id: 1, nome: 'Cadeira' },
  tipo: 'INVENTARIO',
  motivoId: null,
  motivo: null,
  variacao: 50,
  quantidadeContada: 50,
  observacao: null,
  usuarioId: 7,
  usuario: { id: 7, nome: 'Operador' },
  criadoEm: new Date(0),
  ...extra,
});

describe('MovimentacoesPatrimonioService', () => {
  const tx = {
    itemPatrimonio: { findUnique: vi.fn() },
    motivoPatrimonio: { findMany: vi.fn(), findUnique: vi.fn() },
    movimentacaoPatrimonio: {
      aggregate: vi.fn(),
      create: vi.fn(),
      findMany: vi.fn(),
    },
    emprestimoItem: { aggregate: vi.fn() },
    $queryRaw: vi.fn(),
  };
  const auditoria = { registrar: vi.fn() };
  const servico = new MovimentacoesPatrimonioService(
    {
      ...tx,
      $transaction: (fn: (t: typeof tx) => unknown) => fn(tx),
    } as unknown as PrismaService,
    auditoria as unknown as AuditoriaService,
  );

  const total = (variacao: number | null) =>
    tx.movimentacaoPatrimonio.aggregate.mockResolvedValue({
      _sum: { variacao },
    });
  const emprestadas = (quantidade: number | null) =>
    tx.emprestimoItem.aggregate.mockResolvedValue({ _sum: { quantidade } });

  // Cenário padrão: item ativo com 50 unidades, nenhuma emprestada.
  beforeEach(() => {
    vi.resetAllMocks();
    tx.itemPatrimonio.findUnique.mockResolvedValue(CADEIRA);
    tx.motivoPatrimonio.findUnique.mockResolvedValue(EXTRAVIADO);
    tx.movimentacaoPatrimonio.create.mockResolvedValue(movimentacao());
    total(50);
    emprestadas(null);
  });

  const gravou = (dados: object) =>
    expect(tx.movimentacaoPatrimonio.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining(dados) as object,
      }),
    );
  const nadaGravado = () => {
    expect(tx.movimentacaoPatrimonio.create).not.toHaveBeenCalled();
    expect(auditoria.registrar).not.toHaveBeenCalled();
  };

  describe('movimentar', () => {
    it('motivo de saída: variação negativa, com quem registrou', async () => {
      await servico.movimentar(ATOR, 1, {
        motivoId: 6,
        quantidade: 2,
        observacao: 'Sumiu na festa',
      });

      gravou({
        itemPatrimonioId: 1,
        tipo: 'SAIDA',
        motivoId: 6,
        variacao: -2,
        usuarioId: 7,
        observacao: 'Sumiu na festa',
      });
    });

    it('motivo de entrada: variação positiva; observação em branco vira nula', async () => {
      tx.motivoPatrimonio.findUnique.mockResolvedValue(ENCONTRADO);
      await servico.movimentar(ATOR, 1, {
        motivoId: 4,
        quantidade: 3,
        observacao: '',
      });
      gravou({ tipo: 'ENTRADA', variacao: 3, observacao: null });
    });

    it('não recusa uma saída maior que o total', async () => {
      total(1);
      await servico.movimentar(ATOR, 1, { motivoId: 6, quantidade: 5 });
      gravou({ variacao: -5 });
    });

    it('devolve o total atualizado e audita na mesma transação', async () => {
      total(48);
      tx.movimentacaoPatrimonio.create.mockResolvedValue(
        movimentacao({
          id: 11n,
          tipo: 'SAIDA',
          motivoId: 6,
          motivo: EXTRAVIADO,
          variacao: -2,
          quantidadeContada: null,
        }),
      );

      await expect(
        servico.movimentar(ATOR, 1, { motivoId: 6, quantidade: 2 }),
      ).resolves.toMatchObject({
        id: 11,
        item: { id: 1, nome: 'Cadeira' },
        motivo: { codigo: 'EXTRAVIADO' },
        variacao: -2,
        quantidadeTotal: 48,
        registradoPor: { id: 7 },
      });
      expect(auditoria.registrar).toHaveBeenCalledWith(
        ATOR,
        expect.objectContaining({
          acao: 'CRIAR',
          entidade: 'movimentacoes_patrimonio',
          entidadeId: 11n,
        }),
        tx,
      );
    });

    it.each([
      ['inexistente', null, NotFoundException],
      ['fora de uso', { ...EXTRAVIADO, ativo: false }, ConflictException],
    ])('recusa motivo %s', async (_caso, motivo, erro) => {
      tx.motivoPatrimonio.findUnique.mockResolvedValue(motivo);
      await expect(
        servico.movimentar(ATOR, 1, { motivoId: 6, quantidade: 1 }),
      ).rejects.toBeInstanceOf(erro);
      nadaGravado();
    });
  });

  describe('contar', () => {
    it.each([
      ['faltando unidades', 50, null, 48, -2],
      ['sobrando unidades', 50, null, 53, 3],
      ['tudo certo: registra zero', 50, null, 50, 0],
      ['emprestadas não são diferença', 50, 10, 40, 0],
      ['com emprestadas e faltando', 50, 10, 37, -3],
      ['disponível estava negativo', 10, 12, 0, 2],
      ['nada encontrado', 50, null, 0, -50],
    ])(
      '%s (total %i, emprestadas %s, contadas %i): %i',
      async (_caso, soma, fora, quantidadeContada, variacao) => {
        total(soma);
        emprestadas(fora);
        await servico.contar(ATOR, 1, { quantidadeContada });
        gravou({ tipo: 'INVENTARIO', quantidadeContada, variacao });
      },
    );

    it('trava o item antes de somar', async () => {
      await servico.contar(ATOR, 1, { quantidadeContada: 50 });

      expect(tx.$queryRaw.mock.calls[0]?.[1]).toBe(1);
      expect(tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
        tx.movimentacaoPatrimonio.aggregate.mock.invocationCallOrder[0],
      );
    });

    it('soma só os empréstimos em aberto do item', async () => {
      await servico.contar(ATOR, 1, { quantidadeContada: 50 });
      expect(tx.emprestimoItem.aggregate).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { itemPatrimonioId: 1, devolvidoEm: null },
        }),
      );
    });
  });

  it.each([
    ['inexistente', null, NotFoundException],
    ['excluído', { ...CADEIRA, ativo: false }, ConflictException],
  ])('item %s: recusa movimentar e contar', async (_caso, encontrado, erro) => {
    tx.itemPatrimonio.findUnique.mockResolvedValue(encontrado);
    await expect(
      servico.movimentar(ATOR, 1, { motivoId: 6, quantidade: 1 }),
    ).rejects.toBeInstanceOf(erro);
    await expect(
      servico.contar(ATOR, 1, { quantidadeContada: 1 }),
    ).rejects.toBeInstanceOf(erro);
    nadaGravado();
  });

  it('inventário inicial: a contagem é a própria variação', async () => {
    await servico.registrarInventarioInicial(
      tx as unknown as Prisma.TransactionClient,
      ATOR,
      1,
      50,
    );
    gravou({ tipo: 'INVENTARIO', quantidadeContada: 50, variacao: 50 });
  });

  describe('extrato', () => {
    it('acumula o total a partir do inventário inicial', async () => {
      tx.itemPatrimonio.findUnique.mockResolvedValue({
        ...CADEIRA,
        movimentacoes: [
          movimentacao({ id: 1n, variacao: 50 }),
          movimentacao({ id: 2n, tipo: 'ENTRADA', variacao: 3 }),
          movimentacao({ id: 3n, tipo: 'SAIDA', variacao: -2 }),
        ],
      });

      const extrato = await servico.extrato(1);
      expect(extrato.map((l) => [l.id, l.variacao, l.quantidadeTotal])).toEqual(
        [
          [1, 50, 50],
          [2, 3, 53],
          [3, -2, 51],
        ],
      );
    });

    it('404 se o item não existir', async () => {
      tx.itemPatrimonio.findUnique.mockResolvedValue(null);
      await expect(servico.extrato(9)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  it('listar: filtra por item, tipo e motivo, a mais recente primeiro', async () => {
    tx.movimentacaoPatrimonio.findMany.mockResolvedValue([movimentacao()]);

    const lista = await servico.listar({
      itemId: 1,
      tipo: 'SAIDA',
      motivoId: 6,
    });

    expect(lista).toMatchObject([{ id: 10 }]);
    expect(tx.movimentacaoPatrimonio.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { itemPatrimonioId: 1, tipo: 'SAIDA', motivoId: 6 },
        orderBy: { id: 'desc' },
      }),
    );
  });

  it('motivos: só os ativos, sem expor a coluna interna', async () => {
    tx.motivoPatrimonio.findMany.mockResolvedValue([EXTRAVIADO]);

    await expect(servico.listarMotivos()).resolves.toEqual([
      { id: 6, codigo: 'EXTRAVIADO', nome: 'Extraviado', tipo: 'SAIDA' },
    ]);
    expect(tx.motivoPatrimonio.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { ativo: true } }),
    );
  });
});
