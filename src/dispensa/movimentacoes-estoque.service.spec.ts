import { ConflictException, NotFoundException } from '@nestjs/common';
import type { Ator, AuditoriaService } from '../auditoria/auditoria.service.js';
import { ErroValidacao } from '../common/erros/erro-validacao.js';
import { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import {
  montarExtratoEstoque,
  type MovimentacaoEstoqueDetalhada,
} from './movimentacao-estoque.dto.js';
import { MovimentacoesEstoqueService } from './movimentacoes-estoque.service.js';
import type { ResolucaoService } from './resolucao.service.js';

const ATOR: Ator = { usuarioId: 7, canal: 'API' };
const KG = { id: 3, nome: 'Quilograma', sigla: 'kg' };
const PACOTE = { id: 7, nome: 'Pacote', sigla: 'pct' };
const ARROZ = { id: 1, nome: 'Arroz', unidadeBase: KG, estoqueMinimo: null };
const motivo = (id: number, codigo: string, tipo: string, ativo = true) => ({
  id,
  codigo,
  nome: codigo,
  tipo,
  ativo,
});
const COMPRA = motivo(1, 'COMPRA', 'ENTRADA');
const CONSUMO = motivo(3, 'CONSUMO', 'BAIXA');
const VENCIDO = motivo(4, 'VENCIDO', 'BAIXA');
const ANTIGO = motivo(9, 'ANTIGO', 'BAIXA', false);
const MOTIVOS = [COMPRA, CONSUMO, VENCIDO, ANTIGO];

/** Movimentação como o Prisma devolve, com as relações. */
const movimentacao = (extra: object = {}): MovimentacaoEstoqueDetalhada =>
  ({
    id: 10n,
    item: ARROZ,
    tipo: 'BAIXA',
    motivo: null,
    quantidade: new Prisma.Decimal(10),
    quantidadeContada: null,
    quantidadeInformada: new Prisma.Decimal(2),
    unidadeInformada: PACOTE,
    observacao: null,
    validades: [],
    usuario: { id: 7, nome: 'Operador' },
    criadoEm: new Date(0),
    ...extra,
  }) as unknown as MovimentacaoEstoqueDetalhada;

describe('MovimentacoesEstoqueService', () => {
  const tx = {
    $queryRaw: vi.fn(),
    itemCatalogo: { findMany: vi.fn(), findUnique: vi.fn() },
    motivoEstoque: { findUnique: vi.fn() },
    movimentacaoEstoque: { create: vi.fn(), groupBy: vi.fn() },
    reserva: { findMany: vi.fn() },
  };
  const auditoria = { registrar: vi.fn() };
  const resolucao = { resolver: vi.fn() };
  const servico = new MovimentacoesEstoqueService(
    {
      ...tx,
      $transaction: (fn: (t: typeof tx) => unknown) => fn(tx),
    } as unknown as PrismaService,
    auditoria as unknown as AuditoriaService,
    resolucao as unknown as ResolucaoService,
  );

  // Cenário padrão: "2 pacotes de arroz" = 10 kg, com 4 kg em estoque.
  beforeEach(() => {
    vi.resetAllMocks();
    resolucao.resolver.mockResolvedValue({
      item: { id: 1, nome: 'Arroz' },
      quantidade: 10,
      unidadeBase: KG,
      quantidadeInformada: 2,
      unidadeInformada: PACOTE,
    });
    tx.motivoEstoque.findUnique.mockImplementation(
      ({ where }: { where: { id?: number; codigo?: string } }) =>
        Promise.resolve(
          MOTIVOS.find((m) => m.id === where.id || m.codigo === where.codigo) ??
            null,
        ),
    );
    tx.movimentacaoEstoque.create.mockResolvedValue(movimentacao());
    tx.itemCatalogo.findMany.mockResolvedValue([ARROZ]);
    tx.movimentacaoEstoque.groupBy.mockResolvedValue([
      {
        itemId: 1,
        tipo: 'ENTRADA',
        _sum: { quantidade: new Prisma.Decimal(4) },
      },
      {
        itemId: 1,
        tipo: 'BAIXA',
        _sum: { quantidade: new Prisma.Decimal(10) },
      },
    ]);
    tx.reserva.findMany.mockResolvedValue([]);
  });

  const registrar = (
    tipo: 'ENTRADA' | 'BAIXA',
    motivoId?: number | null,
    ator = ATOR,
    validade?: string,
  ) =>
    servico.registrar(ator, {
      tipo,
      motivoId,
      item: 'arroz',
      quantidade: 2,
      unidade: 'pacotes',
      validade,
    });
  const gravou = (dados: object) =>
    expect(tx.movimentacaoEstoque.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining(dados) as object,
      }),
    );
  const nadaGravado = () => {
    expect(tx.movimentacaoEstoque.create).not.toHaveBeenCalled();
    expect(auditoria.registrar).not.toHaveBeenCalled();
  };

  it('grava na unidade base e guarda como foi informado', async () => {
    await registrar('BAIXA', VENCIDO.id);
    gravou({
      itemId: 1,
      tipo: 'BAIXA',
      motivoId: VENCIDO.id,
      quantidade: 10,
      quantidadeInformada: 2,
      unidadeInformadaId: PACOTE.id,
      usuarioId: 7,
      observacao: null,
    });
  });

  it('entrada com validade: grava a data com a quantidade na unidade base', async () => {
    await registrar('ENTRADA', null, ATOR, '2027-01-10');
    gravou({
      validades: {
        create: { validade: new Date('2027-01-10T00:00:00Z'), quantidade: 10 },
      },
    });
  });

  it('baixa com validade: recusa sem gravar', async () => {
    await expect(registrar('BAIXA', null, ATOR, '2027-01-10')).rejects.toThrow(
      ErroValidacao,
    );
    nadaGravado();
  });

  it('baixa acima do saldo: aceita e sinaliza', async () => {
    await expect(registrar('BAIXA')).resolves.toMatchObject({
      variacao: -10,
      saldo: { fisico: -6, precisaAcerto: true },
    });
  });

  it.each([
    ['baixa', 'BAIXA' as const, CONSUMO.id],
    ['entrada', 'ENTRADA' as const, null],
  ])('%s sem motivo: usa o padrão', async (_nome, tipo, motivoId) => {
    await registrar(tipo);
    gravou({ tipo, motivoId });
    await registrar(tipo, null);
    expect(tx.movimentacaoEstoque.create).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['inexistente', 99, NotFoundException],
    ['que não é mais usado', ANTIGO.id, ConflictException],
    ['de outro tipo', COMPRA.id, ErroValidacao],
  ])('motivo %s: recusa', async (_nome, motivoId, erro) => {
    await expect(registrar('BAIXA', motivoId)).rejects.toThrow(erro);
    nadaGravado();
  });

  it('seed não rodou: erro que diz o que fazer', async () => {
    tx.motivoEstoque.findUnique.mockResolvedValue(null);
    await expect(registrar('BAIXA')).rejects.toThrow('npm run db:seed');
    nadaGravado();
  });

  it('trava o item antes de resolver e somar', async () => {
    await registrar('ENTRADA');
    const [trava] = tx.$queryRaw.mock.invocationCallOrder;
    expect(trava).toBeLessThan(resolucao.resolver.mock.invocationCallOrder[0]);
  });

  it('audita na mesma transação; o sistema sem usuário não registra', async () => {
    await registrar('ENTRADA');
    expect(auditoria.registrar).toHaveBeenCalledWith(
      ATOR,
      expect.objectContaining({
        acao: 'CRIAR',
        entidade: 'movimentacoes_estoque',
        entidadeId: 10n,
      }),
      tx,
    );
    await expect(
      registrar('ENTRADA', null, { usuarioId: null, canal: 'SISTEMA' }),
    ).rejects.toThrow('exige um usuário');
  });

  it('extrato de item inexistente: 404', async () => {
    tx.itemCatalogo.findUnique.mockResolvedValue(null);
    await expect(servico.extrato(99)).rejects.toThrow(NotFoundException);
  });
});

describe('montarExtratoEstoque', () => {
  it('acumula o físico; reserva e liberação não o alteram', () => {
    const linha = (tipo: string, quantidade: number) =>
      movimentacao({ tipo, quantidade: new Prisma.Decimal(quantidade) });
    const extrato = montarExtratoEstoque([
      linha('INVENTARIO', 10),
      linha('RESERVA', 4),
      linha('BAIXA', 3),
      linha('LIBERACAO', 4),
      linha('INVENTARIO', -2),
      linha('ENTRADA', 5),
    ]);
    expect(extrato.map((l) => l.variacao)).toEqual([10, 0, -3, 0, -2, 5]);
    expect(extrato.map((l) => l.fisico)).toEqual([10, 10, 7, 7, 5, 10]);
  });
});
