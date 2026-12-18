import { Module } from '@nestjs/common';
import { DispensaModule } from '../dispensa/dispensa.module.js';
import { ListasController } from './listas.controller.js';
import { ListasService } from './listas.service.js';
import { ReservasListaService } from './reservas-lista.service.js';

const SERVICOS = [ListasService, ReservasListaService];

/** Listas de necessidades (barraquinhas), com reservas na dispensa. */
@Module({
  imports: [DispensaModule],
  controllers: [ListasController],
  providers: SERVICOS,
  exports: SERVICOS,
})
export class ListasModule {}
