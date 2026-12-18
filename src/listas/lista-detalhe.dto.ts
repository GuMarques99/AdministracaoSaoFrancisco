// O que as rotas de listas devolvem, e como montar a partir do Prisma.
import {
  ItemEstoqueDto,
  SaldoEstoqueDto,
} from '../dispensa/saldo-estoque.dto.js';
import { resumirUnidade, UnidadeResumoDto } from '../dispensa/unidade.dto.js';
import {
  Prisma,
  type StatusLista,
  type StatusReserva,
} from '../generated/prisma/client.js';
import {
  SELECAO_USUARIO,
  UsuarioResumoDto,
} from '../usuarios/usuario-resumo.dto.js';

export class ReservaListaDto {
  /** @example 1 */
  id: number;
  /** O que está (ou esteve) separado, na unidade base. @example 10 */
  quantidade: number;
  /** ATIVA, CONSUMIDA (virou baixa) ou LIBERADA. @example ATIVA */
  status: StatusReserva;
  registradoPor: UsuarioResumoDto;
  criadoEm: Date;
  finalizadaEm: Date | null;
}

/** Extrato de um item da lista. Quantidades na unidade base do item. */
export class ItemListaDto {
  item: ItemEstoqueDto;
  unidadeBase: UnidadeResumoDto;
  /** @example 20 */
  necessaria: number;
  /** Separado na dispensa (reservas ativas). @example 15 */
  reservado: number;
  /**
   * Necessária menos reservado; nunca negativo. Numa lista encerrada ou
   * cancelada não há reservas ativas: compare necessária e consumido.
   * @example 5
   */
  falta: number;
  /** Baixas do encerramento. @example 0 */
  consumido: number;
  observacao: string | null;
  /** Como o item está na dispensa agora. */
  saldo: SaldoEstoqueDto;
  reservas: ReservaListaDto[];
}

export class ListaDto {
  /** @example 1 */
  id: number;
  /** @example 'Barraquinha de quentão' */
  nome: string;
  descricao: string | null;
  /** @example '2027-06-20' */
  dataEvento: string | null;
  /** @example ABERTA */
  status: StatusLista;
  /** Nada falta: tudo o que a lista precisa está reservado. */
  completa: boolean;
  itens: ItemListaDto[];
  criadoPor: UsuarioResumoDto;
  criadoEm: Date;
  /** Encerramento ou cancelamento. */
  encerradaEm: Date | null;
  encerradaPor: UsuarioResumoDto | null;
}

export const DETALHES_LISTA = {
  criadoPor: SELECAO_USUARIO,
  encerradaPor: SELECAO_USUARIO,
  itens: {
    include: {
      item: { include: { unidadeBase: true } },
      reservas: {
        include: {
          usuario: SELECAO_USUARIO,
          movimentacoes: {
            where: { tipo: 'BAIXA' },
            select: { quantidade: true },
          },
        },
        orderBy: { id: 'asc' },
      },
    },
    orderBy: { item: { nome: 'asc' } },
  },
} satisfies Prisma.ListaInclude;

export type ListaDetalhada = Prisma.ListaGetPayload<{
  include: typeof DETALHES_LISTA;
}>;

type ItemDetalhado = ListaDetalhada['itens'][number];

export function paraListaDto(
  lista: ListaDetalhada,
  saldos: Map<number, SaldoEstoqueDto>,
): ListaDto {
  const itens = lista.itens.map((i) => paraItemListaDto(i, saldos));
  return {
    id: lista.id,
    nome: lista.nome,
    descricao: lista.descricao,
    dataEvento: lista.dataEvento?.toISOString().slice(0, 10) ?? null,
    status: lista.status,
    completa: itens.every((i) => i.falta === 0),
    itens,
    criadoPor: lista.criadoPor,
    criadoEm: lista.criadoEm,
    encerradaEm: lista.encerradaEm,
    encerradaPor: lista.encerradaPor,
  };
}

function paraItemListaDto(
  { item, quantidadeNecessaria, observacao, reservas }: ItemDetalhado,
  saldos: Map<number, SaldoEstoqueDto>,
): ItemListaDto {
  const somar = (valores: Prisma.Decimal[]) =>
    valores.reduce((t, v) => t.plus(v), new Prisma.Decimal(0));
  const reservado = somar(
    reservas.filter((r) => r.status === 'ATIVA').map((r) => r.quantidade),
  );
  const consumido = somar(
    reservas.flatMap((r) => r.movimentacoes.map((m) => m.quantidade)),
  );
  const falta = Prisma.Decimal.max(quantidadeNecessaria.minus(reservado), 0);
  return {
    item: { id: item.id, nome: item.nome },
    unidadeBase: resumirUnidade(item.unidadeBase),
    necessaria: quantidadeNecessaria.toNumber(),
    reservado: reservado.toNumber(),
    falta: falta.toNumber(),
    consumido: consumido.toNumber(),
    observacao,
    saldo: saldos.get(item.id)!,
    reservas: reservas.map((r) => ({
      id: r.id,
      quantidade: r.quantidade.toNumber(),
      status: r.status,
      registradoPor: r.usuario,
      criadoEm: r.criadoEm,
      finalizadaEm: r.finalizadaEm,
    })),
  };
}
