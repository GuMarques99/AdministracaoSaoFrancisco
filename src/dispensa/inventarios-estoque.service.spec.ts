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
  const resolver = ({ item, quantidade }: ItemContadoDto) => {
    const achado = ITENS.find((i) => i.nome === item);
    return achado
      ? Promise.resolve({
          item: { id: achado.id, nome: achado.nome },
          quantidade,
          unidadeBase: UN,
          quantidadeInformada: quantidade,
          unidadeInformada: UN,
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
      ([, , m]) => [m.itemId, m.quantidadeContada, Number(m.quantidade)],
    );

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
          'Refrigerante aparece mais de uma vez: informe o total numa linha só',
        ],
      },
    ]);
    expect(lancar).not.toHaveBeenCalled();
  });
});
