import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Ator } from '../auditoria/auditoria.service.js';
import { AtorAtual } from '../auth/auth.decorators.js';
import { ApiErros } from '../common/erros/api-erros.decorator.js';
import { ParseIdPipe } from '../common/parse-id.pipe.js';
import {
  ContarItemDto,
  FiltroMovimentacoesDto,
  LinhaExtratoDto,
  MotivoPatrimonioDto,
  MovimentacaoPatrimonioDto,
  MovimentarItemDto,
} from './movimentacao-patrimonio.dto.js';
import { MovimentacoesPatrimonioService } from './movimentacoes-patrimonio.service.js';

// Sem @Papeis: ADMIN e OPERADOR registram entradas, saídas e contagens.
// Sem PATCH nem DELETE: o histórico não é alterado.
@ApiTags('Inventário: movimentações')
@ApiErros(400, 401)
@Controller()
export class MovimentacoesPatrimonioController {
  constructor(private readonly movimentacoes: MovimentacoesPatrimonioService) {}

  @Get('motivos-patrimonio')
  @ApiOperation({ summary: 'Lista os motivos de entrada e de saída' })
  listarMotivos(): Promise<MotivoPatrimonioDto[]> {
    return this.movimentacoes.listarMotivos();
  }

  @Get('movimentacoes-patrimonio')
  @ApiOperation({
    summary: 'Lista as movimentações de todos os itens',
    description:
      'Mais recente primeiro. Filtre por motivo para ver, por exemplo, tudo o que foi extraviado.',
  })
  listar(
    @Query() filtro: FiltroMovimentacoesDto,
  ): Promise<MovimentacaoPatrimonioDto[]> {
    return this.movimentacoes.listar(filtro);
  }

  @Get('itens-patrimonio/:id/movimentacoes')
  @ApiOperation({
    summary: 'Extrato da quantidade de um item',
    description:
      'Do inventário inicial em diante, com o total depois de cada movimentação.',
  })
  @ApiErros(404)
  extrato(@Param('id', ParseIdPipe) id: number): Promise<LinhaExtratoDto[]> {
    return this.movimentacoes.extrato(id);
  }

  @Post('itens-patrimonio/:id/movimentacoes')
  @ApiOperation({
    summary: 'Registra uma entrada ou saída de unidades',
    description:
      'O motivo define se é entrada ou saída. Não serve para empréstimos, que não mudam o total. ' +
      'Responde 409 se o item estiver excluído ou se o motivo não for mais usado.',
  })
  @ApiErros(404, 409)
  movimentar(
    @AtorAtual() ator: Ator,
    @Param('id', ParseIdPipe) id: number,
    @Body() dados: MovimentarItemDto,
  ): Promise<LinhaExtratoDto> {
    return this.movimentacoes.movimentar(ator, id, dados);
  }

  @Post('itens-patrimonio/:id/contagens')
  @ApiOperation({
    summary: 'Registra uma contagem (inventário) do item',
    description:
      'Informe só o que foi encontrado, sem as unidades emprestadas. O sistema lança a diferença. ' +
      'Responde 409 se o item estiver excluído.',
  })
  @ApiErros(404, 409)
  contar(
    @AtorAtual() ator: Ator,
    @Param('id', ParseIdPipe) id: number,
    @Body() dados: ContarItemDto,
  ): Promise<LinhaExtratoDto> {
    return this.movimentacoes.contar(ator, id, dados);
  }
}
