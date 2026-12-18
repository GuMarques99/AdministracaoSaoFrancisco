import {
  Body,
  Controller,
  Get,
  Header,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBody,
  ApiConsumes,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import type { Ator } from '../auditoria/auditoria.service.js';
import { AtorAtual } from '../auth/auth.decorators.js';
import { ApiErros } from '../common/erros/api-erros.decorator.js';
import {
  ImportacaoRegistradaDto,
  ImportarEstoqueDto,
  TIPOS_IMPORTACAO,
} from './importacao-estoque.dto.js';
import { ImportacoesEstoqueService } from './importacoes-estoque.service.js';
import { LIMITE_DE_LINHAS } from './leitor-estoque.js';

/** Bem acima de 500 linhas; barra o arquivo errado antes de lê-lo. */
const TAMANHO_MAXIMO = 1024 * 1024;

/** O que o multer entrega (sem depender de @types/multer). */
interface ArquivoRecebido {
  originalname: string;
  buffer: Buffer;
}

const FORMATO =
  'Arquivo `.csv` ou `.txt`, UTF-8 (com ou sem BOM) ou o CSV comum do Excel, com o ' +
  'cabeçalho `item;quantidade;unidade;validade` e uma linha por item. Separador `;`, ' +
  'decimal com vírgula (`2,5`) e validade `dd/mm/aaaa`, opcional. Unidade vazia = a ' +
  'unidade base do item. Linha sem quantidade é ignorada. Exemplo:\n\n' +
  '```\nitem;quantidade;unidade;validade\nArroz;2;pct;10/01/2027\nFeijão;1,5;kg;\n```';

// Sem @Papeis: ADMIN e OPERADOR importam, como registram o dia a dia.
@ApiTags('Dispensa: estoque')
@ApiErros(400, 401)
@Controller('importacoes-estoque')
export class ImportacoesEstoqueController {
  constructor(private readonly importacoes: ImportacoesEstoqueService) {}

  @Get('modelo')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @Header('Content-Disposition', 'attachment; filename="modelo-estoque.csv"')
  @ApiProduces('text/csv')
  @ApiOperation({
    summary: 'Baixa o modelo de importação, com o catálogo',
    description:
      'Uma linha por item ativo, em ordem alfabética, com o nome e a unidade base ' +
      'preenchidos e a quantidade e a validade em branco. Preenchido, mesmo que em ' +
      'parte, volta por POST /importacoes-estoque.',
  })
  @ApiOkResponse({ description: 'O arquivo CSV', schema: { type: 'string' } })
  modelo(): Promise<string> {
    return this.importacoes.modelo();
  }

  @Post()
  @UseInterceptors(
    FileInterceptor('arquivo', {
      limits: { fileSize: TAMANHO_MAXIMO, files: 1 },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['arquivo', 'tipo'],
      properties: {
        arquivo: { type: 'string', format: 'binary', description: FORMATO },
        tipo: {
          type: 'string',
          enum: [...TIPOS_IMPORTACAO],
          description:
            'CONTAGEM: o que foi encontrado; lança a diferença. ENTRADA: soma ao saldo.',
        },
        zerarNaoInformados: {
          type: 'boolean',
          description:
            'Só na CONTAGEM: o que não está no arquivo fica com saldo zero.',
        },
        motivoId: {
          type: 'integer',
          description: 'Só na ENTRADA, opcional (ver /motivos-estoque).',
        },
        observacao: { type: 'string', maxLength: 500 },
      },
    },
  })
  @ApiOperation({
    summary: 'Importa a dispensa de um arquivo: contagem ou entrada',
    description:
      'Usa as mesmas regras de POST /inventarios-estoque (CONTAGEM) e de POST ' +
      `/movimentacoes-estoque (ENTRADA). Até ${LIMITE_DE_LINHAS} linhas com quantidade ` +
      'e 1 MB. Tudo ou nada: com um item ou uma unidade não reconhecidos, uma data ou ' +
      'um número inválidos, responde 400 com os problemas de cada linha (`linha N`) e ' +
      'não grava nada. A importação não cria itens.',
  })
  @ApiErros(404, 409, 413)
  importar(
    @AtorAtual() ator: Ator,
    @UploadedFile() arquivo: ArquivoRecebido | undefined,
    @Body() dados: ImportarEstoqueDto,
  ): Promise<ImportacaoRegistradaDto> {
    return this.importacoes.importar(
      ator,
      arquivo && { nome: arquivo.originalname, conteudo: arquivo.buffer },
      dados,
    );
  }
}
