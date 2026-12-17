import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { resumirUnidade, type UnidadeDto } from './unidade.dto.js';

/** Só consulta: as unidades são mantidas pelo seed. */
@Injectable()
export class UnidadesService {
  constructor(private readonly prisma: PrismaService) {}

  async listar(): Promise<UnidadeDto[]> {
    const unidades = await this.prisma.unidade.findMany({
      include: { apelidos: { orderBy: { apelido: 'asc' } } },
      orderBy: [{ grandeza: 'asc' }, { nome: 'asc' }],
    });
    return unidades.map((u) => ({
      ...resumirUnidade(u),
      grandeza: u.grandeza,
      fatorPadrao: u.fatorPadrao?.toNumber() ?? null,
      apelidos: u.apelidos.map((a) => a.apelido),
    }));
  }
}
