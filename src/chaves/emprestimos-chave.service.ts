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
import { ErroValidacao } from '../common/erros/erro-validacao.js';
import type { EmprestimoChave, Prisma } from '../generated/prisma/client.js';
import { exigirPessoaAtiva } from '../pessoas/pessoa-ativa.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  DETALHES_EMPRESTIMO,
  type EmprestarChaveDto,
  type EmprestimoChaveDto,
  type FiltroEmprestimosChaveDto,
  paraEmprestimoDto,
} from './emprestimo-chave.dto.js';
import { travarMolho } from './trava-molho.js';

const ENTIDADE = 'emprestimos_chave';

@Injectable()
export class EmprestimosChaveService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaService,
  ) {}

  /** Em aberto: o prazo mais próximo primeiro. Histórico: o mais recente. */
  async listar({
    situacao = 'ABERTO',
    pessoaId,
    molhoId,
  }: FiltroEmprestimosChaveDto = {}): Promise<EmprestimoChaveDto[]> {
    const emAberto = situacao === 'ABERTO' || situacao === 'ATRASADO';
    const emprestimos = await this.prisma.emprestimoChave.findMany({
      where: {
        ...filtroEmprestimo(situacao),
        pessoaId,
        OR: molhoId ? [{ molhoId }, { chave: { molhoId } }] : undefined,
      },
      include: DETALHES_EMPRESTIMO,
      orderBy: emAberto
        ? [{ devolucaoPrevista: 'asc' }, { id: 'asc' }]
        : [{ emprestadoEm: 'desc' }, { id: 'desc' }],
    });
    return emprestimos.map(paraEmprestimoDto);
  }

  async buscar(id: number): Promise<EmprestimoChaveDto> {
    return paraEmprestimoDto(
      exigir(
        await this.prisma.emprestimoChave.findUnique({
          where: { id },
          include: DETALHES_EMPRESTIMO,
        }),
      ),
    );
  }

  /**
   * Não recusa o que já está emprestado: se a mesma coisa (o molho ou a chave)
   * passou de uma pessoa para outra, o empréstimo anterior é encerrado. Uma
   * chave avulsa e o molho dela são coisas diferentes: os dois ficam em aberto.
   */
  emprestar(ator: Ator, dados: EmprestarChaveDto): Promise<EmprestimoChaveDto> {
    const { molhoId, chaveId, pessoaId, devolucaoPrevista } = dados;
    const registradoPorId = exigirUsuario(ator);

    return this.prisma.$transaction(async (tx) => {
      if (molhoId && !chaveId) await travarMolhoAtivo(tx, molhoId);
      else if (chaveId && !molhoId) await travarChaveAtiva(tx, chaveId);
      else throw erroDeAlvo();
      await exigirPessoaAtiva(tx, pessoaId);

      // Depois da trava: em pedidos simultâneos, a ordem das datas é a da fila.
      const agora = new Date();
      const emprestadoEm = dados.emprestadoEm ?? agora;
      exigirDatasValidas(emprestadoEm, devolucaoPrevista, agora);

      const aberto = await travarEmprestimoAberto(tx, { molhoId, chaveId });
      // Registro atrasado de algo anterior ao empréstimo em aberto: quem está
      // com o molho ou a chave não muda, e o novo já nasce encerrado.
      const anterior = aberto !== null && emprestadoEm < aberto.emprestadoEm;
      if (aberto && !anterior) {
        await this.encerrar(tx, ator, aberto, emprestadoEm);
      }

      const depois = await tx.emprestimoChave.create({
        data: {
          molhoId,
          chaveId,
          pessoaId,
          registradoPorId,
          emprestadoEm,
          devolucaoPrevista,
          observacao: dados.observacao || null,
          ...(anterior && {
            devolvidoEm: aberto.emprestadoEm,
            devolucaoRegistradaPorId: registradoPorId,
          }),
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

  devolver(ator: Ator, id: number): Promise<EmprestimoChaveDto> {
    return this.prisma.$transaction(async (tx) => {
      // Trava o empréstimo: duas devoluções simultâneas não passam.
      await tx.$queryRaw`SELECT id FROM emprestimos_chave WHERE id = ${id} FOR UPDATE`;
      const antes = exigir(
        await tx.emprestimoChave.findUnique({ where: { id } }),
      );
      if (antes.devolvidoEm) {
        throw new ConflictException('A devolução já foi registrada');
      }
      await this.encerrar(tx, ator, antes, new Date());
      return detalhar(tx, id);
    });
  }

  /** Grava a devolução e audita (antes/depois) na mesma transação. */
  private async encerrar(
    tx: Prisma.TransactionClient,
    ator: Ator,
    antes: EmprestimoChave,
    devolvidoEm: Date,
  ): Promise<void> {
    const depois = await tx.emprestimoChave.update({
      where: { id: antes.id },
      data: { devolvidoEm, devolucaoRegistradaPorId: exigirUsuario(ator) },
    });
    await this.auditoria.registrar(
      ator,
      {
        acao: 'ATUALIZAR',
        entidade: ENTIDADE,
        entidadeId: antes.id,
        dados: { antes, depois },
      },
      tx,
    );
  }
}

async function travarMolhoAtivo(
  tx: Prisma.TransactionClient,
  id: number,
): Promise<void> {
  await travarMolho(tx, id);
  const molho = await tx.molho.findUnique({ where: { id } });
  if (!molho) throw new NotFoundException('Molho não encontrado');
  if (!molho.ativo) throw new ConflictException('O molho está excluído');
}

/** Trava o molho da chave: empréstimos e exclusões usam a mesma trava. */
async function travarChaveAtiva(
  tx: Prisma.TransactionClient,
  id: number,
): Promise<void> {
  // A primeira leitura só descobre o molho; as regras valem depois da trava.
  const ler = async () => {
    const chave = await tx.chave.findUnique({
      where: { id },
      include: { molho: true },
    });
    if (!chave) throw new NotFoundException('Chave não encontrada');
    return chave;
  };
  await travarMolho(tx, (await ler()).molhoId);
  const chave = await ler();
  if (!chave.ativo) throw new ConflictException('A chave está excluída');
  if (!chave.molho.ativo) {
    throw new ConflictException('O molho da chave está excluído');
  }
}

/**
 * Empréstimo em aberto do próprio molho ou da própria chave. Também trava a
 * linha, para não concorrer com uma devolução registrada ao mesmo tempo.
 */
async function travarEmprestimoAberto(
  tx: Prisma.TransactionClient,
  { molhoId, chaveId }: Pick<EmprestarChaveDto, 'molhoId' | 'chaveId'>,
): Promise<EmprestimoChave | null> {
  await tx.$queryRaw`
    SELECT id FROM emprestimos_chave
    WHERE devolvido_em IS NULL
      AND (molho_id = ${molhoId ?? null} OR chave_id = ${chaveId ?? null})
    FOR UPDATE`;
  return tx.emprestimoChave.findFirst({
    where: { devolvidoEm: null, ...(molhoId ? { molhoId } : { chaveId }) },
  });
}

async function detalhar(
  tx: Prisma.TransactionClient,
  id: number,
): Promise<EmprestimoChaveDto> {
  return paraEmprestimoDto(
    await tx.emprestimoChave.findUniqueOrThrow({
      where: { id },
      include: DETALHES_EMPRESTIMO,
    }),
  );
}

function exigir<T>(emprestimo: T | null): T {
  if (!emprestimo) throw new NotFoundException('Empréstimo não encontrado');
  return emprestimo;
}

function erroDeAlvo(): ErroValidacao {
  return new ErroValidacao([
    {
      campo: 'molhoId',
      problemas: ['informe molhoId ou chaveId (apenas um dos dois)'],
    },
  ]);
}
