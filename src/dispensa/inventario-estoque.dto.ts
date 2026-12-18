import { OmitType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Aparar } from '../common/aparar.decorator.js';
import { DataOpcional } from '../common/data.js';
import { QUANTIDADE_MAXIMA } from './item-catalogo.dto.js';
import { MovimentacaoRegistradaDto } from './movimentacao-estoque.dto.js';
import { ResolverItemDto } from './resolucao.dto.js';
import { SaldoEstoqueDto } from './saldo-estoque.dto.js';

export class ItemContadoDto extends OmitType(ResolverItemDto, ['quantidade']) {
  /** O que foi encontrado, incluindo o que está reservado. Pode ser zero. @example 3 */
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @Max(QUANTIDADE_MAXIMA)
  quantidade: number;

  /**
   * Opcional. Com validades diferentes, o mesmo item aparece em várias linhas,
   * que se somam. As validades contadas passam a ser o quadro do item.
   * @example '2027-01-10'
   */
  @DataOpcional()
  validade?: string | null;
}

export class InventariarEstoqueDto {
  /**
   * Um item, um grupo ou a dispensa inteira. Cada item aparece uma vez por
   * validade.
   */
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => ItemContadoDto)
  itens: ItemContadoDto[];

  /**
   * true = inventário completo: tudo o que não está em `itens` acabou e fica
   * com saldo zero. Padrão (false): os demais itens não mudam.
   * @example false
   */
  @IsOptional()
  @IsBoolean()
  zerarNaoInformados?: boolean;

  /** @example 'Inventário dos perecíveis' */
  @Aparar()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  observacao?: string | null;
}

export class InventarioRegistradoDto {
  /** Uma contagem por item, com a diferença encontrada e o saldo novo. */
  movimentacoes: MovimentacaoRegistradaDto[];
  /**
   * Itens que ainda têm saldo e não foram contados, para conferência. Vazio
   * quando `zerarNaoInformados` é true.
   */
  naoInformados: SaldoEstoqueDto[];
}
