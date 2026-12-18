import { Prisma } from '../generated/prisma/client.js';
import {
  calcularValidades,
  type MovimentacaoComValidades,
} from './validades.js';

const d = (n: number) => new Prisma.Decimal(n);

const entrada = (quantidade: number, validade?: string) => ({
  tipo: 'ENTRADA' as const,
  quantidade: d(quantidade),
  quantidadeContada: null,
  validades: validade ? [{ validade, quantidade: d(quantidade) }] : [],
});
const baixa = (quantidade: number) => ({
  tipo: 'BAIXA' as const,
  quantidade: d(quantidade),
  quantidadeContada: null,
  validades: [],
});
/** Contagem: o total e as linhas com data. A diferença não é usada. */
const contagem = (contada: number, validades: [string, number][] = []) => ({
  tipo: 'INVENTARIO' as const,
  quantidade: d(0),
  quantidadeContada: d(contada),
  validades: validades.map(([validade, q]) => ({ validade, quantidade: d(q) })),
});

/** [validade, quantidade] de cada linha do resultado. */
const calcular = (movimentacoes: MovimentacaoComValidades[]) =>
  calcularValidades(movimentacoes).map((v) => [
    v.validade,
    v.quantidade.toNumber(),
  ]);

describe('calcularValidades', () => {
  it('o exemplo da issue: o que não tem data sai antes', () => {
    expect(calcular([entrada(10), entrada(5, '2027-01-10'), baixa(7)])).toEqual(
      [
        ['2027-01-10', 5],
        [null, 3],
      ],
    );
  });

  it('depois do que não tem data, sai a validade mais próxima', () => {
    expect(
      calcular([
        entrada(4, '2027-03-01'),
        entrada(4, '2027-01-10'),
        entrada(2),
        baixa(5),
      ]),
    ).toEqual([
      ['2027-01-10', 1],
      ['2027-03-01', 4],
    ]);
  });

  it('a mesma validade em duas entradas se soma', () => {
    expect(
      calcular([entrada(2, '2027-01-10'), entrada(3, '2027-01-10')]),
    ).toEqual([['2027-01-10', 5]]);
  });

  it('o que já saiu não volta: a entrada posterior fica inteira', () => {
    expect(
      calcular([entrada(5, '2027-02-01'), baixa(5), entrada(5, '2027-01-05')]),
    ).toEqual([['2027-01-05', 5]]);
  });

  it('reserva e liberação não mudam nada', () => {
    const registro = (tipo: 'RESERVA' | 'LIBERACAO') => ({
      ...baixa(3),
      tipo,
    });
    expect(
      calcular([
        entrada(5, '2027-01-10'),
        registro('RESERVA'),
        registro('LIBERACAO'),
      ]),
    ).toEqual([['2027-01-10', 5]]);
  });

  it('baixa acima do saldo: a falta sai do que entra depois', () => {
    expect(
      calcular([entrada(2, '2027-01-10'), baixa(5), entrada(4, '2027-02-01')]),
    ).toEqual([['2027-02-01', 1]]);
  });

  it('saldo negativo: nada a mostrar', () => {
    expect(calcular([entrada(2, '2027-01-10'), baixa(5)])).toEqual([]);
  });

  describe('contagem', () => {
    it('com validades: redefine o quadro, e o resto fica sem data', () => {
      expect(
        calcular([
          entrada(10, '2027-01-10'),
          contagem(6, [
            ['2027-02-01', 3],
            ['2026-12-30', 2],
          ]),
        ]),
      ).toEqual([
        ['2026-12-30', 2],
        ['2027-02-01', 3],
        [null, 1],
      ]);
    });

    it('com validades: apaga a falta anterior', () => {
      expect(calcular([baixa(5), contagem(3, [['2027-01-10', 3]])])).toEqual([
        ['2027-01-10', 3],
      ]);
    });

    it('sem validades e a menos: a diferença sai como numa baixa', () => {
      expect(
        calcular([entrada(2), entrada(5, '2027-01-10'), contagem(4)]),
      ).toEqual([['2027-01-10', 4]]);
    });

    it('sem validades e a mais: a sobra fica sem data', () => {
      expect(calcular([entrada(5, '2027-01-10'), contagem(7)])).toEqual([
        ['2027-01-10', 5],
        [null, 2],
      ]);
    });

    it('sem validades, depois de uma falta: vale o contado', () => {
      expect(
        calcular([entrada(2, '2027-01-10'), baixa(5), contagem(3)]),
      ).toEqual([[null, 3]]);
    });

    it('zerada: não sobra nada', () => {
      expect(calcular([entrada(5, '2027-01-10'), contagem(0)])).toEqual([]);
    });
  });
});
