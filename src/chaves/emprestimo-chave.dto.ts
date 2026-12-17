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

/** Informe molhoId (molho inteiro) ou chaveId (chave avulsa), nunca os dois. */
export class EmprestarChaveDto {
  /** Para emprestar o molho inteiro. @example 1 */
  @IsOptional()
  @IdValido()
  molhoId?: number;

  /** Para emprestar só uma chave do molho. */
  @IsOptional()
  @IdValido()
  chaveId?: number;

  /** Quem está pegando (cadastro de pessoas). @example 1 */
  @IdValido()
  pessoaId: number;

  /**
   * Quando a chave ou o molho saiu, para registrar com atraso. Não pode ser
   * futura. Padrão: agora. @example '2026-12-16T09:00:00-03:00'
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

  /** @example 'Para abrir o salão no sábado' */
  @Aparar()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  observacao?: string | null;
}

export class FiltroEmprestimosChaveDto {
  /** Padrão: ABERTO, que inclui os atrasados. */
  @IsOptional()
  @IsIn(SITUACOES_EMPRESTIMO)
  situacao?: SituacaoEmprestimo;

  @IsOptional()
  @Type(() => Number)
  @IdValido()
  pessoaId?: number;

  /** Empréstimos do molho inteiro e das chaves dele. */
  @IsOptional()
  @Type(() => Number)
  @IdValido()
  molhoId?: number;
}

export class MolhoResumoDto {
  /** @example 1 */
  id: number;
  /** @example 'Molho do salão' */
  nome: string;
}

export class ChaveResumoDto {
  /** @example 1 */
  id: number;
  /** @example 'Porta do salão' */
  identificacao: string;
}

export class EmprestimoChaveDto {
  /** @example 1 */
  id: number;
  /** O molho emprestado ou, se foi uma chave avulsa, o molho dela. */
  molho: MolhoResumoDto;
  /** null = o molho inteiro foi emprestado. */
  chave: ChaveResumoDto | null;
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

const MOLHO = { select: { id: true, nome: true } } as const;

export const DETALHES_EMPRESTIMO = {
  molho: MOLHO,
  chave: { select: { id: true, identificacao: true, molho: MOLHO } },
  pessoa: true,
  registradoPor: SELECAO_USUARIO,
  devolucaoRegistradaPor: SELECAO_USUARIO,
} satisfies Prisma.EmprestimoChaveInclude;

export type EmprestimoDetalhado = Prisma.EmprestimoChaveGetPayload<{
  include: typeof DETALHES_EMPRESTIMO;
}>;

export function paraEmprestimoDto(e: EmprestimoDetalhado): EmprestimoChaveDto {
  return {
    id: e.id,
    // CHECK do banco: sempre há um molho ou uma chave (e toda chave tem molho).
    molho: (e.molho ?? e.chave?.molho)!,
    chave: e.chave && { id: e.chave.id, identificacao: e.chave.identificacao },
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
