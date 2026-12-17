import type { GrandezaUnidade } from '../../src/generated/prisma/client.js';

export interface UnidadeSeed {
  nome: string;
  sigla: string;
  grandeza: GrandezaUnidade;
  /** Fator para a unidade padrão da grandeza (kg, L, un). Nulo em EMBALAGEM. */
  fatorPadrao: string | null;
  /** Formas de escrever. O nome e a sigla entram automaticamente. */
  apelidos: string[];
}

// Unidades canônicas e apelidos reconhecidos pelo sistema.
export const UNIDADES: UnidadeSeed[] = [
  // Contagem
  {
    nome: 'Unidade',
    sigla: 'un',
    grandeza: 'CONTAGEM',
    fatorPadrao: '1',
    apelidos: ['und', 'unid', 'unidades'],
  },
  {
    nome: 'Dúzia',
    sigla: 'dz',
    grandeza: 'CONTAGEM',
    fatorPadrao: '12',
    apelidos: ['duzias'],
  },
  // Massa
  {
    nome: 'Quilograma',
    sigla: 'kg',
    grandeza: 'MASSA',
    fatorPadrao: '1',
    apelidos: ['kgs', 'quilo', 'quilos', 'kilo', 'kilos', 'quilogramas'],
  },
  {
    nome: 'Grama',
    sigla: 'g',
    grandeza: 'MASSA',
    fatorPadrao: '0.001',
    apelidos: ['gr', 'grs', 'gramas'],
  },
  // Volume
  {
    nome: 'Litro',
    sigla: 'L',
    grandeza: 'VOLUME',
    fatorPadrao: '1',
    apelidos: ['lt', 'lts', 'litros'],
  },
  {
    nome: 'Mililitro',
    sigla: 'mL',
    grandeza: 'VOLUME',
    fatorPadrao: '0.001',
    apelidos: ['mililitros'],
  },
  // Embalagens: o conteúdo depende do item (tabela item_conversoes)
  {
    nome: 'Pacote',
    sigla: 'pct',
    grandeza: 'EMBALAGEM',
    fatorPadrao: null,
    apelidos: ['pacotes'],
  },
  {
    nome: 'Caixa',
    sigla: 'cx',
    grandeza: 'EMBALAGEM',
    fatorPadrao: null,
    apelidos: ['caixas'],
  },
  {
    nome: 'Fardo',
    sigla: 'fd',
    grandeza: 'EMBALAGEM',
    fatorPadrao: null,
    apelidos: ['fardos'],
  },
  {
    nome: 'Saco',
    sigla: 'sc',
    grandeza: 'EMBALAGEM',
    fatorPadrao: null,
    apelidos: ['sacos'],
  },
  {
    nome: 'Lata',
    sigla: 'lata',
    grandeza: 'EMBALAGEM',
    fatorPadrao: null,
    apelidos: ['latas'],
  },
  {
    nome: 'Garrafa',
    sigla: 'gf',
    grandeza: 'EMBALAGEM',
    fatorPadrao: null,
    apelidos: ['garrafas'],
  },
];
