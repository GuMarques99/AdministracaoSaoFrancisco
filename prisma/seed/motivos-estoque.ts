import type { TipoMovimentacao } from '../../src/generated/prisma/client.js';
import { MOTIVO_PADRAO_BAIXA } from '../../src/dispensa/motivo-padrao.js';

export interface MotivoEstoqueSeed {
  /** Identificador estável: não mude depois de usado (mude o nome). */
  codigo: string;
  nome: string;
  tipo: Extract<TipoMovimentacao, 'ENTRADA' | 'BAIXA'>;
}

// Motivos de entrada e baixa da dispensa. Para mudar: edite aqui e rode
// `npm run db:seed`. Um motivo retirado da lista fica inativo: não aceita
// movimentações novas, mas continua no histórico.
export const MOTIVOS_ESTOQUE: MotivoEstoqueSeed[] = [
  { codigo: 'COMPRA', nome: 'Compra', tipo: 'ENTRADA' },
  { codigo: 'DOACAO_RECEBIDA', nome: 'Doação recebida', tipo: 'ENTRADA' },

  { codigo: MOTIVO_PADRAO_BAIXA, nome: 'Consumo', tipo: 'BAIXA' },
  { codigo: 'VENCIDO', nome: 'Vencido', tipo: 'BAIXA' },
  { codigo: 'ESTRAGADO', nome: 'Estragado', tipo: 'BAIXA' },
];
