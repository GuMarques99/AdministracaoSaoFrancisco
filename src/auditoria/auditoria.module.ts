import { Global, Module } from '@nestjs/common';
import { AuditoriaService } from './auditoria.service.js';

// Global: todos os módulos podem injetar AuditoriaService.
@Global()
@Module({
  providers: [AuditoriaService],
  exports: [AuditoriaService],
})
export class AuditoriaModule {}
