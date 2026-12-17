// Estoque da Dispensa, ponta a ponta (entradas, baixas, inventários e saldos).
// Precisa do banco no ar com as migrations e o seed: npm run test:e2e
import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import type { InventarioRegistradoDto } from '../src/dispensa/inventario-estoque.dto.js';
import type { ItemCatalogoDto } from '../src/dispensa/item-catalogo.dto.js';
import type {
  LinhaExtratoEstoqueDto,
  MotivoEstoqueDto,
  MovimentacaoEstoqueDto,
} from '../src/dispensa/movimentacao-estoque.dto.js';
import type { SaldoEstoqueDto } from '../src/dispensa/saldo-estoque.dto.js';
import type { UnidadeDto } from '../src/dispensa/unidade.dto.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { criarUsuario } from './inventario-apoio.js';

// Dados fictícios, exclusivos deste teste (limpos no final).
const TEL_ADMIN = '5500000000951';
const TEL_OPERADOR = '5500000000952';
const PREFIXO = 'e2e estoque:';

async function limpar(prisma: PrismaService): Promise<void> {
  const usuario = { telefone: { in: [TEL_ADMIN, TEL_OPERADOR] } };
  const item = { nome: { startsWith: PREFIXO } };
  await prisma.auditoria.deleteMany({ where: { usuario } });
  // Pelo usuário: o inventário completo também conta os itens que já estavam
  // no banco de desenvolvimento, e assim o saldo deles volta ao que era.
  await prisma.movimentacaoEstoque.deleteMany({ where: { usuario } });
  await prisma.reserva.deleteMany({ where: { usuario } });
  await prisma.lista.deleteMany({ where: { criadoPor: usuario } });
  await prisma.itemCatalogo.deleteMany({ where: item });
  await prisma.chaveApi.deleteMany({ where: { usuario } });
  await prisma.usuario.deleteMany({ where: usuario });
}

