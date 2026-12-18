// Listas de necessidades, ponta a ponta (itens, reservas, encerramento).
// Precisa do banco no ar com as migrations e o seed: npm run test:e2e
import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import type { ItemCatalogoDto } from '../src/dispensa/item-catalogo.dto.js';
import type { LinhaExtratoEstoqueDto } from '../src/dispensa/movimentacao-estoque.dto.js';
import type { SaldoEstoqueDto } from '../src/dispensa/saldo-estoque.dto.js';
import type { UnidadeDto } from '../src/dispensa/unidade.dto.js';
import type { ListaDto } from '../src/listas/lista-detalhe.dto.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { criarUsuario } from './inventario-apoio.js';

// Dados fictícios, exclusivos deste teste (limpos no final).
const TEL_ADMIN = '5500000000961';
const TEL_OPERADOR = '5500000000962';
const PREFIXO = 'e2e listas:';

async function limpar(prisma: PrismaService): Promise<void> {
  const usuario = { telefone: { in: [TEL_ADMIN, TEL_OPERADOR] } };
  await prisma.auditoria.deleteMany({ where: { usuario } });
  await prisma.movimentacaoEstoque.deleteMany({ where: { usuario } });
  await prisma.reserva.deleteMany({ where: { usuario } });
  await prisma.lista.deleteMany({ where: { criadoPor: usuario } });
  await prisma.itemCatalogo.deleteMany({
    where: { nome: { startsWith: PREFIXO } },
  });
  await prisma.chaveApi.deleteMany({ where: { usuario } });
  await prisma.usuario.deleteMany({ where: usuario });
}

