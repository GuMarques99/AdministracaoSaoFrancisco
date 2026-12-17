import { Prisma } from '../generated/prisma/client.js';
import {
  converterParaBase,
  problemasNasConversoes,
  type RegrasDoItem,
  type UnidadeConversivel,
} from './conversao.js';

const unidade = (
  id: number,
  nome: string,
  grandeza: UnidadeConversivel['grandeza'],
  fator: string | null,
): UnidadeConversivel => ({
  id,
  nome,
  grandeza,
  fatorPadrao: fator === null ? null : new Prisma.Decimal(fator),
});

const UN = unidade(1, 'Unidade', 'CONTAGEM', '1');
const DUZIA = unidade(2, 'Dúzia', 'CONTAGEM', '12');
const KG = unidade(3, 'Quilograma', 'MASSA', '1');
const GRAMA = unidade(4, 'Grama', 'MASSA', '0.001');
const LITRO = unidade(5, 'Litro', 'VOLUME', '1');
const ML = unidade(6, 'Mililitro', 'VOLUME', '0.001');
const PACOTE = unidade(7, 'Pacote', 'EMBALAGEM', null);
const CAIXA = unidade(8, 'Caixa', 'EMBALAGEM', null);

const regras = (
  unidadeBase: UnidadeConversivel,
  ...conversoes: [UnidadeConversivel, string][]
): RegrasDoItem => ({
  unidadeBase,
  conversoes: conversoes.map(([u, fator]) => ({ unidade: u, fator })),
});

const ARROZ = regras(KG, [PACOTE, '5']);
const OVO = regras(UN);
const TOMATE = regras(KG, [UN, '0.15'], [CAIXA, '20']);
const OLEO = regras(LITRO, [KG, '1.087']);
const SAL_EM_GRAMAS = regras(GRAMA);
const OVO_EM_DUZIAS = regras(DUZIA);
const BISCOITO = regras(PACOTE, [CAIXA, '24']);

describe('converterParaBase', () => {
  it.each<[string, number, UnidadeConversivel, RegrasDoItem, string]>([
    ['unidade base', 5, KG, ARROZ, '5'],
    ['unidade base fracionada', 2.375, KG, ARROZ, '2.375'],
    ['embalagem do item', 2, PACOTE, ARROZ, '10'],
    ['meia embalagem', 0.5, PACOTE, ARROZ, '2.5'],
    ['mesma grandeza: g -> kg', 500, GRAMA, ARROZ, '0.5'],
    ['mesma grandeza: kg -> g', 1.5, KG, SAL_EM_GRAMAS, '1500'],
    ['mesma grandeza: mL -> L', 900, ML, OLEO, '0.9'],
    ['mesma grandeza: dúzia -> un', 2, DUZIA, OVO, '24'],
    ['mesma grandeza: un -> dúzia', 6, UN, OVO_EM_DUZIAS, '0.5'],
    ['outra grandeza: un -> kg', 10, UN, TOMATE, '1.5'],
    ['via conversão do item: dúzia -> un -> kg', 1, DUZIA, TOMATE, '1.8'],
    ['via conversão do item: g -> kg -> L', 500, GRAMA, OLEO, '0.544'],
    ['embalagem dentro de embalagem', 2, CAIXA, BISCOITO, '48'],
    ['base é embalagem', 3, PACOTE, BISCOITO, '3'],
    [
      'sem erro de ponto flutuante',
      0.1,
      PACOTE,
      regras(KG, [PACOTE, '3']),
      '0.3',
    ],
    ['arredonda para 3 casas', 1, UN, OVO_EM_DUZIAS, '0.083'],
    ['arredonda a metade para cima', 0.5, GRAMA, ARROZ, '0.001'],
    ['pequena demais: zero', 0.4, GRAMA, ARROZ, '0'],
  ])('%s', (_caso, quantidade, informada, item, esperado) => {
    expect(converterParaBase(quantidade, informada, item)?.toString()).toBe(
      esperado,
    );
  });

  it.each<[string, UnidadeConversivel, RegrasDoItem]>([
    ['embalagem não cadastrada', CAIXA, ARROZ],
    ['grandezas diferentes', LITRO, ARROZ],
    ['contagem de item por peso', UN, ARROZ],
    ['embalagem quando a base é outra embalagem', PACOTE, regras(CAIXA)],
  ])('sem conversão: %s', (_caso, informada, item) => {
    expect(converterParaBase(1, informada, item)).toBeNull();
  });

  it('a embalagem vale só para o item em que foi cadastrada', () => {
    const feijao = regras(KG, [PACOTE, '1']);
    expect(converterParaBase(2, PACOTE, ARROZ)?.toNumber()).toBe(10);
    expect(converterParaBase(2, PACOTE, feijao)?.toNumber()).toBe(2);
  });
});

describe('problemasNasConversoes', () => {
  it.each([
    ['sem conversões', OVO],
    ['várias embalagens', regras(KG, [PACOTE, '5'], [CAIXA, '30'])],
    ['outra grandeza e embalagem', TOMATE],
    ['base e conversão em embalagem', BISCOITO],
  ])('aceita: %s', (_caso, item) => {
    expect(problemasNasConversoes(item)).toEqual([]);
  });

  it.each([
    [
      'a própria unidade base',
      regras(KG, [KG, '1']),
      'Quilograma já é a unidade base do item',
    ],
    [
      'unidade repetida',
      regras(KG, [PACOTE, '5'], [PACOTE, '1']),
      'Pacote aparece mais de uma vez',
    ],
    [
      'mesma grandeza da base',
      regras(KG, [GRAMA, '0.001']),
      'Grama já converte automaticamente para Quilograma',
    ],
    [
      'duas da mesma grandeza, que poderiam se contradizer',
      regras(KG, [UN, '0.15'], [DUZIA, '2']),
      'Dúzia já converte automaticamente a partir de Unidade',
    ],
  ])('recusa: %s', (_caso, item, problema) => {
    expect(problemasNasConversoes(item)).toEqual([problema]);
  });
});
