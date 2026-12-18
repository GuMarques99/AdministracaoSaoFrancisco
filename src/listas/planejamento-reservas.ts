// Regras de liberação e consumo das reservas de um item da lista. Funções
// puras: o serviço só grava o que elas decidem.
import { Prisma } from '../generated/prisma/client.js';

const ZERO = new Prisma.Decimal(0);

export interface ReservaAtiva {
  id: number;
  quantidade: Prisma.Decimal;
}

export interface Liberacao {
  reservaId: number;
  /** Quanto volta ao disponível. */
  liberada: Prisma.Decimal;
  /** O que continua na reserva. Zero = a reserva inteira foi liberada. */
  restante: Prisma.Decimal;
}

export interface Consumo {
  reservaId: number;
  /** Vira baixa. Pode passar do reservado: o item já foi usado. */
  quantidade: Prisma.Decimal;
}

export interface PlanoEncerramento {
  liberacoes: Liberacao[];
  consumos: Consumo[];
  /** Consumido de um item que não tinha reserva. Zero = nada. */
  semReserva: Prisma.Decimal;
}

export function somarReservas(reservas: ReservaAtiva[]): Prisma.Decimal {
  return reservas.reduce((total, r) => total.plus(r.quantidade), ZERO);
}

/**
 * Mantém `manter` reservado e libera o excedente, a começar pelas reservas
 * mais recentes. A última a ser alcançada pode ser liberada só em parte.
 */
export function planejarLiberacao(
  reservas: ReservaAtiva[],
  manter: Prisma.Decimal,
): Liberacao[] {
  let excedente = somarReservas(reservas).minus(manter);
  const liberacoes: Liberacao[] = [];
  const maisRecentesPrimeiro = [...reservas].sort((a, b) => b.id - a.id);
  for (const { id, quantidade } of maisRecentesPrimeiro) {
    if (excedente.lte(0)) break;
    const liberada = Prisma.Decimal.min(excedente, quantidade);
    liberacoes.push({
      reservaId: id,
      liberada,
      restante: quantidade.minus(liberada),
    });
    excedente = excedente.minus(liberada);
  }
  return liberacoes;
}

/**
 * Encerramento de um item: o que não foi consumido é liberado, e o restante
 * das reservas vira baixa. Consumo acima do reservado é aceito e entra na
 * baixa da reserva mais recente.
 */
export function planejarEncerramento(
  reservas: ReservaAtiva[],
  consumido: Prisma.Decimal,
): PlanoEncerramento {
  if (reservas.length === 0) {
    return { liberacoes: [], consumos: [], semReserva: consumido };
  }

  const liberacoes = planejarLiberacao(reservas, consumido);
  const restantes = new Map(liberacoes.map((l) => [l.reservaId, l.restante]));
  const consumos = reservas
    .map(({ id, quantidade }) => ({
      reservaId: id,
      quantidade: restantes.get(id) ?? quantidade,
    }))
    .filter((c) => c.quantidade.gt(0));

  const alemDoReservado = consumido.minus(somarReservas(reservas));
  if (alemDoReservado.gt(0)) {
    const ultimo = consumos[consumos.length - 1];
    ultimo.quantidade = ultimo.quantidade.plus(alemDoReservado);
  }
  return { liberacoes, consumos, semReserva: ZERO };
}
