import { OmitType, PartialType } from '@nestjs/swagger';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { Aparar } from '../common/aparar.decorator.js';
import { estaAtrasado } from '../common/emprestimo.js';
import { SITUACOES, type Situacao } from '../common/situacao.js';
import {
  CategoriaPatrimonio,
  type Prisma,
} from '../generated/prisma/client.js';
import {
  PessoaResumoDto,
  resumirPessoa,
} from '../pessoas/pessoa-resumo.dto.js';
import { QuantidadeOpcional } from './quantidade.decorator.js';

export class CriarItemPatrimonioDto {
  /** @example 'Cadeira plástica' */
  @Aparar()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  nome: string;

  /** @example 'Branca, empilhável' */
  @Aparar()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  descricao?: string | null;

  /** @example MOVEL */
  @IsIn(Object.values(CategoriaPatrimonio))
  categoria: CategoriaPatrimonio;

  /**
   * Inventário inicial: quantas unidades existem, contando as emprestadas.
   * Depois do cadastro, a quantidade só muda por movimentação ou contagem.
   * Padrão: 1. @example 50
   */
  @QuantidadeOpcional({ minimo: 0 })
  quantidadeInicial?: number;

  /** Onde o item fica guardado. @example 'Depósito do salão' */
  @Aparar()
  @IsOptional()
  @IsString()
  @MaxLength(150)
  localizacao?: string | null;
}

/**
 * Só os campos enviados são alterados. `descricao: null` e `localizacao: null`
 * limpam o campo. A quantidade não entra aqui (ver movimentações).
 */
export class AtualizarItemPatrimonioDto extends PartialType(
  OmitType(CriarItemPatrimonioDto, ['quantidadeInicial']),
  { skipNullProperties: false },
) {}

export class FiltroItensPatrimonioDto {
  /** Parte do nome (ignora acentos e maiúsculas). @example cadeira */
  @Aparar()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  busca?: string;

  @IsOptional()
  @IsIn(Object.values(CategoriaPatrimonio))
  categoria?: CategoriaPatrimonio;

  /** Padrão: ATIVO. */
  @IsOptional()
  @IsIn(SITUACOES)
  situacao?: Situacao;
}

/** Empréstimo em aberto, visto a partir do item. */
export class EmprestimoDoItemDto {
  /** @example 1 */
  id: number;
  pessoa: PessoaResumoDto;
  /** @example 10 */
  quantidade: number;
  devolucaoPrevista: Date;
  atrasado: boolean;
}

export class ItemPatrimonioDto {
  /** @example 1 */
  id: number;
  /** @example 'Cadeira plástica' */
  nome: string;
  descricao: string | null;
  /** @example MOVEL */
  categoria: CategoriaPatrimonio;
  /** Soma das movimentações, desde o inventário inicial. @example 50 */
  quantidadeTotal: number;
  /** Soma dos empréstimos em aberto. @example 10 */
  quantidadeEmprestada: number;
  /**
   * Total menos o que está emprestado. Negativo = saiu mais do que consta:
   * registre a entrada que falta ou faça uma contagem. @example 40
   */
  quantidadeDisponivel: number;
  /** @example 'Depósito do salão' */
  localizacao: string | null;
  /** Com quem estão as unidades emprestadas, do prazo mais próximo ao mais distante. */
  emprestimos: EmprestimoDoItemDto[];
  /** false = excluído (o histórico é preservado). */
  ativo: boolean;
  criadoEm: Date;
  atualizadoEm: Date;
}

export const DETALHES_ITEM = {
  emprestimos: {
    where: { devolvidoEm: null },
    include: { pessoa: true },
    orderBy: [{ devolucaoPrevista: 'asc' }, { id: 'asc' }],
  },
} satisfies Prisma.ItemPatrimonioInclude;

export type ItemDetalhado = Prisma.ItemPatrimonioGetPayload<{
  include: typeof DETALHES_ITEM;
}>;

export function paraItemDto(
  { emprestimos, ...item }: ItemDetalhado,
  quantidadeTotal: number,
): ItemPatrimonioDto {
  const emprestada = emprestimos.reduce((soma, e) => soma + e.quantidade, 0);
  return {
    ...item,
    quantidadeTotal,
    quantidadeEmprestada: emprestada,
    quantidadeDisponivel: quantidadeTotal - emprestada,
    emprestimos: emprestimos.map((e) => ({
      id: e.id,
      pessoa: resumirPessoa(e.pessoa),
      quantidade: e.quantidade,
      devolucaoPrevista: e.devolucaoPrevista,
      atrasado: estaAtrasado(e),
    })),
  };
}
