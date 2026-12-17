// Saldo da dispensa: sempre calculado a partir do histórico, nunca gravado.
import {
  type ItemCatalogo,
  Prisma,
  type TipoMovimentacao,
  type Unidade,
} from '../generated/prisma/client.js';
import type { SaldoEstoqueDto } from './saldo-estoque.dto.js';
import { resumirUnidade } from './unidade.dto.js';

/** Quanto a movimentação muda o estoque físico. */
export function variacaoFisica({
  tipo,
  quantidade,
}: {
  tipo: TipoMovimentacao;
  quantidade: Prisma.Decimal;
}): Prisma.Decimal {
  switch (tipo) {
    case 'ENTRADA':
    case 'INVENTARIO': // já é a diferença, com sinal
      return quantidade;
    case 'BAIXA':
      return quantidade.negated();
    case 'RESERVA':
    case 'LIBERACAO': // só registro: o item continua na prateleira
      return new Prisma.Decimal(0);
  }
}

type Cliente = Pick<
  Prisma.TransactionClient,
  'itemCatalogo' | 'movimentacaoEstoque' | 'reserva'
>;

/** Saldo dos itens do filtro, em ordem alfabética. */
export async function consultarSaldos(
  cliente: Cliente,
  where: Prisma.ItemCatalogoWhereInput,
): Promise<SaldoEstoqueDto[]> {
  const itens = await cliente.itemCatalogo.findMany({
    where,
    include: { unidadeBase: true },
    orderBy: { nome: 'asc' },
  });
  const doFiltro = { in: itens.map((i) => i.id) };
  const grupos = await cliente.movimentacaoEstoque.groupBy({
    by: ['itemId', 'tipo'],
    where: { itemId: doFiltro },
    _sum: { quantidade: true },
  });
  const reservas = await cliente.reserva.findMany({
    where: { status: 'ATIVA', itemLista: { itemId: doFiltro } },
    select: { quantidade: true, itemLista: { select: { itemId: true } } },
  });

  const fisicos = somarPorItem(
    grupos.map(({ itemId, tipo, _sum }) => ({
      itemId,
      valor: variacaoFisica({
        tipo,
        quantidade: _sum.quantidade ?? new Prisma.Decimal(0),
      }),
    })),
  );
  const reservados = somarPorItem(
    reservas.map((r) => ({ itemId: r.itemLista.itemId, valor: r.quantidade })),
  );
  return itens.map((item) =>
    montarSaldo(item, fisicos.get(item.id), reservados.get(item.id)),
  );
}

function somarPorItem(
  parcelas: { itemId: number; valor: Prisma.Decimal }[],
): Map<number, Prisma.Decimal> {
  const totais = new Map<number, Prisma.Decimal>();
  for (const { itemId, valor } of parcelas) {
    totais.set(itemId, valor.plus(totais.get(itemId) ?? 0));
  }
  return totais;
}

function montarSaldo(
  item: ItemCatalogo & { unidadeBase: Unidade },
  fisico = new Prisma.Decimal(0),
  reservado = new Prisma.Decimal(0),
): SaldoEstoqueDto {
  const { id, nome, unidadeBase, estoqueMinimo } = item;
  const disponivel = fisico.minus(reservado);
  return {
    item: { id, nome },
    unidadeBase: resumirUnidade(unidadeBase),
    fisico: fisico.toNumber(),
    reservado: reservado.toNumber(),
    disponivel: disponivel.toNumber(),
    estoqueMinimo: estoqueMinimo?.toNumber() ?? null,
    abaixoDoMinimo: estoqueMinimo !== null && disponivel.lt(estoqueMinimo),
    precisaAcerto: disponivel.lt(0),
  };
}
