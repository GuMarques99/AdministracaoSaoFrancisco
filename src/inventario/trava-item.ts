import { ConflictException, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';

/**
 * Trava o item até o fim da transação (SELECT ... FOR UPDATE). Empréstimo,
 * exclusão, movimentação e contagem do mesmo item passam a acontecer um de
 * cada vez. Sem isso, duas contagens simultâneas lançariam a mesma diferença
 * duas vezes: cada uma somaria o total antes de enxergar a outra.
 */
export async function travarItem(
  tx: Prisma.TransactionClient,
  id: number,
): Promise<void> {
  await tx.$queryRaw`SELECT id FROM itens_patrimonio WHERE id = ${id} FOR UPDATE`;
}

/** Trava o item e confere se ele aceita registros novos. */
export async function travarItemAtivo(
  tx: Prisma.TransactionClient,
  id: number,
): Promise<void> {
  await travarItem(tx, id);
  const item = await tx.itemPatrimonio.findUnique({ where: { id } });
  if (!item) throw new NotFoundException('Item não encontrado');
  if (!item.ativo) throw new ConflictException('O item está excluído');
}
