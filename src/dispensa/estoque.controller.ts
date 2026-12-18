import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Ator } from '../auditoria/auditoria.service.js';
import { AtorAtual } from '../auth/auth.decorators.js';
import { ApiErros } from '../common/erros/api-erros.decorator.js';
import { ParseIdPipe } from '../common/parse-id.pipe.js';
import { FiltroEstoqueDto } from './estoque.dto.js';
import { EstoqueService } from './estoque.service.js';
import {
  InventariarEstoqueDto,
  InventarioRegistradoDto,
} from './inventario-estoque.dto.js';
import { InventariosEstoqueService } from './inventarios-estoque.service.js';
import {
  FiltroMovimentacoesEstoqueDto,
  LinhaExtratoEstoqueDto,
  MotivoEstoqueDto,
  MovimentacaoEstoqueDto,
  MovimentacaoRegistradaDto,
  MovimentarEstoqueDto,
} from './movimentacao-estoque.dto.js';
import { MovimentacoesEstoqueService } from './movimentacoes-estoque.service.js';
import { SaldoEstoqueDto } from './saldo-estoque.dto.js';
import { FiltroVencimentosDto, VencimentoDto } from './vencimento.dto.js';
import { VencimentosService } from './vencimentos.service.js';

// Sem @Papeis: ADMIN e OPERADOR registram o dia a dia.
// Sem PATCH nem DELETE: o histórico não é alterado.
@ApiTags('Dispensa: estoque')
@ApiErros(400, 401)
@Controller()
export class EstoqueController {
  constructor(
    private readonly estoque: EstoqueService,
    private readonly movimentacoes: MovimentacoesEstoqueService,
    private readonly inventarios: InventariosEstoqueService,
    private readonly vencimentos: VencimentosService,
  ) {}

  @Get('estoque')
  @ApiOperation({
    summary: 'Saldo dos itens: físico, reservado e disponível',
    description:
      'Use `alerta` para ver só o que está abaixo do mínimo ou precisa de acerto.',
  })
  listar(@Query() filtro: FiltroEstoqueDto): Promise<SaldoEstoqueDto[]> {
    return this.estoque.listar(filtro);
  }

  @Get('estoque/:itemId')
  @ApiOperation({ summary: 'Saldo de um item (inclusive excluído)' })
  @ApiErros(404)
  buscar(
    @Param('itemId', ParseIdPipe) itemId: number,
  ): Promise<SaldoEstoqueDto> {
    return this.estoque.buscar(itemId);
  }

  @Get('estoque/:itemId/movimentacoes')
  @ApiOperation({
    summary: 'Extrato de um item',
    description:
      'Da primeira movimentação em diante, com o estoque físico depois de cada uma.',
  })
  @ApiErros(404)
  extrato(
    @Param('itemId', ParseIdPipe) itemId: number,
  ): Promise<LinhaExtratoEstoqueDto[]> {
    return this.movimentacoes.extrato(itemId);
  }

  @Get('vencimentos-estoque')
  @ApiOperation({
    summary: 'O que está perto de vencer ou já venceu',
    description:
      'O que resta de cada validade, supondo que sai primeiro o que não tem data e, ' +
      'depois, o que vence primeiro. Aparece quando faltam `alertaVencimentoDias` ' +
      'ou menos para vencer: o prazo do item ou, sem ele, o global (GET /parametros). ' +
      'Item sem validade informada não aparece.',
  })
  listarVencimentos(
    @Query() filtro: FiltroVencimentosDto,
  ): Promise<VencimentoDto[]> {
    return this.vencimentos.listar(filtro);
  }

  @Get('motivos-estoque')
  @ApiOperation({ summary: 'Lista os motivos de entrada e de baixa' })
  listarMotivos(): Promise<MotivoEstoqueDto[]> {
    return this.movimentacoes.listarMotivos();
  }

  @Get('movimentacoes-estoque')
  @ApiOperation({
    summary: 'Lista as movimentações de todos os itens',
    description:
      'Mais recente primeiro. Filtre por motivo para ver, por exemplo, tudo o que venceu.',
  })
  listarMovimentacoes(
    @Query() filtro: FiltroMovimentacoesEstoqueDto,
  ): Promise<MovimentacaoEstoqueDto[]> {
    return this.movimentacoes.listar(filtro);
  }

  @Post('movimentacoes-estoque')
  @ApiOperation({
    summary: 'Registra uma entrada ou uma baixa',
    description:
      'Ex.: BAIXA de 2 "pacotes" de "arroz". A `validade` é opcional e só vale na ' +
      'ENTRADA; uma data já passada é aceita. Uma baixa acima do saldo é aceita: o ' +
      'saldo fica negativo e `saldo.precisaAcerto` vem true. Responde 404 ou 422 se o ' +
      'item, a unidade ou a conversão não forem reconhecidos, e 409 se o item estiver ' +
      'excluído ou o motivo não for mais usado.',
  })
  @ApiErros(404, 409, 422)
  registrar(
    @AtorAtual() ator: Ator,
    @Body() dados: MovimentarEstoqueDto,
  ): Promise<MovimentacaoRegistradaDto> {
    return this.movimentacoes.registrar(ator, dados);
  }

  @Post('inventarios-estoque')
  @ApiOperation({
    summary: 'Registra um inventário: um item, um grupo ou a dispensa inteira',
    description:
      'Informe o que foi encontrado, e o sistema lança a diferença. Com validades, o ' +
      'mesmo item vem em várias linhas, uma por data, que se somam. Os itens fora da ' +
      'lista não mudam e voltam em `naoInformados`; com `zerarNaoInformados`, ficam com ' +
      'saldo zero. Tudo ou nada: se algum item não for reconhecido, responde 400 com a ' +
      'lista de problemas e não grava nenhum.',
  })
  inventariar(
    @AtorAtual() ator: Ator,
    @Body() dados: InventariarEstoqueDto,
  ): Promise<InventarioRegistradoDto> {
    return this.inventarios.registrar(ator, dados);
  }
}
