import { existsSync, readFileSync } from 'node:fs';
import type { PapelUsuario } from '../../src/generated/prisma/client.js';

export interface UsuarioSeed {
  nome: string;
  telefone: string;
  papel: PapelUsuario;
}

const PAPEIS: readonly PapelUsuario[] = ['ADMIN', 'OPERADOR'];

/**
 * Lê os usuários de prisma/seed/usuarios.json (fora do Git: o repositório é
 * público). Sem o arquivo, devolve null e o seed pula os usuários.
 */
export function lerUsuarios(caminho: string): UsuarioSeed[] | null {
  if (!existsSync(caminho)) return null;

  const dados: unknown = JSON.parse(readFileSync(caminho, 'utf8'));
  if (!Array.isArray(dados)) {
    throw new Error(`${caminho}: esperado um array de usuários`);
  }
  return dados.map((u, i) => validarUsuario(u, `${caminho}[${i}]`));
}

export function validarUsuario(valor: unknown, onde: string): UsuarioSeed {
  if (typeof valor !== 'object' || valor === null) {
    throw new Error(`${onde}: esperado um objeto`);
  }
  const { nome, telefone, papel } = valor as Record<string, unknown>;

  if (typeof nome !== 'string' || nome.trim() === '') {
    throw new Error(`${onde}: "nome" obrigatório`);
  }
  if (typeof telefone !== 'string' || !/^[0-9]{10,15}$/.test(telefone)) {
    throw new Error(
      `${onde}: "telefone" deve ter só dígitos, com DDI e DDD (ex.: 5511999999999)`,
    );
  }
  if (!PAPEIS.includes(papel as PapelUsuario)) {
    throw new Error(`${onde}: "papel" deve ser ${PAPEIS.join(' ou ')}`);
  }
  return { nome: nome.trim(), telefone, papel: papel as PapelUsuario };
}
