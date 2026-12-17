import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { type Ator, AuditoriaService } from '../auditoria/auditoria.service.js';
import { ErroValidacao } from '../common/erros/erro-validacao.js';
import { filtroAtivo } from '../common/situacao.js';
import { normalizarTermo } from '../common/texto.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { problemasNasConversoes } from './conversao.js';
import {
  type AtualizarItemCatalogoDto,
  type ConversaoItemDto,
  type CriarItemCatalogoDto,
  DETALHES_ITEM_CATALOGO,
  type FiltroItensCatalogoDto,
  type ItemCatalogoDto,
  paraItemCatalogoDto,
} from './item-catalogo.dto.js';

const ENTIDADE = 'itens_catalogo';

@Injectable()
export class ItensCatalogoService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaService,
  ) {}

  async listar({ busca, situacao }: FiltroItensCatalogoDto = {}): Promise<
    ItemCatalogoDto[]
  > {
    const itens = await this.prisma.itemCatalogo.findMany({
      where: { ativo: filtroAtivo(situacao) },
      include: DETALHES_ITEM_CATALOGO,
      orderBy: { nome: 'asc' },
    });
    const dtos = itens.map(paraItemCatalogoDto);
    if (!busca) return dtos;

    // Em memória, para ignorar acentos (como em PessoasService).
    const termo = normalizarTermo(busca);
    return dtos.filter((i) =>
      [normalizarTermo(i.nome), ...i.apelidos].some((t) => t.includes(termo)),
    );
  }

  buscar(id: number): Promise<ItemCatalogoDto> {
    return detalhar(this.prisma, id);
  }

  criar(
    ator: Ator,
    { apelidos = [], conversoes = [], ...dados }: CriarItemCatalogoDto,
  ): Promise<ItemCatalogoDto> {
    return this.prisma.$transaction(async (tx) => {
      const termos = termosDoItem(dados.nome, apelidos);
      await exigirTermosLivres(tx, termos);
      await exigirConversoesValidas(tx, dados.unidadeBaseId, conversoes);

      const { id } = await tx.itemCatalogo.create({ data: dados });
      await gravarApelidos(tx, id, termos);
      await gravarConversoes(tx, id, conversoes);

      const depois = await detalhar(tx, id);
      await this.auditar(tx, ator, 'CRIAR', { depois });
      return depois;
    });
  }

  atualizar(
    ator: Ator,
    id: number,
    { apelidos, conversoes, ...dados }: AtualizarItemCatalogoDto,
  ): Promise<ItemCatalogoDto> {
    return this.prisma.$transaction(async (tx) => {
      await travar(tx, id);
      const antes = await detalhar(tx, id);

      const unidadeBaseId = dados.unidadeBaseId ?? antes.unidadeBase.id;
      if (unidadeBaseId !== antes.unidadeBase.id) {
        await exigirTrocaDeBasePossivel(tx, antes, {
          conversoes,
          estoqueMinimo: dados.estoqueMinimo,
        });
      }
      await exigirConversoesValidas(tx, unidadeBaseId, conversoes ?? []);
      if (conversoes) await gravarConversoes(tx, id, conversoes);

      if (apelidos || dados.nome !== undefined) {
        const termos = termosDoItem(
          dados.nome ?? antes.nome,
          apelidos ?? antes.apelidos,
        );
        await exigirTermosLivres(tx, termos, id);
        await gravarApelidos(tx, id, termos);
      }

      await tx.itemCatalogo.update({ where: { id }, data: dados });
      const depois = await detalhar(tx, id);
      await this.auditar(tx, ator, 'ATUALIZAR', { antes, depois });
      return depois;
    });
  }

  /** Exclusão lógica. Os apelidos continuam reservados para o item. */
  async inativar(ator: Ator, id: number): Promise<void> {
    await this.mudarSituacao(ator, id, false);
  }

  /** Desfaz a exclusão lógica. */
  reativar(ator: Ator, id: number): Promise<ItemCatalogoDto> {
    return this.mudarSituacao(ator, id, true);
  }

  private mudarSituacao(
    ator: Ator,
    id: number,
    ativo: boolean,
  ): Promise<ItemCatalogoDto> {
    return this.prisma.$transaction(async (tx) => {
      await travar(tx, id);
      const antes = await detalhar(tx, id);
      if (antes.ativo === ativo) return antes;

      await tx.itemCatalogo.update({ where: { id }, data: { ativo } });
      const depois = await detalhar(tx, id);
      const acao = ativo ? 'ATUALIZAR' : 'EXCLUIR';
      await this.auditar(tx, ator, acao, { antes, depois });
      return depois;
    });
  }

  private auditar(
    tx: Prisma.TransactionClient,
    ator: Ator,
    acao: 'CRIAR' | 'ATUALIZAR' | 'EXCLUIR',
    dados: { antes?: ItemCatalogoDto; depois: ItemCatalogoDto },
  ): Promise<void> {
    return this.auditoria.registrar(
      ator,
      { acao, entidade: ENTIDADE, entidadeId: dados.depois.id, dados },
      tx,
    );
  }
}

