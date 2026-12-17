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
import {
  AtualizarItemCatalogoDto,
  CriarItemCatalogoDto,
  FiltroItensCatalogoDto,
  ItemCatalogoDto,
} from './item-catalogo.dto.js';
import { ItensCatalogoService } from './itens-catalogo.service.js';
import { QuantidadeResolvidaDto, ResolverItemDto } from './resolucao.dto.js';
import { ResolucaoService } from './resolucao.service.js';

// Consultar e resolver: qualquer usuário. Alterar o cadastro: só ADMIN.
@ApiTags('Dispensa: catálogo')
@ApiErros(400, 401)
@Controller('itens-catalogo')
export class ItensCatalogoController {
  constructor(
    private readonly itens: ItensCatalogoService,
    private readonly resolucao: ResolucaoService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Lista os itens do catálogo' })
  listar(@Query() filtro: FiltroItensCatalogoDto): Promise<ItemCatalogoDto[]> {
    return this.itens.listar(filtro);
  }

  @Post('resolver')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Interpreta item, quantidade e unidade (não grava nada)',
    description:
      'Ex.: "arroz branco", 2, "pacotes" → Arroz, 10 kg. Responde 404 se o item ' +
      'ou a unidade não forem reconhecidos, 409 se o item estiver excluído e 422 ' +
      'se a unidade não tiver conversão para o item.',
  })
  @ApiErros(404, 409, 422)
  resolver(@Body() dados: ResolverItemDto): Promise<QuantidadeResolvidaDto> {
    return this.resolucao.resolver(dados);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Mostra um item (inclusive excluído)' })
  @ApiErros(404)
  buscar(@Param('id', ParseIdPipe) id: number): Promise<ItemCatalogoDto> {
    return this.itens.buscar(id);
  }

  @Post()
  @Papeis('ADMIN')
  @ApiOperation({
    summary: 'Cadastra um item, com apelidos e conversões (ADMIN)',
    description: 'Responde 409 se o nome ou um apelido já for de outro item.',
  })
  @ApiErros(403, 404, 409)
  criar(
    @AtorAtual() ator: Ator,
    @Body() dados: CriarItemCatalogoDto,
  ): Promise<ItemCatalogoDto> {
    return this.itens.criar(ator, dados);
  }

  @Patch(':id')
  @Papeis('ADMIN')
  @ApiOperation({
    summary: 'Altera os campos enviados (ADMIN)',
    description:
      '`apelidos` e `conversoes` substituem a lista inteira. A unidade base não ' +
      'muda (409) se o item já tiver movimentações ou estiver em listas.',
  })
  @ApiErros(403, 404, 409)
  atualizar(
    @AtorAtual() ator: Ator,
    @Param('id', ParseIdPipe) id: number,
    @Body() dados: AtualizarItemCatalogoDto,
  ): Promise<ItemCatalogoDto> {
    return this.itens.atualizar(ator, id, dados);
  }

  @Delete(':id')
  @Papeis('ADMIN')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Exclui um item (exclusão lógica, ADMIN)' })
  @ApiErros(403, 404)
  inativar(
    @AtorAtual() ator: Ator,
    @Param('id', ParseIdPipe) id: number,
  ): Promise<void> {
    return this.itens.inativar(ator, id);
  }

  @Post(':id/reativar')
  @Papeis('ADMIN')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Desfaz a exclusão de um item (ADMIN)' })
  @ApiErros(403, 404)
  reativar(
    @AtorAtual() ator: Ator,
    @Param('id', ParseIdPipe) id: number,
  ): Promise<ItemCatalogoDto> {
    return this.itens.reativar(ator, id);
  }
}
