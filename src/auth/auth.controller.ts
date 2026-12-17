import { Controller, Get } from '@nestjs/common';
import {
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ErroRespostaDto } from '../common/erros/erro-resposta.dto.js';
import { UsuarioAtual } from './auth.decorators.js';
import { UsuarioAutenticadoDto } from './usuario-autenticado.dto.js';

@ApiTags('Autenticação')
@ApiUnauthorizedResponse({
  description: 'API key ausente, inválida ou revogada',
  type: ErroRespostaDto,
})
@Controller('auth')
export class AuthController {
  @Get('eu')
  @ApiOperation({ summary: 'Mostra o usuário dono da API key' })
  eu(@UsuarioAtual() usuario: UsuarioAutenticadoDto): UsuarioAutenticadoDto {
    return usuario;
  }
}
