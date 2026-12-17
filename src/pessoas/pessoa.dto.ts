import { PartialType } from '@nestjs/swagger';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { Aparar } from '../common/aparar.decorator.js';
import { SITUACOES, type Situacao } from '../common/situacao.js';

export class CriarPessoaDto {
  /** @example 'Maria da Silva' */
  @Aparar()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  nome: string;

  /** Só dígitos, com DDI e DDD. @example 5511999999999 */
  @Aparar()
  @Matches(/^[0-9]{10,15}$/, {
    message: 'telefone deve ter só dígitos, com DDI e DDD (ex.: 5511999999999)',
  })
  telefone: string;

  /** @example 'Coordena a equipe da cozinha' */
  @Aparar()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  observacao?: string | null;
}

/**
 * Todos os campos são opcionais: só os enviados são alterados.
 * skipNullProperties: false faz `nome: null` ser rejeitado (400) em vez de
 * pular a validação. `observacao: null` continua valendo: limpa o campo.
 */
export class AtualizarPessoaDto extends PartialType(CriarPessoaDto, {
  skipNullProperties: false,
}) {}

export class FiltroPessoasDto {
  /** Parte do nome (ignora acentos e maiúsculas) ou do telefone. @example maria */
  @Aparar()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  busca?: string;

  /** Padrão: ATIVO. */
  @IsOptional()
  @IsIn(SITUACOES)
  situacao?: Situacao;
}

export class PessoaDto {
  /** @example 1 */
  id: number;
  /** @example 'Maria da Silva' */
  nome: string;
  /** @example 5511999999999 */
  telefone: string;
  observacao: string | null;
  /** false = excluída (o histórico é preservado). */
  ativo: boolean;
  criadoEm: Date;
  atualizadoEm: Date;
}
