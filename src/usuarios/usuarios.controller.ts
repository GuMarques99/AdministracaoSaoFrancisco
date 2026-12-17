import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Papeis } from '../auth/auth.decorators.js';
import { ApiErros } from '../common/erros/api-erros.decorator.js';
import { ParseIdPipe } from '../common/parse-id.pipe.js';
import { FiltroUsuariosDto, UsuarioDto } from './usuario.dto.js';
import { UsuariosService } from './usuarios.service.js';

// Só ADMIN. Para ver o próprio cadastro, qualquer usuário usa GET /auth/eu.
@ApiTags('Usuários')
@ApiErros(400, 401, 403)
@Papeis('ADMIN')
@Controller('usuarios')
export class UsuariosController {
  constructor(private readonly usuarios: UsuariosService) {}

  @Get()
  @ApiOperation({ summary: 'Lista os usuários do sistema e seus papéis' })
  listar(@Query() filtro: FiltroUsuariosDto): Promise<UsuarioDto[]> {
    return this.usuarios.listar(filtro);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Mostra um usuário' })
  @ApiErros(404)
  buscar(@Param('id', ParseIdPipe) id: number): Promise<UsuarioDto> {
    return this.usuarios.buscar(id);
  }
}
