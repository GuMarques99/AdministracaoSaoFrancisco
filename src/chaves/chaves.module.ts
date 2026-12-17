import { Module } from '@nestjs/common';
import { ChavesController } from './chaves.controller.js';
import { ChavesService } from './chaves.service.js';
import { EmprestimosChaveController } from './emprestimos-chave.controller.js';
import { EmprestimosChaveService } from './emprestimos-chave.service.js';
import { MolhosController } from './molhos.controller.js';
import { MolhosService } from './molhos.service.js';

@Module({
  controllers: [MolhosController, ChavesController, EmprestimosChaveController],
  providers: [MolhosService, ChavesService, EmprestimosChaveService],
  exports: [MolhosService, ChavesService, EmprestimosChaveService],
})
export class ChavesModule {}
