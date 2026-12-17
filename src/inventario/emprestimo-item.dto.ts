import { Type } from 'class-transformer';
import {
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { Aparar } from '../common/aparar.decorator.js';
import { DataHora } from '../common/data-hora.decorator.js';
import {
  estaAtrasado,
  SITUACOES_EMPRESTIMO,
  type SituacaoEmprestimo,
} from '../common/emprestimo.js';
import { IdValido } from '../common/id.decorator.js';
import type { Prisma } from '../generated/prisma/client.js';
import {
  PessoaResumoDto,
  resumirPessoa,
} from '../pessoas/pessoa-resumo.dto.js';
import {
  SELECAO_USUARIO,
  UsuarioResumoDto,
} from '../usuarios/usuario-resumo.dto.js';
import { ItemResumoDto } from './item-resumo.dto.js';
import { QuantidadeOpcional } from './quantidade.decorator.js';

export class EmprestarItemDto {
  /** Item do inventário. @example 1 */
  @IdValido()
  itemId: number;

  /** Quem está pegando (cadastro de pessoas). @example 1 */
  @IdValido()
  pessoaId: number;

  /** Padrão: 1. Pode passar do disponível. @example 10 */
  @QuantidadeOpcional({ minimo: 1 })
  quantidade?: number;

  /**
   * Quando o item saiu, para registrar com atraso. Não pode ser futura.
   * Padrão: agora. @example '2026-12-16T09:00:00-03:00'
   */
  @ValidateIf((_objeto, valor) => valor !== undefined)
  @DataHora()
  emprestadoEm?: Date;

  /**
   * Com hora e fuso, depois de emprestadoEm. Num registro atrasado, o prazo
   * pode já ter vencido. @example '2030-12-20T18:00:00-03:00'
   */
  @DataHora()
  devolucaoPrevista: Date;

  /** @example 'Para a festa junina' */
  @Aparar()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  observacao?: string | null;
}

export class FiltroEmprestimosItemDto {
  /** Padrão: ABERTO, que inclui os atrasados. */
  @IsOptional()
  @IsIn(SITUACOES_EMPRESTIMO)
  situacao?: SituacaoEmprestimo;

  @IsOptional()
  @Type(() => Number)
  @IdValido()
  pessoaId?: number;

  @IsOptional()
  @Type(() => Number)
  @IdValido()
  itemId?: number;
}

export class EmprestimoItemDto {
  /** @example 1 */
  id: number;
  item: ItemResumoDto;
  /** @example 10 */
  quantidade: number;
  pessoa: PessoaResumoDto;
  emprestadoEm: Date;
  devolucaoPrevista: Date;
  /** null = em aberto. */
  devolvidoEm: Date | null;
  /** Em aberto e com o prazo vencido. */
  atrasado: boolean;
  observacao: string | null;
  registradoPor: UsuarioResumoDto;
  devolucaoRegistradaPor: UsuarioResumoDto | null;
}

export const DETALHES_EMPRESTIMO = {
  itemPatrimonio: { select: { id: true, nome: true } },
  pessoa: true,
  registradoPor: SELECAO_USUARIO,
  devolucaoRegistradaPor: SELECAO_USUARIO,
} satisfies Prisma.EmprestimoItemInclude;

export type EmprestimoDetalhado = Prisma.EmprestimoItemGetPayload<{
  include: typeof DETALHES_EMPRESTIMO;
}>;

export function paraEmprestimoDto(e: EmprestimoDetalhado): EmprestimoItemDto {
  return {
    id: e.id,
    item: e.itemPatrimonio,
    quantidade: e.quantidade,
    pessoa: resumirPessoa(e.pessoa),
    emprestadoEm: e.emprestadoEm,
    devolucaoPrevista: e.devolucaoPrevista,
    devolvidoEm: e.devolvidoEm,
    atrasado: estaAtrasado(e),
    observacao: e.observacao,
    registradoPor: e.registradoPor,
    devolucaoRegistradaPor: e.devolucaoRegistradaPor,
  };
}
