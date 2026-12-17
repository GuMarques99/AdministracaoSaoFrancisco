import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ApiKeyGuard } from './api-key.guard.js';
import { AuthController } from './auth.controller.js';

@Module({
  controllers: [AuthController],
  // APP_GUARD registra o guard para TODAS as rotas da aplicação.
  providers: [{ provide: APP_GUARD, useClass: ApiKeyGuard }],
})
export class AuthModule {}
