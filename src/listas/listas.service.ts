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
import { MovimentacoesEstoqueService } from '../dispensa/movimentacoes-estoque.service.js';
import { ResolucaoService } from '../dispensa/resolucao.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  detalharLista,
  detalharListas,
  ENTIDADE_LISTA,
  exigirAberta,
  gravarLiberacoes,
  resolverTodos,
  travarLista,
} from './lista-comum.js';
import type { ListaDto } from './lista-detalhe.dto.js';
import type {
  AlterarItemListaDto,
  AtualizarListaDto,
  CriarListaDto,
  FiltroListasDto,
  ItemNecessarioDto,
} from './lista.dto.js';
import { planejarLiberacao } from './planejamento-reservas.js';

/** Encerrar uma lista grande faz centenas de gravações (o padrão são 5 s). */
const TEMPO_MAXIMO_MS = 30_000;

/** Cadastro das listas e do que cada uma precisa. */
@Injectable()
export class ListasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaService,
    private readonly resolucao: ResolucaoService,
    private readonly movimentacoes: MovimentacoesEstoqueService,
  ) {}

  /** A mais recente primeiro. */
  listar({ status }: FiltroListasDto = {}): Promise<ListaDto[]> {
    return detalharListas(this.prisma, { status });
  }

  buscar(id: number): Promise<ListaDto> {
    return detalharLista(this.prisma, id);
  }

  /** Tudo ou nada: com um item não reconhecido, a lista não é criada. */
  criar(
    ator: Ator,
    { itens = [], dataEvento, ...dados }: CriarListaDto,
  ): Promise<ListaDto> {
    return this.prisma.$transaction(async (tx) => {
      const resolvidos = await resolverTodos(
        this.resolucao,
        tx,
        itens,
        'itens',
      );
      const { id } = await tx.lista.create({
        data: {
          ...dados,
          dataEvento: paraData(dataEvento),
          criadoPorId: exigirUsuario(ator),
          itens: {
            create: resolvidos.map(({ linha, resolvido }) => ({
              itemId: resolvido.item.id,
              quantidadeNecessaria: resolvido.quantidade,
              observacao: linha.observacao || null,
            })),
          },
        },
      });
      const depois = await detalharLista(tx, id);
      await this.auditar(tx, ator, 'CRIAR', { depois });
      return depois;
    });
  }

  atualizar(
    ator: Ator,
    id: number,
    { dataEvento, ...dados }: AtualizarListaDto,
  ): Promise<ListaDto> {
    return this.alterar(ator, id, async (tx) => {
      await tx.lista.update({
        where: { id },
        data: { ...dados, dataEvento: paraData(dataEvento) },
      });
    });
  }

  /** Inclui um item que a lista ainda não tem. */
  incluirItem(
    ator: Ator,
    id: number,
    { observacao, ...informado }: ItemNecessarioDto,
  ): Promise<ListaDto> {
    return this.alterar(ator, id, async (tx) => {
      const { item, quantidade } = await this.resolucao.resolver(informado, tx);
      const existente = await tx.itemLista.findUnique({
        where: { listaId_itemId: { listaId: id, itemId: item.id } },
      });
      if (existente) {
        throw new ConflictException(
          `${item.nome} já está na lista: altere a quantidade dele`,
        );
      }
      await tx.itemLista.create({
        data: {
          listaId: id,
          itemId: item.id,
          quantidadeNecessaria: quantidade,
          observacao: observacao || null,
        },
      });
    });
  }

  /**
   * Muda a quantidade necessária ou a observação. Se a quantidade cair
   * abaixo do reservado, o excedente volta ao disponível.
   */
  alterarItem(
    ator: Ator,
    id: number,
    itemId: number,
    { quantidade, unidade, observacao }: AlterarItemListaDto,
  ): Promise<ListaDto> {
    if (quantidade === undefined && unidade != null) {
      throw new ErroValidacao([
        { campo: 'unidade', problemas: ['Informe a quantidade junto'] },
      ]);
    }
    return this.alterar(ator, id, async (tx, antes) => {
      const itemLista = await buscarItemLista(tx, id, itemId);
      const data: Prisma.ItemListaUpdateInput = {};
      if (observacao !== undefined) data.observacao = observacao || null;
      if (quantidade !== undefined) {
        const nova = await this.resolucao.resolver(
          { item: itemLista.item.nome, quantidade, unidade },
          tx,
        );
        const necessaria = new Prisma.Decimal(nova.quantidade);
        data.quantidadeNecessaria = necessaria;
        await gravarLiberacoes(
          tx,
          ator,
          this.movimentacoes,
          itemId,
          planejarLiberacao(itemLista.reservas, necessaria),
          `Quantidade reduzida na lista "${antes.nome}"`,
        );
      }
      await tx.itemLista.update({ where: { id: itemLista.id }, data });
    });
  }

  /** Só sai da lista o item que nunca teve reserva: elas ficam no histórico. */
  removerItem(ator: Ator, id: number, itemId: number): Promise<ListaDto> {
    return this.alterar(ator, id, async (tx) => {
      const itemLista = await buscarItemLista(tx, id, itemId);
      const reservas = await tx.reserva.count({
        where: { itemListaId: itemLista.id },
      });
      if (reservas > 0) {
        throw new ConflictException(
          `${itemLista.item.nome} já teve reservas e não pode sair da lista. ` +
            'Para liberar o que está reservado, reduza a quantidade necessária',
        );
      }
      await tx.itemLista.delete({ where: { id: itemLista.id } });
    });
  }

  /**
   * Trava a lista, confere que está aberta, altera e audita. Também usado
   * pelas reservas e pelo encerramento.
   */
  alterar(
    ator: Ator,
    id: number,
    alteracao: (tx: Prisma.TransactionClient, antes: ListaDto) => Promise<void>,
  ): Promise<ListaDto> {
    return this.prisma.$transaction(
      async (tx) => {
        await travarLista(tx, id);
        const antes = await detalharLista(tx, id);
        exigirAberta(antes);
        await alteracao(tx, antes);
        const depois = await detalharLista(tx, id);
        await this.auditar(tx, ator, 'ATUALIZAR', { antes, depois });
        return depois;
      },
      { timeout: TEMPO_MAXIMO_MS },
    );
  }

  private auditar(
    tx: Prisma.TransactionClient,
    ator: Ator,
    acao: 'CRIAR' | 'ATUALIZAR',
    dados: { antes?: ListaDto; depois: ListaDto },
  ): Promise<void> {
    return this.auditoria.registrar(
      ator,
      { acao, entidade: ENTIDADE_LISTA, entidadeId: dados.depois.id, dados },
      tx,
    );
  }
}

/** O item na lista, com as reservas ativas (a mais antiga primeiro). */
async function buscarItemLista(
  tx: Prisma.TransactionClient,
  listaId: number,
  itemId: number,
) {
  const itemLista = await tx.itemLista.findUnique({
    where: { listaId_itemId: { listaId, itemId } },
    include: {
      item: true,
      reservas: { where: { status: 'ATIVA' }, orderBy: { id: 'asc' } },
    },
  });
  if (!itemLista) throw new NotFoundException('O item não está na lista');
  return itemLista;
}
