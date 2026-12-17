import { MOTIVOS_PATRIMONIO } from './motivos-patrimonio.js';

describe('MOTIVOS_PATRIMONIO', () => {
  it('códigos únicos e dentro do limite da coluna', () => {
    const codigos = MOTIVOS_PATRIMONIO.map((m) => m.codigo);
    expect(new Set(codigos).size).toBe(codigos.length);
    for (const codigo of codigos) expect(codigo).toMatch(/^[A-Z_]{1,50}$/);
  });

  it('há motivos de entrada e de saída', () => {
    const tipos = new Set(MOTIVOS_PATRIMONIO.map((m) => m.tipo));
    expect(tipos).toEqual(new Set(['ENTRADA', 'SAIDA']));
  });
});
