import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { Aparar } from '../common/aparar.decorator.js';
import { IdValido } from '../common/id.decorator.js';
import { MovimentacaoRegistradaDto } from './movimentacao-estoque.dto.js';
import { SaldoEstoqueDto } from './saldo-estoque.dto.js';

export const TIPOS_IMPORTACAO = ['CONTAGEM', 'ENTRADA'] as const;
export type TipoImportacao = (typeof TIPOS_IMPORTACAO)[number];

/** No multipart tudo chega como texto: "true" e "false" viram booleano. */
const paraBooleano = ({ value }: { value: unknown }) =>
  value === 'true' ? true : value === 'false' ? false : value;

/** Os campos que acompanham o arquivo (multipart/form-data). */
export class ImportarEstoqueDto {
  /**
   * CONTAGEM: o arquivo diz o que foi encontrado, e o sistema lança a
   * diferença (como POST /inventarios-estoque). ENTRADA: cada linha soma ao
   * saldo, como uma compra ou uma doação. @example CONTAGEM
   */
  @IsIn(TIPOS_IMPORTACAO)
  tipo: TipoImportacao;

  /**
   * Só na CONTAGEM. true = inventário completo: o que não está no arquivo
   * fica com saldo zero. @example false
   */
  @IsOptional()
  @Transform(paraBooleano)
  @IsBoolean()
  zerarNaoInformados?: boolean;

  /** Só na ENTRADA, opcional; vale para o arquivo inteiro (ver /motivos-estoque). */
  @IsOptional()
  @Type(() => Number)
  @IdValido()
  motivoId?: number;

  /** Vale para todas as linhas. @example 'Doação da paróquia' */
  @Aparar()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  observacao?: string;
}

export class ImportacaoRegistradaDto {
  /** @example CONTAGEM */
  tipo: TipoImportacao;
  /** Uma por item na CONTAGEM; uma por linha na ENTRADA. */
  movimentacoes: MovimentacaoRegistradaDto[];
  /**
   * Só na CONTAGEM sem `zerarNaoInformados`: itens que ainda têm saldo e não
   * estavam no arquivo, para conferência.
   */
  naoInformados: SaldoEstoqueDto[];
  /** Linhas com item, mas sem quantidade: ignoradas. @example 12 */
  linhasSemQuantidade: number;
}
