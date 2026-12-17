import {
  createParamDecorator,
  ExecutionContext,
  SetMetadata,
  UnauthorizedException,
} from '@nestjs/common';
import type { PapelUsuario } from '../generated/prisma/client.js';
import type { Ator } from '../auditoria/auditoria.service.js';
import type {
  RequisicaoAutenticada,
  UsuarioAutenticadoDto,
} from './usuario-autenticado.dto.js';

export const ROTA_PUBLICA = 'rotaPublica';
export const PAPEIS_PERMITIDOS = 'papeisPermitidos';

/** Libera a rota (ou o controller inteiro) sem API key. Ex.: /health. */
export const Publico = () => SetMetadata(ROTA_PUBLICA, true);

/**
 * Restringe a rota aos papéis informados (equivale ao [Authorize(Roles = ...)]).
 * Sem este decorator, qualquer usuário autenticado acessa.
 */
export const Papeis = (...papeis: PapelUsuario[]) =>
  SetMetadata(PAPEIS_PERMITIDOS, papeis);

function usuarioDaRequisicao(ctx: ExecutionContext): UsuarioAutenticadoDto {
  const usuario = ctx
    .switchToHttp()
    .getRequest<RequisicaoAutenticada>().usuario;
  if (!usuario) {
    // Só acontece se a rota for @Publico() e ainda assim pedir o usuário.
    throw new UnauthorizedException('Rota sem usuário autenticado');
  }
  return usuario;
}

/** Injeta o usuário autenticado no parâmetro do método do controller. */
export const UsuarioAtual = createParamDecorator(
  (_dados: unknown, ctx: ExecutionContext) => usuarioDaRequisicao(ctx),
);

/** Injeta quem está agindo, pronto para a auditoria (canal API). */
export const AtorAtual = createParamDecorator(
  (_dados: unknown, ctx: ExecutionContext): Ator => ({
    usuarioId: usuarioDaRequisicao(ctx).id,
    canal: 'API',
  }),
);
