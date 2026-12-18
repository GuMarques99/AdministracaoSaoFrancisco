import { Injectable } from '@nestjs/common';
import { diasEntre, hoje, textoDaData } from '../common/data.js';
import type { Prisma } from '../generated/prisma/client.js';
import { ParametrosService } from '../parametros/parametros.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { resumirUnidade } from './unidade.dto.js';
import { calcularValidades } from './validades.js';
import type {
  FiltroVencimentosDto,
  SituacaoVencimento,
  VencimentoDto,
} from './vencimento.dto.js';

/** Só o que muda o estoque físico, com as validades informadas. */
const HISTORICO = {
  where: { tipo: { in: ['ENTRADA', 'BAIXA', 'INVENTARIO'] } },
  select: {
    tipo: true,
    quantidade: true,
    quantidadeContada: true,
    validades: { select: { validade: true, quantidade: true } },
  },
  orderBy: { id: 'asc' },
} satisfies Prisma.ItemCatalogo$movimentacoesArgs;

/** O que está perto de vencer ou já venceu na dispensa. */
@Injectable()
export class VencimentosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly parametros: ParametrosService,
  ) {}

  /**
   * Da validade mais antiga para a mais distante. Item que nunca teve uma
   * validade informada não aparece.
   */
  async listar(
    { situacao }: FiltroVencimentosDto = {},
    dia = hoje(),
  ): Promise<VencimentoDto[]> {
    const { alertaVencimentoDias: prazoGlobal } =
      await this.parametros.buscar();
    const itens = await this.prisma.itemCatalogo.findMany({
      where: {
        ativo: true,
        movimentacoes: { some: { validades: { some: {} } } },
      },
      include: { unidadeBase: true, movimentacoes: HISTORICO },
    });

    const vencimentos: VencimentoDto[] = [];
    for (const item of itens) {
      const prazo = item.alertaVencimentoDias ?? prazoGlobal;
      const restantes = calcularValidades(
        item.movimentacoes.map((m) => ({
          ...m,
          validades: m.validades.map((v) => ({
            validade: textoDaData(v.validade),
            quantidade: v.quantidade,
          })),
        })),
      );
      for (const { validade, quantidade } of restantes) {
        if (validade === null) continue;
        const diasParaVencer = diasEntre(dia, validade);
        const daValidade = classificar(diasParaVencer, prazo);
        if (!daValidade || (situacao && daValidade !== situacao)) continue;
        vencimentos.push({
          item: { id: item.id, nome: item.nome },
          unidadeBase: resumirUnidade(item.unidadeBase),
          validade,
          quantidade: quantidade.toNumber(),
          diasParaVencer,
          situacao: daValidade,
          alertaVencimentoDias: prazo,
        });
      }
    }
    return vencimentos.sort(
      (a, b) =>
        a.validade.localeCompare(b.validade) ||
        a.item.nome.localeCompare(b.item.nome),
    );
  }
}

/** null = ainda falta mais que o prazo. */
function classificar(
  diasParaVencer: number,
  prazo: number,
): SituacaoVencimento | null {
  if (diasParaVencer < 0) return 'VENCIDO';
  return diasParaVencer <= prazo ? 'VENCENDO' : null;
}
