import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { type Ator, exigirUsuario } from '../auditoria/auditoria.service.js';
import { ErroValidacao } from '../common/erros/erro-validacao.js';
import { MOTIVO_PADRAO_BAIXA } from '../dispensa/motivo-padrao.js';
import { MovimentacoesEstoqueService } from '../dispensa/movimentacoes-estoque.service.js';
import { ResolucaoService } from '../dispensa/resolucao.service.js';
import { consultarSaldos } from '../dispensa/saldo-estoque.js';
import { travarItensPorId } from '../dispensa/trava-estoque.js';
import type { UnidadeResumoDto } from '../dispensa/unidade.dto.js';
import { Prisma } from '../generated/prisma/client.js';
import { gravarLiberacoes, resolverTodos } from './lista-comum.js';
import type { ListaDto } from './lista-detalhe.dto.js';
import type {
  CancelarListaDto,
  ConsumoDto,
  EncerrarListaDto,
  ReservarDto,
} from './lista.dto.js';
import { ListasService } from './listas.service.js';
import {
  planejarEncerramento,
  planejarLiberacao,
} from './planejamento-reservas.js';

/**
 * Reservas da dispensa para as listas, e o fim de cada lista: no
 * encerramento as reservas viram baixa; no cancelamento, são liberadas.
 */
@Injectable()
export class ReservasListaService {
  constructor(
    private readonly listas: ListasService,
    private readonly resolucao: ResolucaoService,
    private readonly movimentacoes: MovimentacoesEstoqueService,
  ) {}

  /**
   * Separa uma quantidade da dispensa para um item da lista. Recusa o que
   * passar do que falta na lista e, sem `forcar`, do disponível.
   */
  reservar(
    ator: Ator,
    id: number,
    { forcar, ...informado }: ReservarDto,
  ): Promise<ListaDto> {
    return this.listas.alterar(ator, id, async (tx, antes) => {
      const resolvido = await this.resolucao.resolver(informado, tx);
      const { item, unidadeBase } = resolvido;
      const naLista = antes.itens.find((i) => i.item.id === item.id);
      if (!naLista) {
        throw new NotFoundException(
          `${item.nome} não está na lista: inclua-o antes de reservar`,
        );
      }

      const quantidade = new Prisma.Decimal(resolvido.quantidade);
      const falta = new Prisma.Decimal(naLista.falta);
      if (quantidade.gt(falta)) {
        throw new ConflictException(
          falta.isZero()
            ? `Nada falta de ${item.nome} na lista`
            : `Falta só ${medida(falta, unidadeBase)} de ${item.nome} na lista. ` +
                'Para reservar mais, aumente a quantidade necessária',
        );
      }

      await travarItensPorId(tx, [item.id]);
      const [saldo] = await consultarSaldos(tx, { id: item.id });
      const disponivel = new Prisma.Decimal(saldo.disponivel);
      if (quantidade.gt(disponivel) && !forcar) {
        throw new ConflictException(
          `Disponível de ${item.nome}: ${medida(disponivel, unidadeBase)}. ` +
            'Para reservar assim mesmo, envie forcar: true',
        );
      }

      const itemLista = await tx.itemLista.findUniqueOrThrow({
        where: { listaId_itemId: { listaId: id, itemId: item.id } },
      });
      const reserva = await tx.reserva.create({
        data: {
          itemListaId: itemLista.id,
          quantidade,
          usuarioId: exigirUsuario(ator),
        },
      });
      await this.movimentacoes.lancar(tx, ator, {
        itemId: item.id,
        tipo: 'RESERVA',
        quantidade,
        quantidadeInformada: resolvido.quantidadeInformada,
        unidadeInformadaId: resolvido.unidadeInformada.id,
        reservaId: reserva.id,
        observacao: `Lista "${antes.nome}"`,
      });
    });
  }

