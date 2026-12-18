import { applyDecorators } from '@nestjs/common';
import { PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { Aparar } from '../common/aparar.decorator.js';
import { IdValido } from '../common/id.decorator.js';
import { SITUACOES, type Situacao } from '../common/situacao.js';
import { normalizarTermo } from '../common/texto.js';
import type { Prisma } from '../generated/prisma/client.js';
import { ALERTA_VENCIMENTO_MAXIMO } from '../parametros/parametros.dto.js';
import { resumirUnidade, UnidadeResumoDto } from './unidade.dto.js';

/** Tetos contra erro de digitação; bem abaixo do limite das colunas. */
export const QUANTIDADE_MAXIMA = 1_000_000;
const FATOR_MAXIMO = 100_000;

/** Lista que pode ser omitida, mas não nula. */
const ListaOpcional = () =>
  applyDecorators(
    ValidateIf((_objeto, valor) => valor !== undefined),
    IsArray(),
    ArrayMaxSize(50),
  );

export class ConversaoItemDto {
  /** Unidade que está sendo convertida. @example 7 */
  @IdValido()
  unidadeId: number;

  /**
   * Quantas unidades base cabem em 1 desta unidade. Ex.: arroz em kg, com
   * pacote de 5 kg. @example 5
   */
  @IsNumber({ maxDecimalPlaces: 6 })
  @Min(0.000001)
  @Max(FATOR_MAXIMO)
  fator: number;
}

export class CriarItemCatalogoDto {
  /** Nome canônico. @example Arroz */
  @Aparar()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  nome: string;

  /** Unidade em que o estoque é controlado (ver GET /unidades). @example 3 */
  @IdValido()
  unidadeBaseId: number;

  /** Quantidade mínima desejada, na unidade base. @example 10 */
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @Max(QUANTIDADE_MAXIMA)
  estoqueMinimo?: number | null;

  /**
   * Com quantos dias de antecedência avisar do vencimento. Vazio = o prazo
   * global (GET /parametros). Ex.: hortifrúti, 2 dias. @example 2
   */
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(ALERTA_VENCIMENTO_MAXIMO)
  alertaVencimentoDias?: number | null;

  /**
   * Outras formas de chamar o item (sinônimos, plural). O nome entra
   * automaticamente. Acentos e maiúsculas são ignorados.
   * @example ['arroz branco', 'arroz agulhinha']
   */
  @ListaOpcional()
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(100, { each: true })
  apelidos?: string[];

  /**
   * Embalagens e medidas próprias do item. Unidades da mesma grandeza
   * (g e kg, un e dúzia) convertem sozinhas e não entram aqui.
   */
  @ListaOpcional()
  @ValidateNested({ each: true })
  @Type(() => ConversaoItemDto)
  conversoes?: ConversaoItemDto[];
}

/**
 * Só os campos enviados são alterados. `apelidos` e `conversoes`, se enviados,
 * substituem a lista inteira. `estoqueMinimo` e `alertaVencimentoDias` nulos
 * limpam o campo.
 */
export class AtualizarItemCatalogoDto extends PartialType(
  CriarItemCatalogoDto,
  { skipNullProperties: false },
) {}

export class FiltroItensCatalogoDto {
  /** Parte do nome ou de um apelido (ignora acentos e maiúsculas). @example arroz */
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

export class ConversaoDto {
  unidade: UnidadeResumoDto;
  /** Quantas unidades base cabem em 1 desta unidade. @example 5 */
  fator: number;
}

export class ItemCatalogoDto {
  /** @example 1 */
  id: number;
  /** @example Arroz */
  nome: string;
  unidadeBase: UnidadeResumoDto;
  /** Na unidade base. @example 10 */
  estoqueMinimo: number | null;
  /** Dias de antecedência do alerta de vencimento. null = o prazo global. @example 2 */
  alertaVencimentoDias: number | null;
  /** Além do próprio nome, normalizados. @example ['arroz agulhinha', 'arroz branco'] */
  apelidos: string[];
  conversoes: ConversaoDto[];
  /** false = excluído (o histórico é preservado). */
  ativo: boolean;
  criadoEm: Date;
  atualizadoEm: Date;
}

export const DETALHES_ITEM_CATALOGO = {
  unidadeBase: true,
  apelidos: { orderBy: { apelido: 'asc' } },
  conversoes: { include: { unidade: true }, orderBy: { unidadeId: 'asc' } },
} satisfies Prisma.ItemCatalogoInclude;

export type ItemCatalogoDetalhado = Prisma.ItemCatalogoGetPayload<{
  include: typeof DETALHES_ITEM_CATALOGO;
}>;

export function paraItemCatalogoDto(
  item: ItemCatalogoDetalhado,
): ItemCatalogoDto {
  const doNome = normalizarTermo(item.nome);
  return {
    id: item.id,
    nome: item.nome,
    unidadeBase: resumirUnidade(item.unidadeBase),
    estoqueMinimo: item.estoqueMinimo?.toNumber() ?? null,
    alertaVencimentoDias: item.alertaVencimentoDias,
    apelidos: item.apelidos.map((a) => a.apelido).filter((a) => a !== doNome),
    conversoes: item.conversoes.map((c) => ({
      unidade: resumirUnidade(c.unidade),
      fator: c.fator.toNumber(),
    })),
    ativo: item.ativo,
    criadoEm: item.criadoEm,
    atualizadoEm: item.atualizadoEm,
  };
}
