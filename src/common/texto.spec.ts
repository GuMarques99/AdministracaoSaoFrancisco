import { normalizarTermo } from './texto.js';

describe('normalizarTermo', () => {
  it.each([
    ['Quilograma', 'quilograma'],
    ['Dúzias', 'duzias'],
    ['  Tomate   ITALIANO ', 'tomate italiano'],
    ['FEIJÃO-CARIOCA', 'feijao-carioca'],
    ['açúcar', 'acucar'],
    ['kg', 'kg'],
  ])('%s -> %s', (entrada, esperado) => {
    expect(normalizarTermo(entrada)).toBe(esperado);
  });
});
