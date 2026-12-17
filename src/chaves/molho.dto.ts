import { PartialType } from '@nestjs/swagger';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { Aparar } from '../common/aparar.decorator.js';
import { estaAtrasado } from '../common/emprestimo.js';
import { IdValido } from '../common/id.decorator.js';
import { SITUACOES, type Situacao } from '../common/situacao.js';
import type { Prisma } from '../generated/prisma/client.js';
import {
  PessoaResumoDto,
  resumirPessoa,
} from '../pessoas/pessoa-resumo.dto.js';
import { ChaveDto } from './chave.dto.js';

export class CriarMolhoDto {
  /** @example 'Molho do salão' */
  @Aparar()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  nome: string;

  /** @example 'Chaveiro vermelho' */
  @Aparar()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  descricao?: string | null;

  /** Pessoa responsável, com quem o molho fica. @example 1 */
  @IsOptional()
  @IdValido()
  donoId?: number | null;
}

/**
 * Só os campos enviados são alterados. `descricao: null` e `donoId: null`
 * limpam o campo.
 */
export class AtualizarMolhoDto extends PartialType(CriarMolhoDto, {
  skipNullProperties: false,
}) {}

export class FiltroMolhosDto {
  /** Parte do nome do molho ou da identificação de uma chave. @example salao */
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

/** Empréstimo em aberto, visto a partir do molho ou da chave. */
export class EmprestimoAtualDto {
  /** @example 1 */
  id: number;
  pessoa: PessoaResumoDto;
  devolucaoPrevista: Date;
  atrasado: boolean;
}

export class ChaveDoMolhoDto extends ChaveDto {
  /** Preenchido se a chave foi emprestada avulsa. */
  emprestimo: EmprestimoAtualDto | null;
}

export class MolhoDto {
  /** @example 1 */
  id: number;
  /** @example 'Molho do salão' */
  nome: string;
  descricao: string | null;
  /** Responsável fixo. */
  dono: PessoaResumoDto | null;
  /** Com quem o molho está agora: quem pegou emprestado ou, se não, o dono. */
  comQuem: PessoaResumoDto | null;
  /** Preenchido se o molho inteiro está emprestado. */
  emprestimo: EmprestimoAtualDto | null;
  /** Todas as chaves, inclusive as excluídas (ativo = false). */
  chaves: ChaveDoMolhoDto[];
  /** false = excluído (o histórico é preservado). */
  ativo: boolean;
  criadoEm: Date;
  atualizadoEm: Date;
}

const EM_ABERTO = {
  where: { devolvidoEm: null },
  include: { pessoa: true },
} satisfies Prisma.Molho$emprestimosArgs;

export const DETALHES_MOLHO = {
  dono: true,
  emprestimos: EM_ABERTO,
  chaves: {
    include: { emprestimos: EM_ABERTO },
    orderBy: { identificacao: 'asc' },
  },
} satisfies Prisma.MolhoInclude;

export type MolhoDetalhado = Prisma.MolhoGetPayload<{
  include: typeof DETALHES_MOLHO;
}>;

export function paraMolhoDto(molho: MolhoDetalhado): MolhoDto {
  const responsavel = molho.dono && resumirPessoa(molho.dono);
  const emprestimo = emprestimoAtual(molho.emprestimos);
  return {
    id: molho.id,
    nome: molho.nome,
    descricao: molho.descricao,
    dono: responsavel,
    comQuem: emprestimo?.pessoa ?? responsavel,
    emprestimo,
    chaves: molho.chaves.map(({ emprestimos, ...chave }) => ({
      ...chave,
      emprestimo: emprestimoAtual(emprestimos),
    })),
    ativo: molho.ativo,
    criadoEm: molho.criadoEm,
    atualizadoEm: molho.atualizadoEm,
  };
}

/** O banco garante no máximo um empréstimo em aberto por molho e por chave. */
function emprestimoAtual([
  aberto,
]: MolhoDetalhado['emprestimos']): EmprestimoAtualDto | null {
  if (!aberto) return null;
  return {
    id: aberto.id,
    pessoa: resumirPessoa(aberto.pessoa),
    devolucaoPrevista: aberto.devolucaoPrevista,
    atrasado: estaAtrasado(aberto),
  };
}
