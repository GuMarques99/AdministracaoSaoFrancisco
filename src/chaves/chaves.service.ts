import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { type Ator, AuditoriaService } from '../auditoria/auditoria.service.js';
import type { Chave, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AtualizarChaveDto, CriarChaveDto } from './chave.dto.js';
import { travarMolho } from './trava-molho.js';

const ENTIDADE = 'chaves';

/** Chaves de um molho. Para consultá-las, use o MolhosService. */
@Injectable()
export class ChavesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaService,
  ) {}

  criar(ator: Ator, molhoId: number, dados: CriarChaveDto): Promise<Chave> {
    return this.prisma.$transaction(async (tx) => {
      const molho = await tx.molho.findUnique({ where: { id: molhoId } });
      if (!molho) throw new NotFoundException('Molho não encontrado');
      if (!molho.ativo) {
        throw new ConflictException('O molho está excluído: reative-o antes');
      }
      const chave = await tx.chave.create({
        data: { ...paraColunas(dados), molhoId },
      });
      await this.auditoria.registrar(
        ator,
        {
          acao: 'CRIAR',
          entidade: ENTIDADE,
          entidadeId: chave.id,
          dados: { depois: chave },
        },
        tx,
      );
      return chave;
    });
  }

  atualizar(ator: Ator, id: number, dados: AtualizarChaveDto): Promise<Chave> {
    return this.prisma.$transaction(async (tx) => {
      const antes = exigir(await tx.chave.findUnique({ where: { id } }));
      return this.gravar(tx, ator, 'ATUALIZAR', antes, paraColunas(dados));
    });
  }

  /** Exclusão lógica. Recusa se a chave está emprestada avulsa. */
  async inativar(ator: Ator, id: number): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const { molhoId } = exigir(await tx.chave.findUnique({ where: { id } }));
      await travarMolho(tx, molhoId);
      const antes = exigir(await tx.chave.findUnique({ where: { id } }));
      if (!antes.ativo) return;

      const emAberto = await tx.emprestimoChave.count({
        where: { chaveId: id, devolvidoEm: null },
      });
      if (emAberto > 0) {
        throw new ConflictException(
          'A chave está emprestada: registre a devolução antes',
        );
      }
      await this.gravar(tx, ator, 'EXCLUIR', antes, { ativo: false });
    });
  }

  /** Desfaz a exclusão lógica. */
  reativar(ator: Ator, id: number): Promise<Chave> {
    return this.prisma.$transaction(async (tx) => {
      const antes = exigir(await tx.chave.findUnique({ where: { id } }));
      if (antes.ativo) return antes;
      return this.gravar(tx, ator, 'ATUALIZAR', antes, { ativo: true });
    });
  }

  /** Atualiza e audita (antes/depois) na mesma transação. */
  private async gravar(
    tx: Prisma.TransactionClient,
    ator: Ator,
    acao: 'ATUALIZAR' | 'EXCLUIR',
    antes: Chave,
    data: Prisma.ChaveUpdateInput,
  ): Promise<Chave> {
    const depois = await tx.chave.update({ where: { id: antes.id }, data });
    await this.auditoria.registrar(
      ator,
      {
        acao,
        entidade: ENTIDADE,
        entidadeId: antes.id,
        dados: { antes, depois },
      },
      tx,
    );
    return depois;
  }
}

function exigir<T>(chave: T | null): T {
  if (!chave) throw new NotFoundException('Chave não encontrada');
  return chave;
}

/** Descrição em branco é gravada como nula. */
function paraColunas<T extends AtualizarChaveDto>(dados: T): T {
  return dados.descricao === '' ? { ...dados, descricao: null } : dados;
}
