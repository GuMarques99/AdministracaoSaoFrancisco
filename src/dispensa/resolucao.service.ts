import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { normalizarTermo } from '../common/texto.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { converterParaBase } from './conversao.js';
import { DETALHES_ITEM_CATALOGO } from './item-catalogo.dto.js';
import type {
  QuantidadeResolvidaDto,
  ResolverItemDto,
} from './resolucao.dto.js';
import { resumirUnidade } from './unidade.dto.js';

/** "10 ovos", sem unidade, são 10 unidades. */
const UNIDADE_PADRAO = 'unidade';
/** Limite das colunas numeric(12,3). */
const LIMITE_DA_COLUNA = 999_999_999.999;

type Cliente = Pick<Prisma.TransactionClient, 'itemApelido' | 'unidadeApelido'>;

/**
 * Traduz o que o usuário escreveu para o catálogo:
 * ("arroz branco", 2, "pacotes") → (Arroz, 10 kg).
 */
@Injectable()
export class ResolucaoService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Passe `tx` para resolver dentro da transação que vai usar o resultado.
   * Quantidade zero só chega aqui pelas contagens ("acabou o arroz").
   * `semUnidade` diz o que vale quando a unidade não é informada: Unidade
   * ("10 ovos") ou a unidade base do item (coluna vazia na importação).
   */
  async resolver(
    { item: textoItem, quantidade, unidade: textoUnidade }: ResolverItemDto,
    tx: Cliente = this.prisma,
    semUnidade: 'UNIDADE' | 'BASE' = 'UNIDADE',
  ): Promise<QuantidadeResolvidaDto> {
    const item = await buscarItem(tx, textoItem);
    const { unidadeBase, conversoes } = item;
    // Zero é zero em qualquer unidade: não exige informá-la.
    const unidade =
      !textoUnidade && (quantidade === 0 || semUnidade === 'BASE')
        ? unidadeBase
        : await buscarUnidade(tx, textoUnidade ?? UNIDADE_PADRAO);

    const convertida = converterParaBase(quantidade, unidade, item);
    if (!convertida) {
      const cadastradas = [unidadeBase, ...conversoes.map((c) => c.unidade)];
      throw new UnprocessableEntityException(
        `${item.nome} não tem conversão de ${unidade.nome} para ${unidadeBase.nome}. ` +
          `Unidades do item: ${cadastradas.map((u) => u.nome).join(', ')}`,
      );
    }
    const sumiu = convertida.isZero() && quantidade !== 0;
    if (sumiu || convertida.gt(LIMITE_DA_COLUNA)) {
      const tamanho = sumiu ? 'pequena' : 'grande';
      throw new UnprocessableEntityException(
        `Quantidade ${tamanho} demais para ${item.nome} em ${unidadeBase.nome}`,
      );
    }

    return {
      item: { id: item.id, nome: item.nome },
      quantidade: convertida.toNumber(),
      unidadeBase: resumirUnidade(unidadeBase),
      quantidadeInformada: quantidade,
      unidadeInformada: resumirUnidade(unidade),
    };
  }
}

async function buscarItem(tx: Cliente, texto: string) {
  const apelido = await tx.itemApelido.findUnique({
    where: { apelido: normalizarTermo(texto) },
    include: { item: { include: DETALHES_ITEM_CATALOGO } },
  });
  if (!apelido) {
    throw new NotFoundException(`Item "${texto}" não está no catálogo`);
  }
  if (!apelido.item.ativo) {
    throw new ConflictException(`O item ${apelido.item.nome} está excluído`);
  }
  return apelido.item;
}

async function buscarUnidade(tx: Cliente, texto: string) {
  const apelido = await tx.unidadeApelido.findUnique({
    where: { apelido: normalizarTermo(texto) },
    include: { unidade: true },
  });
  if (!apelido) {
    throw new NotFoundException(`Unidade "${texto}" não reconhecida`);
  }
  return apelido.unidade;
}
