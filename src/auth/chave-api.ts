import { createHash, randomBytes } from 'node:crypto';

const PREFIXO_FIXO = 'sf_';
const TAMANHO_PREFIXO = PREFIXO_FIXO.length + 8; // ex.: sf_AbC12dEf

export interface ChaveApiGerada {
  /** A chave completa: mostrada uma única vez, nunca gravada. */
  chave: string;
  /** Início da chave, gravado para identificá-la (listar, revogar). */
  prefixo: string;
  /** SHA-256 da chave, o que fica no banco. */
  hash: string;
}

/**
 * Gera uma API key aleatória (256 bits).
 * Como a chave tem alta entropia, um SHA-256 simples basta para guardá-la
 * (diferente de senhas, que precisam de bcrypt/argon2).
 */
export function gerarChaveApi(): ChaveApiGerada {
  const chave = PREFIXO_FIXO + randomBytes(32).toString('base64url');
  return {
    chave,
    prefixo: chave.slice(0, TAMANHO_PREFIXO),
    hash: hashChaveApi(chave),
  };
}

export function hashChaveApi(chave: string): string {
  return createHash('sha256').update(chave, 'utf8').digest('hex');
}
