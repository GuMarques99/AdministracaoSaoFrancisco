import { HttpException, Injectable } from '@nestjs/common';
import type { Ator } from '../auditoria/auditoria.service.js';
import { formatarData, paraData } from '../common/data.js';
import type { DetalheErroDto } from '../common/erros/erro-resposta.dto.js';
import { ErroValidacao } from '../common/erros/erro-validacao.js';
import { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  InventariarEstoqueDto,
  InventarioRegistradoDto,
  ItemContadoDto,
} from './inventario-estoque.dto.js';
import type { MovimentacaoEstoqueDto } from './movimentacao-estoque.dto.js';
import { MovimentacoesEstoqueService } from './movimentacoes-estoque.service.js';
import type { QuantidadeResolvidaDto } from './resolucao.dto.js';
import { ResolucaoService } from './resolucao.service.js';
import { consultarSaldos } from './saldo-estoque.js';
import { travarItens, travarTodosOsItens } from './trava-estoque.js';
import type { Validade, ValidadeInformada } from './validades.js';

/** Um inventário grande faz centenas de gravações (o padrão são 5 s). */
export const TEMPO_MAXIMO_MS = 30_000;

/** As linhas de um item, somadas: uma por validade. */
interface Contagem {
  itemId: number;
  quantidade: Prisma.Decimal;
  /** Como o usuário escreveu; em unidades diferentes, o total na base. */
  quantidadeInformada: Prisma.Decimal;
  unidadeInformadaId: number;
  unidadeBaseId: number;
  datas: Set<Validade>;
  /** Só as validades com quantidade. */
  validades: ValidadeInformada[];
}

/**
 * Contagem de um item, de um grupo ou da dispensa inteira. Informa-se o que
 * sobrou, e o sistema lança a diferença: não é preciso saber quanto foi
 * consumido, perdido ou jogado fora.
 */
