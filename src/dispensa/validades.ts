// O que resta de cada validade: calculado a partir do histórico, nunca gravado.
// O operador não escolhe o lote na baixa. Supõe-se que sai primeiro o que não
// tem data e, depois, o que vence primeiro (FEFO). Assim o alerta erra para
// mais, o que é o mais prudente para comida.
import { Prisma, type TipoMovimentacao } from '../generated/prisma/client.js';

/** Validade como texto ("2027-01-10"); null = sem validade informada. */
export type Validade = string | null;

export interface ValidadeInformada {
  validade: string;
  /** Na unidade base, > 0. */
  quantidade: Prisma.Decimal;
}

export interface MovimentacaoComValidades {
  tipo: TipoMovimentacao;
  quantidade: Prisma.Decimal;
  quantidadeContada: Prisma.Decimal | null;
  /** ENTRADA: no máximo uma. INVENTARIO: uma por data contada. */
  validades: ValidadeInformada[];
}

export interface QuantidadePorValidade {
  validade: Validade;
  quantidade: Prisma.Decimal;
}

const ZERO = new Prisma.Decimal(0);

/**
 * Reparte o estoque físico entre as validades, da movimentação mais antiga
 * para a mais recente:
 * - ENTRADA soma à sua validade (ou ao que não tem data);
 * - BAIXA consome primeiro o que não tem data e, depois, a validade mais
 *   próxima. O que passar do que consta vira uma falta, descontada do que
 *   entrar depois, até uma contagem acertar o item;
 * - INVENTARIO com validades redefine o quadro: o contado de cada data, e o
 *   resto do total sem data. Sem validades, só lança a diferença: o que
 *   sobrou fica sem data, e o que faltou sai como numa baixa.
 * RESERVA e LIBERACAO não mudam o físico.
 *
 * Devolve só as quantidades positivas, com a validade mais próxima primeiro e
 * o que não tem data no fim. A soma é o físico, se ele não for negativo.
 */
export function calcularValidades(
  movimentacoes: MovimentacaoComValidades[],
): QuantidadePorValidade[] {
  const quadro = new Quadro();
  for (const m of movimentacoes) {
    switch (m.tipo) {
      case 'ENTRADA':
        quadro.somar(m.quantidade, m.validades);
        break;
      case 'BAIXA':
        quadro.consumir(m.quantidade);
        break;
      case 'INVENTARIO':
        quadro.contar(m.quantidadeContada ?? ZERO, m.validades);
        break;
      case 'RESERVA':
      case 'LIBERACAO':
        break;
    }
  }
  return quadro.listar();
}

class Quadro {
  private restante = new Map<Validade, Prisma.Decimal>();
  /** Saiu mais do que constava. */
  private falta = ZERO;

  somar(quantidade: Prisma.Decimal, validades: ValidadeInformada[]): void {
    let semData = quantidade;
    for (const { validade, quantidade: daData } of validades) {
      this.acrescentar(validade, daData);
      semData = semData.minus(daData);
    }
    if (semData.gt(0)) this.acrescentar(null, semData);
    this.cobrirFalta();
  }

  consumir(quantidade: Prisma.Decimal): void {
    let aConsumir = quantidade;
    for (const validade of this.ordemDeSaida()) {
      if (aConsumir.lte(0)) break;
      const disponivel = this.restante.get(validade)!;
      const consumido = Prisma.Decimal.min(disponivel, aConsumir);
      this.restante.set(validade, disponivel.minus(consumido));
      aConsumir = aConsumir.minus(consumido);
    }
    if (aConsumir.gt(0)) this.falta = this.falta.plus(aConsumir);
  }

  contar(contada: Prisma.Decimal, validades: ValidadeInformada[]): void {
    this.falta = ZERO;
    if (validades.length > 0) {
      this.restante.clear();
      this.somar(contada, validades);
      return;
    }
    const total = this.total();
    if (contada.gt(total)) this.acrescentar(null, contada.minus(total));
    else this.consumir(total.minus(contada));
  }

  listar(): QuantidadePorValidade[] {
    return [...this.restante]
      .map(([validade, quantidade]) => ({ validade, quantidade }))
      .filter(({ quantidade }) => quantidade.gt(0))
      .sort(maisProximaPrimeiro);
  }

  private acrescentar(validade: Validade, quantidade: Prisma.Decimal): void {
    this.restante.set(
      validade,
      quantidade.plus(this.restante.get(validade) ?? ZERO),
    );
  }

  /** A falta sai do que acabou de entrar, para o total bater com o físico. */
  private cobrirFalta(): void {
    if (this.falta.lte(0)) return;
    const falta = this.falta;
    this.falta = ZERO;
    this.consumir(falta);
  }

  private total(): Prisma.Decimal {
    return [...this.restante.values()].reduce((a, b) => a.plus(b), ZERO);
  }

  /** Sem data primeiro; depois, da validade mais próxima para a mais distante. */
  private ordemDeSaida(): Validade[] {
    const datas = [...this.restante.keys()]
      .filter((v): v is string => v !== null)
      .sort();
    return this.restante.has(null) ? [null, ...datas] : datas;
  }
}

function maisProximaPrimeiro(
  a: QuantidadePorValidade,
  b: QuantidadePorValidade,
): number {
  if (a.validade === b.validade) return 0;
  if (a.validade === null) return 1;
  if (b.validade === null) return -1;
  return a.validade < b.validade ? -1 : 1;
}
