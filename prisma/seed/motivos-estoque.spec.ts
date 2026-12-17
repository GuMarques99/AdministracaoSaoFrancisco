import { MOTIVO_PADRAO_BAIXA } from '../../src/dispensa/motivo-padrao.js';
import { MOTIVOS_ESTOQUE } from './motivos-estoque.js';

describe('MOTIVOS_ESTOQUE', () => {
  it('códigos únicos e dentro do limite da coluna', () => {
    const codigos = MOTIVOS_ESTOQUE.map((m) => m.codigo);
    expect(new Set(codigos).size).toBe(codigos.length);
    for (const codigo of codigos) expect(codigo).toMatch(/^[A-Z_]{1,50}$/);
  });

  it('o motivo padrão da baixa está na lista, como baixa', () => {
    expect(MOTIVOS_ESTOQUE).toContainEqual(
      expect.objectContaining({ codigo: MOTIVO_PADRAO_BAIXA, tipo: 'BAIXA' }),
    );
  });
});
