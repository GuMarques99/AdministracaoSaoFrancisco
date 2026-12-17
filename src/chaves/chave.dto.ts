import { PartialType } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { Aparar } from '../common/aparar.decorator.js';

export class CriarChaveDto {
  /** O que a chave abre. Única dentro do molho. @example 'Porta do salão' */
  @Aparar()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  identificacao: string;

  /** @example 'Chave tetra, com fita azul' */
  @Aparar()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  descricao?: string | null;
}

/** Só os campos enviados são alterados. `descricao: null` limpa o campo. */
export class AtualizarChaveDto extends PartialType(CriarChaveDto, {
  skipNullProperties: false,
}) {}

export class ChaveDto {
  /** @example 1 */
  id: number;
  /** @example 1 */
  molhoId: number;
  /** @example 'Porta do salão' */
  identificacao: string;
  descricao: string | null;
  /** false = excluída (o histórico é preservado). */
  ativo: boolean;
  criadoEm: Date;
  atualizadoEm: Date;
}
