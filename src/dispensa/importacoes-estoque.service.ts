import { HttpException, Injectable } from '@nestjs/common';
import type { Ator } from '../auditoria/auditoria.service.js';
import type { DetalheErroDto } from '../common/erros/erro-resposta.dto.js';
import { ErroValidacao } from '../common/erros/erro-validacao.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type {
  ImportacaoRegistradaDto,
  ImportarEstoqueDto,
  TipoImportacao,
} from './importacao-estoque.dto.js';
import {
  InventariosEstoqueService,
  mensagemItemRepetido,
  TEMPO_MAXIMO_MS,
} from './inventarios-estoque.service.js';
import {
  campoCsv,
  COLUNAS,
  decodificar,
  type LinhaEstoque,
  lerEstoque,
  type ProblemaDeLinha,
  SEPARADOR,
} from './leitor-estoque.js';
import { MovimentacoesEstoqueService } from './movimentacoes-estoque.service.js';
import { ResolucaoService } from './resolucao.service.js';
import { travarItens, travarTodosOsItens } from './trava-estoque.js';

const EXTENSOES = ['.csv', '.txt'];

export interface ArquivoImportado {
  nome: string;
  conteudo: Uint8Array;
}

/**
 * Importa a dispensa de um arquivo CSV ou TXT (ver leitor-estoque.ts), pelos
 * mesmos serviços da contagem e da entrada. Tudo ou nada: com qualquer
 * problema, nada é gravado, e a resposta aponta todos, linha por linha. A
 * importação não cria itens: o catálogo continua fechado.
 */
@Injectable()
export class ImportacoesEstoqueService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly resolucao: ResolucaoService,
    private readonly movimentacoes: MovimentacoesEstoqueService,
    private readonly inventarios: InventariosEstoqueService,
  ) {}

  /** Uma linha por item ativo, com o nome e a unidade base preenchidos. */
  async modelo(): Promise<string> {
    const itens = await this.prisma.itemCatalogo.findMany({
      where: { ativo: true },
      include: { unidadeBase: true },
      orderBy: { nome: 'asc' },
    });
    const linhas = [
      COLUNAS.join(SEPARADOR),
      ...itens.map((i) =>
        [campoCsv(i.nome), '', campoCsv(i.unidadeBase.sigla), ''].join(
          SEPARADOR,
        ),
      ),
    ];
    // Com BOM: sem ele, o Excel abre o UTF-8 com os acentos trocados.
    return `\uFEFF${linhas.join('\r\n')}\r\n`;
  }

  importar(
    ator: Ator,
    arquivo: ArquivoImportado | undefined,
    dados: ImportarEstoqueDto,
  ): Promise<ImportacaoRegistradaDto> {
    const conteudo = exigirArquivo(arquivo, dados);
    const leitura = lerEstoque(decodificar(conteudo));
    if (leitura.linhas.length === 0 && leitura.problemas.length === 0) {
      throw new ErroValidacao([
        { campo: 'arquivo', problemas: ['Nenhuma linha com quantidade'] },
      ]);
    }

    return this.prisma.$transaction(
      async (tx) => {
        const { tipo, zerarNaoInformados, motivoId, observacao } = dados;
        await (zerarNaoInformados
          ? travarTodosOsItens(tx)
          : travarItens(
              tx,
              leitura.linhas.map((l) => l.item),
            ));

        const problemas = [...leitura.problemas];
        const linhas = await this.conferir(tx, tipo, leitura.linhas, problemas);
        if (problemas.length > 0) throw erroPorLinha(problemas);

        const resposta = {
          tipo,
          linhasSemQuantidade: leitura.semQuantidade,
        };
        if (tipo === 'CONTAGEM') {
          const inventario = await this.inventarios.registrarEm(tx, ator, {
            itens: linhas.map(({ item, quantidade, unidade, validade }) => ({
              item,
              quantidade,
              unidade,
              validade,
            })),
            zerarNaoInformados,
            observacao,
          });
          return { ...resposta, ...inventario };
        }

        const movimentacoes = [];
        for (const { item, quantidade, unidade, validade } of linhas) {
          movimentacoes.push(
            await this.movimentacoes.registrarEm(tx, ator, {
              tipo: 'ENTRADA',
              item,
              quantidade,
              unidade,
              validade,
              motivoId,
              observacao,
            }),
          );
        }
        return { ...resposta, movimentacoes, naoInformados: [] };
      },
      { timeout: TEMPO_MAXIMO_MS },
    );
  }

  /**
   * Resolve cada linha e acrescenta os problemas aos da leitura. Devolve as
   * linhas com a unidade preenchida: a coluna vazia vale a unidade base.
   */
  private async conferir(
    tx: Prisma.TransactionClient,
    tipo: TipoImportacao,
    linhas: LinhaEstoque[],
    problemas: ProblemaDeLinha[],
  ): Promise<(LinhaEstoque & { unidade: string })[]> {
    const conferidas: (LinhaEstoque & { unidade: string })[] = [];
    const contados = new Set<string>();

    for (const linha of linhas) {
      const problema = (texto: string) =>
        problemas.push({ numero: linha.numero, problemas: [texto] });
      if (tipo === 'ENTRADA' && linha.quantidade === 0) {
        problema('Na entrada, a quantidade deve ser maior que zero');
        continue;
      }
      try {
        const resolvido = await this.resolucao.resolver(linha, tx, 'BASE');
        const { id, nome } = resolvido.item;
        const chave = `${id}|${linha.validade}`;
        if (tipo === 'CONTAGEM' && contados.has(chave)) {
          problema(mensagemItemRepetido(nome, linha.validade));
          continue;
        }
        contados.add(chave);
        conferidas.push({
          ...linha,
          unidade: linha.unidade ?? resolvido.unidadeInformada.sigla,
        });
      } catch (erro) {
        if (!(erro instanceof HttpException)) throw erro;
        problema(erro.message);
      }
    }
    return conferidas;
  }
}

function exigirArquivo(
  arquivo: ArquivoImportado | undefined,
  { tipo, zerarNaoInformados, motivoId }: ImportarEstoqueDto,
): Uint8Array {
  const problemas: DetalheErroDto[] = [];
  if (!arquivo) {
    problemas.push({
      campo: 'arquivo',
      problemas: ['Envie o arquivo no campo "arquivo"'],
    });
  } else if (!EXTENSOES.some((e) => arquivo.nome.toLowerCase().endsWith(e))) {
    problemas.push({
      campo: 'arquivo',
      problemas: [`O arquivo deve ser ${EXTENSOES.join(' ou ')}`],
    });
  }
  if (zerarNaoInformados && tipo !== 'CONTAGEM') {
    problemas.push({
      campo: 'zerarNaoInformados',
      problemas: ['Só vale na CONTAGEM'],
    });
  }
  if (motivoId !== undefined && tipo !== 'ENTRADA') {
    problemas.push({ campo: 'motivoId', problemas: ['Só vale na ENTRADA'] });
  }
  if (problemas.length > 0) throw new ErroValidacao(problemas);
  return arquivo!.conteudo;
}

function erroPorLinha(problemas: ProblemaDeLinha[]): ErroValidacao {
  return new ErroValidacao(
    [...problemas]
      .sort((a, b) => a.numero - b.numero)
      .map(({ numero, problemas: daLinha }) => ({
        campo: `linha ${numero}`,
        problemas: daLinha,
      })),
  );
}
