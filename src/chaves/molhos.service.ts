import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { type Ator, AuditoriaService } from '../auditoria/auditoria.service.js';
import { filtroAtivo } from '../common/situacao.js';
import { normalizarTermo } from '../common/texto.js';
import type { Molho, Prisma } from '../generated/prisma/client.js';
import { exigirPessoaAtiva } from '../pessoas/pessoa-ativa.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  type AtualizarMolhoDto,
  type CriarMolhoDto,
  DETALHES_MOLHO,
  type FiltroMolhosDto,
  type MolhoDto,
  paraMolhoDto,
} from './molho.dto.js';
import { travarMolho } from './trava-molho.js';

const ENTIDADE = 'molhos';

@Injectable()
export class MolhosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditoria: AuditoriaService,
  ) {}

  async listar({ busca, situacao }: FiltroMolhosDto = {}): Promise<MolhoDto[]> {
    const molhos = await this.prisma.molho.findMany({
      where: { ativo: filtroAtivo(situacao) },
      include: DETALHES_MOLHO,
      orderBy: { nome: 'asc' },
    });
    const dtos = molhos.map(paraMolhoDto);
    if (!busca) return dtos;

    // Em memória, para ignorar acentos (como em PessoasService).
    const termo = normalizarTermo(busca);
    const contem = (texto: string) => normalizarTermo(texto).includes(termo);
    return dtos.filter(
      (m) =>
        contem(m.nome) ||
        m.chaves.some((c) => c.ativo && contem(c.identificacao)),
    );
  }

  buscar(id: number): Promise<MolhoDto> {
    return detalhar(this.prisma, id);
  }

  criar(ator: Ator, dados: CriarMolhoDto): Promise<MolhoDto> {
    return this.prisma.$transaction(async (tx) => {
      if (dados.donoId) await exigirPessoaAtiva(tx, dados.donoId);
      const molho = await tx.molho.create({ data: paraColunas(dados) });
      await this.auditoria.registrar(
        ator,
        {
          acao: 'CRIAR',
          entidade: ENTIDADE,
          entidadeId: molho.id,
          dados: { depois: molho },
        },
        tx,
      );
      return detalhar(tx, molho.id);
    });
  }

  atualizar(
    ator: Ator,
    id: number,
    dados: AtualizarMolhoDto,
  ): Promise<MolhoDto> {
    return this.prisma.$transaction(async (tx) => {
      const antes = exigir(await tx.molho.findUnique({ where: { id } }));
      if (dados.donoId) await exigirPessoaAtiva(tx, dados.donoId);
      await this.gravar(tx, ator, 'ATUALIZAR', antes, paraColunas(dados));
      return detalhar(tx, id);
    });
  }

  /** Exclusão lógica. Recusa se o molho ou uma de suas chaves está fora. */
  async inativar(ator: Ator, id: number): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await travarMolho(tx, id);
      const antes = exigir(await tx.molho.findUnique({ where: { id } }));
      if (!antes.ativo) return;

      const emAberto = await tx.emprestimoChave.count({
        where: {
          devolvidoEm: null,
          OR: [{ molhoId: id }, { chave: { molhoId: id } }],
        },
      });
      if (emAberto > 0) {
        throw new ConflictException(
          'O molho ou uma de suas chaves está emprestado: registre a devolução antes',
        );
      }
      await this.gravar(tx, ator, 'EXCLUIR', antes, { ativo: false });
    });
  }

  /** Desfaz a exclusão lógica. */
  reativar(ator: Ator, id: number): Promise<MolhoDto> {
    return this.prisma.$transaction(async (tx) => {
      const antes = exigir(await tx.molho.findUnique({ where: { id } }));
      if (!antes.ativo) {
        // O dono pode ter sido excluído enquanto o molho estava inativo.
        if (antes.donoId) await exigirPessoaAtiva(tx, antes.donoId);
        await this.gravar(tx, ator, 'ATUALIZAR', antes, { ativo: true });
      }
      return detalhar(tx, id);
    });
  }

  /** Atualiza e audita (antes/depois) na mesma transação. */
  private async gravar(
    tx: Prisma.TransactionClient,
    ator: Ator,
    acao: 'ATUALIZAR' | 'EXCLUIR',
    antes: Molho,
    data: Prisma.MolhoUncheckedUpdateInput,
  ): Promise<void> {
    const depois = await tx.molho.update({ where: { id: antes.id }, data });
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
  }
}

async function detalhar(
  cliente: Pick<Prisma.TransactionClient, 'molho'>,
  id: number,
): Promise<MolhoDto> {
  return paraMolhoDto(
    exigir(
      await cliente.molho.findUnique({
        where: { id },
        include: DETALHES_MOLHO,
      }),
    ),
  );
}

function exigir<T>(molho: T | null): T {
  if (!molho) throw new NotFoundException('Molho não encontrado');
  return molho;
}

/** Descrição em branco é gravada como nula. */
function paraColunas<T extends AtualizarMolhoDto>(dados: T): T {
  return dados.descricao === '' ? { ...dados, descricao: null } : dados;
}
