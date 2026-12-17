import { gerarChaveApi, hashChaveApi } from './chave-api.js';

describe('chave-api', () => {
  it('gera chave com prefixo sf_ e hash SHA-256 em hexadecimal', () => {
    const { chave, prefixo, hash } = gerarChaveApi();

    expect(chave).toMatch(/^sf_[A-Za-z0-9_-]{43}$/);
    expect(prefixo).toBe(chave.slice(0, 11));
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).toBe(hashChaveApi(chave));
  });

  it('gera chaves diferentes a cada chamada', () => {
    expect(gerarChaveApi().chave).not.toBe(gerarChaveApi().chave);
  });

  it('o hash é determinístico', () => {
    expect(hashChaveApi('sf_teste')).toBe(hashChaveApi('sf_teste'));
    expect(hashChaveApi('sf_teste')).not.toBe(hashChaveApi('sf_teste2'));
  });
});
