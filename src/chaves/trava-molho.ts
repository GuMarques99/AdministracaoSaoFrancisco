import type { Prisma } from '../generated/prisma/client.js';

/**
 * Trava o molho até o fim da transação (SELECT ... FOR UPDATE). Empréstimos e
 * exclusões do mesmo molho passam a acontecer um de cada vez. Sem isso, duas
 * requisições simultâneas poderiam emprestar e excluir o mesmo molho: cada uma
 * conferiria as regras antes de enxergar o que a outra gravou.
 */
export async function travarMolho(
  tx: Prisma.TransactionClient,
  id: number,
): Promise<void> {
  await tx.$queryRaw`SELECT id FROM molhos WHERE id = ${id} FOR UPDATE`;
}
