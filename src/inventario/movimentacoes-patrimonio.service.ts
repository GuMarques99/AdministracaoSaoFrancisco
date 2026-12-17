import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type Ator,
  AuditoriaService,
  exigirUsuario,
} from '../auditoria/auditoria.service.js';
import type { MotivoPatrimonio, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  type ContarItemDto,
  DETALHES_MOVIMENTACAO,
  type FiltroMovimentacoesDto,
  type LinhaExtratoDto,
  montarExtrato,
  type MotivoPatrimonioDto,
  type MovimentacaoPatrimonioDto,
  type MovimentarItemDto,
  paraMotivoDto,
  paraMovimentacaoDto,
} from './movimentacao-patrimonio.dto.js';
import { somarEmprestadas, somarMovimentacoes } from './totais-item.js';
import { travarItemAtivo } from './trava-item.js';

type NovaMovimentacao = Pick<
  Prisma.MovimentacaoPatrimonioUncheckedCreateInput,
  'tipo' | 'motivoId' | 'variacao' | 'quantidadeContada' | 'observacao'
>;

/**
 * Histórico da quantidade dos itens. Só recebe linhas novas: um erro se
 * corrige com outra movimentação, para o total sempre poder ser refeito a
 * partir do inventário inicial.
 */
@Injectable()
export class MovimentacoesPatrimonioService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaService,
  ) {}

  async listarMotivos(): Promise<MotivoPatrimonioDto[]> {
    const motivos = await this.prisma.motivoPatrimonio.findMany({
      where: { ativo: true },
      orderBy: [{ tipo: 'asc' }, { nome: 'asc' }],
    });
    return motivos.map(paraMotivoDto);
  }

  /** De todos os itens, a mais recente primeiro. */
  async listar({
    itemId,
    tipo,
    motivoId,
  }: FiltroMovimentacoesDto = {}): Promise<MovimentacaoPatrimonioDto[]> {
    const movimentacoes = await this.prisma.movimentacaoPatrimonio.findMany({
      where: { itemPatrimonioId: itemId, tipo, motivoId },
      include: DETALHES_MOVIMENTACAO,
      orderBy: { id: 'desc' },
    });
    return movimentacoes.map(paraMovimentacaoDto);
  }

  /** De um item, do inventário inicial em diante, com o total acumulado. */
  async extrato(itemId: number): Promise<LinhaExtratoDto[]> {
    const item = await this.prisma.itemPatrimonio.findUnique({
      where: { id: itemId },
      include: {
        movimentacoes: {
          include: DETALHES_MOVIMENTACAO,
          orderBy: { id: 'asc' },
        },
      },
    });
    if (!item) throw new NotFoundException('Item não encontrado');
    return montarExtrato(item.movimentacoes);
  }

  /**
   * Entrada ou saída, conforme o motivo. Não confere o saldo: se sair mais do
   * que consta, o total fica negativo e mostra que falta um acerto.
   */
  movimentar(
    ator: Ator,
    itemId: number,
    { motivoId, quantidade, observacao }: MovimentarItemDto,
  ): Promise<LinhaExtratoDto> {
    return this.prisma.$transaction(async (tx) => {
      await travarItemAtivo(tx, itemId);
      const { tipo } = await exigirMotivoAtivo(tx, motivoId);
      return this.lancar(tx, ator, itemId, {
        tipo,
        motivoId,
        variacao: tipo === 'SAIDA' ? -quantidade : quantidade,
        observacao,
      });
    });
  }

  /**
   * Recontagem: lança a diferença entre o que foi encontrado e o que deveria
   * estar no local (total menos emprestadas). Sem diferença, registra zero:
   * a conferência também faz parte do histórico.
   */
  contar(
    ator: Ator,
    itemId: number,
    { quantidadeContada, observacao }: ContarItemDto,
  ): Promise<LinhaExtratoDto> {
    return this.prisma.$transaction(async (tx) => {
      await travarItemAtivo(tx, itemId);
      const esperada =
        (await somarMovimentacoes(tx, itemId)) -
        (await somarEmprestadas(tx, itemId));
      return this.lancar(tx, ator, itemId, {
        tipo: 'INVENTARIO',
        quantidadeContada,
        variacao: quantidadeContada - esperada,
        observacao,
      });
    });
  }

  /** Primeira linha do histórico, gravada junto com o cadastro do item. */
  async registrarInventarioInicial(
    tx: Prisma.TransactionClient,
    ator: Ator,
    itemId: number,
    quantidade: number,
  ): Promise<void> {
    await this.lancar(tx, ator, itemId, {
      tipo: 'INVENTARIO',
      quantidadeContada: quantidade,
      variacao: quantidade,
    });
  }

  private async lancar(
    tx: Prisma.TransactionClient,
    ator: Ator,
    itemPatrimonioId: number,
    { observacao, ...dados }: NovaMovimentacao,
  ): Promise<LinhaExtratoDto> {
    const usuarioId = exigirUsuario(ator);
    const { itemPatrimonio, motivo, usuario, ...depois } =
      await tx.movimentacaoPatrimonio.create({
        data: {
          ...dados,
          itemPatrimonioId,
          usuarioId,
          observacao: observacao || null,
        },
        include: DETALHES_MOVIMENTACAO,
      });
    await this.auditoria.registrar(
      ator,
      {
        acao: 'CRIAR',
        entidade: 'movimentacoes_patrimonio',
        entidadeId: depois.id,
        dados: { depois },
      },
      tx,
    );
    return {
      ...paraMovimentacaoDto({ ...depois, itemPatrimonio, motivo, usuario }),
      quantidadeTotal: await somarMovimentacoes(tx, itemPatrimonioId),
    };
  }
}

async function exigirMotivoAtivo(
  tx: Prisma.TransactionClient,
  id: number,
): Promise<MotivoPatrimonio> {
  const motivo = await tx.motivoPatrimonio.findUnique({ where: { id } });
  if (!motivo) throw new NotFoundException('Motivo não encontrado');
  if (!motivo.ativo) {
    throw new ConflictException(`O motivo "${motivo.nome}" não é mais usado`);
  }
  return motivo;
}
