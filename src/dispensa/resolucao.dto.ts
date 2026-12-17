import {
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Aparar } from '../common/aparar.decorator.js';
import { QUANTIDADE_MAXIMA } from './item-catalogo.dto.js';
import { UnidadeResumoDto } from './unidade.dto.js';

/** Como o usuário informou: "2 pacotes de arroz". */
export class ResolverItemDto {
  /** Nome ou apelido do item. @example 'arroz branco' */
  @Aparar()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  item: string;

  /** @example 2 */
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  @Max(QUANTIDADE_MAXIMA)
  quantidade: number;

  /** Nome, sigla ou apelido da unidade. Omitida: Unidade. @example pacotes */
  @Aparar()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  unidade?: string | null;
}

export class ItemResolvidoDto {
  /** @example 1 */
  id: number;
  /** @example Arroz */
  nome: string;
}

export class QuantidadeResolvidaDto {
  item: ItemResolvidoDto;
  /** Na unidade base do item, com até 3 casas. @example 10 */
  quantidade: number;
  unidadeBase: UnidadeResumoDto;
  /** @example 2 */
  quantidadeInformada: number;
  unidadeInformada: UnidadeResumoDto;
}
