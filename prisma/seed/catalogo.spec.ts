import { normalizarTermo } from '../../src/common/texto.js';
import { problemasNasConversoes } from '../../src/dispensa/conversao.js';
import { CATALOGO } from './catalogo.js';
import { UNIDADES } from './unidades.js';

const unidade = (sigla: string) => {
  const id = UNIDADES.findIndex((u) => u.sigla === sigla);
  if (id < 0) throw new Error(`Unidade "${sigla}" não existe no seed`);
  // Para validar as conversões, só a grandeza e o nome importam.
  return { ...UNIDADES[id], id, fatorPadrao: null };
};

describe('CATALOGO', () => {
  it('cada nome ou apelido leva a um único item', () => {
    const termos = CATALOGO.flatMap(({ nome, apelidos }) => [
      ...new Set([nome, ...apelidos].map(normalizarTermo)),
    ]);
    const repetidos = termos.filter((t, i) => termos.indexOf(t) !== i);
    expect(repetidos).toEqual([]);
    expect(termos).not.toContain('');
  });

  it.each(CATALOGO.map((i) => [i.nome, i] as const))(
    '%s: unidades existentes, conversões e mínimo válidos',
    (_nome, { unidadeBase, conversoes, estoqueMinimo }) => {
      const problemas = problemasNasConversoes({
        unidadeBase: unidade(unidadeBase),
        conversoes: Object.entries(conversoes).map(([sigla, fator]) => ({
          unidade: unidade(sigla),
          fator,
        })),
      });
      expect(problemas).toEqual([]);
      for (const fator of Object.values(conversoes)) {
        expect(Number(fator)).toBeGreaterThan(0);
      }
      if (estoqueMinimo !== undefined) {
        expect(Number(estoqueMinimo)).toBeGreaterThanOrEqual(0);
      }
    },
  );
});

describe('UNIDADES', () => {
  it('cada apelido leva a uma única unidade', () => {
    const termos = UNIDADES.flatMap(({ nome, sigla, apelidos }) => [
      ...new Set([nome, sigla, ...apelidos].map(normalizarTermo)),
    ]);
    expect(termos.filter((t, i) => termos.indexOf(t) !== i)).toEqual([]);
  });
});
