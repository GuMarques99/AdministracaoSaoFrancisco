import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AlertaEstoque, FiltroEstoqueDto } from './estoque.dto.js';
import { ItensCatalogoService } from './itens-catalogo.service.js';
import type { SaldoEstoqueDto } from './saldo-estoque.dto.js';
import { consultarSaldos } from './saldo-estoque.js';

const TEM_ALERTA: Record<AlertaEstoque, (s: SaldoEstoqueDto) => boolean> = {
  ABAIXO_DO_MINIMO: (s) => s.abaixoDoMinimo,
  PRECISA_ACERTO: (s) => s.precisaAcerto,
};

/** Consulta do saldo: o que há, o que está reservado e o que está livre. */
@Injectable()
export class EstoqueService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly itens: ItensCatalogoService,
  ) {}

  async listar({ alerta, ...filtro }: FiltroEstoqueDto = {}): Promise<
    SaldoEstoqueDto[]
  > {
    const itens = await this.itens.listar(filtro);
    const saldos = await consultarSaldos(this.prisma, {
      id: { in: itens.map((i) => i.id) },
    });
    return alerta ? saldos.filter(TEM_ALERTA[alerta]) : saldos;
  }

  async buscar(itemId: number): Promise<SaldoEstoqueDto> {
    const saldos = await consultarSaldos(this.prisma, { id: itemId });
    if (saldos.length === 0) throw new NotFoundException('Item não encontrado');
    return saldos[0];
  }
}
