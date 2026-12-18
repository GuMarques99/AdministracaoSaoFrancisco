// Validades e vencimentos da Dispensa, ponta a ponta.
// Precisa do banco no ar com as migrations e o seed: npm run test:e2e
import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { hoje, paraData, textoDaData } from '../src/common/data.js';
import type { InventarioRegistradoDto } from '../src/dispensa/inventario-estoque.dto.js';
import type { ItemCatalogoDto } from '../src/dispensa/item-catalogo.dto.js';
import type {
  LinhaExtratoEstoqueDto,
  MovimentacaoEstoqueDto,
} from '../src/dispensa/movimentacao-estoque.dto.js';
import type { UnidadeDto } from '../src/dispensa/unidade.dto.js';
import type { VencimentoDto } from '../src/dispensa/vencimento.dto.js';
import type { ParametrosDto } from '../src/parametros/parametros.dto.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { criarUsuario } from './inventario-apoio.js';

// Dados fictícios, exclusivos deste teste (limpos no final).
const TEL_ADMIN = '5500000000971';
const TEL_OPERADOR = '5500000000972';
const PREFIXO = 'e2e validades:';
const PRAZO_GLOBAL = 5;

async function limpar(prisma: PrismaService): Promise<void> {
  const usuario = { telefone: { in: [TEL_ADMIN, TEL_OPERADOR] } };
  await prisma.auditoria.deleteMany({ where: { usuario } });
  // As validades saem junto (ON DELETE CASCADE).
  await prisma.movimentacaoEstoque.deleteMany({ where: { usuario } });
  await prisma.itemCatalogo.deleteMany({
    where: { nome: { startsWith: PREFIXO } },
  });
  await prisma.chaveApi.deleteMany({ where: { usuario } });
  await prisma.usuario.deleteMany({ where: usuario });
}

/** Hoje mais `dias`, como "2026-12-20". */
const daqui = (dias: number) =>
  textoDaData(new Date(paraData(hoje()).getTime() + dias * 86_400_000));

