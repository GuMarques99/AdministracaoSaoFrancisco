export interface ItemCatalogoSeed {
  nome: string;
  /** Sigla da unidade em que o estoque é controlado (ver unidades.ts). */
  unidadeBase: string;
  /** Sinônimos e plurais. O nome entra automaticamente. */
  apelidos: string[];
  /** Sigla da unidade → quantas unidades base cabem nela. */
  conversoes: Record<string, string>;
}

// Amostra para desenvolvimento. A lista real será definida na issue #30.
// O seed só acrescenta: cria o que falta e nunca altera nem apaga o que já
// está no banco.
export const CATALOGO: ItemCatalogoSeed[] = [
  {
    nome: 'Arroz',
    unidadeBase: 'kg',
    apelidos: ['arroz branco', 'arroz agulhinha'],
    conversoes: { pct: '5' },
  },
  {
    nome: 'Tomate',
    unidadeBase: 'kg',
    apelidos: [
      'tomates',
      'tomate italiano',
      'tomate longa-vida',
      'tomate longa vida',
    ],
    conversoes: {},
  },
  {
    nome: 'Óleo de soja',
    unidadeBase: 'L',
    apelidos: ['oleo'],
    conversoes: { gf: '0.9' },
  },
  {
    nome: 'Ovo',
    unidadeBase: 'un',
    apelidos: ['ovos'],
    conversoes: {},
  },
];
