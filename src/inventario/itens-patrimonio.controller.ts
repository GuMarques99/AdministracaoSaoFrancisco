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
  AtualizarItemPatrimonioDto,
  CriarItemPatrimonioDto,
  FiltroItensPatrimonioDto,
  ItemPatrimonioDto,
} from './item-patrimonio.dto.js';
import { ItensPatrimonioService } from './itens-patrimonio.service.js';

// Consultar: qualquer usuário. Alterar o cadastro: só ADMIN.
@ApiTags('Inventário: itens')
@ApiErros(400, 401)
@Controller('itens-patrimonio')
export class ItensPatrimonioController {
  constructor(private readonly itens: ItensPatrimonioService) {}

  @Get()
  @ApiOperation({
    summary: 'Lista os itens, com as quantidades e com quem estão',
  })
  listar(
    @Query() filtro: FiltroItensPatrimonioDto,
  ): Promise<ItemPatrimonioDto[]> {
    return this.itens.listar(filtro);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Mostra um item (inclusive excluído)' })
  @ApiErros(404)
  buscar(@Param('id', ParseIdPipe) id: number): Promise<ItemPatrimonioDto> {
    return this.itens.buscar(id);
  }

  @Post()
  @Papeis('ADMIN')
  @ApiOperation({
    summary: 'Cadastra um item, com o inventário inicial (ADMIN)',
  })
  @ApiErros(403, 409)
  criar(
    @AtorAtual() ator: Ator,
    @Body() dados: CriarItemPatrimonioDto,
  ): Promise<ItemPatrimonioDto> {
    return this.itens.criar(ator, dados);
  }

  @Patch(':id')
  @Papeis('ADMIN')
  @ApiOperation({
    summary: 'Altera os campos enviados (ADMIN)',
    description:
      'A quantidade não é alterada aqui: registre uma movimentação ou uma contagem. ' +
      'Responde 409 se já existir um item com o mesmo nome.',
  })
  @ApiErros(403, 404, 409)
  atualizar(
    @AtorAtual() ator: Ator,
    @Param('id', ParseIdPipe) id: number,
    @Body() dados: AtualizarItemPatrimonioDto,
  ): Promise<ItemPatrimonioDto> {
    return this.itens.atualizar(ator, id, dados);
  }

  @Delete(':id')
  @Papeis('ADMIN')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Exclui um item (exclusão lógica, ADMIN)',
    description: 'Responde 409 se alguma unidade estiver emprestada.',
  })
  @ApiErros(403, 404, 409)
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
  ): Promise<ItemPatrimonioDto> {
    return this.itens.reativar(ator, id);
  }
}