  /**
   * Encerra a lista. Sem `consumos`, tudo o que está reservado vira baixa.
   * Num item informado, a parte não consumida é liberada, e o consumo acima
   * do reservado também vira baixa. Tudo ou nada.
   */
  encerrar(
    ator: Ator,
    id: number,
    { consumos = [], observacao }: EncerrarListaDto,
  ): Promise<ListaDto> {
    return this.listas.alterar(ator, id, async (tx, antes) => {
      const texto = observacao || `Encerramento da lista "${antes.nome}"`;
      await travarItensPorId(
        tx,
        antes.itens.map((i) => i.item.id),
      );
      const informados = await this.consumosInformados(tx, antes, consumos);
      const motivoId = await motivoConsumo(tx);
      const usuarioId = exigirUsuario(ator);

      for (const { id: itemListaId, itemId, reservas } of await reservasAtivas(
        tx,
        id,
      )) {
        const consumido =
          informados.get(itemId) ??
          reservas.reduce(
            (t, r) => t.plus(r.quantidade),
            new Prisma.Decimal(0),
          );
        const plano = planejarEncerramento(reservas, consumido);
        await gravarLiberacoes(
          tx,
          ator,
          this.movimentacoes,
          itemId,
          plano.liberacoes,
          texto,
        );

        const baixas = [...plano.consumos];
        if (plano.semReserva.gt(0)) {
          // Usado sem ter sido reservado: a reserva só registra o consumo.
          const { id: reservaId } = await tx.reserva.create({
            data: {
              itemListaId,
              quantidade: plano.semReserva,
              usuarioId,
              status: 'CONSUMIDA',
              finalizadaEm: new Date(),
            },
          });
          baixas.push({ reservaId, quantidade: plano.semReserva });
        }
        for (const { reservaId, quantidade } of baixas) {
          await tx.reserva.update({
            where: { id: reservaId },
            data: { status: 'CONSUMIDA', finalizadaEm: new Date() },
          });
          await this.movimentacoes.lancar(tx, ator, {
            itemId,
            tipo: 'BAIXA',
            quantidade,
            motivoId,
            reservaId,
            observacao: texto,
          });
        }
      }
      await finalizar(tx, id, 'ENCERRADA', usuarioId);
    });
  }

  /** Cancela a lista e devolve todas as reservas ao disponível. */
  cancelar(
    ator: Ator,
    id: number,
    { observacao }: CancelarListaDto,
  ): Promise<ListaDto> {
    return this.listas.alterar(ator, id, async (tx, antes) => {
      const texto = observacao || `Cancelamento da lista "${antes.nome}"`;
      for (const { itemId, reservas } of await reservasAtivas(tx, id)) {
        await gravarLiberacoes(
          tx,
          ator,
          this.movimentacoes,
          itemId,
          planejarLiberacao(reservas, new Prisma.Decimal(0)),
          texto,
        );
      }
      await finalizar(tx, id, 'CANCELADA', exigirUsuario(ator));
    });
  }

  /** Consumo por item; só itens da lista. Junta todos os problemas. */
  private async consumosInformados(
    tx: Prisma.TransactionClient,
    lista: ListaDto,
    consumos: ConsumoDto[],
  ): Promise<Map<number, Prisma.Decimal>> {
    const resolvidos = await resolverTodos(
      this.resolucao,
      tx,
      consumos,
      'consumos',
    );
    const fora = resolvidos.flatMap(({ resolvido }, indice) =>
      lista.itens.some((i) => i.item.id === resolvido.item.id)
        ? []
        : [
            {
              campo: `consumos.${indice}`,
              problemas: [`${resolvido.item.nome} não está na lista`],
            },
          ],
    );
    if (fora.length > 0) throw new ErroValidacao(fora);
    return new Map(
      resolvidos.map(({ resolvido }) => [
        resolvido.item.id,
        new Prisma.Decimal(resolvido.quantidade),
      ]),
    );
  }
}

/** Itens da lista com as reservas ativas, a mais antiga primeiro. */
function reservasAtivas(tx: Prisma.TransactionClient, listaId: number) {
  return tx.itemLista.findMany({
    where: { listaId },
    include: {
      reservas: { where: { status: 'ATIVA' }, orderBy: { id: 'asc' } },
    },
    orderBy: { itemId: 'asc' },
  });
}

async function motivoConsumo(tx: Prisma.TransactionClient): Promise<number> {
  const motivo = await tx.motivoEstoque.findUnique({
    where: { codigo: MOTIVO_PADRAO_BAIXA },
  });
  if (!motivo) {
    throw new Error(
      `Motivo ${MOTIVO_PADRAO_BAIXA} não cadastrado: rode npm run db:seed`,
    );
  }
  return motivo.id;
}

async function finalizar(
  tx: Prisma.TransactionClient,
  id: number,
  status: 'ENCERRADA' | 'CANCELADA',
  usuarioId: number,
): Promise<void> {
  await tx.lista.update({
    where: { id },
    data: { status, encerradaEm: new Date(), encerradaPorId: usuarioId },
  });
}

/** 2,5 kg */
function medida(valor: Prisma.Decimal, unidade: UnidadeResumoDto): string {
  return `${valor.toNumber().toLocaleString('pt-BR')} ${unidade.sigla}`;
}
