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
import { exigirPrazoFuturo, filtroEmprestimo } from '../common/emprestimo.js';
import { ErroValidacao } from '../common/erros/erro-validacao.js';
import type { Prisma } from '../generated/prisma/client.js';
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

  emprestar(ator: Ator, dados: EmprestarChaveDto): Promise<EmprestimoChaveDto> {
    const { molhoId, chaveId, pessoaId, devolucaoPrevista } = dados;
    const registradoPorId = exigirUsuario(ator);

    return this.prisma.$transaction(async (tx) => {
      const agora = new Date();
      exigirPrazoFuturo(devolucaoPrevista, agora);
      if (molhoId && !chaveId) await exigirMolhoLivre(tx, molhoId);
      else if (chaveId && !molhoId) await exigirChaveLivre(tx, chaveId);
      else throw erroDeAlvo();
      await exigirPessoaAtiva(tx, pessoaId);

      const depois = await tx.emprestimoChave.create({
        data: {
          molhoId,
          chaveId,
          pessoaId,
          registradoPorId,
          emprestadoEm: agora,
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

  devolver(ator: Ator, id: number): Promise<EmprestimoChaveDto> {
    const devolucaoRegistradaPorId = exigirUsuario(ator);

    return this.prisma.$transaction(async (tx) => {
      // Trava o empréstimo: duas devoluções simultâneas não passam.
      await tx.$queryRaw`SELECT id FROM emprestimos_chave WHERE id = ${id} FOR UPDATE`;
      const antes = exigir(
        await tx.emprestimoChave.findUnique({ where: { id } }),
      );
      if (antes.devolvidoEm) {
        throw new ConflictException('A devolução já foi registrada');
      }
      const depois = await tx.emprestimoChave.update({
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

/**
 * Molho inteiro: não pode estar emprestado. Se uma chave dele está fora,
 * emprestada avulsa, o molho sai sem ela.
 */
async function exigirMolhoLivre(
  tx: Prisma.TransactionClient,
  id: number,
): Promise<void> {
  await travarMolho(tx, id);
  const molho = await tx.molho.findUnique({ where: { id } });
  if (!molho) throw new NotFoundException('Molho não encontrado');
  if (!molho.ativo) throw new ConflictException('O molho está excluído');

  const aberto = await tx.emprestimoChave.findFirst({
    where: { devolvidoEm: null, molhoId: id },
    include: { pessoa: true },
  });
  if (aberto) {
    throw new ConflictException(
      `O molho já está emprestado para ${aberto.pessoa.nome}`,
    );
  }
}

/** Chave avulsa: nem ela nem o molho inteiro podem estar emprestados. */
async function exigirChaveLivre(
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

  const aberto = await tx.emprestimoChave.findFirst({
    where: {
      devolvidoEm: null,
      OR: [{ chaveId: id }, { molhoId: chave.molhoId }],
    },
    include: DETALHES_EMPRESTIMO,
  });
  if (!aberto) return;
  throw new ConflictException(
    aberto.chave
      ? `A chave já está emprestada para ${aberto.pessoa.nome}`
      : `O molho desta chave está emprestado para ${aberto.pessoa.nome}`,
  );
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
