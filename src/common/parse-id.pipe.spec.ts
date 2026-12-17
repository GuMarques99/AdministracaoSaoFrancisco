import { ErroValidacao } from './erros/erro-validacao.js';
import { ParseIdPipe } from './parse-id.pipe.js';

describe('ParseIdPipe', () => {
  const pipe = new ParseIdPipe();

  it('converte o id em número', () => {
    expect(pipe.transform('42')).toBe(42);
    expect(pipe.transform('2147483647')).toBe(2147483647);
  });

  it.each(['abc', '', '0', '-1', '1.5', '1e3', '2147483648'])(
    'rejeita "%s"',
    (valor) => {
      expect(() => pipe.transform(valor)).toThrow(ErroValidacao);
    },
  );
});
