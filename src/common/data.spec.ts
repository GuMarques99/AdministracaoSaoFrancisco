import {
  diasEntre,
  formatarData,
  hoje,
  paraData,
  textoDaData,
} from './data.js';

describe('datas sem hora', () => {
  it('converte o texto para a coluna date e de volta', () => {
    const data = paraData('2026-12-20');
    expect(data.toISOString()).toBe('2026-12-20T00:00:00.000Z');
    expect(textoDaData(data)).toBe('2026-12-20');
    expect(paraData(null)).toBeNull();
    expect(paraData(undefined)).toBeUndefined();
    expect(formatarData('2026-12-20')).toBe('20/12/2026');
  });

  it('hoje é o dia em São Paulo, não em UTC', () => {
    // 01h em UTC ainda é dia 19 às 22h em São Paulo.
    expect(hoje(new Date('2026-12-20T01:00:00Z'))).toBe('2026-12-19');
    expect(hoje(new Date('2026-12-20T03:00:00Z'))).toBe('2026-12-20');
  });

  it.each([
    ['2026-12-20', '2026-12-20', 0],
    ['2026-12-20', '2026-12-23', 3],
    ['2026-12-20', '2026-12-18', -2],
    ['2026-12-30', '2027-01-02', 3],
  ])('de %s até %s: %i dias', (de, ate, dias) => {
    expect(diasEntre(de, ate)).toBe(dias);
  });
});