/** Uma alteração por vez em cada item: as listas são substituídas inteiras. */
async function travar(tx: Prisma.TransactionClient, id: number): Promise<void> {
  await tx.$queryRaw`SELECT id FROM itens_catalogo WHERE id = ${id} FOR UPDATE`;
}

async function detalhar(
  cliente: Pick<Prisma.TransactionClient, 'itemCatalogo'>,
  id: number,
): Promise<ItemCatalogoDto> {
  const item = await cliente.itemCatalogo.findUnique({
    where: { id },
    include: DETALHES_ITEM_CATALOGO,
  });
  if (!item) throw new NotFoundException('Item não encontrado');
  return paraItemCatalogoDto(item);
}

/** Substitui todos os apelidos do item. */
async function gravarApelidos(
  tx: Prisma.TransactionClient,
  itemId: number,
  termos: string[],
): Promise<void> {
  await tx.itemApelido.deleteMany({ where: { itemId } });
  await tx.itemApelido.createMany({
    data: termos.map((apelido) => ({ itemId, apelido })),
  });
}

/** Substitui todas as conversões do item. */
async function gravarConversoes(
  tx: Prisma.TransactionClient,
  itemId: number,
  conversoes: ConversaoItemDto[],
): Promise<void> {
  await tx.itemConversao.deleteMany({ where: { itemId } });
  await tx.itemConversao.createMany({
    data: conversoes.map(({ unidadeId, fator }) => ({
      itemId,
      unidadeId,
      fator,
    })),
  });
}

/**
 * Tudo o que identifica o item, normalizado e sem repetição. O nome entra
 * junto: assim o banco impede que o nome de um item seja apelido de outro.
 */
function termosDoItem(nome: string, apelidos: string[]): string[] {
  const termos = new Set([nome, ...apelidos].map(normalizarTermo));
  if (termos.has('')) {
    throw new ErroValidacao([
      { campo: 'apelidos', problemas: ['nome e apelidos precisam ter texto'] },
    ]);
  }
  return [...termos];
}

/** Um termo leva a um único item, inclusive entre os excluídos. */
async function exigirTermosLivres(
  tx: Prisma.TransactionClient,
  termos: string[],
  itemId?: number,
): Promise<void> {
  const usado = await tx.itemApelido.findFirst({
    where: { apelido: { in: termos }, itemId: { not: itemId } },
    include: { item: true },
  });
  if (usado) {
    const excluido = usado.item.ativo ? '' : ' (excluído)';
    throw new ConflictException(
      `"${usado.apelido}" já identifica o item ${usado.item.nome}${excluido}`,
    );
  }
}

async function exigirConversoesValidas(
  tx: Prisma.TransactionClient,
  unidadeBaseId: number,
  conversoes: ConversaoItemDto[],
): Promise<void> {
  const ids = [unidadeBaseId, ...conversoes.map((c) => c.unidadeId)];
  const unidades = await tx.unidade.findMany({ where: { id: { in: ids } } });
  const exigir = (id: number) => {
    const unidade = unidades.find((u) => u.id === id);
    if (!unidade) throw new NotFoundException(`Unidade ${id} não encontrada`);
    return unidade;
  };

  const problemas = problemasNasConversoes({
    unidadeBase: exigir(unidadeBaseId),
    conversoes: conversoes.map(({ unidadeId, fator }) => ({
      unidade: exigir(unidadeId),
      fator,
    })),
  });
  if (problemas.length > 0) {
    throw new ErroValidacao([{ campo: 'conversoes', problemas }]);
  }
}

/** Histórico, listas, conversões e estoque mínimo estão na unidade base atual. */
async function exigirTrocaDeBasePossivel(
  tx: Prisma.TransactionClient,
  { id, conversoes, estoqueMinimo }: ItemCatalogoDto,
  novos: Pick<AtualizarItemCatalogoDto, 'conversoes' | 'estoqueMinimo'>,
): Promise<void> {
  const movimentacoes = await tx.movimentacaoEstoque.count({
    where: { itemId: id },
  });
  const listas = await tx.itemLista.count({ where: { itemId: id } });
  if (movimentacoes + listas > 0) {
    throw new ConflictException(
      'A unidade base não pode mudar: o item já tem movimentações ou está em listas',
    );
  }
  const faltaConverter =
    (conversoes.length > 0 && !novos.conversoes) ||
    (estoqueMinimo !== null && novos.estoqueMinimo === undefined);
  if (faltaConverter) {
    throw new ConflictException(
      'Ao mudar a unidade base, envie também as conversões e o estoque mínimo: os atuais valem para a unidade antiga',
    );
  }
}
