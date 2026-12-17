import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Ator } from '../auditoria/auditoria.service.js';
import { AtorAtual } from '../auth/auth.decorators.js';
import { ApiErros } from '../common/erros/api-erros.decorator.js';
import { ParseIdPipe } from '../common/parse-id.pipe.js';
import {
  EmprestarItemDto,
  EmprestimoItemDto,
  FiltroEmprestimosItemDto,
} from './emprestimo-item.dto.js';
import { EmprestimosItemService } from './emprestimos-item.service.js';

// Sem @Papeis: emprestar e devolver é o dia a dia de ADMIN e OPERADOR.
@ApiTags('Inventário: empréstimos')
@ApiErros(400, 401)
@Controller('emprestimos-item')
export class EmprestimosItemController {
  constructor(private readonly emprestimos: EmprestimosItemService) {}

  @Get()
  @ApiOperation({
    summary: 'Extrato dos itens emprestados (padrão: em aberto)',
    description:
      'Em aberto e atrasados: prazo mais próximo primeiro. Demais: mais recente primeiro.',
  })
  listar(
    @Query() filtro: FiltroEmprestimosItemDto,
  ): Promise<EmprestimoItemDto[]> {
    return this.emprestimos.listar(filtro);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Mostra um empréstimo' })
  @ApiErros(404)
  buscar(@Param('id', ParseIdPipe) id: number): Promise<EmprestimoItemDto> {
    return this.emprestimos.buscar(id);
  }

  @Post()
  @ApiOperation({
    summary: 'Empresta uma quantidade de um item',
    description:
      'Registra o que já aconteceu: não recusa por falta de saldo, e o disponível do item pode ficar negativo. ' +
      'Para registrar com atraso, informe emprestadoEm. ' +
      'Responde 409 se o item ou a pessoa estiver excluído.',
  })
  @ApiErros(404, 409)
  emprestar(
    @AtorAtual() ator: Ator,
    @Body() dados: EmprestarItemDto,
  ): Promise<EmprestimoItemDto> {
    return this.emprestimos.emprestar(ator, dados);
  }

  @Post(':id/devolucao')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Registra a devolução (da quantidade toda)',
    description: 'Responde 409 se a devolução já foi registrada.',
  })
  @ApiErros(404, 409)
  devolver(
    @AtorAtual() ator: Ator,
    @Param('id', ParseIdPipe) id: number,
  ): Promise<EmprestimoItemDto> {
    return this.emprestimos.devolver(ator, id);
  }
}
