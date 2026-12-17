import {
  Body,
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Ator } from '../auditoria/auditoria.service.js';
import { AtorAtual, Papeis } from '../auth/auth.decorators.js';
import { ApiErros } from '../common/erros/api-erros.decorator.js';
import { ParseIdPipe } from '../common/parse-id.pipe.js';
import { AtualizarChaveDto, ChaveDto } from './chave.dto.js';
import { ChavesService } from './chaves.service.js';

// Só ADMIN. A consulta é por /molhos, e o cadastro por POST /molhos/:id/chaves.
@ApiTags('Chaves: chaves do molho')
@ApiErros(400, 401, 403, 404)
@Papeis('ADMIN')
@Controller('chaves')
export class ChavesController {
  constructor(private readonly chaves: ChavesService) {}

  @Patch(':id')
  @ApiOperation({ summary: 'Altera os campos enviados (ADMIN)' })
  @ApiErros(409)
  atualizar(
    @AtorAtual() ator: Ator,
    @Param('id', ParseIdPipe) id: number,
    @Body() dados: AtualizarChaveDto,
  ): Promise<ChaveDto> {
    return this.chaves.atualizar(ator, id, dados);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Exclui uma chave (exclusão lógica, ADMIN)',
    description: 'Responde 409 se a chave estiver emprestada avulsa.',
  })
  @ApiErros(409)
  inativar(
    @AtorAtual() ator: Ator,
    @Param('id', ParseIdPipe) id: number,
  ): Promise<void> {
    return this.chaves.inativar(ator, id);
  }

  @Post(':id/reativar')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Desfaz a exclusão de uma chave (ADMIN)' })
  reativar(
    @AtorAtual() ator: Ator,
    @Param('id', ParseIdPipe) id: number,
  ): Promise<ChaveDto> {
    return this.chaves.reativar(ator, id);
  }
}
