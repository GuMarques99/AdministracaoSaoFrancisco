import {
  campoCsv,
  decodificar,
  LIMITE_DE_LINHAS,
  lerEstoque,
} from './leitor-estoque.js';

const CABECALHO = 'item;quantidade;unidade;validade';
const ler = (...linhas: string[]) =>
  lerEstoque([CABECALHO, ...linhas].join('\n'));

describe('lerEstoque', () => {
  it('lê item, quantidade com vírgula, unidade e validade', () => {
    expect(
      ler('Arroz;2,5;kg;10/01/2027', 'Ovos;12;;', 'Leite;0;L;1/2/2027'),
    ).toEqual({
      linhas: [
        {
          numero: 2,
          item: 'Arroz',
          quantidade: 2.5,
          unidade: 'kg',
          validade: '2027-01-10',
        },
        {
          numero: 3,
          item: 'Ovos',
          quantidade: 12,
          unidade: null,
          validade: null,
        },
        {
          numero: 4,
          item: 'Leite',
          quantidade: 0,
          unidade: 'L',
          validade: '2027-02-01',
        },
      ],
      semQuantidade: 0,
      problemas: [],
    });
  });

  it('BOM, CRLF, espaços, linhas vazias e colunas faltando no fim', () => {
    const texto = `\uFEFF Item ; Quantidade;Unidade;Validade;;\r\n\r\n Arroz ; 2 \r\n;;;\r\nFeijão;1;kg`;
    const { linhas, problemas } = lerEstoque(texto);
    expect(problemas).toEqual([]);
    expect(linhas).toEqual([
      {
        numero: 3,
        item: 'Arroz',
        quantidade: 2,
        unidade: null,
        validade: null,
      },
      {
        numero: 5,
        item: 'Feijão',
        quantidade: 1,
        unidade: 'kg',
        validade: null,
      },
    ]);
  });

  it('linha sem quantidade é ignorada e contada', () => {
    const { linhas, semQuantidade } = ler(
      'Arroz;;kg;',
      'Feijão;1;kg;',
      'Sal;;un;',
    );
    expect(linhas.map((l) => l.item)).toEqual(['Feijão']);
    expect(semQuantidade).toBe(2);
  });

  it('campos entre aspas, como o Excel grava', () => {
    const { linhas } = ler(
      '"Molho; de tomate";"1,5";kg;',
      '"Pão ""caseiro""";2;;',
    );
    expect(linhas.map((l) => [l.item, l.quantidade])).toEqual([
      ['Molho; de tomate', 1.5],
      ['Pão "caseiro"', 2],
    ]);
  });

  it('aponta todos os problemas, com o número de cada linha', () => {
    const { linhas, problemas } = ler(
      ';2;kg;',
      'Arroz;2.5;kg;',
      'Arroz;abc;kg;',
      'Arroz;1,2345;kg;',
      'Arroz;2000000;kg;',
      'Arroz;1;kg;31/02/2027',
      'Arroz;1;kg;2027-01-10',
      'Arroz;1;kg;;extra',
      'Feijão;1;kg;',
    );
    expect(linhas.map((l) => l.numero)).toEqual([10]);
    expect(problemas).toEqual([
      { numero: 2, problemas: ['Falta o item'] },
      {
        numero: 3,
        problemas: [
          'Quantidade "2.5" inválida: use vírgula nos decimais (ex.: 2,5)',
        ],
      },
      { numero: 4, problemas: ['Quantidade "abc" inválida'] },
      {
        numero: 5,
        problemas: ['Quantidade "1,2345" com mais de 3 casas decimais'],
      },
      { numero: 6, problemas: ['Quantidade "2000000" grande demais'] },
      {
        numero: 7,
        problemas: ['Validade "31/02/2027" inválida: use dd/mm/aaaa'],
      },
      {
        numero: 8,
        problemas: ['Validade "2027-01-10" inválida: use dd/mm/aaaa'],
      },
      {
        numero: 9,
        problemas: [
          'Colunas a mais: o formato é item;quantidade;unidade;validade',
        ],
      },
    ]);
  });

  it.each([
    ['vazio', '', 1],
    ['só linhas em branco', '\n ; ;\n', 1],
    ['sem cabeçalho', 'Arroz;2;kg;', 1],
    ['colunas fora de ordem', '\nitem;unidade;quantidade;validade', 2],
    ['coluna faltando', 'item;quantidade;unidade', 1],
    ['separado por vírgula', 'item,quantidade,unidade,validade', 1],
  ])('cabeçalho: %s', (_nome, texto, numero) => {
    const { linhas, problemas } = lerEstoque(texto);
    expect(linhas).toEqual([]);
    expect(problemas).toHaveLength(1);
    expect(problemas[0].numero).toBe(numero);
  });

  it(`até ${LIMITE_DE_LINHAS} linhas com quantidade`, () => {
    const linhas = Array.from(
      { length: LIMITE_DE_LINHAS + 1 },
      (_, i) => `Item ${i};1;;`,
    );
    const leitura = ler('Sal;;;', ...linhas);
    expect(leitura.linhas).toHaveLength(LIMITE_DE_LINHAS);
    expect(leitura.problemas).toEqual([
      {
        numero: LIMITE_DE_LINHAS + 3,
        problemas: [
          `Passou do limite de ${LIMITE_DE_LINHAS} linhas com quantidade: divida o arquivo`,
        ],
      },
    ]);
  });
});

describe('decodificar', () => {
  it('UTF-8, com ou sem BOM', () => {
    const texto = 'Feijão;1;kg;';
    const utf8 = new TextEncoder().encode(texto);
    expect(decodificar(utf8)).toBe(texto);
    expect(decodificar(new Uint8Array([0xef, 0xbb, 0xbf, ...utf8]))).toBe(
      texto,
    );
  });

  it('Windows-1252, como o CSV comum do Excel', () => {
    // "Feijão" com ã = 0xE3.
    const bytes = new Uint8Array([0x46, 0x65, 0x69, 0x6a, 0xe3, 0x6f]);
    expect(decodificar(bytes)).toBe('Feijão');
  });
});

describe('campoCsv', () => {
  it('põe entre aspas só o que precisa', () => {
    expect(campoCsv('Arroz')).toBe('Arroz');
    expect(campoCsv('Molho; de tomate')).toBe('"Molho; de tomate"');
    expect(campoCsv('Pão "caseiro"')).toBe('"Pão ""caseiro"""');
  });
});
