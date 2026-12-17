import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { DataHora } from './data-hora.decorator.js';

class Dto {
  @DataHora()
  quando: Date;
}

const ler = (quando: unknown) => {
  const dto = plainToInstance(Dto, { quando });
  return { valor: dto.quando, erros: validateSync(dto).length };
};

describe('DataHora', () => {
  it.each([
    ['2026-12-20T18:00:00-03:00', '2026-12-20T21:00:00.000Z'],
    ['2026-12-20T18:00-03:00', '2026-12-20T21:00:00.000Z'],
    ['2026-12-20T21:00:00.500Z', '2026-12-20T21:00:00.500Z'],
  ])('converte %s', (entrada, iso) => {
    const { valor, erros } = ler(entrada);
    expect(erros).toBe(0);
    expect(valor.toISOString()).toBe(iso);
  });

  it.each([
    ['sem hora', '2026-12-20'],
    ['sem fuso', '2026-12-20T18:00:00'],
    ['dia inexistente', '2026-02-30T18:00:00Z'],
    ['hora inexistente', '2026-12-20T25:00:00Z'],
    ['formato brasileiro', '20/12/2026 18:00'],
    ['número', 1_800_000_000_000],
    ['nulo', null],
    ['ausente', undefined],
  ])('recusa %s', (_caso, entrada) => {
    expect(ler(entrada).erros).toBe(1);
  });
});
