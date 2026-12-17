import { Prisma, type TipoMovimentacao } from '../generated/prisma/client.js';
import { consultarSaldos, variacaoFisica } from './saldo-estoque.js';

const decimal = (valor: number | string) => new Prisma.Decimal(valor);

describe('variacaoFisica', () => {
  it.each<[TipoMovimentacao, number, number]>([
    ['ENTRADA', 5, 5],
    ['BAIXA', 5, -5],
    ['INVENTARIO', 3, 3],
    ['INVENTARIO', -3, -3],
    ['RESERVA', 5, 0],
    ['LIBERACAO', 5, 0],
  ])('%s de %d: %d', (tipo, quantidade, esperado) => {
    expect(
      variacaoFisica({ tipo, quantidade: decimal(quantidade) }).toNumber(),
    ).toBe(esperado);
  });
});

describe('consultarSaldos', () => {
  const KG = { id: 3, nome: 'Quilograma', sigla: 'kg' };

  /** Saldo de um item com estas somas por tipo e estas reservas ativas. */
  async function saldo(
    somas: Partial<Record<TipoMovimentacao, number | string>>,
    reservas: number[] = [],
    estoqueMinimo: number | null = null,
  ) {
    const cliente = {
      itemCatalogo: {
        findMany: vi.fn().mockResolvedValue([
          {
            id: 1,
            nome: 'Arroz',
            unidadeBase: KG,
            estoqueMinimo:
              estoqueMinimo === null ? null : decimal(estoqueMinimo),
          },
        ]),
      },
      movimentacaoEstoque: {
        groupBy: vi.fn().mockResolvedValue(
          Object.entries(somas).map(([tipo, soma]) => ({
            itemId: 1,
            tipo,
            _sum: { quantidade: decimal(soma) },
          })),
        ),
      },
      reserva: {
        findMany: vi.fn().mockResolvedValue(
          reservas.map((quantidade) => ({
            quantidade: decimal(quantidade),
            itemLista: { itemId: 1 },
          })),
        ),
      },
    };
    const [resultado] = await consultarSaldos(
      cliente as unknown as Prisma.TransactionClient,
      { id: 1 },
    );
    return resultado;
  }

  it('sem movimentações: zero, sem alertas', async () => {
    await expect(saldo({})).resolves.toEqual({
      item: { id: 1, nome: 'Arroz' },
      unidadeBase: KG,
      fisico: 0,
      reservado: 0,
      disponivel: 0,
      estoqueMinimo: null,
      abaixoDoMinimo: false,
      precisaAcerto: false,
    });
  });

  it('entradas - baixas + contagens, menos as reservas ativas', async () => {
    const somas = { ENTRADA: 20, BAIXA: 5, INVENTARIO: -3, RESERVA: 4 };
    await expect(saldo(somas, [3, 1])).resolves.toMatchObject({
      fisico: 12,
      reservado: 4,
      disponivel: 8,
      precisaAcerto: false,
    });
  });

  it('soma decimal exata (0,1 + 0,2 = 0,3)', async () => {
    await expect(
      saldo({ ENTRADA: '0.1', INVENTARIO: '0.2' }),
    ).resolves.toMatchObject({ fisico: 0.3 });
  });

  it('saiu mais do que constava: negativo e sinalizado', async () => {
    await expect(saldo({ ENTRADA: 5, BAIXA: 8 })).resolves.toMatchObject({
      fisico: -3,
      disponivel: -3,
      precisaAcerto: true,
    });
  });

  it('baixa que usou o reservado também é sinalizada', async () => {
    await expect(saldo({ ENTRADA: 5, BAIXA: 2 }, [4])).resolves.toMatchObject({
      fisico: 3,
      disponivel: -1,
      precisaAcerto: true,
    });
  });

  it.each([
    [9, true],
    [10, false],
  ])('mínimo 10 com %d disponíveis: abaixo = %s', async (qtd, abaixo) => {
    const resultado = await saldo({ ENTRADA: qtd + 1 }, [1], 10);
    expect(resultado.abaixoDoMinimo).toBe(abaixo);
  });
});
