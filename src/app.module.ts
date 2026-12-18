import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_PIPE } from '@nestjs/core';
import { AuditoriaModule } from './auditoria/auditoria.module.js';
import { AuthModule } from './auth/auth.module.js';
import { ChavesModule } from './chaves/chaves.module.js';
import { criarValidationPipe } from './common/erros/erro-validacao.js';
import { FiltroExcecoes } from './common/erros/filtro-excecoes.js';
import { validateEnv } from './config/env.validation.js';
import { DispensaModule } from './dispensa/dispensa.module.js';
import { HealthController } from './health/health.controller.js';
import { InventarioModule } from './inventario/inventario.module.js';
import { ListasModule } from './listas/listas.module.js';
import { ParametrosModule } from './parametros/parametros.module.js';
import { PessoasModule } from './pessoas/pessoas.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { UsuariosModule } from './usuarios/usuarios.module.js';

@Module({
  imports: [
    // Lê o .env (como o appsettings.json + variáveis de ambiente no ASP.NET Core).
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    PrismaModule,
    AuditoriaModule,
    AuthModule,
    ParametrosModule,
    PessoasModule,
    UsuariosModule,
    ChavesModule,
    InventarioModule,
    DispensaModule,
    ListasModule,
  ],
  controllers: [HealthController],
  providers: [
    // Registrados aqui (e não no main.ts) para valerem também nos testes e2e.
    { provide: APP_PIPE, useFactory: criarValidationPipe },
    { provide: APP_FILTER, useClass: FiltroExcecoes },
  ],
})
export class AppModule {}
