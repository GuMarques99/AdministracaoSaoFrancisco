import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { PapelUsuario } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { PAPEIS_PERMITIDOS, ROTA_PUBLICA } from './auth.decorators.js';
import { hashChaveApi } from './chave-api.js';
import type { RequisicaoAutenticada } from './usuario-autenticado.dto.js';

export const HEADER_API_KEY = 'x-api-key';

/** Intervalo mínimo entre gravações de "último uso", para não escrever a cada requisição. */
const INTERVALO_ULTIMO_USO_MS = 60_000;

/**
 * Guard global (equivale a um filtro de autorização no ASP.NET Core):
 * toda rota exige uma API key válida, salvo as marcadas com @Publico().
 */
@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const alvos = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(ROTA_PUBLICA, alvos)) {
      return true;
    }

    const req = ctx.switchToHttp().getRequest<RequisicaoAutenticada>();
    const chave = req.header(HEADER_API_KEY);
    if (!chave) {
      throw new UnauthorizedException('Informe a API key no header X-API-Key');
    }

    const registro = await this.prisma.chaveApi.findUnique({
      where: { hash: hashChaveApi(chave) },
      include: { usuario: true },
    });
    if (!registro || registro.revogadaEm || !registro.usuario.ativo) {
      throw new UnauthorizedException('API key inválida');
    }

    const agora = Date.now();
    if (
      !registro.ultimoUsoEm ||
      agora - registro.ultimoUsoEm.getTime() > INTERVALO_ULTIMO_USO_MS
    ) {
      await this.prisma.chaveApi.update({
        where: { id: registro.id },
        data: { ultimoUsoEm: new Date(agora) },
      });
    }

    const { id, nome, papel } = registro.usuario;
    req.usuario = { id, nome, papel };

    const papeis = this.reflector.getAllAndOverride<PapelUsuario[]>(
      PAPEIS_PERMITIDOS,
      alvos,
    );
    if (papeis?.length && !papeis.includes(papel)) {
      throw new ForbiddenException(
        `Acesso restrito ao(s) papel(éis): ${papeis.join(', ')}`,
      );
    }
    return true;
  }
}
