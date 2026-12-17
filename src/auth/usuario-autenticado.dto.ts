import type { Request } from 'express';
import type { PapelUsuario } from '../generated/prisma/client.js';

/** Usuário identificado pela API key da requisição. */
export class UsuarioAutenticadoDto {
  /** @example 1 */
  id: number;
  /** @example Maria */
  nome: string;
  /** @example ADMIN */
  papel: PapelUsuario;
}

export interface RequisicaoAutenticada extends Request {
  usuario?: UsuarioAutenticadoDto;
}
