import { normalizarTermo } from '../common/texto.js';
import type { Prisma } from '../generated/prisma/client.js';

type Cliente = Pick<Prisma.TransactionClient, '$queryRaw'>;

/**
 * Trava os itens citados até o fim da transação (SELECT ... FOR UPDATE), para
 * que entrada, baixa, contagem e alteração do cadastro do mesmo item aconteçam
 * uma de cada vez. Sem isso, duas contagens simultâneas lançariam a mesma
 * diferença duas vezes. A ordem por id evita que duas operações se esperem
 * mutuamente (deadlock).
 */
export async function travarItens(
  tx: Cliente,
  textos: string[],
): Promise<void> {
  const termos = textos.map(normalizarTermo);
  await tx.$queryRaw`
    SELECT id FROM itens_catalogo
    WHERE id IN (SELECT item_id FROM item_apelidos WHERE apelido = ANY(${termos}))
    ORDER BY id FOR UPDATE`;
}

/** Como travarItens, para quem já sabe os ids (ex.: os itens de uma lista). */
export async function travarItensPorId(
  tx: Cliente,
  ids: number[],
): Promise<void> {
  if (ids.length === 0) return;
  await tx.$queryRaw`
    SELECT id FROM itens_catalogo WHERE id = ANY(${ids}) ORDER BY id FOR UPDATE`;
}

/** Trava o catálogo inteiro, para um inventário completo. */
export async function travarTodosOsItens(tx: Cliente): Promise<void> {
  await tx.$queryRaw`SELECT id FROM itens_catalogo ORDER BY id FOR UPDATE`;
}
