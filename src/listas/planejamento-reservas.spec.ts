import { Prisma } from '../generated/prisma/client.js';
import {
  planejarEncerramento,
  planejarLiberacao,
  type ReservaAtiva,
} from './planejamento-reservas.js';

const d = (valor: number) => new Prisma.Decimal(valor);
const reserva = (id: number, quantidade: number): ReservaAtiva => ({
  id,
  quantidade: d(quantidade),
});
/** Decimais viram números, para comparar. */
const simples = (valor: unknown): unknown =>
  JSON.parse(JSON.stringify(valor), (_chave, v: unknown) =>
    typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v,
  );

// Três reservas do mesmo item: 4 + 3 + 5 = 12.
const RESERVAS = [reserva(1, 4), reserva(2, 3), reserva(3, 5)];

describe('planejarLiberacao', () => {
  it('nada a liberar quando o que fica cobre o reservado', () => {
    expect(planejarLiberacao(RESERVAS, d(12))).toEqual([]);
    expect(planejarLiberacao(RESERVAS, d(20))).toEqual([]);
    expect(planejarLiberacao([], d(0))).toEqual([]);
  });

  it('libera das mais recentes para as mais antigas, a última em parte', () => {
    expect(simples(planejarLiberacao(RESERVAS, d(5)))).toEqual([
      { reservaId: 3, liberada: 5, restante: 0 },
      { reservaId: 2, liberada: 2, restante: 1 },
    ]);
  });

  it('com zero, libera tudo', () => {
    expect(simples(planejarLiberacao(RESERVAS, d(0)))).toEqual([
      { reservaId: 3, liberada: 5, restante: 0 },
      { reservaId: 2, liberada: 3, restante: 0 },
      { reservaId: 1, liberada: 4, restante: 0 },
    ]);
  });

  it('trabalha com casas decimais sem perder precisão', () => {
    const reservas = [reserva(1, 0.3), reserva(2, 0.2)];
    expect(simples(planejarLiberacao(reservas, d(0.1)))).toEqual([
      { reservaId: 2, liberada: 0.2, restante: 0 },
      { reservaId: 1, liberada: 0.2, restante: 0.1 },
    ]);
  });
});

describe('planejarEncerramento', () => {
  it('consumo igual ao reservado: tudo vira baixa', () => {
    expect(simples(planejarEncerramento(RESERVAS, d(12)))).toEqual({
      liberacoes: [],
      consumos: [
        { reservaId: 1, quantidade: 4 },
        { reservaId: 2, quantidade: 3 },
        { reservaId: 3, quantidade: 5 },
      ],
      semReserva: 0,
    });
  });

  it('consumo parcial: o que sobrou é liberado', () => {
    expect(simples(planejarEncerramento(RESERVAS, d(6)))).toEqual({
      liberacoes: [
        { reservaId: 3, liberada: 5, restante: 0 },
        { reservaId: 2, liberada: 1, restante: 2 },
      ],
      consumos: [
        { reservaId: 1, quantidade: 4 },
        { reservaId: 2, quantidade: 2 },
      ],
      semReserva: 0,
    });
  });

  it('nada consumido: tudo é liberado', () => {
    const plano = planejarEncerramento(RESERVAS, d(0));
    expect(plano.consumos).toEqual([]);
    expect(plano.liberacoes).toHaveLength(3);
  });

  it('consumo acima do reservado: o excedente entra na baixa mais recente', () => {
    expect(simples(planejarEncerramento(RESERVAS, d(15)))).toEqual({
      liberacoes: [],
      consumos: [
        { reservaId: 1, quantidade: 4 },
        { reservaId: 2, quantidade: 3 },
        { reservaId: 3, quantidade: 8 },
      ],
      semReserva: 0,
    });
  });

  it('item sem reserva: o consumo fica à parte', () => {
    expect(simples(planejarEncerramento([], d(2)))).toEqual({
      liberacoes: [],
      consumos: [],
      semReserva: 2,
    });
    expect(planejarEncerramento([], d(0)).semReserva.isZero()).toBe(true);
  });
});
