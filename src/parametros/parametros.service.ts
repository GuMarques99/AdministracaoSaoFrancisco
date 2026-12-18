import { Injectable } from '@nestjs/common';
import { type Ator, AuditoriaService } from '../auditoria/auditoria.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  type AtualizarParametrosDto,
  type ParametrosDto,
  paraParametrosDto,
} from './parametros.dto.js';

/** A tabela tem uma linha só, criada pela migration. */
const ID = 1;

type Cliente = Pick<Prisma.TransactionClient, 'parametros'>;

/** Ajustes do sistema que o ADMIN altera sem mexer no código. */
@Injectable()
export class ParametrosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaService,
  ) {}

  buscar(cliente: Cliente = this.prisma): Promise<ParametrosDto> {
    return ler(cliente);
  }

  atualizar(ator: Ator, dados: AtualizarParametrosDto): Promise<ParametrosDto> {
    return this.prisma.$transaction(async (tx) => {
      // Trava a linha: duas alterações simultâneas não se sobrepõem na auditoria.
      await tx.$queryRaw`SELECT id FROM parametros WHERE id = ${ID} FOR UPDATE`;
      const antes = await ler(tx);
      const depois = paraParametrosDto(
        await tx.parametros.update({ where: { id: ID }, data: dados }),
      );
      await this.auditoria.registrar(
        ator,
        {
          acao: 'ATUALIZAR',
          entidade: 'parametros',
          entidadeId: ID,
          dados: { antes, depois },
        },
        tx,
      );
      return depois;
    });
  }
}

async function ler(cliente: Cliente): Promise<ParametrosDto> {
  const parametros = await cliente.parametros.findUnique({ where: { id: ID } });
  if (!parametros) {
    throw new Error('Linha de parâmetros ausente: rode as migrations');
  }
  return paraParametrosDto(parametros);
}