describe('Dispensa: validades e vencimentos (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let admin: { id: number; chave: string };
  let operador: { id: number; chave: string };
  let prazoOriginal: number;
  let kg: number;
  let sequencia = 0;

  const chamar = (
    metodo: 'get' | 'post' | 'patch',
    caminho: string,
    quem = operador,
  ) =>
    request(app.getHttpServer())[metodo](caminho).set('X-API-Key', quem.chave);

  const alterarPrazo = (alertaVencimentoDias: unknown, quem = admin) =>
    chamar('patch', '/parametros', quem).send({ alertaVencimentoDias });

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
    kg = (un.body as UnidadeDto[]).find((u) => u.sigla === 'kg')!.id;
    const parametros = await chamar('get', '/parametros').expect(200);
    prazoOriginal = (parametros.body as ParametrosDto).alertaVencimentoDias;
    await alterarPrazo(PRAZO_GLOBAL).expect(200);
  });

  afterAll(async () => {
    await alterarPrazo(prazoOriginal).expect(200);
    await limpar(prisma);
    await app.close();
  });

  async function criarItem(extra: object = {}): Promise<ItemCatalogoDto> {
    const res = await chamar('post', '/itens-catalogo', admin)
      .send({
        nome: `${PREFIXO} Item ${++sequencia}`,
        unidadeBaseId: kg,
        ...extra,
      })
      .expect(201);
    return res.body as ItemCatalogoDto;
  }

  const entrada = (item: string, quantidade: number, validade?: string) =>
    chamar('post', '/movimentacoes-estoque')
      .send({ tipo: 'ENTRADA', item, quantidade, unidade: 'kg', validade })
      .expect(201);
  const baixa = (item: string, quantidade: number) =>
    chamar('post', '/movimentacoes-estoque')
      .send({ tipo: 'BAIXA', item, quantidade, unidade: 'kg' })
      .expect(201);

  /** [validade, quantidade, situação, dias] do item na consulta. */
  async function vencimentosDe(
    id: number,
    situacao?: string,
  ): Promise<[string, number, string, number][]> {
    const res = await chamar('get', '/vencimentos-estoque')
      .query(situacao ? { situacao } : {})
      .expect(200);
    return (res.body as VencimentoDto[])
      .filter((v) => v.item.id === id)
      .map((v) => [v.validade, v.quantidade, v.situacao, v.diasParaVencer]);
  }

  it('parâmetros: todos consultam, só ADMIN altera', async () => {
    const res = await chamar('get', '/parametros').expect(200);
    expect(res.body).toMatchObject({ alertaVencimentoDias: PRAZO_GLOBAL });
    await alterarPrazo(3, operador).expect(403);
    await alterarPrazo(-1).expect(400);
    await alterarPrazo(366).expect(400);
    await alterarPrazo(1.5).expect(400);

    const auditoria = await prisma.auditoria.findFirst({
      where: { entidade: 'parametros', usuarioId: admin.id },
      orderBy: { id: 'desc' },
    });
    expect(auditoria?.dados).toMatchObject({
      depois: { alertaVencimentoDias: PRAZO_GLOBAL },
    });
  });

  it('aparece quando falta o prazo global ou menos para vencer', async () => {
    const { id, nome } = await criarItem();
    const res = await entrada(nome, 2, daqui(PRAZO_GLOBAL));
    expect((res.body as MovimentacaoEstoqueDto).validades).toEqual([
      { validade: daqui(PRAZO_GLOBAL), quantidade: 2 },
    ]);
    await entrada(nome, 3, daqui(PRAZO_GLOBAL + 1));

    expect(await vencimentosDe(id)).toEqual([
      [daqui(PRAZO_GLOBAL), 2, 'VENCENDO', PRAZO_GLOBAL],
    ]);
  });

  it('o prazo do item vale no lugar do global', async () => {
    const curto = await criarItem({ alertaVencimentoDias: 0 });
    const longo = await criarItem({ alertaVencimentoDias: 10 });
    expect(longo.alertaVencimentoDias).toBe(10);
    await entrada(curto.nome, 1, daqui(1));
    await entrada(curto.nome, 1, daqui(0));
    await entrada(longo.nome, 1, daqui(8));

    expect(await vencimentosDe(curto.id)).toEqual([
      [daqui(0), 1, 'VENCENDO', 0],
    ]);
    expect(await vencimentosDe(longo.id)).toEqual([
      [daqui(8), 1, 'VENCENDO', 8],
    ]);

    // Sem prazo próprio, volta a valer o global.
    await chamar('patch', `/itens-catalogo/${longo.id}`, admin)
      .send({ alertaVencimentoDias: null })
      .expect(200);
    expect(await vencimentosDe(longo.id)).toEqual([]);
  });

  it('a baixa consome primeiro o que não tem data e depois a validade mais próxima', async () => {
    const { id, nome } = await criarItem();
    await entrada(nome, 10);
    await entrada(nome, 5, daqui(2));
    await entrada(nome, 5, daqui(1));
    await baixa(nome, 12);

    expect(await vencimentosDe(id)).toEqual([
      [daqui(1), 3, 'VENCENDO', 1],
      [daqui(2), 5, 'VENCENDO', 2],
    ]);
  });

  it('validade vencida é aceita na entrada e aparece como vencida', async () => {
    const { id, nome } = await criarItem();
    await entrada(nome, 4, daqui(-3));
    await entrada(nome, 1, daqui(1));

    expect(await vencimentosDe(id, 'VENCIDO')).toEqual([
      [daqui(-3), 4, 'VENCIDO', -3],
    ]);
    expect(await vencimentosDe(id, 'VENCENDO')).toEqual([
      [daqui(1), 1, 'VENCENDO', 1],
    ]);
  });

  it('item sem validade informada não aparece', async () => {
    const { id, nome } = await criarItem();
    await entrada(nome, 4);
    expect(await vencimentosDe(id)).toEqual([]);
  });

  it('validade inválida ou numa baixa: 400', async () => {
    const { nome } = await criarItem();
    const enviar = (dados: object) =>
      chamar('post', '/movimentacoes-estoque').send({
        tipo: 'ENTRADA',
        item: nome,
        quantidade: 1,
        unidade: 'kg',
        ...dados,
      });
    await enviar({ validade: '10/01/2027' }).expect(400);
    await enviar({ validade: '2027-02-30' }).expect(400);
    await enviar({ tipo: 'BAIXA', validade: daqui(1) }).expect(400);
  });

  it('contagem com validades: soma as linhas e redefine o quadro', async () => {
    const { id, nome } = await criarItem();
    await entrada(nome, 10, daqui(1));

    const res = await chamar('post', '/inventarios-estoque')
      .send({
        itens: [
          { item: nome, quantidade: 2, unidade: 'kg', validade: daqui(4) },
          { item: nome, quantidade: 3, unidade: 'kg', validade: daqui(-1) },
          { item: nome, quantidade: 1, unidade: 'kg' },
        ],
      })
      .expect(201);
    const [contagem] = (res.body as InventarioRegistradoDto).movimentacoes;
    expect(contagem).toMatchObject({
      quantidadeContada: 6,
      variacao: -4,
      validades: [
        { validade: daqui(-1), quantidade: 3 },
        { validade: daqui(4), quantidade: 2 },
      ],
      saldo: { fisico: 6 },
    });
    expect(await vencimentosDe(id)).toEqual([
      [daqui(-1), 3, 'VENCIDO', -1],
      [daqui(4), 2, 'VENCENDO', 4],
    ]);

    // A mesma validade duas vezes: nada é gravado.
    await chamar('post', '/inventarios-estoque')
      .send({
        itens: [
          { item: nome, quantidade: 1, unidade: 'kg', validade: daqui(4) },
          { item: nome, quantidade: 1, unidade: 'kg', validade: daqui(4) },
        ],
      })
      .expect(400);

    const extrato = await chamar('get', `/estoque/${id}/movimentacoes`).expect(
      200,
    );
    expect(
      (extrato.body as LinhaExtratoEstoqueDto[]).map((l) => l.validades.length),
    ).toEqual([1, 2]);
  });
});
