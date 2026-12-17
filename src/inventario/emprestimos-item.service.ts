import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  type Ator,
  AuditoriaService,
  exigirUsuario,
} from '../auditoria/auditoria.service.js';
import { exigirDatasValidas, filtroEmprestimo } from '../common/emprestimo.js';
import type { Prisma } from '../generated/prisma/client.js';
import { exigirPessoaAtiva } from '../pessoas/pessoa-ativa.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  DETALHES_EMPRESTIMO,
  type EmprestarItemDto,
  type EmprestimoItemDto,
  type FiltroEmprestimosItemDto,
  paraEmprestimoDto,
} from './emprestimo-item.dto.js';
import { travarItemAtivo } from './trava-item.js';

const ENTIDADE = 'emprestimos_item';

@Injectable()
export class EmprestimosItemService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaService,
  ) {}

  /** Em aberto: o prazo mais próximo primeiro. Histórico: o mais recente. */
  async listar({
    situacao = 'ABERTO',
    pessoaId,
    itemId,
  }: FiltroEmprestimosItemDto = {}): Promise<EmprestimoItemDto[]> {
    const emAberto = situacao === 'ABERTO' || situacao === 'ATRASADO';
    const emprestimos = await this.prisma.emprestimoItem.findMany({
      where: {
        ...filtroEmprestimo(situacao),
        pessoaId,
        itemPatrimonioId: itemId,
      },
      include: DETALHES_EMPRESTIMO,
      orderBy: emAberto
        ? [{ devolucaoPrevista: 'asc' }, { id: 'asc' }]
        : [{ emprestadoEm: 'desc' }, { id: 'desc' }],
    });
    return emprestimos.map(paraEmprestimoDto);
  }

  async buscar(id: number): Promise<EmprestimoItemDto> {
    return paraEmprestimoDto(
      exigir(
        await this.prisma.emprestimoItem.findUnique({
          where: { id },
          include: DETALHES_EMPRESTIMO,
        }),
      ),
    );
  }

  /**
   * Não confere o saldo: quem registra um empréstimo está contando o que já
   * aconteceu. Se passar do total, o disponível do item fica negativo e mostra
   * que o cadastro precisa de acerto.
   */
  emprestar(ator: Ator, dados: EmprestarItemDto): Promise<EmprestimoItemDto> {
    const { itemId, pessoaId, quantidade = 1, devolucaoPrevista } = dados;
    const registradoPorId = exigirUsuario(ator);

    return this.prisma.$transaction(async (tx) => {
      const agora = new Date();
      const emprestadoEm = dados.emprestadoEm ?? agora;
      exigirDatasValidas(emprestadoEm, devolucaoPrevista, agora);
      await travarItemAtivo(tx, itemId);
      await exigirPessoaAtiva(tx, pessoaId);

      const depois = await tx.emprestimoItem.create({
        data: {
          itemPatrimonioId: itemId,
          pessoaId,
          quantidade,
          registradoPorId,
          emprestadoEm,
          devolucaoPrevista,
          observacao: dados.observacao || null,
        },
      });
      await this.auditoria.registrar(
        ator,
        {
          acao: 'CRIAR',
          entidade: ENTIDADE,
          entidadeId: depois.id,
          dados: { depois },
        },
        tx,
      );
      return detalhar(tx, depois.id);
    });
  }

  /** A devolução é sempre da quantidade toda. */
  devolver(ator: Ator, id: number): Promise<EmprestimoItemDto> {
    const devolucaoRegistradaPorId = exigirUsuario(ator);

    return this.prisma.$transaction(async (tx) => {
      // Trava o empréstimo: duas devoluções simultâneas não passam.
      await tx.$queryRaw`SELECT id FROM emprestimos_item WHERE id = ${id} FOR UPDATE`;
      const antes = exigir(
        await tx.emprestimoItem.findUnique({ where: { id } }),
      );
      if (antes.devolvidoEm) {
        throw new ConflictException('A devolução já foi registrada');
      }
      const depois = await tx.emprestimoItem.update({
        where: { id },
        data: { devolvidoEm: new Date(), devolucaoRegistradaPorId },
      });
      await this.auditoria.registrar(
        ator,
        {
          acao: 'ATUALIZAR',
          entidade: ENTIDADE,
          entidadeId: id,
          dados: { antes, depois },
        },
        tx,
      );
      return detalhar(tx, id);
    });
  }
}

async function detalhar(
  tx: Prisma.TransactionClient,
  id: number,
): Promise<EmprestimoItemDto> {
  return paraEmprestimoDto(
    await tx.emprestimoItem.findUniqueOrThrow({
      where: { id },
      include: DETALHES_EMPRESTIMO,
    }),
  );
}

function exigir<T>(emprestimo: T | null): T {
  if (!emprestimo) throw new NotFoundException('Empréstimo não encontrado');
  return emprestimo;
}