describe('Listas de necessidades (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let admin: { id: number; chave: string };
  let operador: { id: number; chave: string };
  const unidades: Record<string, number> = {};
  let sequencia = 0;

  const chamar = (
    metodo: 'get' | 'post' | 'patch' | 'delete',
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
  });

  afterAll(async () => {
    await limpar(prisma);
    await app.close();
  });

  /** Item em kg, com pacote de 5 kg e, se pedido, um estoque inicial. */
  async function criarItem(estoque = 0): Promise<ItemCatalogoDto> {
    const res = await chamar('post', '/itens-catalogo', admin)
      .send({
        nome: `${PREFIXO} Item ${++sequencia}`,
        unidadeBaseId: unidades.kg,
        conversoes: [{ unidadeId: unidades.pct, fator: 5 }],
      })
      .expect(201);
    const item = res.body as ItemCatalogoDto;
    if (estoque > 0) {
      await chamar('post', '/movimentacoes-estoque')
        .send({
          tipo: 'ENTRADA',
          item: item.nome,
          quantidade: estoque,
          unidade: 'kg',
        })
        .expect(201);
    }
    return item;
  }

  async function criarLista(
    itens: [item: string, quantidade: number, unidade?: string][],
  ): Promise<ListaDto> {
    const res = await chamar('post', '/listas')
      .send({
        nome: `${PREFIXO} Lista ${++sequencia}`,
        itens: itens.map(([item, quantidade, unidade]) => ({
          item,
          quantidade,
          unidade,
        })),
      })
      .expect(201);
    return res.body as ListaDto;
  }

  const reservar = (
    lista: number,
    item: string,
    quantidade: number,
    unidade = 'kg',
    extra: object = {},
  ) =>
    chamar('post', `/listas/${lista}/reservas`).send({
      item,
      quantidade,
      unidade,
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

  const itemDa = (lista: ListaDto, id: number) =>
    lista.itens.find((i) => i.item.id === id)!;

  it('sem API key: 401', async () => {
    const http = request(app.getHttpServer());
    await http.get('/listas').expect(401);
    await http.post('/listas').expect(401);
  });

  it('cria com itens convertidos, e é tudo ou nada', async () => {
    const arroz = await criarItem();
    const res = await chamar('post', '/listas')
      .send({
        nome: ` ${PREFIXO} Quentão `,
        dataEvento: '2027-06-20',
        itens: [{ item: arroz.nome, quantidade: 2, unidade: 'pacotes' }],
      })
      .expect(201);
    const lista = res.body as ListaDto;
    expect(lista).toMatchObject({
      nome: `${PREFIXO} Quentão`,
      dataEvento: '2027-06-20',
      status: 'ABERTA',
      completa: false,
      criadoPor: { id: operador.id },
      itens: [
        {
          item: { id: arroz.id },
          unidadeBase: { sigla: 'kg' },
          necessaria: 10,
          reservado: 0,
          falta: 10,
          consumido: 0,
          saldo: { disponivel: 0 },
        },
      ],
    });
    const auditoria = await prisma.auditoria.count({
      where: { entidade: 'listas', entidadeId: String(lista.id) },
    });
    expect(auditoria).toBe(1);

    const erro = await chamar('post', '/listas')
      .send({
        nome: `${PREFIXO} Com erros`,
        itens: [
          { item: arroz.nome, quantidade: 1, unidade: 'kg' },
          { item: 'item que não existe', quantidade: 1 },
          { item: arroz.nome, quantidade: 2, unidade: 'kg' },
        ],
      })
      .expect(400);
    expect(erro.body).toMatchObject({
      detalhes: [{ campo: 'itens.1' }, { campo: 'itens.2' }],
    });
    await chamar('post', '/listas')
      .send({ nome: 'Data errada', dataEvento: '2027-02-30' })
      .expect(400);
  });

  it('reserva: respeita o que falta e o disponível, salvo com forcar', async () => {
    const arroz = await criarItem(8);
    const fora = await criarItem(100);
    const { id } = await criarLista([[arroz.nome, 3, 'pacotes']]);

    const reserva = await reservar(id, arroz.nome, 1, 'pacote').expect(201);
    const item = itemDa(reserva.body as ListaDto, arroz.id);
    expect(item).toMatchObject({
      reservado: 5,
      falta: 10,
      saldo: { fisico: 8, reservado: 5, disponivel: 3 },
      reservas: [{ quantidade: 5, status: 'ATIVA' }],
    });

    const semSaldo = await reservar(id, arroz.nome, 4).expect(409);
    expect((semSaldo.body as { mensagem: string }).mensagem).toContain('3 kg');
    await reservar(id, arroz.nome, 11).expect(409); // falta só 10
    await reservar(id, fora.nome, 1).expect(404);

    const forcada = await reservar(id, arroz.nome, 10, 'kg', {
      forcar: true,
    }).expect(201);
    expect(forcada.body).toMatchObject({ completa: true });
    expect(itemDa(forcada.body as ListaDto, arroz.id).saldo).toMatchObject({
      disponivel: -7,
      precisaAcerto: true,
    });
    await reservar(id, arroz.nome, 1).expect(409); // nada falta

    const extrato = await extratoDe(arroz.id);
    expect(extrato.slice(-2)).toMatchObject([
      { tipo: 'RESERVA', variacao: 0, quantidadeInformada: 1 },
      { tipo: 'RESERVA', variacao: 0, quantidadeInformada: 10 },
    ]);
  });

  it('reduzir a necessária abaixo do reservado libera o excedente', async () => {
    const arroz = await criarItem(20);
    const { id } = await criarLista([[arroz.nome, 12, 'kg']]);
    await reservar(id, arroz.nome, 4).expect(201);
    await reservar(id, arroz.nome, 6).expect(201);

    const res = await chamar('patch', `/listas/${id}/itens/${arroz.id}`)
      .send({ quantidade: 3, unidade: 'kg', observacao: 'Menos gente' })
      .expect(200);
    expect(itemDa(res.body as ListaDto, arroz.id)).toMatchObject({
      necessaria: 3,
      reservado: 3,
      falta: 0,
      observacao: 'Menos gente',
      // A mais recente sai inteira; a mais antiga, em parte.
      reservas: [
        { quantidade: 3, status: 'ATIVA' },
        { quantidade: 6, status: 'LIBERADA' },
      ],
    });
    expect((await saldoDe(arroz.id)).disponivel).toBe(17);
    const liberacoes = (await extratoDe(arroz.id)).filter(
      (m) => m.tipo === 'LIBERACAO',
    );
    expect(liberacoes).toHaveLength(2);
  });

  it('item só sai da lista se nunca teve reserva', async () => {
    const arroz = await criarItem(10);
    const feijao = await criarItem(10);
    const { id } = await criarLista([[arroz.nome, 2, 'kg']]);
    await chamar('post', `/listas/${id}/itens`)
      .send({ item: feijao.nome, quantidade: 1, unidade: 'kg' })
      .expect(201);
    await chamar('post', `/listas/${id}/itens`)
      .send({ item: feijao.nome, quantidade: 1, unidade: 'kg' })
      .expect(409);

    await reservar(id, arroz.nome, 1).expect(201);
    await chamar('delete', `/listas/${id}/itens/${arroz.id}`).expect(409);
    const res = await chamar(
      'delete',
      `/listas/${id}/itens/${feijao.id}`,
    ).expect(200);
    expect((res.body as ListaDto).itens).toHaveLength(1);
  });

  it('encerramento: consome tudo, em parte ou além do reservado', async () => {
    const tudo = await criarItem(10);
    const parte = await criarItem(10);
    const alem = await criarItem(10);
    const semReserva = await criarItem(10);
    const { id } = await criarLista([
      [tudo.nome, 4, 'kg'],
      [parte.nome, 4, 'kg'],
      [alem.nome, 4, 'kg'],
      [semReserva.nome, 4, 'kg'],
    ]);
    for (const item of [tudo, parte, alem]) {
      await reservar(id, item.nome, 4).expect(201);
    }

    // Item fora da lista: nada é gravado.
    const outro = await criarItem();
    await chamar('post', `/listas/${id}/encerrar`)
      .send({ consumos: [{ item: outro.nome, quantidade: 1, unidade: 'kg' }] })
      .expect(400);

    const res = await chamar('post', `/listas/${id}/encerrar`)
      .send({
        consumos: [
          { item: parte.nome, quantidade: 1.5, unidade: 'kg' },
          { item: alem.nome, quantidade: 1, unidade: 'pacote' },
          { item: semReserva.nome, quantidade: 2, unidade: 'kg' },
        ],
      })
      .expect(200);
    const lista = res.body as ListaDto;
    expect(lista).toMatchObject({
      status: 'ENCERRADA',
      encerradaPor: { id: operador.id },
    });
    const resumo = (item: ItemCatalogoDto) => {
      const { reservado, consumido, saldo } = itemDa(lista, item.id);
      return {
        reservado,
        consumido,
        fisico: saldo.fisico,
        disp: saldo.disponivel,
      };
    };
    expect(resumo(tudo)).toEqual({
      reservado: 0,
      consumido: 4,
      fisico: 6,
      disp: 6,
    });
    expect(resumo(parte)).toEqual({
      reservado: 0,
      consumido: 1.5,
      fisico: 8.5,
      disp: 8.5,
    });
    expect(resumo(alem)).toEqual({
      reservado: 0,
      consumido: 5,
      fisico: 5,
      disp: 5,
    });
    expect(resumo(semReserva)).toEqual({
      reservado: 0,
      consumido: 2,
      fisico: 8,
      disp: 8,
    });

    const baixa = (await extratoDe(parte.id)).filter((m) => m.tipo === 'BAIXA');
    expect(baixa).toMatchObject([
      { variacao: -1.5, motivo: { codigo: 'CONSUMO' } },
    ]);

    // Encerrada, a lista não muda mais.
    await reservar(id, tudo.nome, 1).expect(409);
    await chamar('patch', `/listas/${id}`).send({ nome: 'Outro' }).expect(409);
    await chamar('post', `/listas/${id}/cancelar`).expect(409);
  });

  it('cancelamento libera todas as reservas', async () => {
    const arroz = await criarItem(10);
    const { id } = await criarLista([[arroz.nome, 6, 'kg']]);
    await reservar(id, arroz.nome, 6).expect(201);
    expect((await saldoDe(arroz.id)).disponivel).toBe(4);

    const res = await chamar('post', `/listas/${id}/cancelar`)
      .send({ observacao: 'Evento adiado' })
      .expect(200);
    expect(res.body).toMatchObject({ status: 'CANCELADA' });
    expect(itemDa(res.body as ListaDto, arroz.id).reservas).toMatchObject([
      { status: 'LIBERADA' },
    ]);
    expect(await saldoDe(arroz.id)).toMatchObject({
      fisico: 10,
      disponivel: 10,
    });

    const filtro = await chamar('get', '/listas')
      .query({ status: 'CANCELADA' })
      .expect(200);
    expect((filtro.body as ListaDto[]).map((l) => l.id)).toContain(id);
  });
});
