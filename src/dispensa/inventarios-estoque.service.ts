import { HttpException, Injectable } from '@nestjs/common';
import type { Ator } from '../auditoria/auditoria.service.js';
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

/** Um inventário grande faz centenas de gravações (o padrão são 5 s). */
const TEMPO_MAXIMO_MS = 30_000;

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
    { itens, zerarNaoInformados, observacao }: InventariarEstoqueDto,
  ): Promise<InventarioRegistradoDto> {
    return this.prisma.$transaction(
      async (tx) => {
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
          contada: number,
          informado?: QuantidadeResolvidaDto,
        ) => {
          const fisico = antes.find((s) => s.item.id === itemId)?.fisico ?? 0;
          const movimentacao = await this.movimentacoes.lancar(tx, ator, {
            itemId,
            tipo: 'INVENTARIO',
            quantidade: new Prisma.Decimal(contada).minus(fisico),
            quantidadeContada: contada,
            quantidadeInformada: informado?.quantidadeInformada,
            unidadeInformadaId: informado?.unidadeInformada.id,
            observacao,
          });
          gravadas.push(movimentacao);
        };
        for (const contado of contados.values()) {
          await contar(contado.item.id, contado.quantidade, contado);
        }
        if (zerarNaoInformados) {
          for (const { item } of naoInformados) await contar(item.id, 0);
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
      },
      { timeout: TEMPO_MAXIMO_MS },
    );
  }

  /** Junta todos os problemas, para o operador corrigir a lista de uma vez. */
  private async resolverTodos(
    tx: Prisma.TransactionClient,
    itens: ItemContadoDto[],
  ): Promise<Map<number, QuantidadeResolvidaDto>> {
    const resolvidos = new Map<number, QuantidadeResolvidaDto>();
    const problemas: DetalheErroDto[] = [];

    for (const [indice, informado] of itens.entries()) {
      try {
        const resolvido = await this.resolucao.resolver(informado, tx);
        const { id, nome } = resolvido.item;
        if (resolvidos.has(id)) {
          throw new ErroItemRepetido(nome);
        }
        resolvidos.set(id, resolvido);
      } catch (erro) {
        if (!(erro instanceof HttpException)) throw erro;
        problemas.push({
          campo: `itens.${indice}`,
          problemas: [erro.message],
        });
      }
    }
    if (problemas.length > 0) throw new ErroValidacao(problemas);
    return resolvidos;
  }
}

class ErroItemRepetido extends HttpException {
  constructor(nome: string) {
    super(
      `${nome} aparece mais de uma vez: informe o total numa linha só`,
      400,
    );
  }
}
