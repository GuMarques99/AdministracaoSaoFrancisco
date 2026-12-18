import { NotFoundException } from '@nestjs/common';
import type { Ator } from '../auditoria/auditoria.service.js';
import { ErroValidacao } from '../common/erros/erro-validacao.js';
import { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { ItemContadoDto } from './inventario-estoque.dto.js';
import { InventariosEstoqueService } from './inventarios-estoque.service.js';
import type {
  MovimentacoesEstoqueService,
  NovaMovimentacaoEstoque,
} from './movimentacoes-estoque.service.js';
import type { ResolucaoService } from './resolucao.service.js';

const ATOR: Ator = { usuarioId: 7, canal: 'API' };
const UN = { id: 1, nome: 'Unidade', sigla: 'un' };
const CX = { id: 2, nome: 'Caixa', sigla: 'cx' };
const NOMES = ['Refrigerante', 'Tomate', 'Alface', 'Sal'];
const ITENS = NOMES.map((nome, i) => ({
  id: i + 1,
  nome,
  unidadeBase: UN,
  estoqueMinimo: null,
}));
const [REFRI, TOMATE, ALFACE] = ITENS;

describe('InventariosEstoqueService', () => {
  const tx = {
    $queryRaw: vi.fn(),
    itemCatalogo: { findMany: vi.fn() },
    movimentacaoEstoque: { groupBy: vi.fn() },
    reserva: { findMany: vi.fn() },
  };
  const lancar = vi.fn();
  // Caixa = 12 unidades.
  const resolver = ({ item, quantidade, unidade }: ItemContadoDto) => {
    const achado = ITENS.find((i) => i.nome === item);
    const emCaixas = unidade === 'cx';
    return achado
      ? Promise.resolve({
          item: { id: achado.id, nome: achado.nome },
          quantidade: emCaixas ? quantidade * 12 : quantidade,
          unidadeBase: UN,
          quantidadeInformada: quantidade,
          unidadeInformada: emCaixas ? CX : UN,
        })
      : Promise.reject(
          new NotFoundException(`Item "${item}" não está no catálogo`),
        );
  };
  const servico = new InventariosEstoqueService(
    {
      $transaction: (fn: (t: typeof tx) => unknown) => fn(tx),
    } as unknown as PrismaService,
    { resolver } as unknown as ResolucaoService,
    { lancar } as unknown as MovimentacoesEstoqueService,
  );

  // Constam 10 refrigerantes, 6 tomates e 2 alfaces. O sal está zerado.
  beforeEach(() => {
    vi.resetAllMocks();
    tx.itemCatalogo.findMany.mockResolvedValue(ITENS);
    tx.movimentacaoEstoque.groupBy.mockResolvedValue(
      [10, 6, 2].map((quantidade, i) => ({
        itemId: i + 1,
        tipo: 'ENTRADA',
        _sum: { quantidade: new Prisma.Decimal(quantidade) },
      })),
    );
    tx.reserva.findMany.mockResolvedValue([]);
    lancar.mockImplementation(
      (_tx: unknown, _ator: Ator, { itemId }: NovaMovimentacaoEstoque) =>
        Promise.resolve({ item: { id: itemId } }),
    );
  });

  /** [item, contada, diferença] de cada linha gravada. */
  const lancadas = () =>
    (lancar.mock.calls as [unknown, Ator, NovaMovimentacaoEstoque][]).map(
      ([, , m]) => [
        m.itemId,
        Number(m.quantidadeContada),
        Number(m.quantidade),
      ],
    );
  const gravada = (i = 0) =>
    (lancar.mock.calls as [unknown, Ator, NovaMovimentacaoEstoque][])[i][2];

  it('um item só: lança a diferença e lista o que não foi contado', async () => {
    const resultado = await servico.registrar(ATOR, {
      itens: [{ item: 'Refrigerante', quantidade: 3 }],
    });
    expect(lancadas()).toEqual([[REFRI.id, 3, -7]]);
    expect(resultado.naoInformados.map((s) => s.item.id)).toEqual([
      TOMATE.id,
      ALFACE.id,
    ]);
  });

  it('sem diferença ou a mais: também registra', async () => {
    await servico.registrar(ATOR, {
      itens: [
        { item: 'Refrigerante', quantidade: 10 },
        { item: 'Tomate', quantidade: 6.5 },
      ],
    });
    expect(lancadas()).toEqual([
      [REFRI.id, 10, 0],
      [TOMATE.id, 6.5, 0.5],
    ]);
  });

  it('inventário completo: zera só o que tinha saldo e não foi contado', async () => {
    const resultado = await servico.registrar(ATOR, {
      itens: [{ item: 'Refrigerante', quantidade: 3 }],
      zerarNaoInformados: true,
    });
    expect(lancadas()).toEqual([
      [REFRI.id, 3, -7],
      [TOMATE.id, 0, -6],
      [ALFACE.id, 0, -2],
    ]);
    expect(resultado.naoInformados).toEqual([]);
  });

  it('validades: o item em várias linhas soma, e cada data é guardada', async () => {
    await servico.registrar(ATOR, {
      itens: [
        { item: 'Refrigerante', quantidade: 4, validade: '2027-02-01' },
        { item: 'Tomate', quantidade: 1 },
        { item: 'Refrigerante', quantidade: 2 },
        { item: 'Refrigerante', quantidade: 0, validade: '2027-03-01' },
        { item: 'Refrigerante', quantidade: 3, validade: '2027-01-10' },
      ],
    });
    expect(lancadas()).toEqual([
      [REFRI.id, 9, -1],
      [TOMATE.id, 1, -5],
    ]);
    const refri = gravada(0);
    expect(refri).toMatchObject({
      quantidadeInformada: new Prisma.Decimal(9),
      unidadeInformadaId: UN.id,
    });
    // A data contada com zero não vira linha.
    expect(refri.validades).toEqual({
      create: [
        { validade: new Date('2027-02-01T00:00:00Z'), quantidade: 4 },
        { validade: new Date('2027-01-10T00:00:00Z'), quantidade: 3 },
      ].map((v) => ({ ...v, quantidade: new Prisma.Decimal(v.quantidade) })),
    });
    expect(gravada(1).validades).toBeUndefined();
  });

  it('linhas em unidades diferentes: guarda o total na unidade base', async () => {
    await servico.registrar(ATOR, {
      itens: [
        {
          item: 'Refrigerante',
          quantidade: 2,
          unidade: 'cx',
          validade: '2027-01-10',
        },
        { item: 'Refrigerante', quantidade: 5 },
      ],
    });
    expect(lancadas()).toEqual([[REFRI.id, 29, 19]]);
    expect(gravada()).toMatchObject({
      quantidadeInformada: new Prisma.Decimal(29),
      unidadeInformadaId: UN.id,
    });
  });

  it('a mesma validade duas vezes: recusa', async () => {
    const erro = await servico
      .registrar(ATOR, {
        itens: [
          { item: 'Tomate', quantidade: 1, validade: '2027-01-10' },
          { item: 'Tomate', quantidade: 2, validade: '2027-01-10' },
        ],
      })
      .catch((e: unknown) => e);
    expect((erro as ErroValidacao).detalhes).toEqual([
      {
        campo: 'itens.1',
        problemas: [
          'Tomate aparece mais de uma vez com validade 10/01/2027: informe o total numa linha só',
        ],
      },
    ]);
    expect(lancar).not.toHaveBeenCalled();
  });

  it('problemas: aponta todos de uma vez e não grava nada', async () => {
    const erro = await servico
      .registrar(ATOR, {
        itens: [
          { item: 'Refrigerante', quantidade: 3 },
          { item: 'Jiló', quantidade: 1 },
          { item: 'Refrigerante', quantidade: 2 },
        ],
        zerarNaoInformados: true,
      })
      .catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(ErroValidacao);
    expect((erro as ErroValidacao).detalhes).toEqual([
      { campo: 'itens.1', problemas: ['Item "Jiló" não está no catálogo'] },
      {
        campo: 'itens.2',
        problemas: [
          'Refrigerante aparece mais de uma vez sem validade: informe o total numa linha só',
        ],
      },
    ]);
    expect(lancar).not.toHaveBeenCalled();
  });
});
