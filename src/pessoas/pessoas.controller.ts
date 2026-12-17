import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Ator } from '../auditoria/auditoria.service.js';
import { AtorAtual } from '../auth/auth.decorators.js';
import { ApiErros } from '../common/erros/api-erros.decorator.js';
import { ParseIdPipe } from '../common/parse-id.pipe.js';
import {
  AtualizarPessoaDto,
  CriarPessoaDto,
  FiltroPessoasDto,
  PessoaDto,
} from './pessoa.dto.js';
import { PessoasService } from './pessoas.service.js';

// Sem @Papeis: ADMIN e OPERADOR cadastram pessoas, porque isso faz parte do
// dia a dia de registrar um empréstimo.
@ApiTags('Pessoas')
@ApiErros(400, 401)
@Controller('pessoas')
export class PessoasController {
  constructor(private readonly pessoas: PessoasService) {}

  @Get()
  @ApiOperation({ summary: 'Lista as pessoas, em ordem alfabética' })
  listar(@Query() filtro: FiltroPessoasDto): Promise<PessoaDto[]> {
    return this.pessoas.listar(filtro);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Mostra uma pessoa (inclusive inativa)' })
  @ApiErros(404)
  buscar(@Param('id', ParseIdPipe) id: number): Promise<PessoaDto> {
    return this.pessoas.buscar(id);
  }

  @Post()
  @ApiOperation({ summary: 'Cadastra uma pessoa' })
  criar(
    @AtorAtual() ator: Ator,
    @Body() dados: CriarPessoaDto,
  ): Promise<PessoaDto> {
    return this.pessoas.criar(ator, dados);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Altera os campos enviados' })
  @ApiErros(404)
  atualizar(
    @AtorAtual() ator: Ator,
    @Param('id', ParseIdPipe) id: number,
    @Body() dados: AtualizarPessoaDto,
  ): Promise<PessoaDto> {
    return this.pessoas.atualizar(ator, id, dados);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Exclui uma pessoa (exclusão lógica)',
    description:
      'Responde 409 se ela tiver empréstimos em aberto ou for dona de um molho ativo.',
  })
  @ApiErros(404, 409)
  inativar(
    @AtorAtual() ator: Ator,
    @Param('id', ParseIdPipe) id: number,
  ): Promise<void> {
    return this.pessoas.inativar(ator, id);
  }

  @Post(':id/reativar')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Desfaz a exclusão de uma pessoa' })
  @ApiErros(404)
  reativar(
    @AtorAtual() ator: Ator,
    @Param('id', ParseIdPipe) id: number,
  ): Promise<PessoaDto> {
    return this.pessoas.reativar(ator, id);
  }
}
