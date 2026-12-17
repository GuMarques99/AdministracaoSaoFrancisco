// Conversão de quantidades para a unidade base do item (regras puras, sem banco).
import { Prisma, type Unidade } from '../generated/prisma/client.js';

export type UnidadeConversivel = Pick<
  Unidade,
  'id' | 'nome' | 'grandeza' | 'fatorPadrao'
>;

/** 1 `unidade` do item = `fator` unidades base. Ex.: Arroz, pacote, 5 (kg). */
export interface Conversao {
  unidade: UnidadeConversivel;
  fator: Prisma.Decimal | number | string;
}

export interface RegrasDoItem {
  unidadeBase: UnidadeConversivel;
  conversoes: Conversao[];
}

/**
 * Quantidade na unidade base, com 3 casas (as da coluna), ou null se a unidade
 * não tem conversão para o item. Tenta, nesta ordem:
 *   1. a própria unidade base;
 *   2. a conversão cadastrada no item (pacote de arroz = 5 kg);
 *   3. o fator fixo da grandeza (500 g = 0,5 kg);
 *   4. os dois juntos: com 1 un = 0,15 kg, 1 dúzia = 12 un = 1,8 kg.
 */
export function converterParaBase(
  quantidade: number,
  informada: UnidadeConversivel,
  { unidadeBase, conversoes }: RegrasDoItem,
): Prisma.Decimal | null {
  const total = new Prisma.Decimal(quantidade);
  const arredondar = (valor: Prisma.Decimal) =>
    valor.toDecimalPlaces(3, Prisma.Decimal.ROUND_HALF_UP);

  if (informada.id === unidadeBase.id) return arredondar(total);

  const propria = conversoes.find((c) => c.unidade.id === informada.id);
  if (propria) return arredondar(total.times(propria.fator));

  const naBase = converterNaGrandeza(total, informada, unidadeBase);
  if (naBase) return arredondar(naBase);

  for (const { unidade, fator } of conversoes) {
    const intermediaria = converterNaGrandeza(total, informada, unidade);
    if (intermediaria) return arredondar(intermediaria.times(fator));
  }
  return null;
}

/** Entre unidades da mesma grandeza. Embalagens não têm fator fixo: null. */
function converterNaGrandeza(
  quantidade: Prisma.Decimal,
  de: UnidadeConversivel,
  para: UnidadeConversivel,
): Prisma.Decimal | null {
  if (de.grandeza !== para.grandeza || !de.fatorPadrao || !para.fatorPadrao) {
    return null;
  }
  // Multiplica antes de dividir, para não perder precisão.
  return quantidade.times(de.fatorPadrao).div(para.fatorPadrao);
}

/**
 * O que há de errado nas conversões de um item (vazio = tudo certo). Garante
 * que cada unidade tenha um único caminho até a unidade base.
 */
export function problemasNasConversoes({
  unidadeBase,
  conversoes,
}: RegrasDoItem): string[] {
  const problemas: string[] = [];
  const unidades = new Set<number>();
  const porGrandeza = new Map<string, string>();

  for (const { unidade } of conversoes) {
    const { id, nome, grandeza } = unidade;
    const equivalente = porGrandeza.get(grandeza);

    if (unidades.has(id)) {
      problemas.push(`${nome} aparece mais de uma vez`);
    } else if (id === unidadeBase.id) {
      problemas.push(`${nome} já é a unidade base do item`);
    } else if (grandeza !== 'EMBALAGEM') {
      if (grandeza === unidadeBase.grandeza) {
        problemas.push(
          `${nome} já converte automaticamente para ${unidadeBase.nome}`,
        );
      } else if (equivalente) {
        problemas.push(
          `${nome} já converte automaticamente a partir de ${equivalente}`,
        );
      } else {
        porGrandeza.set(grandeza, nome);
      }
    }
    unidades.add(id);
  }
  return problemas;
}
