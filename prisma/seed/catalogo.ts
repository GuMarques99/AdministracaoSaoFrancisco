export interface ItemCatalogoSeed {
  nome: string;
  /** Sigla da unidade em que o estoque é controlado (ver unidades.ts). */
  unidadeBase: string;
  /** Sinônimos e plurais. O nome entra automaticamente. */
  apelidos: string[];
  /** Sigla da unidade → quantas unidades base cabem nela. */
  conversoes: Record<string, string>;
  /** Na unidade base. Só vale na criação do item. */
  estoqueMinimo?: string;
}

// Itens básicos da dispensa (issue #30). A lista completa, com unidades,
// apelidos e estoques mínimos, será montada em conjunto na issue #33.
//
// Regras:
//   - cada nome ou apelido leva a um único item; acentos e maiúsculas são
//     ignorados, mas hífen e plural não ("ovo" e "ovos" são termos distintos);
//   - item vendido em mais de um tamanho: uma unidade base e um tamanho
//     padrão por embalagem (arroz em kg, pacote = 5 kg). Outros tamanhos são
//     informados na unidade base ("1 kg de arroz");
//   - sem conversão, a embalagem tem tamanhos variados demais: informe na
//     unidade base;
//   - limpeza e descartáveis também entram na dispensa.
//
// O seed só acrescenta: cria o que falta e nunca altera nem apaga o que já
// está no banco. Ele fica versionado por enquanto e sai antes da versão final.
export const CATALOGO: ItemCatalogoSeed[] = [
  // Grãos e secos
  {
    nome: 'Arroz',
    unidadeBase: 'kg',
    apelidos: ['arroz branco', 'arroz agulhinha', 'arroz tipo 1'],
    conversoes: { pct: '5' },
  },
  {
    nome: 'Feijão carioca',
    unidadeBase: 'kg',
    apelidos: ['feijao', 'feijao carioquinha'],
    conversoes: { pct: '1' },
  },
  {
    nome: 'Feijão preto',
    unidadeBase: 'kg',
    apelidos: [],
    conversoes: { pct: '1' },
  },
  {
    nome: 'Açúcar',
    unidadeBase: 'kg',
    apelidos: ['acucar refinado'],
    conversoes: { pct: '1' },
  },
  {
    nome: 'Sal',
    unidadeBase: 'kg',
    apelidos: ['sal refinado'],
    conversoes: { pct: '1' },
  },
  {
    nome: 'Café',
    unidadeBase: 'kg',
    apelidos: ['cafe em po', 'po de cafe'],
    conversoes: { pct: '0.5' },
  },
  {
    nome: 'Farinha de trigo',
    unidadeBase: 'kg',
    apelidos: ['trigo'],
    conversoes: { pct: '1' },
  },
  {
    nome: 'Fubá',
    unidadeBase: 'kg',
    apelidos: ['fuba mimoso'],
    conversoes: { pct: '1' },
  },
  {
    nome: 'Macarrão',
    unidadeBase: 'kg',
    apelidos: ['espaguete', 'macarrao espaguete'],
    conversoes: { pct: '0.5' },
  },
  {
    nome: 'Milho de pipoca',
    unidadeBase: 'kg',
    apelidos: ['pipoca', 'milho pipoca'],
    conversoes: { pct: '0.5' },
  },
  {
    nome: 'Amendoim',
    unidadeBase: 'kg',
    apelidos: ['amendoins'],
    conversoes: {},
  },
  {
    nome: 'Óleo de soja',
    unidadeBase: 'L',
    apelidos: ['oleo', 'oleos', 'oleos de soja'],
    conversoes: { gf: '0.9', lata: '0.9' },
  },

  // Laticínios e ovos
  {
    nome: 'Leite',
    unidadeBase: 'L',
    apelidos: ['leite integral', 'leites'],
    conversoes: { cx: '1' },
  },
  {
    nome: 'Leite condensado',
    unidadeBase: 'un',
    apelidos: ['leites condensados'],
    conversoes: { lata: '1', cx: '1' },
  },
  {
    nome: 'Ovo',
    unidadeBase: 'un',
    apelidos: ['ovos'],
    conversoes: {},
  },

  // Hortifrúti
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
  { nome: 'Batata', unidadeBase: 'kg', apelidos: ['batatas'], conversoes: {} },
  { nome: 'Cebola', unidadeBase: 'kg', apelidos: ['cebolas'], conversoes: {} },
  { nome: 'Alho', unidadeBase: 'kg', apelidos: ['alhos'], conversoes: {} },
  {
    nome: 'Cenoura',
    unidadeBase: 'kg',
    apelidos: ['cenouras'],
    conversoes: {},
  },

  // Bebidas
  {
    nome: 'Refrigerante',
    unidadeBase: 'L',
    apelidos: ['refrigerantes', 'refri'],
    conversoes: { gf: '2' },
  },
  {
    nome: 'Água mineral',
    unidadeBase: 'L',
    apelidos: ['agua', 'aguas', 'aguas minerais'],
    conversoes: {},
  },

  // Limpeza
  {
    nome: 'Detergente',
    unidadeBase: 'un',
    apelidos: ['detergentes'],
    conversoes: {},
  },
  {
    nome: 'Água sanitária',
    unidadeBase: 'L',
    apelidos: ['aguas sanitarias', 'cloro'],
    conversoes: {},
  },
  {
    nome: 'Sabão em pó',
    unidadeBase: 'kg',
    apelidos: [],
    conversoes: {},
  },
  {
    nome: 'Esponja',
    unidadeBase: 'un',
    apelidos: ['esponjas', 'esponja de louca', 'esponjas de louca'],
    conversoes: {},
  },
  {
    nome: 'Saco de lixo',
    unidadeBase: 'un',
    apelidos: ['sacos de lixo', 'saco para lixo', 'sacos para lixo'],
    conversoes: {},
  },
  {
    nome: 'Papel higiênico',
    unidadeBase: 'un',
    apelidos: ['papeis higienicos'],
    conversoes: {},
  },

  // Descartáveis
  {
    nome: 'Copo descartável',
    unidadeBase: 'un',
    apelidos: [
      'copos descartaveis',
      'copo plastico',
      'copos plasticos',
      'copinho',
      'copinhos',
    ],
    conversoes: { pct: '100' },
  },
  {
    nome: 'Prato descartável',
    unidadeBase: 'un',
    apelidos: ['pratos descartaveis'],
    conversoes: {},
  },
  {
    nome: 'Guardanapo',
    unidadeBase: 'un',
    apelidos: ['guardanapos'],
    conversoes: {},
  },
  {
    nome: 'Garfo descartável',
    unidadeBase: 'un',
    apelidos: ['garfos descartaveis', 'garfinho', 'garfinhos'],
    conversoes: {},
  },
];
