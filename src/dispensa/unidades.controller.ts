import { Controller, Get } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { ApiErros } from '../common/erros/api-erros.decorator.js';
import { UnidadeDto } from './unidade.dto.js';
import { UnidadesService } from './unidades.service.js';

@ApiTags('Dispensa: unidades')
@ApiErros(401)
@Controller('unidades')
export class UnidadesController {
  constructor(private readonly unidades: UnidadesService) {}

  @Get()
  @ApiOperation({
    summary: 'Lista as unidades de medida e seus apelidos',
    description: 'As unidades são mantidas pelo seed (npm run db:seed).',
  })
  listar(): Promise<UnidadeDto[]> {
    return this.unidades.listar();
  }
}
