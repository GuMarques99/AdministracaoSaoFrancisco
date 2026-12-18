import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Ator } from '../auditoria/auditoria.service.js';
import { AtorAtual, Papeis } from '../auth/auth.decorators.js';
import { ApiErros } from '../common/erros/api-erros.decorator.js';
import { AtualizarParametrosDto, ParametrosDto } from './parametros.dto.js';
import { ParametrosService } from './parametros.service.js';

// Consultar: qualquer usuário. Alterar: só ADMIN.
@ApiTags('Parâmetros')
@ApiErros(400, 401)
@Controller('parametros')
export class ParametrosController {
  constructor(private readonly parametros: ParametrosService) {}

  @Get()
  @ApiOperation({ summary: 'Mostra os parâmetros do sistema' })
  buscar(): Promise<ParametrosDto> {
    return this.parametros.buscar();
  }

  @Patch()
  @Papeis('ADMIN')
  @ApiOperation({
    summary: 'Altera os parâmetros enviados (ADMIN)',
    description:
      '`alertaVencimentoDias` é o prazo global do alerta de vencimento da ' +
      'dispensa. O prazo do item, quando existe, vale no lugar dele.',
  })
  @ApiErros(403)
  atualizar(
    @AtorAtual() ator: Ator,
    @Body() dados: AtualizarParametrosDto,
  ): Promise<ParametrosDto> {
    return this.parametros.atualizar(ator, dados);
  }
}
