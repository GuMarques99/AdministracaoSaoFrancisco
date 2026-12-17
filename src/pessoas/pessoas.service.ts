import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { type Ator, AuditoriaService } from '../auditoria/auditoria.service.js';
import { filtroAtivo } from '../common/situacao.js';
import { normalizarTermo } from '../common/texto.js';
import type { Pessoa, Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  AtualizarPessoaDto,
  CriarPessoaDto,
  FiltroPessoasDto,
} from './pessoa.dto.js';

const ENTIDADE = 'pessoas';

@Injectable()
export class PessoasService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaService,
  ) {}

  async listar({ busca, situacao }: FiltroPessoasDto = {}): Promise<Pessoa[]> {
    const pessoas = await this.prisma.pessoa.findMany({
      where: { ativo: filtroAtivo(situacao) },
      orderBy: [{ nome: 'asc' }, { id: 'asc' }],
    });
    // Filtra em memória para ignorar acentos ("jose" acha "José") sem depender
    // de extensão do Postgres. O cadastro é pequeno (uma comunidade).
    return busca ? pessoas.filter(criarFiltro(busca)) : pessoas;
  }

  async buscar(id: number): Promise<Pessoa> {
    return exigir(await this.prisma.pessoa.findUnique({ where: { id } }));
  }

  criar(ator: Ator, dados: CriarPessoaDto): Promise<Pessoa> {
    return this.prisma.$transaction(async (tx) => {
      const pessoa = await tx.pessoa.create({ data: paraColunas(dados) });
      await this.auditoria.registrar(
        ator,
        {
          acao: 'CRIAR',
          entidade: ENTIDADE,
          entidadeId: pessoa.id,
          dados: { depois: pessoa },
        },
        tx,
      );
      return pessoa;
    });
  }

  atualizar(ator: Ator, id: number, dados: AtualizarPessoaDto) {
    return this.prisma.$transaction(async (tx) => {
      const antes = exigir(await tx.pessoa.findUnique({ where: { id } }));
      return this.gravar(tx, ator, 'ATUALIZAR', antes, paraColunas(dados));
    });
  }

  /**
   * Exclusão lógica (ativo = false). Recusa quem ainda está com algo da
   * comunidade: a pessoa sumiria das buscas com a pendência em aberto.
   */
  async inativar(ator: Ator, id: number): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const { _count: pendencias, ...antes } = exigir(
        await tx.pessoa.findUnique({
          where: { id },
          include: {
            _count: {
              select: {
                molhos: { where: { ativo: true } },
                emprestimosChave: { where: { devolvidoEm: null } },
                emprestimosItem: { where: { devolvidoEm: null } },
              },
            },
          },
        }),
      );
      if (!antes.ativo) return;

      if (pendencias.emprestimosChave + pendencias.emprestimosItem > 0) {
        throw new ConflictException(
          'A pessoa tem empréstimos em aberto: registre a devolução antes',
        );
      }
      if (pendencias.molhos > 0) {
        throw new ConflictException(
          'A pessoa é dona de um molho de chaves: troque o dono antes',
        );
      }
      await this.gravar(tx, ator, 'EXCLUIR', antes, { ativo: false });
    });
  }

  /** Desfaz a exclusão lógica. */
  reativar(ator: Ator, id: number): Promise<Pessoa> {
    return this.prisma.$transaction(async (tx) => {
      const antes = exigir(await tx.pessoa.findUnique({ where: { id } }));
      if (antes.ativo) return antes;
      return this.gravar(tx, ator, 'ATUALIZAR', antes, { ativo: true });
    });
  }

  /** Atualiza e audita (antes/depois) na mesma transação. */
  private async gravar(
    tx: Prisma.TransactionClient,
    ator: Ator,
    acao: 'ATUALIZAR' | 'EXCLUIR',
    antes: Pessoa,
    data: Prisma.PessoaUpdateInput,
  ): Promise<Pessoa> {
    const depois = await tx.pessoa.update({ where: { id: antes.id }, data });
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

function exigir<T>(pessoa: T | null): T {
  if (!pessoa) throw new NotFoundException('Pessoa não encontrada');
  return pessoa;
}

/** Observação em branco é gravada como nula. */
function paraColunas<T extends AtualizarPessoaDto>(dados: T): T {
  return dados.observacao === '' ? { ...dados, observacao: null } : dados;
}

/** Se a busca parece um telefone (mesmo com máscara), compara os dígitos. */
function criarFiltro(busca: string): (pessoa: Pessoa) => boolean {
  if (/\d/.test(busca) && /^[\d\s()+-]+$/.test(busca)) {
    const digitos = busca.replace(/\D/g, '');
    return (p) => p.telefone.includes(digitos);
  }
  const termo = normalizarTermo(busca);
  return (p) => normalizarTermo(p.nome).includes(termo);
}
