import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { type Ator, AuditoriaService } from '../auditoria/auditoria.service.js';
import { filtroAtivo } from '../common/situacao.js';
import { normalizarTermo } from '../common/texto.js';
import type { ItemPatrimonio, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  type AtualizarItemPatrimonioDto,
  type CriarItemPatrimonioDto,
  DETALHES_ITEM,
  type FiltroItensPatrimonioDto,
  type ItemPatrimonioDto,
  paraItemDto,
} from './item-patrimonio.dto.js';
import { MovimentacoesPatrimonioService } from './movimentacoes-patrimonio.service.js';
import { somarMovimentacoes, totaisPorItem } from './totais-item.js';
import { travarItem } from './trava-item.js';

const ENTIDADE = 'itens_patrimonio';

@Injectable()
export class ItensPatrimonioService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaService,
    private readonly movimentacoes: MovimentacoesPatrimonioService,
  ) {}

  async listar({
    busca,
    categoria,
    situacao,
  }: FiltroItensPatrimonioDto = {}): Promise<ItemPatrimonioDto[]> {
    const itens = await this.prisma.itemPatrimonio.findMany({
      where: { ativo: filtroAtivo(situacao), categoria },
      include: DETALHES_ITEM,
      orderBy: { nome: 'asc' },
    });
    const totais = await totaisPorItem(this.prisma);
    const dtos = itens.map((i) => paraItemDto(i, totais.get(i.id) ?? 0));
    if (!busca) return dtos;

    // Em memória, para ignorar acentos (como em PessoasService).
    const termo = normalizarTermo(busca);
    return dtos.filter((i) => normalizarTermo(i.nome).includes(termo));
  }

  buscar(id: number): Promise<ItemPatrimonioDto> {
    return detalhar(this.prisma, id);
  }

  /** Cadastra o item e abre o histórico dele com o inventário inicial. */
  criar(
    ator: Ator,
    { quantidadeInicial = 1, ...dados }: CriarItemPatrimonioDto,
  ): Promise<ItemPatrimonioDto> {
    return this.prisma.$transaction(async (tx) => {
      const item = await tx.itemPatrimonio.create({ data: paraColunas(dados) });
      await this.auditoria.registrar(
        ator,
        {
          acao: 'CRIAR',
          entidade: ENTIDADE,
          entidadeId: item.id,
          dados: { depois: item },
        },
        tx,
      );
      await this.movimentacoes.registrarInventarioInicial(
        tx,
        ator,
        item.id,
        quantidadeInicial,
      );
      return detalhar(tx, item.id);
    });
  }

  atualizar(
    ator: Ator,
    id: number,
    dados: AtualizarItemPatrimonioDto,
  ): Promise<ItemPatrimonioDto> {
    return this.prisma.$transaction(async (tx) => {
      const antes = exigir(
        await tx.itemPatrimonio.findUnique({ where: { id } }),
      );
      await this.gravar(tx, ator, 'ATUALIZAR', antes, paraColunas(dados));
      return detalhar(tx, id);
    });
  }

  /** Exclusão lógica. Recusa se alguma unidade está emprestada. */
  async inativar(ator: Ator, id: number): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await travarItem(tx, id);
      const antes = exigir(
        await tx.itemPatrimonio.findUnique({ where: { id } }),
      );
      if (!antes.ativo) return;

      const emAberto = await tx.emprestimoItem.count({
        where: { itemPatrimonioId: id, devolvidoEm: null },
      });
      if (emAberto > 0) {
        throw new ConflictException(
          'O item tem empréstimos em aberto: registre a devolução antes',
        );
      }
      await this.gravar(tx, ator, 'EXCLUIR', antes, { ativo: false });
    });
  }

  /** Desfaz a exclusão lógica. */
  reativar(ator: Ator, id: number): Promise<ItemPatrimonioDto> {
    return this.prisma.$transaction(async (tx) => {
      const antes = exigir(
        await tx.itemPatrimonio.findUnique({ where: { id } }),
      );
      if (!antes.ativo) {
        await this.gravar(tx, ator, 'ATUALIZAR', antes, { ativo: true });
      }
      return detalhar(tx, id);
    });
  }

  /** Atualiza e audita (antes/depois) na mesma transação. */
  private async gravar(
    tx: Prisma.TransactionClient,
    ator: Ator,
    acao: 'ATUALIZAR' | 'EXCLUIR',
    antes: ItemPatrimonio,
    data: Prisma.ItemPatrimonioUpdateInput,
  ): Promise<void> {
    const depois = await tx.itemPatrimonio.update({
      where: { id: antes.id },
      data,
    });
    await this.auditoria.registrar(
      ator,
      {
        acao,
        entidade: ENTIDADE,
        entidadeId: antes.id,
        dados: { antes, depois },
      },
      tx,
    );
  }
}

async function detalhar(
  cliente: Pick<
    Prisma.TransactionClient,
    'itemPatrimonio' | 'movimentacaoPatrimonio'
  >,
  id: number,
): Promise<ItemPatrimonioDto> {
  const item = exigir(
    await cliente.itemPatrimonio.findUnique({
      where: { id },
      include: DETALHES_ITEM,
    }),
  );
  return paraItemDto(item, await somarMovimentacoes(cliente, id));
}

function exigir<T>(item: T | null): T {
  if (!item) throw new NotFoundException('Item não encontrado');
  return item;
}

/** Descrição e localização em branco são gravadas como nulas. */
function paraColunas<T extends AtualizarItemPatrimonioDto>(dados: T): T {
  const colunas = { ...dados };
  if (colunas.descricao === '') colunas.descricao = null;
  if (colunas.localizacao === '') colunas.localizacao = null;
  return colunas;
}