describe('Dispensa: estoque (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let admin: { id: number; chave: string };
  let operador: { id: number; chave: string };
  const unidades: Record<string, number> = {};
  const motivos: Record<string, number> = {};
  let sequencia = 0;

  const chamar = (
    metodo: 'get' | 'post' | 'delete',
    caminho: string,
    quem = operador,
  ) =>
    request(app.getHttpServer())[metodo](caminho).set('X-API-Key', quem.chave);

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = modulo.createNestApplication();
    await app.init();

    prisma = app.get(PrismaService);
    await limpar(prisma);
    admin = await criarUsuario(prisma, 'ADMIN', TEL_ADMIN);
    operador = await criarUsuario(prisma, 'OPERADOR', TEL_OPERADOR);

    const un = await chamar('get', '/unidades').expect(200);
    for (const u of un.body as UnidadeDto[]) unidades[u.sigla] = u.id;
    const mo = await chamar('get', '/motivos-estoque').expect(200);
    for (const m of mo.body as MotivoEstoqueDto[]) motivos[m.codigo] = m.id;
  });

  afterAll(async () => {
    await limpar(prisma);
    await app.close();
  });

  /** Item em kg, com pacote de 5 kg (ou o que vier em `extra`). */
  async function criarItem(extra: object = {}): Promise<ItemCatalogoDto> {
    const res = await chamar('post', '/itens-catalogo', admin)
      .send({
        nome: `${PREFIXO} Item ${++sequencia}`,
        unidadeBaseId: unidades.kg,
        conversoes: [{ unidadeId: unidades.pct, fator: 5 }],
        ...extra,
      })
      .expect(201);
    return res.body as ItemCatalogoDto;
  }
  const emUnidades = () => ({ unidadeBaseId: unidades.un, conversoes: [] });

  const movimentar = (
    tipo: string,
    item: string,
    quantidade: number,
    unidade?: string,
    extra: object = {},
  ) =>
    chamar('post', '/movimentacoes-estoque').send({
      tipo,
      item,
      quantidade,
      unidade,
      ...extra,
    });

  const inventariar = (
    itens: [item: string, quantidade: number, unidade?: string][],
    extra: object = {},
  ) =>
    chamar('post', '/inventarios-estoque').send({
      itens: itens.map(([item, quantidade, unidade]) => ({
        item,
        quantidade,
        unidade,
      })),
      ...extra,
    });

  async function saldoDe(id: number): Promise<SaldoEstoqueDto> {
    const res = await chamar('get', `/estoque/${id}`).expect(200);
    return res.body as SaldoEstoqueDto;
  }

  async function extratoDe(id: number): Promise<LinhaExtratoEstoqueDto[]> {
    const res = await chamar('get', `/estoque/${id}/movimentacoes`).expect(200);
    return res.body as LinhaExtratoEstoqueDto[];
  }

  it('sem API key: 401', async () => {
    const http = request(app.getHttpServer());
    await http.get('/estoque').expect(401);
    await http.post('/movimentacoes-estoque').expect(401);
    await http.post('/inventarios-estoque').expect(401);
  });

  it('entrada e baixa: converte, guarda como foi informado e audita', async () => {
    const { id, nome } = await criarItem();
    await movimentar('ENTRADA', nome, 4, 'pacotes', {
      motivoId: motivos.COMPRA,
    }).expect(201);
    const res = await movimentar('BAIXA', nome.toUpperCase(), 500, 'g', {
      observacao: ' Almoço ',
    }).expect(201);
    expect(res.body).toMatchObject({
      item: { id, nome },
      tipo: 'BAIXA',
      motivo: { codigo: 'CONSUMO' },
      variacao: -0.5,
      quantidadeContada: null,
      quantidadeInformada: 500,
      unidadeInformada: { sigla: 'g' },
      observacao: 'Almoço',
      registradoPor: { id: operador.id },
      saldo: { fisico: 19.5, disponivel: 19.5, precisaAcerto: false },
    });

    const auditoria = await prisma.auditoria.findMany({
      where: {
        entidade: 'movimentacoes_estoque',
        entidadeId: String((res.body as MovimentacaoEstoqueDto).id),
      },
    });
    expect(auditoria).toMatchObject([
      { acao: 'CRIAR', usuarioId: operador.id },
    ]);
  });

  it('baixa acima do saldo: aceita, sinaliza e aparece no alerta', async () => {
    const { id, nome } = await criarItem();
    await movimentar('ENTRADA', nome, 5, 'kg').expect(201);
    const res = await movimentar('BAIXA', nome, 8, 'kg').expect(201);
    expect(res.body).toMatchObject({
      saldo: { fisico: -3, precisaAcerto: true },
    });

    const alerta = async () => {
      const lista = await chamar('get', '/estoque')
        .query({ busca: nome, alerta: 'PRECISA_ACERTO' })
        .expect(200);
      return (lista.body as SaldoEstoqueDto[]).map((s) => s.item.id);
    };
    expect(await alerta()).toContain(id);
    await inventariar([[nome, 2, 'kg']]).expect(201);
    expect(await alerta()).not.toContain(id);
  });

  it('perecíveis: baixas avulsas e, depois, novo inventário do que sobrou', async () => {
    const tomate = await criarItem();
    const alface = await criarItem(emUnidades());
    const arroz = await criarItem();
    await movimentar('ENTRADA', arroz.nome, 10, 'kg').expect(201);

    // Inventário só dos perecíveis: o arroz não muda e volta como não contado.
    const inicial = await inventariar([
      [tomate.nome, 8, 'kg'],
      [alface.nome, 6],
    ]).expect(201);
    const { movimentacoes, naoInformados } =
      inicial.body as InventarioRegistradoDto;
    expect(movimentacoes).toMatchObject([
      { tipo: 'INVENTARIO', motivo: null, variacao: 8, quantidadeContada: 8 },
      { tipo: 'INVENTARIO', variacao: 6, saldo: { fisico: 6 } },
    ]);
    const esquecidos = naoInformados.map((s) => s.item.id);
    expect(esquecidos).toContain(arroz.id);
    expect(esquecidos).not.toContain(tomate.id);

    // Cada gasto é uma baixa, sem inventariar de novo.
    await movimentar('BAIXA', tomate.nome, 3, 'kg').expect(201);
    // O resto estragou e foi jogado fora: o novo inventário acerta os dois.
    await inventariar([
      [tomate.nome, 0],
      [alface.nome, 1],
    ]).expect(201);

    const extrato = await extratoDe(tomate.id);
    expect(extrato.map((l) => [l.tipo, l.variacao, l.fisico])).toEqual([
      ['INVENTARIO', 8, 8],
      ['BAIXA', -3, 5],
      ['INVENTARIO', -5, 0],
    ]);
    expect((await saldoDe(alface.id)).fisico).toBe(1);
    expect((await saldoDe(arroz.id)).fisico).toBe(10);
  });

  it('um item só: conta o que sobrou, não o que foi consumido', async () => {
    const refri = await criarItem(emUnidades());
    await movimentar('ENTRADA', refri.nome, 10).expect(201);
    const res = await inventariar([[refri.nome, 3]], {
      observacao: 'Catequese',
    }).expect(201);
    expect((res.body as InventarioRegistradoDto).movimentacoes).toMatchObject([
      { variacao: -7, quantidadeContada: 3, observacao: 'Catequese' },
    ]);
  });

  it('inventário completo: o que não aparece fica zerado', async () => {
    const contado = await criarItem();
    const sumiu = await criarItem();
    await movimentar('ENTRADA', contado.nome, 5, 'kg').expect(201);
    await movimentar('ENTRADA', sumiu.nome, 2, 'kg').expect(201);

    const res = await inventariar([[contado.nome, 1, 'pacote']], {
      zerarNaoInformados: true,
    }).expect(201);
    const { movimentacoes, naoInformados } =
      res.body as InventarioRegistradoDto;
    expect(naoInformados).toEqual([]);
    expect(movimentacoes.find((m) => m.item.id === sumiu.id)).toMatchObject({
      variacao: -2,
      quantidadeContada: 0,
      quantidadeInformada: null,
      unidadeInformada: null,
      saldo: { fisico: 0 },
    });
    expect((await saldoDe(contado.id)).fisico).toBe(5);
  });

  it('inventário com problema: aponta todos e não grava nenhum', async () => {
    const { id, nome } = await criarItem();
    const res = await inventariar([
      [nome, 7, 'kg'],
      [`${PREFIXO} inexistente`, 1],
      [nome, 1, 'pacote'],
      [nome, 1, 'caixa'],
    ]).expect(400);
    const { detalhes } = res.body as { detalhes: { campo: string }[] };
    expect(detalhes.map((d) => d.campo)).toEqual([
      'itens.1',
      'itens.2',
      'itens.3',
    ]);
    expect(await extratoDe(id)).toEqual([]);
  });

  it('contagens simultâneas não lançam a diferença duas vezes', async () => {
    const a = await criarItem();
    const b = await criarItem();
    await movimentar('ENTRADA', a.nome, 10, 'kg').expect(201);
    // Em ordens diferentes, para também provar que não há deadlock.
    const respostas = await Promise.all([
      inventariar([
        [a.nome, 4, 'kg'],
        [b.nome, 2, 'kg'],
      ]),
      inventariar([
        [b.nome, 2, 'kg'],
        [a.nome, 4, 'kg'],
      ]),
      inventariar([[a.nome, 4, 'kg']]),
    ]);
    expect(respostas.map((r) => r.status)).toEqual([201, 201, 201]);
    expect((await saldoDe(a.id)).fisico).toBe(4);
    expect((await saldoDe(b.id)).fisico).toBe(2);
  });

  it('reservado x disponível; a contagem inclui o reservado', async () => {
    const { id, nome } = await criarItem({ estoqueMinimo: 7 });
    await movimentar('ENTRADA', nome, 10, 'kg').expect(201);
    await prisma.lista.create({
      data: {
        nome: `${PREFIXO} lista`,
        criadoPorId: operador.id,
        itens: {
          create: {
            itemId: id,
            quantidadeNecessaria: 4,
            reservas: { create: { quantidade: 4, usuarioId: operador.id } },
          },
        },
      },
    });
    expect(await saldoDe(id)).toMatchObject({
      fisico: 10,
      reservado: 4,
      disponivel: 6,
      estoqueMinimo: 7,
      abaixoDoMinimo: true,
      precisaAcerto: false,
    });

    await inventariar([[nome, 3, 'kg']]).expect(201);
    expect(await saldoDe(id)).toMatchObject({
      fisico: 3,
      reservado: 4,
      disponivel: -1,
      precisaAcerto: true,
    });
  });

  it('filtra as movimentações por item, tipo e motivo', async () => {
    const { id, nome } = await criarItem();
    const motivoId = motivos.VENCIDO;
    await movimentar('ENTRADA', nome, 5, 'kg').expect(201);
    await movimentar('BAIXA', nome, 1, 'kg').expect(201);
    await movimentar('BAIXA', nome, 2, 'kg', { motivoId }).expect(201);
    const variacoes = async (filtro: object) => {
      const res = await chamar('get', '/movimentacoes-estoque')
        .query({ itemId: id, ...filtro })
        .expect(200);
      return (res.body as MovimentacaoEstoqueDto[]).map((m) => m.variacao);
    };
    expect(await variacoes({})).toEqual([-2, -1, 5]);
    expect(await variacoes({ tipo: 'BAIXA' })).toEqual([-2, -1]);
    expect(await variacoes({ motivoId })).toEqual([-2]);
  });

  it('recusa o que não dá para interpretar', async () => {
    const { id, nome } = await criarItem();
    await movimentar('ENTRADA', `${PREFIXO} inexistente`, 1).expect(404);
    await movimentar('ENTRADA', nome, 1, 'arroba').expect(404);
    await movimentar('ENTRADA', nome, 1, 'caixa').expect(422);
    await movimentar('ENTRADA', nome, 0, 'kg').expect(400);
    await movimentar('RESERVA', nome, 1, 'kg').expect(400);
    await movimentar('INVENTARIO', nome, 1, 'kg').expect(400);
    await movimentar('BAIXA', nome, 1, 'kg', {
      motivoId: motivos.COMPRA,
    }).expect(400);
    await movimentar('BAIXA', nome, 1, 'kg', {
      motivoId: 2_147_483_647,
    }).expect(404);
    await inventariar([]).expect(400);
    await inventariar([[nome, -1, 'kg']]).expect(400);
    await inventariar([[nome, 1, 'kg']], {
      zerarNaoInformados: 'true',
    }).expect(400);
    await chamar('get', '/estoque').query({ alerta: 'X' }).expect(400);
    await chamar('get', '/estoque/2147483647').expect(404);
    await chamar('get', '/estoque/2147483647/movimentacoes').expect(404);
    expect(await extratoDe(id)).toEqual([]);
  });

  it('item excluído: não movimenta (409), mas o saldo continua visível', async () => {
    const { id, nome } = await criarItem();
    await movimentar('ENTRADA', nome, 5, 'kg').expect(201);
    await chamar('delete', `/itens-catalogo/${id}`, admin).expect(204);
    await movimentar('BAIXA', nome, 1, 'kg').expect(409);
    expect((await saldoDe(id)).fisico).toBe(5);
  });
});
