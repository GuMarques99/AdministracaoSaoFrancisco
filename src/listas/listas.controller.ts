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
import { ListaDto } from './lista-detalhe.dto.js';
import {
  AlterarItemListaDto,
  AtualizarListaDto,
  CancelarListaDto,
  CriarListaDto,
  EncerrarListaDto,
  FiltroListasDto,
  ItemNecessarioDto,
  ReservarDto,
} from './lista.dto.js';
import { ListasService } from './listas.service.js';
import { ReservasListaService } from './reservas-lista.service.js';

// Sem @Papeis: ADMIN e OPERADOR cuidam das listas. Toda rota que altera
// devolve a lista inteira, com o extrato de cada item.
@ApiTags('Listas de necessidades')
@ApiErros(400, 401)
@Controller('listas')
export class ListasController {
  constructor(
    private readonly listas: ListasService,
    private readonly reservas: ReservasListaService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Lista as listas, com o extrato de cada item',
    description: 'A mais recente primeiro. Filtre por `status` (ex.: ABERTA).',
  })
  listar(@Query() filtro: FiltroListasDto): Promise<ListaDto[]> {
    return this.listas.listar(filtro);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Mostra uma lista: o que precisa, o que tem e o que falta',
  })
  @ApiErros(404)
  buscar(@Param('id', ParseIdPipe) id: number): Promise<ListaDto> {
    return this.listas.buscar(id);
  }

  @Post()
  @ApiOperation({
    summary: 'Cria uma lista, já com os itens ou não',
    description:
      'Os itens são informados como na dispensa ("5 pacotes de arroz"). Tudo ou ' +
      'nada: com um item não reconhecido ou repetido, responde 400 com todos os ' +
      'problemas e não cria a lista.',
  })
  criar(
    @AtorAtual() ator: Ator,
    @Body() dados: CriarListaDto,
  ): Promise<ListaDto> {
    return this.listas.criar(ator, dados);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Altera nome, descrição ou data do evento',
    description: 'Só em lista aberta (409).',
  })
  @ApiErros(404, 409)
  atualizar(
    @AtorAtual() ator: Ator,
    @Param('id', ParseIdPipe) id: number,
    @Body() dados: AtualizarListaDto,
  ): Promise<ListaDto> {
    return this.listas.atualizar(ator, id, dados);
  }

  @Post(':id/itens')
  @ApiOperation({
    summary: 'Inclui um item na lista',
    description:
      'Responde 409 se o item já estiver na lista ou a lista não estiver aberta.',
  })
  @ApiErros(404, 409, 422)
  incluirItem(
    @AtorAtual() ator: Ator,
    @Param('id', ParseIdPipe) id: number,
    @Body() dados: ItemNecessarioDto,
  ): Promise<ListaDto> {
    return this.listas.incluirItem(ator, id, dados);
  }

  @Patch(':id/itens/:itemId')
  @ApiOperation({
    summary: 'Altera a quantidade necessária ou a observação de um item',
    description:
      '`itemId` é o id do item no catálogo. Se a quantidade cair abaixo do que ' +
      'já está reservado, o excedente é liberado (as reservas mais recentes primeiro).',
  })
  @ApiErros(404, 409, 422)
  alterarItem(
    @AtorAtual() ator: Ator,
    @Param('id', ParseIdPipe) id: number,
    @Param('itemId', ParseIdPipe) itemId: number,
    @Body() dados: AlterarItemListaDto,
  ): Promise<ListaDto> {
    return this.listas.alterarItem(ator, id, itemId, dados);
  }

  @Delete(':id/itens/:itemId')
  @ApiOperation({
    summary: 'Tira um item da lista',
    description:
      'Só o item que nunca teve reserva (409): as reservas ficam no histórico. ' +
      'Para liberar o que está reservado, reduza a quantidade necessária.',
  })
  @ApiErros(404, 409)
  removerItem(
    @AtorAtual() ator: Ator,
    @Param('id', ParseIdPipe) id: number,
    @Param('itemId', ParseIdPipe) itemId: number,
  ): Promise<ListaDto> {
    return this.listas.removerItem(ator, id, itemId);
  }

  @Post(':id/reservas')
  @ApiOperation({
    summary: 'Reserva na dispensa uma quantidade para um item da lista',
    description:
      'Ex.: 2 "pacotes" de "arroz". Responde 409 se passar do que falta na lista ' +
      'ou do disponível na dispensa. Com `forcar: true`, a reserva acima do ' +
      'disponível é aceita: o disponível fica negativo e o item aparece como ' +
      '"precisa de acerto".',
  })
  @ApiErros(404, 409, 422)
  reservar(
    @AtorAtual() ator: Ator,
    @Param('id', ParseIdPipe) id: number,
    @Body() dados: ReservarDto,
  ): Promise<ListaDto> {
    return this.reservas.reservar(ator, id, dados);
  }

  @Post(':id/encerrar')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Encerra a lista: as reservas viram baixa',
    description:
      'Sem `consumos`, tudo o que está reservado é consumido. Informe em `consumos` ' +
      'só os itens em que o uso foi diferente: o que sobrou da reserva é liberado, ' +
      'e o que passou dela também vira baixa. Tudo ou nada.',
  })
  @ApiErros(404, 409)
  encerrar(
    @AtorAtual() ator: Ator,
    @Param('id', ParseIdPipe) id: number,
    @Body() dados: EncerrarListaDto,
  ): Promise<ListaDto> {
    return this.reservas.encerrar(ator, id, dados);
  }

  @Post(':id/cancelar')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Cancela a lista e libera todas as reservas',
  })
  @ApiErros(404, 409)
  cancelar(
    @AtorAtual() ator: Ator,
    @Param('id', ParseIdPipe) id: number,
    @Body() dados: CancelarListaDto,
  ): Promise<ListaDto> {
    return this.reservas.cancelar(ator, id, dados);
  }
}
