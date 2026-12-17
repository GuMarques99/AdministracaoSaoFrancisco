import { validarUsuario } from './usuarios.js';

describe('validarUsuario (seed)', () => {
  const valido = { nome: ' Maria ', telefone: '5511999999999', papel: 'ADMIN' };

  it('aceita usuário válido e apara o nome', () => {
    expect(validarUsuario(valido, 'u')).toEqual({
      nome: 'Maria',
      telefone: '5511999999999',
      papel: 'ADMIN',
    });
  });

  it('rejeita telefone com máscara', () => {
    expect(() =>
      validarUsuario({ ...valido, telefone: '(11) 99999-9999' }, 'u'),
    ).toThrow(/telefone/);
  });

  it('rejeita papel desconhecido', () => {
    expect(() => validarUsuario({ ...valido, papel: 'DONO' }, 'u')).toThrow(
      /papel/,
    );
  });

  it('rejeita nome vazio', () => {
    expect(() => validarUsuario({ ...valido, nome: '  ' }, 'u')).toThrow(
      /nome/,
    );
  });
});
