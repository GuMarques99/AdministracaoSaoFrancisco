import {
  ConflictException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import { ResolucaoService } from './resolucao.service.js';

const unidade = (
  id: number,
  nome: string,
  sigla: string,
  grandeza: string,
  fator: string | null,
) => ({
  id,
  nome,
  sigla,
  grandeza,
  fatorPadrao: fator === null ? null : new Prisma.Decimal(fator),
});
const UN = unidade(1, 'Unidade', 'un', 'CONTAGEM', '1');
const KG = unidade(3, 'Quilograma', 'kg', 'MASSA', '1');
const GRAMA = unidade(4, 'Grama', 'g', 'MASSA', '0.001');
const PACOTE = unidade(7, 'Pacote', 'pct', 'EMBALAGEM', null);

const item = (
  id: number,
  nome: string,
  unidadeBase: typeof KG,
  conversoes: object[] = [],
  ativo = true,
) => ({ id, nome, unidadeBase, conversoes, ativo });
const ARROZ = item(1, 'Arroz', KG, [
  { unidade: PACOTE, fator: new Prisma.Decimal(5) },
]);
const TOMATE = item(2, 'Tomate', KG);
const OVO = item(3, 'Ovo', UN);
const FARINHA = item(4, 'Farinha', KG, [], false);
const CARGA = item(5, 'Carga', KG, [
  { unidade: PACOTE, fator: new Prisma.Decimal(100_000) },
]);

const ITENS: Record<string, object> = {
  arroz: ARROZ,
  'arroz agulhinha': ARROZ,
  tomate: TOMATE,
  'tomate italiano': TOMATE,
  'tomate longa-vida': TOMATE,
  ovos: OVO,
  farinha: FARINHA,
  carga: CARGA,
};
const UNIDADES: Record<string, object> = {
  unidade: UN,
  un: UN,
  kg: KG,
  quilos: KG,
  g: GRAMA,
  pacotes: PACOTE,
};

describe('ResolucaoService', () => {
  type Busca = { where: { apelido: string } };
  const servico = new ResolucaoService({
    itemApelido: {
      findUnique: ({ where }: Busca) =>
        Promise.resolve(
          where.apelido in ITENS ? { item: ITENS[where.apelido] } : null,
        ),
    },
    unidadeApelido: {
      findUnique: ({ where }: Busca) =>
        Promise.resolve(
          where.apelido in UNIDADES
            ? { unidade: UNIDADES[where.apelido] }
            : null,
        ),
    },
  } as unknown as PrismaService);

  const resolver = (texto: string, quantidade: number, unidade?: string) =>
    servico.resolver({ item: texto, quantidade, unidade });

  it('"2 pacotes de arroz" -> Arroz, 10 kg', async () => {
    await expect(resolver('arroz', 2, 'pacotes')).resolves.toEqual({
      item: { id: 1, nome: 'Arroz' },
      quantidade: 10,
      unidadeBase: { id: 3, nome: 'Quilograma', sigla: 'kg' },
      quantidadeInformada: 2,
      unidadeInformada: { id: 7, nome: 'Pacote', sigla: 'pct' },
    });
  });

  it.each<[string, number, string | undefined, string, number]>([
    ['arroz', 5, 'kg', 'Arroz', 5],
    ['arroz', 500, 'g', 'Arroz', 0.5],
    ['  ARROZ   Agulhinha ', 1, ' KG ', 'Arroz', 1],
    ['Tomate italiano', 3, 'quilos', 'Tomate', 3],
    ['tomate longa-vida', 2.5, 'Quilos', 'Tomate', 2.5],
    ['ovos', 10, undefined, 'Ovo', 10],
  ])('%s, %d %s -> %s, %d', async (texto, qtd, un, nome, esperado) => {
    await expect(resolver(texto, qtd, un)).resolves.toMatchObject({
      item: { nome },
      quantidade: esperado,
    });
  });

  it('item fora do catálogo: 404 com o texto informado', async () => {
    const erro = resolver('Batata', 1, 'kg');
    await expect(erro).rejects.toThrow(NotFoundException);
    await expect(erro).rejects.toThrow('Item "Batata" não está no catálogo');
  });

  it('unidade desconhecida: 404 com o texto informado', async () => {
    const erro = resolver('arroz', 1, 'arroba');
    await expect(erro).rejects.toThrow(NotFoundException);
    await expect(erro).rejects.toThrow('Unidade "arroba" não reconhecida');
  });

  it('item excluído: 409', async () => {
    await expect(resolver('farinha', 1, 'kg')).rejects.toThrow(
      ConflictException,
    );
  });

  it('unidade sem conversão: 422 que diz quais servem', async () => {
    const erro = resolver('arroz', 3);
    await expect(erro).rejects.toThrow(UnprocessableEntityException);
    await expect(erro).rejects.toThrow(
      'Arroz não tem conversão de Unidade para Quilograma. Unidades do item: Quilograma, Pacote',
    );
  });

  it('zero (contagem): vale sem unidade, na unidade base', async () => {
    const zerado = { quantidade: 0, unidadeInformada: { sigla: 'kg' } };
    await expect(resolver('arroz', 0)).resolves.toMatchObject(zerado);
    await expect(resolver('arroz', 0, 'pacotes')).resolves.toMatchObject({
      quantidade: 0,
      unidadeInformada: { sigla: 'pct' },
    });
  });

  it.each([
    ['pequena', 'arroz', 0.4, 'g'],
    ['grande', 'carga', 1_000_000, 'pacotes'],
  ])('quantidade %s demais: 422', async (tamanho, texto, qtd, un) => {
    const erro = resolver(texto, qtd, un);
    await expect(erro).rejects.toThrow(UnprocessableEntityException);
    await expect(erro).rejects.toThrow(`Quantidade ${tamanho} demais`);
  });
});
