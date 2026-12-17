import { Injectable, NotFoundException } from '@nestjs/common';
import { filtroAtivo } from '../common/situacao.js';
import type { Usuario } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { FiltroUsuariosDto, UsuarioDto } from './usuario.dto.js';

/**
 * Só consulta: os usuários são cadastrados previamente pelo seed
 * (npm run db:seed). Não há autocadastro nem troca de papel pela API.
 */
@Injectable()
export class UsuariosService {
  constructor(private readonly prisma: PrismaService) {}

  async listar({ papel, situacao }: FiltroUsuariosDto = {}): Promise<
    UsuarioDto[]
  > {
    const usuarios = await this.prisma.usuario.findMany({
      where: { papel, ativo: filtroAtivo(situacao) },
      orderBy: [{ nome: 'asc' }, { id: 'asc' }],
    });
    return usuarios.map(paraDto);
  }

  async buscar(id: number): Promise<UsuarioDto> {
    const usuario = await this.prisma.usuario.findUnique({ where: { id } });
    if (!usuario) throw new NotFoundException('Usuário não encontrado');
    return paraDto(usuario);
  }
}

/** Não expõe o telegram_id (BigInt, que nem é serializável em JSON). */
function paraDto(usuario: Usuario): UsuarioDto {
  const { id, nome, telefone, papel, ativo, telegramId } = usuario;
  return {
    id,
    nome,
    telefone,
    papel,
    ativo,
    telegramVinculado: telegramId !== null,
  };
}
