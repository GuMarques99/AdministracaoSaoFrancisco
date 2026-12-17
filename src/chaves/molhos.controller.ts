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
import { AtorAtual, Papeis } from '../auth/auth.decorators.js';
import { ApiErros } from '../common/erros/api-erros.decorator.js';
import { ParseIdPipe } from '../common/parse-id.pipe.js';
import { ChaveDto, CriarChaveDto } from './chave.dto.js';
import { ChavesService } from './chaves.service.js';
import {
  AtualizarMolhoDto,
  CriarMolhoDto,
  FiltroMolhosDto,
  MolhoDto,
} from './molho.dto.js';
import { MolhosService } from './molhos.service.js';

// Consultar: qualquer usuário. Alterar o cadastro: só ADMIN.
@ApiTags('Chaves: molhos')
@ApiErros(400, 401)
@Controller('molhos')
export class MolhosController {
  constructor(
    private readonly molhos: MolhosService,
    private readonly chaves: ChavesService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Lista os molhos, com as chaves e com quem estão agora',
  })
  listar(@Query() filtro: FiltroMolhosDto): Promise<MolhoDto[]> {
    return this.molhos.listar(filtro);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Mostra um molho (inclusive excluído)' })
  @ApiErros(404)
  buscar(@Param('id', ParseIdPipe) id: number): Promise<MolhoDto> {
    return this.molhos.buscar(id);
  }

  @Post()
  @Papeis('ADMIN')
  @ApiOperation({ summary: 'Cadastra um molho (ADMIN)' })
  @ApiErros(403, 404, 409)
  criar(
    @AtorAtual() ator: Ator,
    @Body() dados: CriarMolhoDto,
  ): Promise<MolhoDto> {
    return this.molhos.criar(ator, dados);
  }

  @Patch(':id')
  @Papeis('ADMIN')
  @ApiOperation({ summary: 'Altera os campos enviados (ADMIN)' })
  @ApiErros(403, 404, 409)
  atualizar(
    @AtorAtual() ator: Ator,
    @Param('id', ParseIdPipe) id: number,
    @Body() dados: AtualizarMolhoDto,
  ): Promise<MolhoDto> {
    return this.molhos.atualizar(ator, id, dados);
  }

  @Delete(':id')
  @Papeis('ADMIN')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Exclui um molho (exclusão lógica, ADMIN)',
    description:
      'Responde 409 se o molho ou uma de suas chaves estiver emprestado.',
  })
  @ApiErros(403, 404, 409)
  inativar(
    @AtorAtual() ator: Ator,
    @Param('id', ParseIdPipe) id: number,
  ): Promise<void> {
    return this.molhos.inativar(ator, id);
  }

  @Post(':id/reativar')
  @Papeis('ADMIN')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Desfaz a exclusão de um molho (ADMIN)' })
  @ApiErros(403, 404, 409)
  reativar(
    @AtorAtual() ator: Ator,
    @Param('id', ParseIdPipe) id: number,
  ): Promise<MolhoDto> {
    return this.molhos.reativar(ator, id);
  }

  @Post(':id/chaves')
  @Papeis('ADMIN')
  @ApiOperation({ summary: 'Cadastra uma chave no molho (ADMIN)' })
  @ApiErros(403, 404, 409)
  criarChave(
    @AtorAtual() ator: Ator,
    @Param('id', ParseIdPipe) id: number,
    @Body() dados: CriarChaveDto,
  ): Promise<ChaveDto> {
    return this.chaves.criar(ator, id, dados);
  }
}
