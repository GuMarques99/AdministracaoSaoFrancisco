import { Type } from 'class-transformer';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { Aparar } from '../common/aparar.decorator.js';
import { DataOpcional, textoDaData } from '../common/data.js';
import { IdValido } from '../common/id.decorator.js';
import {
  type MotivoEstoque,
  Prisma,
  TipoMovimentacao,
} from '../generated/prisma/client.js';
import {
  SELECAO_USUARIO,
  UsuarioResumoDto,
} from '../usuarios/usuario-resumo.dto.js';
import { ResolverItemDto } from './resolucao.dto.js';
import { ItemEstoqueDto, SaldoEstoqueDto } from './saldo-estoque.dto.js';
import { variacaoFisica } from './saldo-estoque.js';
import { resumirUnidade, UnidadeResumoDto } from './unidade.dto.js';

/** O que se registra direto; os demais tipos vêm do inventário e das listas. */
const TIPOS_MANUAIS = ['ENTRADA', 'BAIXA'] as const;
export type TipoManual = (typeof TIPOS_MANUAIS)[number];

export class MovimentarEstoqueDto extends ResolverItemDto {
  /** @example BAIXA */
  @IsIn(TIPOS_MANUAIS)
  tipo: TipoManual;

  /**
   * Opcional (ver /motivos-estoque). Sem motivo, a baixa vale como Consumo e a
   * entrada fica como não informada. @example null
   */
  @IsOptional()
  @IdValido()
  motivoId?: number | null;

  /**
   * Só na ENTRADA, e opcional. Uma data já passada é aceita e aparece como
   * vencida. @example null
   */
  @DataOpcional()
  validade?: string | null;

  /** @example 'Almoço da catequese' */
  @Aparar()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  observacao?: string | null;
}

export class FiltroMovimentacoesEstoqueDto {
  @IsOptional()
  @Type(() => Number)
  @IdValido()
  itemId?: number;

  /** @example BAIXA */
  @IsOptional()
  @IsIn(Object.values(TipoMovimentacao))
  tipo?: TipoMovimentacao;

  @IsOptional()
  @Type(() => Number)
  @IdValido()
  motivoId?: number;
}

export class MotivoEstoqueDto {
  /** @example 4 */
  id: number;
  /** Identificador estável. @example VENCIDO */
  codigo: string;
  /** @example Vencido */
  nome: string;
  /** ENTRADA ou BAIXA. @example BAIXA */
  tipo: TipoMovimentacao;
}

export class ValidadeDto {
  /** @example '2027-01-10' */
  validade: string;
  /** Na unidade base. @example 5 */
  quantidade: number;
}

export class MovimentacaoEstoqueDto {
  /** @example 1 */
  id: number;
  item: ItemEstoqueDto;
  unidadeBase: UnidadeResumoDto;
  /** INVENTARIO = contagem. @example BAIXA */
  tipo: TipoMovimentacao;
  /** null = não informado (ou não se aplica, como nas contagens). */
  motivo: MotivoEstoqueDto | null;
  /**
   * Quanto o estoque físico mudou, na unidade base: positiva, negativa ou
   * zero (contagem sem diferença). @example -10
   */
  variacao: number;
  /** O que foi encontrado, na unidade base. Só nas contagens. */
  quantidadeContada: number | null;
  /**
   * Como o usuário escreveu. null no item que foi zerado por não aparecer num
   * inventário completo. @example 2
   */
  quantidadeInformada: number | null;
  unidadeInformada: UnidadeResumoDto | null;
  /**
   * Validades informadas: uma na entrada, uma por data na contagem. O que
   * não aparece aqui entrou ou foi contado sem validade.
   */
  validades: ValidadeDto[];
  observacao: string | null;
  registradoPor: UsuarioResumoDto;
  criadoEm: Date;
}

export class MovimentacaoRegistradaDto extends MovimentacaoEstoqueDto {
  /** Como o item ficou depois da operação. */
  saldo: SaldoEstoqueDto;
}

export class LinhaExtratoEstoqueDto extends MovimentacaoEstoqueDto {
  /** Estoque físico depois desta movimentação. @example 20 */
  fisico: number;
}

export const DETALHES_MOVIMENTACAO_ESTOQUE = {
  item: { include: { unidadeBase: true } },
  motivo: true,
  unidadeInformada: true,
  usuario: SELECAO_USUARIO,
  validades: { orderBy: { validade: 'asc' } },
} satisfies Prisma.MovimentacaoEstoqueInclude;

export type MovimentacaoEstoqueDetalhada =
  Prisma.MovimentacaoEstoqueGetPayload<{
    include: typeof DETALHES_MOVIMENTACAO_ESTOQUE;
  }>;

export function paraMovimentacaoEstoqueDto(
  m: MovimentacaoEstoqueDetalhada,
): MovimentacaoEstoqueDto {
  return {
    id: Number(m.id), // BigInt no banco; o JSON não o representa
    item: { id: m.item.id, nome: m.item.nome },
    unidadeBase: resumirUnidade(m.item.unidadeBase),
    tipo: m.tipo,
    motivo: m.motivo && paraMotivoEstoqueDto(m.motivo),
    variacao: variacaoFisica(m).toNumber(),
    quantidadeContada: m.quantidadeContada?.toNumber() ?? null,
    quantidadeInformada: m.quantidadeInformada?.toNumber() ?? null,
    unidadeInformada: m.unidadeInformada && resumirUnidade(m.unidadeInformada),
    validades: m.validades.map((v) => ({
      validade: textoDaData(v.validade),
      quantidade: v.quantidade.toNumber(),
    })),
    observacao: m.observacao,
    registradoPor: m.usuario,
    criadoEm: m.criadoEm,
  };
}

/** Acumula o físico, da movimentação mais antiga para a mais recente. */
export function montarExtratoEstoque(
  movimentacoes: MovimentacaoEstoqueDetalhada[],
): LinhaExtratoEstoqueDto[] {
  let fisico = new Prisma.Decimal(0);
  return movimentacoes.map((m) => {
    fisico = fisico.plus(variacaoFisica(m));
    return { ...paraMovimentacaoEstoqueDto(m), fisico: fisico.toNumber() };
  });
}

export function paraMotivoEstoqueDto({
  id,
  codigo,
  nome,
  tipo,
}: MotivoEstoque): MotivoEstoqueDto {
  return { id, codigo, nome, tipo };
}
