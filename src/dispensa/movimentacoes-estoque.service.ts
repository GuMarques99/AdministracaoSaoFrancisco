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
import { paraData } from '../common/data.js';
import { ErroValidacao } from '../common/erros/erro-validacao.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { MOTIVO_PADRAO_BAIXA } from './motivo-padrao.js';
import {
  DETALHES_MOVIMENTACAO_ESTOQUE,
  type FiltroMovimentacoesEstoqueDto,
  type LinhaExtratoEstoqueDto,
  montarExtratoEstoque,
  type MotivoEstoqueDto,
  type MovimentacaoEstoqueDto,
  type MovimentacaoRegistradaDto,
  type MovimentarEstoqueDto,
  paraMotivoEstoqueDto,
  paraMovimentacaoEstoqueDto,
  type TipoManual,
} from './movimentacao-estoque.dto.js';
import { ResolucaoService } from './resolucao.service.js';
import { consultarSaldos } from './saldo-estoque.js';
import { travarItens } from './trava-estoque.js';

export type NovaMovimentacaoEstoque = Omit<
  Prisma.MovimentacaoEstoqueUncheckedCreateInput,
  'id' | 'usuarioId' | 'criadoEm'
>;

/**
 * Histórico da dispensa. Só recebe linhas novas: um erro se corrige com outra
 * movimentação ou com uma contagem.
 */
@Injectable()
export class MovimentacoesEstoqueService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaService,
    private readonly resolucao: ResolucaoService,
  ) {}

  async listarMotivos(): Promise<MotivoEstoqueDto[]> {
    const motivos = await this.prisma.motivoEstoque.findMany({
      where: { ativo: true },
      orderBy: [{ tipo: 'asc' }, { nome: 'asc' }],
    });
    return motivos.map(paraMotivoEstoqueDto);
  }

  /** De todos os itens, a mais recente primeiro. */
  async listar({
    itemId,
    tipo,
    motivoId,
  }: FiltroMovimentacoesEstoqueDto = {}): Promise<MovimentacaoEstoqueDto[]> {
    const movimentacoes = await this.prisma.movimentacaoEstoque.findMany({
      where: { itemId, tipo, motivoId },
      include: DETALHES_MOVIMENTACAO_ESTOQUE,
      orderBy: { id: 'desc' },
    });
    return movimentacoes.map(paraMovimentacaoEstoqueDto);
  }

  /** De um item, da primeira movimentação em diante, com o físico acumulado. */
  async extrato(itemId: number): Promise<LinhaExtratoEstoqueDto[]> {
    const item = await this.prisma.itemCatalogo.findUnique({
      where: { id: itemId },
      include: {
        movimentacoes: {
          include: DETALHES_MOVIMENTACAO_ESTOQUE,
          orderBy: { id: 'asc' },
        },
      },
    });
    if (!item) throw new NotFoundException('Item não encontrado');
    return montarExtratoEstoque(item.movimentacoes);
  }

  /**
   * Entrada ou baixa. Não confere o saldo: se sair mais do que consta, o saldo
   * fica negativo e o retorno avisa que falta um acerto. A validade só vale na
   * entrada: na baixa, supõe-se que sai primeiro o que vence primeiro.
   */
  registrar(
    ator: Ator,
    dados: MovimentarEstoqueDto,
  ): Promise<MovimentacaoRegistradaDto> {
    return this.prisma.$transaction((tx) => this.registrarEm(tx, ator, dados));
  }

  /** Como registrar, dentro de uma transação aberta (ex.: importação). */
  async registrarEm(
    tx: Prisma.TransactionClient,
    ator: Ator,
    {
      tipo,
      motivoId,
      validade,
      observacao,
      ...informado
    }: MovimentarEstoqueDto,
  ): Promise<MovimentacaoRegistradaDto> {
    if (validade && tipo !== 'ENTRADA') {
      throw new ErroValidacao([
        {
          campo: 'validade',
          problemas: ['A validade só é informada na entrada'],
        },
      ]);
    }
    await travarItens(tx, [informado.item]);
    const { item, quantidade, quantidadeInformada, unidadeInformada } =
      await this.resolucao.resolver(informado, tx);

    const movimentacao = await this.lancar(tx, ator, {
      itemId: item.id,
      tipo,
      motivoId: await definirMotivo(tx, tipo, motivoId),
      quantidade,
      quantidadeInformada,
      unidadeInformadaId: unidadeInformada.id,
      validades: validade
        ? { create: { validade: paraData(validade), quantidade } }
        : undefined,
      observacao,
    });
    const [saldo] = await consultarSaldos(tx, { id: item.id });
    return { ...movimentacao, saldo };
  }

  /** Grava a linha e a auditoria. Quem chama já travou o item. */
  async lancar(
    tx: Prisma.TransactionClient,
    ator: Ator,
    { observacao, ...dados }: NovaMovimentacaoEstoque,
  ): Promise<MovimentacaoEstoqueDto> {
    const usuarioId = exigirUsuario(ator);
    const criada = await tx.movimentacaoEstoque.create({
      data: { ...dados, usuarioId, observacao: observacao || null },
      include: DETALHES_MOVIMENTACAO_ESTOQUE,
    });
    const movimentacao = paraMovimentacaoEstoqueDto(criada);
    await this.auditoria.registrar(
      ator,
      {
        acao: 'CRIAR',
        entidade: 'movimentacoes_estoque',
        entidadeId: criada.id,
        dados: { depois: movimentacao },
      },
      tx,
    );
    return movimentacao;
  }
}

/** Sem motivo informado: Consumo na baixa, nenhum na entrada. */
async function definirMotivo(
  tx: Prisma.TransactionClient,
  tipo: TipoManual,
  id?: number | null,
): Promise<number | null> {
  if (id == null) {
    if (tipo === 'ENTRADA') return null;
    const padrao = await tx.motivoEstoque.findUnique({
      where: { codigo: MOTIVO_PADRAO_BAIXA },
    });
    if (!padrao) {
      throw new Error(
        `Motivo ${MOTIVO_PADRAO_BAIXA} não cadastrado: rode npm run db:seed`,
      );
    }
    return padrao.id;
  }

  const motivo = await tx.motivoEstoque.findUnique({ where: { id } });
  if (!motivo) throw new NotFoundException('Motivo não encontrado');
  if (!motivo.ativo) {
    throw new ConflictException(`O motivo "${motivo.nome}" não é mais usado`);
  }
  if (motivo.tipo !== tipo) {
    throw new ErroValidacao([
      {
        campo: 'motivoId',
        problemas: [`"${motivo.nome}" não é um motivo de ${tipo}`],
      },
    ]);
  }
  return motivo.id;
}
