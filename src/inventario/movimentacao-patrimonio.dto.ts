import { Type } from 'class-transformer';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { Aparar } from '../common/aparar.decorator.js';
import { IdValido } from '../common/id.decorator.js';
import {
  type MotivoPatrimonio,
  type Prisma,
  TipoMovimentacaoPatrimonio,
} from '../generated/prisma/client.js';
import {
  SELECAO_USUARIO,
  UsuarioResumoDto,
} from '../usuarios/usuario-resumo.dto.js';
import { ItemResumoDto } from './item-resumo.dto.js';
import { Quantidade } from './quantidade.decorator.js';

export class MovimentarItemDto {
  /** O motivo define se é entrada ou saída (ver /motivos-patrimonio). @example 1 */
  @IdValido()
  motivoId: number;

  /** Quantas unidades entraram ou saíram, sempre positiva. @example 3 */
  @Quantidade({ minimo: 1 })
  quantidade: number;

  /** @example 'Não sabemos onde foi parar' */
  @Aparar()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  observacao?: string | null;
}

export class ContarItemDto {
  /**
   * Unidades encontradas na contagem, sem somar as emprestadas: o sistema já
   * sabe quantas estão fora. @example 48
   */
  @Quantidade({ minimo: 0 })
  quantidadeContada: number;

  /** @example 'Inventário do segundo semestre' */
  @Aparar()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  observacao?: string | null;
}

export class FiltroMovimentacoesDto {
  @IsOptional()
  @Type(() => Number)
  @IdValido()
  itemId?: number;

  /** @example SAIDA */
  @IsOptional()
  @IsIn(Object.values(TipoMovimentacaoPatrimonio))
  tipo?: TipoMovimentacaoPatrimonio;

  @IsOptional()
  @Type(() => Number)
  @IdValido()
  motivoId?: number;
}

export class MotivoPatrimonioDto {
  /** @example 6 */
  id: number;
  /** Identificador estável. @example EXTRAVIADO */
  codigo: string;
  /** @example 'Extraviado' */
  nome: string;
  /** ENTRADA ou SAIDA. @example SAIDA */
  tipo: TipoMovimentacaoPatrimonio;
}

export class MovimentacaoPatrimonioDto {
  /** @example 1 */
  id: number;
  item: ItemResumoDto;
  /** INVENTARIO = contagem (a primeira é o inventário inicial). @example SAIDA */
  tipo: TipoMovimentacaoPatrimonio;
  /** null nas contagens. */
  motivo: MotivoPatrimonioDto | null;
  /** Quanto o total mudou: positiva, negativa ou, numa contagem sem diferença, zero. @example -2 */
  variacao: number;
  /** Unidades encontradas (só nas contagens), sem as emprestadas. */
  quantidadeContada: number | null;
  observacao: string | null;
  registradoPor: UsuarioResumoDto;
  criadoEm: Date;
}

export class LinhaExtratoDto extends MovimentacaoPatrimonioDto {
  /** Total do item depois desta movimentação. @example 48 */
  quantidadeTotal: number;
}

export const DETALHES_MOVIMENTACAO = {
  itemPatrimonio: { select: { id: true, nome: true } },
  motivo: true,
  usuario: SELECAO_USUARIO,
} satisfies Prisma.MovimentacaoPatrimonioInclude;

export type MovimentacaoDetalhada = Prisma.MovimentacaoPatrimonioGetPayload<{
  include: typeof DETALHES_MOVIMENTACAO;
}>;

export function paraMovimentacaoDto(
  m: MovimentacaoDetalhada,
): MovimentacaoPatrimonioDto {
  return {
    id: Number(m.id), // BigInt no banco; o JSON não o representa
    item: m.itemPatrimonio,
    tipo: m.tipo,
    motivo: m.motivo && paraMotivoDto(m.motivo),
    variacao: m.variacao,
    quantidadeContada: m.quantidadeContada,
    observacao: m.observacao,
    registradoPor: m.usuario,
    criadoEm: m.criadoEm,
  };
}

/** Acumula o total, da movimentação mais antiga para a mais recente. */
export function montarExtrato(
  movimentacoes: MovimentacaoDetalhada[],
): LinhaExtratoDto[] {
  let quantidadeTotal = 0;
  return movimentacoes.map((m) => {
    quantidadeTotal += m.variacao;
    return { ...paraMovimentacaoDto(m), quantidadeTotal };
  });
}

export function paraMotivoDto({
  id,
  codigo,
  nome,
  tipo,
}: MotivoPatrimonio): MotivoPatrimonioDto {
  return { id, codigo, nome, tipo };
}
