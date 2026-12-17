import { Module } from '@nestjs/common';
import { ItensCatalogoController } from './itens-catalogo.controller.js';
import { ItensCatalogoService } from './itens-catalogo.service.js';
import { ResolucaoService } from './resolucao.service.js';
import { UnidadesController } from './unidades.controller.js';
import { UnidadesService } from './unidades.service.js';

@Module({
  controllers: [UnidadesController, ItensCatalogoController],
  providers: [UnidadesService, ItensCatalogoService, ResolucaoService],
  exports: [UnidadesService, ItensCatalogoService, ResolucaoService],
})
export class DispensaModule {}
