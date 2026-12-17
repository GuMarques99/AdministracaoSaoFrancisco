import { ConflictException, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';

/** Pessoas excluídas não podem receber empréstimos nem ser donas de molhos. */
export async function exigirPessoaAtiva(
  tx: Prisma.TransactionClient,
  id: number,
): Promise<void> {
  const pessoa = await tx.pessoa.findUnique({ where: { id } });
  if (!pessoa) throw new NotFoundException('Pessoa não encontrada');
  if (!pessoa.ativo) {
    throw new ConflictException(
      `${pessoa.nome} está com o cadastro excluído: reative-o antes`,
    );
  }
}
