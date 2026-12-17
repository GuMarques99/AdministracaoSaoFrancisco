import type { TipoMovimentacaoPatrimonio } from '../../src/generated/prisma/client.js';

export interface MotivoSeed {
  /** Identificador estável: não mude depois de usado (mude o nome). */
  codigo: string;
  nome: string;
  tipo: Exclude<TipoMovimentacaoPatrimonio, 'INVENTARIO'>;
}

// Motivos de entrada e saída do patrimônio. Lista provisória, a validar.
// Para mudar: edite aqui e rode `npm run db:seed`. Um motivo retirado da lista
// fica inativo: não aceita movimentações novas, mas continua no histórico.
export const MOTIVOS_PATRIMONIO: MotivoSeed[] = [
  { codigo: 'COMPRA', nome: 'Compra', tipo: 'ENTRADA' },
  { codigo: 'DOACAO_RECEBIDA', nome: 'Doação recebida', tipo: 'ENTRADA' },
  {
    codigo: 'EMPRESTIMO_NAO_REGISTRADO',
    nome: 'Emprestado anteriormente e não registrado',
    tipo: 'ENTRADA',
  },
  { codigo: 'ENCONTRADO', nome: 'Encontrado', tipo: 'ENTRADA' },
  { codigo: 'OUTRA_ENTRADA', nome: 'Outro (entrada)', tipo: 'ENTRADA' },

  { codigo: 'EXTRAVIADO', nome: 'Extraviado', tipo: 'SAIDA' },
  { codigo: 'QUEBRADO', nome: 'Quebrado', tipo: 'SAIDA' },
  { codigo: 'DESCARTADO', nome: 'Descartado', tipo: 'SAIDA' },
  { codigo: 'DOADO', nome: 'Doado', tipo: 'SAIDA' },
  { codigo: 'OUTRA_SAIDA', nome: 'Outro (saída)', tipo: 'SAIDA' },
];
