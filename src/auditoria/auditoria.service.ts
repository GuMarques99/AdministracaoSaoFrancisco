import { Injectable } from '@nestjs/common';
import type {
  AcaoAuditoria,
  CanalOrigem,
  Prisma,
} from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';

/** Quem está agindo e por qual canal. usuarioId nulo = o próprio sistema. */
export interface Ator {
  usuarioId: number | null;
  canal: CanalOrigem;
}

/** Para operações que precisam de um usuário responsável (ex.: empréstimos). */
export function exigirUsuario({ usuarioId }: Ator): number {
  if (usuarioId === null) {
    throw new Error(
      'Operação exige um usuário: o sistema não pode registrá-la',
    );
  }
  return usuarioId;
}

export interface RegistroAuditoria {
  acao: AcaoAuditoria;
  /** Nome da tabela. Ex.: 'pessoas'. */
  entidade: string;
  entidadeId: number | bigint | string;
  dados?: { antes?: unknown; depois?: unknown };
}

/** Client do Prisma ou a transação em andamento (prisma.$transaction). */
type ClientePrisma =
  Pick<PrismaService, 'auditoria'> | Prisma.TransactionClient;

@Injectable()
export class AuditoriaService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Registra quem fez o quê. Passe `tx` quando estiver dentro de uma
   * transação, para que a auditoria seja gravada (ou desfeita) junto
   * com a operação.
   */
  async registrar(
    ator: Ator,
    registro: RegistroAuditoria,
    tx: ClientePrisma = this.prisma,
  ): Promise<void> {
    await tx.auditoria.create({
      data: {
        usuarioId: ator.usuarioId,
        canal: ator.canal,
        acao: registro.acao,
        entidade: registro.entidade,
        entidadeId: String(registro.entidadeId),
        dados:
          registro.dados === undefined ? undefined : paraJson(registro.dados),
      },
    });
  }
}

/**
 * Converte para um valor JSON válido: BigInt vira texto, e Date e Decimal
 * usam o próprio toJSON (ISO e texto).
 */
export function paraJson(valor: unknown): Prisma.InputJsonValue {
  return JSON.parse(
    JSON.stringify(valor, (_chave, v: unknown) =>
      typeof v === 'bigint' ? v.toString() : v,
    ),
  ) as Prisma.InputJsonValue;
}
