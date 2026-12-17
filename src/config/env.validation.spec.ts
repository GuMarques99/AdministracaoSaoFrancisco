import { validateEnv } from './env.validation.js';

describe('validateEnv', () => {
  const url = 'postgresql://u:p@localhost:5432/db?schema=public';

  it('aceita configuração válida e converte PORT para número', () => {
    expect(validateEnv({ DATABASE_URL: url, PORT: '4000' })).toEqual({
      DATABASE_URL: url,
      PORT: 4000,
    });
  });

  it('usa a porta 3000 por padrão', () => {
    expect(validateEnv({ DATABASE_URL: url }).PORT).toBe(3000);
  });

  it('falha sem DATABASE_URL', () => {
    expect(() => validateEnv({})).toThrow(/DATABASE_URL não definida/);
  });

  it('falha com DATABASE_URL que não é do Postgres', () => {
    expect(() => validateEnv({ DATABASE_URL: 'mysql://x' })).toThrow(
      /postgresql:\/\//,
    );
  });

  it('falha com PORT inválida', () => {
    expect(() => validateEnv({ DATABASE_URL: url, PORT: 'abc' })).toThrow(
      /PORT inválida/,
    );
  });
});
