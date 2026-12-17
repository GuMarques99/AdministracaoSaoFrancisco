import { validateEnv } from './env.validation.js';

describe('validateEnv', () => {
  const url = 'postgresql://u:p@localhost:5432/db?schema=public';

  it('aceita configuração válida e converte PORT para número', () => {
    expect(
      validateEnv({ DATABASE_URL: url, PORT: '4000', NODE_ENV: 'production' }),
    ).toEqual({
      DATABASE_URL: url,
      PORT: 4000,
      NODE_ENV: 'production',
    });
  });

  it('usa a porta 3000 e o ambiente development por padrão', () => {
    expect(validateEnv({ DATABASE_URL: url })).toMatchObject({
      PORT: 3000,
      NODE_ENV: 'development',
    });
  });

  it('falha com NODE_ENV desconhecido', () => {
    expect(() => validateEnv({ DATABASE_URL: url, NODE_ENV: 'prod' })).toThrow(
      /NODE_ENV inválido/,
    );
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
