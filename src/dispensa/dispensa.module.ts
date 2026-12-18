import { Module } from '@nestjs/common';
import { ParametrosModule } from '../parametros/parametros.module.js';
import { EstoqueController } from './estoque.controller.js';
import { EstoqueService } from './estoque.service.js';
import { ImportacoesEstoqueController } from './importacoes-estoque.controller.js';
import { ImportacoesEstoqueService } from './importacoes-estoque.service.js';
import { InventariosEstoqueService } from './inventarios-estoque.service.js';
import { ItensCatalogoController } from './itens-catalogo.controller.js';
import { ItensCatalogoService } from './itens-catalogo.service.js';
import { MovimentacoesEstoqueService } from './movimentacoes-estoque.service.js';
import { ResolucaoService } from './resolucao.service.js';
import { UnidadesController } from './unidades.controller.js';
import { UnidadesService } from './unidades.service.js';
import { VencimentosService } from './vencimentos.service.js';

const SERVICOS = [
  UnidadesService,
  ItensCatalogoService,
  ResolucaoService,
  EstoqueService,
  MovimentacoesEstoqueService,
  InventariosEstoqueService,
  VencimentosService,
  ImportacoesEstoqueService,
];

@Module({
  imports: [ParametrosModule],
  controllers: [
    UnidadesController,
    ItensCatalogoController,
    EstoqueController,
    ImportacoesEstoqueController,
  ],
  providers: SERVICOS,
  exports: SERVICOS,
})
export class DispensaModule {}
