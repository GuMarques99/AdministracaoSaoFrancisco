import { Module } from '@nestjs/common';
import { EmprestimosItemController } from './emprestimos-item.controller.js';
import { EmprestimosItemService } from './emprestimos-item.service.js';
import { ItensPatrimonioController } from './itens-patrimonio.controller.js';
import { ItensPatrimonioService } from './itens-patrimonio.service.js';
import { MovimentacoesPatrimonioController } from './movimentacoes-patrimonio.controller.js';
import { MovimentacoesPatrimonioService } from './movimentacoes-patrimonio.service.js';

@Module({
  controllers: [
    ItensPatrimonioController,
    MovimentacoesPatrimonioController,
    EmprestimosItemController,
  ],
  providers: [
    ItensPatrimonioService,
    MovimentacoesPatrimonioService,
    EmprestimosItemService,
  ],
  exports: [
    ItensPatrimonioService,
    MovimentacoesPatrimonioService,
    EmprestimosItemService,
  ],
})
export class InventarioModule {}
