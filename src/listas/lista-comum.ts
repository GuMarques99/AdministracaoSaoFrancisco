// Apoio comum aos serviços de listas: consulta, trava e liberação.
import {
  ConflictException,
  HttpException,
  NotFoundException,
} from '@nestjs/common';
import type { Ator } from '../auditoria/auditoria.service.js';
import type { DetalheErroDto } from '../common/erros/erro-resposta.dto.js';
import { ErroValidacao } from '../common/erros/erro-validacao.js';
import type { MovimentacoesEstoqueService } from '../dispensa/movimentacoes-estoque.service.js';
import type {
  QuantidadeResolvidaDto,
  ResolverItemDto,
} from '../dispensa/resolucao.dto.js';
import type { ResolucaoService } from '../dispensa/resolucao.service.js';
import { consultarSaldos } from '../dispensa/saldo-estoque.js';
import type { Prisma } from '../generated/prisma/client.js';
import {
  DETALHES_LISTA,
  type ListaDto,
  paraListaDto,
} from './lista-detalhe.dto.js';
import type { Liberacao } from './planejamento-reservas.js';

export const ENTIDADE_LISTA = 'listas';

type Cliente = Pick<
  Prisma.TransactionClient,
  'lista' | 'itemCatalogo' | 'movimentacaoEstoque' | 'reserva'
>;

/** Listas do filtro, com o extrato de cada item. */
export async function detalharListas(
  cliente: Cliente,
  where: Prisma.ListaWhereInput,
): Promise<ListaDto[]> {
  const listas = await cliente.lista.findMany({
    where,
    include: DETALHES_LISTA,
    orderBy: { id: 'desc' },
  });
  const ids = [...new Set(listas.flatMap((l) => l.itens.map((i) => i.itemId)))];
  const saldos = new Map(
    (await consultarSaldos(cliente, { id: { in: ids } })).map((s) => [
      s.item.id,
      s,
    ]),
  );
  return listas.map((l) => paraListaDto(l, saldos));
}

export async function detalharLista(
  cliente: Cliente,
  id: number,
): Promise<ListaDto> {
  const [lista] = await detalharListas(cliente, { id });
  if (!lista) throw new NotFoundException('Lista não encontrada');
  return lista;
}

/**
 * Trava a lista até o fim da transação, para que reservas, alterações e o
 * encerramento aconteçam um de cada vez. Quem também trava itens o faz
 * depois da lista, sempre nessa ordem.
 */
export async function travarLista(
  tx: Prisma.TransactionClient,
  id: number,
): Promise<void> {
  await tx.$queryRaw`SELECT id FROM listas WHERE id = ${id} FOR UPDATE`;
}

/** Recusa alterações numa lista encerrada ou cancelada. */
export function exigirAberta({ nome, status }: ListaDto): void {
  if (status === 'ENCERRADA') {
    throw new ConflictException(`A lista "${nome}" já foi encerrada`);
  }
  if (status === 'CANCELADA') {
    throw new ConflictException(`A lista "${nome}" foi cancelada`);
  }
}

/** "2026-12-20" → a data no banco (coluna date). undefined = não informada. */
export function paraData(texto: string | null | undefined) {
  if (texto === undefined) return undefined;
  return texto === null ? null : new Date(`${texto}T00:00:00Z`);
}

/**
 * Resolve várias linhas de uma vez e junta todos os problemas, para o
 * operador corrigir tudo de uma vez. Cada item só pode aparecer uma vez.
 */
export async function resolverTodos<T extends ResolverItemDto>(
  resolucao: ResolucaoService,
  tx: Prisma.TransactionClient,
  linhas: T[],
  campo: string,
): Promise<{ linha: T; resolvido: QuantidadeResolvidaDto }[]> {
  const resolvidos: { linha: T; resolvido: QuantidadeResolvidaDto }[] = [];
  const problemas: DetalheErroDto[] = [];
  for (const [indice, linha] of linhas.entries()) {
    const problema = (texto: string) =>
      problemas.push({ campo: `${campo}.${indice}`, problemas: [texto] });
    try {
      const resolvido = await resolucao.resolver(linha, tx);
      const { id, nome } = resolvido.item;
      if (resolvidos.some((r) => r.resolvido.item.id === id)) {
        problema(
          `${nome} aparece mais de uma vez: informe o total numa linha só`,
        );
        continue;
      }
      resolvidos.push({ linha, resolvido });
    } catch (erro) {
      if (!(erro instanceof HttpException)) throw erro;
      problema(erro.message);
    }
  }
  if (problemas.length > 0) throw new ErroValidacao(problemas);
  return resolvidos;
}

/**
 * Grava as liberações planejadas: a reserva inteira vira LIBERADA; a parcial
 * continua ativa, com o que sobrou. Cada uma gera uma movimentação LIBERACAO.
 */
export async function gravarLiberacoes(
  tx: Prisma.TransactionClient,
  ator: Ator,
  movimentacoes: MovimentacoesEstoqueService,
  itemId: number,
  liberacoes: Liberacao[],
  observacao?: string | null,
): Promise<void> {
  for (const { reservaId, liberada, restante } of liberacoes) {
    await tx.reserva.update({
      where: { id: reservaId },
      data: restante.isZero()
        ? { status: 'LIBERADA', finalizadaEm: new Date() }
        : { quantidade: restante },
    });
    await movimentacoes.lancar(tx, ator, {
      itemId,
      tipo: 'LIBERACAO',
      quantidade: liberada,
      reservaId,
      observacao,
    });
  }
}