@Injectable()
export class InventariosEstoqueService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly resolucao: ResolucaoService,
    private readonly movimentacoes: MovimentacoesEstoqueService,
  ) {}

  /** Tudo ou nada: se um item não for reconhecido, nenhum é gravado. */
  registrar(
    ator: Ator,
    dados: InventariarEstoqueDto,
  ): Promise<InventarioRegistradoDto> {
    return this.prisma.$transaction((tx) => this.registrarEm(tx, ator, dados), {
      timeout: TEMPO_MAXIMO_MS,
    });
  }

  /**
   * Como registrar, dentro de uma transação aberta (ex.: importação). Quem
   * abre a transação define o tempo máximo (TEMPO_MAXIMO_MS).
   */
  async registrarEm(
    tx: Prisma.TransactionClient,
    ator: Ator,
    { itens, zerarNaoInformados, observacao }: InventariarEstoqueDto,
  ): Promise<InventarioRegistradoDto> {
    const textos = itens.map((i) => i.item);
    await (zerarNaoInformados
      ? travarTodosOsItens(tx)
      : travarItens(tx, textos));

    const contados = await this.resolverTodos(tx, itens);
    const antes = await consultarSaldos(tx, { ativo: true });
    const naoInformados = antes.filter(
      ({ fisico, item }) => fisico !== 0 && !contados.has(item.id),
    );

    const gravadas: MovimentacaoEstoqueDto[] = [];
    const contar = async (
      itemId: number,
      contada: Prisma.Decimal,
      contagem?: Contagem,
    ) => {
      const fisico = antes.find((s) => s.item.id === itemId)?.fisico ?? 0;
      const validades = contagem?.validades ?? [];
      const movimentacao = await this.movimentacoes.lancar(tx, ator, {
        itemId,
        tipo: 'INVENTARIO',
        quantidade: contada.minus(fisico),
        quantidadeContada: contada,
        quantidadeInformada: contagem?.quantidadeInformada,
        unidadeInformadaId: contagem?.unidadeInformadaId,
        validades:
          validades.length > 0
            ? {
                create: validades.map((v) => ({
                  validade: paraData(v.validade),
                  quantidade: v.quantidade,
                })),
              }
            : undefined,
        observacao,
      });
      gravadas.push(movimentacao);
    };
    for (const contagem of contados.values()) {
      await contar(contagem.itemId, contagem.quantidade, contagem);
    }
    if (zerarNaoInformados) {
      for (const { item } of naoInformados) {
        await contar(item.id, new Prisma.Decimal(0));
      }
    }

    const ids = gravadas.map((m) => m.item.id);
    const depois = new Map(
      (await consultarSaldos(tx, { id: { in: ids } })).map((s) => [
        s.item.id,
        s,
      ]),
    );
    return {
      movimentacoes: gravadas.map((m) => ({
        ...m,
        saldo: depois.get(m.item.id)!,
      })),
      naoInformados: zerarNaoInformados ? [] : naoInformados,
    };
  }

  /**
   * Soma as linhas de cada item e junta todos os problemas, para o operador
   * corrigir a lista de uma vez.
   */
  private async resolverTodos(
    tx: Prisma.TransactionClient,
    itens: ItemContadoDto[],
  ): Promise<Map<number, Contagem>> {
    const contagens = new Map<number, Contagem>();
    const problemas: DetalheErroDto[] = [];

    for (const [indice, informado] of itens.entries()) {
      try {
        const resolvido = await this.resolucao.resolver(informado, tx);
        const { id, nome } = resolvido.item;
        const validade = informado.validade ?? null;
        const contagem = contagens.get(id) ?? novaContagem(resolvido);
        if (contagem.datas.has(validade)) {
          throw new ErroItemRepetido(nome, validade);
        }
        somarLinha(contagem, resolvido, validade);
        contagens.set(id, contagem);
      } catch (erro) {
        if (!(erro instanceof HttpException)) throw erro;
        problemas.push({
          campo: `itens.${indice}`,
          problemas: [erro.message],
        });
      }
    }
    if (problemas.length > 0) throw new ErroValidacao(problemas);
    return contagens;
  }
}

function novaContagem({
  item,
  unidadeBase,
  unidadeInformada,
}: QuantidadeResolvidaDto): Contagem {
  return {
    itemId: item.id,
    quantidade: new Prisma.Decimal(0),
    quantidadeInformada: new Prisma.Decimal(0),
    unidadeInformadaId: unidadeInformada.id,
    unidadeBaseId: unidadeBase.id,
    datas: new Set(),
    validades: [],
  };
}

function somarLinha(
  contagem: Contagem,
  linha: QuantidadeResolvidaDto,
  validade: Validade,
): void {
  const quantidade = new Prisma.Decimal(linha.quantidade);
  contagem.datas.add(validade);
  contagem.quantidade = contagem.quantidade.plus(quantidade);
  if (validade !== null && quantidade.gt(0)) {
    contagem.validades.push({ validade, quantidade });
  }

  if (linha.unidadeInformada.id === contagem.unidadeInformadaId) {
    contagem.quantidadeInformada = contagem.quantidadeInformada.plus(
      linha.quantidadeInformada,
    );
  } else {
    // Linhas em unidades diferentes (2 pacotes e 3 kg): guarda o total na base.
    contagem.unidadeInformadaId = contagem.unidadeBaseId;
    contagem.quantidadeInformada = contagem.quantidade;
  }
}

/** O mesmo item duas vezes com a mesma validade (ou duas vezes sem). */
export function mensagemItemRepetido(nome: string, validade: Validade): string {
  const qual =
    validade === null
      ? 'sem validade'
      : `com validade ${formatarData(validade)}`;
  return `${nome} aparece mais de uma vez ${qual}: informe o total numa linha só`;
}

class ErroItemRepetido extends HttpException {
  constructor(nome: string, validade: Validade) {
    super(mensagemItemRepetido(nome, validade), 400);
  }
}
