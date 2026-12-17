import { IsIn, IsOptional } from 'class-validator';
import { SITUACOES, type Situacao } from '../common/situacao.js';
import { PapelUsuario } from '../generated/prisma/client.js';

export class FiltroUsuariosDto {
  @IsOptional()
  @IsIn(Object.values(PapelUsuario))
  papel?: PapelUsuario;

  /** Padrão: ATIVO. */
  @IsOptional()
  @IsIn(SITUACOES)
  situacao?: Situacao;
}

export class UsuarioDto {
  /** @example 1 */
  id: number;
  /** @example Maria */
  nome: string;
  /** @example 5511999999999 */
  telefone: string | null;
  /** @example ADMIN */
  papel: PapelUsuario;
  ativo: boolean;
  /** Se o cadastro já foi vinculado a uma conta do Telegram. */
  telegramVinculado: boolean;
}
