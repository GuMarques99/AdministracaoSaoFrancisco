import { applyDecorators } from '@nestjs/common';
import { OmitType, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsISO8601,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Aparar } from '../common/aparar.decorator.js';
import { QUANTIDADE_MAXIMA } from '../dispensa/item-catalogo.dto.js';
import { ResolverItemDto } from '../dispensa/resolucao.dto.js';
import { StatusLista } from '../generated/prisma/client.js';

/** Texto livre opcional, que aceita null para limpar. */
const TextoOpcional = (tamanho = 500) =>
  applyDecorators(Aparar(), IsOptional(), IsString(), MaxLength(tamanho));

/** Só a data, sem hora: o dia do evento. */
const DataOpcional = () =>
  applyDecorators(
    IsOptional(),
    Matches(/^\d{4}-\d{2}-\d{2}$/, {
      message: '$property deve ser uma data (ex.: 2026-12-20)',
    }),
    IsISO8601({ strict: true }, { message: '$property não é uma data válida' }),
  );

/** Uma linha da lista: "5 pacotes de arroz". */
export class ItemNecessarioDto extends ResolverItemDto {
  /** @example 'Para o arroz-doce' */
  @TextoOpcional()
  observacao?: string | null;
}

export class CriarListaDto {
  /** @example 'Barraquinha de quentão' */
  @Aparar()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  nome: string;

  /** @example 'Festa junina da comunidade' */
  @TextoOpcional()
  descricao?: string | null;

  /** Dia do evento. @example '2027-06-20' */
  @DataOpcional()
  dataEvento?: string | null;

  /**
   * O que a lista precisa. Também dá para incluir depois. Tudo ou nada: com
   * um item não reconhecido ou repetido, a lista não é criada.
   */
  @ValidateIf((_objeto, valor) => valor !== undefined)
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => ItemNecessarioDto)
  itens?: ItemNecessarioDto[];
}

/** Só os campos enviados são alterados. null limpa descrição e data. */
export class AtualizarListaDto extends PartialType(
  OmitType(CriarListaDto, ['itens']),
  { skipNullProperties: false },
) {}

/**
 * Só os campos enviados são alterados. Se a quantidade cair abaixo do que já
 * está reservado, o excedente é liberado.
 */
export class AlterarItemListaDto {
  /** Nova quantidade necessária. @example 3 */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  @Max(QUANTIDADE_MAXIMA)
  quantidade?: number;

  /** Unidade da nova quantidade. Omitida: Unidade. @example pacotes */
  @Aparar()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  unidade?: string | null;

  /** @example 'Comprar o integral' */
  @TextoOpcional()
  observacao?: string | null;
}

export class ReservarDto extends ResolverItemDto {
  /**
   * Reserva mesmo sem disponível suficiente: o disponível fica negativo e o
   * item aparece como "precisa de acerto". @example false
   */
  @IsOptional()
  @IsBoolean()
  forcar?: boolean;
}

/** Quanto foi usado de um item, para o encerramento. */
export class ConsumoDto extends OmitType(ResolverItemDto, ['quantidade']) {
  /**
   * Pode ser zero (nada foi usado) ou passar do reservado. @example 3
   */
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @Max(QUANTIDADE_MAXIMA)
  quantidade: number;
}

export class EncerrarListaDto {
  /**
   * Só os itens em que o consumo foi diferente do reservado. Os demais
   * consomem tudo o que está reservado.
   */
  @ValidateIf((_objeto, valor) => valor !== undefined)
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => ConsumoDto)
  consumos?: ConsumoDto[];

  /** Vai para as baixas e liberações. @example 'Sobrou 1 pacote' */
  @TextoOpcional()
  observacao?: string | null;
}

export class CancelarListaDto {
  /** Vai para as liberações. @example 'Evento adiado' */
  @TextoOpcional()
  observacao?: string | null;
}

export class FiltroListasDto {
  /** Padrão: todas. */
  @IsOptional()
  @IsIn(Object.values(StatusLista))
  status?: StatusLista;
}
