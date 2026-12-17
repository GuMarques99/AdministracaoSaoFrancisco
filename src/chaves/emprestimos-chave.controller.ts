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
  EmprestarChaveDto,
  EmprestimoChaveDto,
  FiltroEmprestimosChaveDto,
} from './emprestimo-chave.dto.js';
import { EmprestimosChaveService } from './emprestimos-chave.service.js';

// Sem @Papeis: emprestar e devolver é o dia a dia de ADMIN e OPERADOR.
@ApiTags('Chaves: empréstimos')
@ApiErros(400, 401)
@Controller('emprestimos-chave')
export class EmprestimosChaveController {
  constructor(private readonly emprestimos: EmprestimosChaveService) {}

  @Get()
  @ApiOperation({
    summary: 'Lista os empréstimos (padrão: em aberto)',
    description:
      'Em aberto e atrasados: prazo mais próximo primeiro. Demais: mais recente primeiro.',
  })
  listar(
    @Query() filtro: FiltroEmprestimosChaveDto,
  ): Promise<EmprestimoChaveDto[]> {
    return this.emprestimos.listar(filtro);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Mostra um empréstimo' })
  @ApiErros(404)
  buscar(@Param('id', ParseIdPipe) id: number): Promise<EmprestimoChaveDto> {
    return this.emprestimos.buscar(id);
  }

  @Post()
  @ApiOperation({
    summary: 'Empresta um molho inteiro ou uma chave avulsa',
    description:
      'Registra o que já aconteceu. Se o mesmo molho ou a mesma chave já estava com alguém, o empréstimo anterior é encerrado. ' +
      'Uma chave avulsa pode sair com o molho emprestado, e vice-versa: os dois ficam em aberto. ' +
      'Para registrar com atraso, informe emprestadoEm. Se ela for anterior ao empréstimo em aberto, o novo já nasce encerrado. ' +
      'Responde 409 se algum cadastro estiver excluído.',
  })
  @ApiErros(404, 409)
  emprestar(
    @AtorAtual() ator: Ator,
    @Body() dados: EmprestarChaveDto,
  ): Promise<EmprestimoChaveDto> {
    return this.emprestimos.emprestar(ator, dados);
  }

  @Post(':id/devolucao')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Registra a devolução',
    description: 'Responde 409 se a devolução já foi registrada.',
  })
  @ApiErros(404, 409)
  devolver(
    @AtorAtual() ator: Ator,
    @Param('id', ParseIdPipe) id: number,
  ): Promise<EmprestimoChaveDto> {
    return this.emprestimos.devolver(ator, id);
  }
}
