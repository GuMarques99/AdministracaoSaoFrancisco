// Catálogo da Dispensa, ponta a ponta (autorização, regras e banco).
// Precisa do banco no ar com as migrations e o seed das unidades: npm run test:e2e
import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import type { ItemCatalogoDto } from '../src/dispensa/item-catalogo.dto.js';
import type { UnidadeDto } from '../src/dispensa/unidade.dto.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { criarUsuario } from './inventario-apoio.js';

// Dados fictícios, exclusivos deste teste (limpos no final).
const TEL_ADMIN = '5500000000941';
const TEL_OPERADOR = '5500000000942';
const PREFIXO = 'e2e catálogo:';

async function limpar(prisma: PrismaService): Promise<void> {
  const usuario = { telefone: { in: [TEL_ADMIN, TEL_OPERADOR] } };
  const item = { nome: { startsWith: PREFIXO } };
  await prisma.auditoria.deleteMany({ where: { usuario } });
  await prisma.movimentacaoEstoque.deleteMany({ where: { item } });
  await prisma.itemCatalogo.deleteMany({ where: item });
  await prisma.chaveApi.deleteMany({ where: { usuario } });
  await prisma.usuario.deleteMany({ where: usuario });
}

describe('Dispensa: catálogo (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let admin: { id: number; chave: string };
  let operador: { id: number; chave: string };
  const unidades: Record<string, number> = {};
  let sequencia = 0;

  type Metodo = 'get' | 'post' | 'patch' | 'delete';
  const chamar = (metodo: Metodo, caminho: string, quem = operador) =>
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

    const res = await chamar('get', '/unidades').expect(200);
    for (const u of res.body as UnidadeDto[]) unidades[u.sigla] = u.id;
  });

  afterAll(async () => {
    await limpar(prisma);
    await app.close();
  });

  const nomeNovo = () => `${PREFIXO} Item ${++sequencia}`;

  async function criarItem(extra: object = {}): Promise<ItemCatalogoDto> {
    const res = await chamar('post', '/itens-catalogo', admin)
      .send({ nome: nomeNovo(), unidadeBaseId: unidades.kg, ...extra })
      .expect(201);
    return res.body as ItemCatalogoDto;
  }

  const alterar = (id: number, dados: object) =>
    chamar('patch', `/itens-catalogo/${id}`, admin).send(dados);

  const resolver = (item: string, quantidade: number, unidade?: string) =>
    chamar('post', '/itens-catalogo/resolver').send({
      item,
      quantidade,
      unidade,
    });

  it('sem API key: 401', async () => {
    const http = request(app.getHttpServer());
    await http.get('/unidades').expect(401);
    await http.get('/itens-catalogo').expect(401);
    await http.post('/itens-catalogo/resolver').expect(401);
  });

  it('OPERADOR consulta, mas não altera o cadastro (403)', async () => {
    const { id } = await criarItem();
    const rota = `/itens-catalogo/${id}`;
    await chamar('get', rota).expect(200);
    await chamar('post', '/itens-catalogo').send({}).expect(403);
    await chamar('patch', rota).send({}).expect(403);
    await chamar('delete', rota).expect(403);
    await chamar('post', `${rota}/reativar`).expect(403);
  });

  it('unidades: com grandeza, fator e apelidos', async () => {
    const res = await chamar('get', '/unidades').expect(200);
    const lista = res.body as UnidadeDto[];
    expect(lista.find((u) => u.sigla === 'g')).toMatchObject({
      nome: 'Grama',
      grandeza: 'MASSA',
      fatorPadrao: 0.001,
      apelidos: expect.arrayContaining(['g', 'gramas']) as string[],
    });
    expect(lista.find((u) => u.sigla === 'pct')?.fatorPadrao).toBeNull();
  });

  it('cadastra, resolve pelos apelidos e audita', async () => {
    const nome = nomeNovo();
    const item = await criarItem({
      nome,
      estoqueMinimo: 10.5,
      apelidos: [`${nome} AGULHINHA`, `${nome} Pão`, nome.toUpperCase()],
      conversoes: [{ unidadeId: unidades.pct, fator: 5 }],
    });
    const base = nome.toLowerCase().replace('á', 'a');
    expect(item).toMatchObject({
      nome,
      unidadeBase: { sigla: 'kg' },
      estoqueMinimo: 10.5,
      apelidos: [`${base} agulhinha`, `${base} pao`],
      conversoes: [{ unidade: { sigla: 'pct' }, fator: 5 }],
      ativo: true,
    });

    const res = await resolver(`${nome} pão`, 2, 'Pacotes').expect(200);
    expect(res.body).toMatchObject({
      item: { id: item.id, nome },
      quantidade: 10,
      unidadeBase: { sigla: 'kg' },
      quantidadeInformada: 2,
      unidadeInformada: { sigla: 'pct' },
    });

    const auditoria = await prisma.auditoria.findMany({
      where: { entidade: 'itens_catalogo', entidadeId: String(item.id) },
    });
    expect(auditoria).toMatchObject([{ acao: 'CRIAR', usuarioId: admin.id }]);
  });

  it('resolver: erros claros', async () => {
    const { nome } = await criarItem();
    await resolver(`${PREFIXO} inexistente`, 1, 'kg').expect(404);
    await resolver(nome, 1, 'arroba').expect(404);
    const res = await resolver(nome, 1, 'caixa').expect(422);
    expect(res.body).toMatchObject({
      erro: 'REGRA_VIOLADA',
      mensagem: expect.stringContaining(
        'não tem conversão de Caixa para Quilograma',
      ) as string,
    });
    for (const quantidade of [0, -1, 1.2345]) {
      await resolver(nome, quantidade, 'kg').expect(400);
    }
  });

  it('nome ou apelido de outro item: 409, mesmo com outra grafia', async () => {
    const { nome } = await criarItem();
    const outro = await criarItem();
    const res = await chamar('post', '/itens-catalogo', admin)
      .send({ nome: nome.toUpperCase(), unidadeBaseId: unidades.kg })
      .expect(409);
    expect((res.body as { mensagem: string }).mensagem).toContain(
      `já identifica o item ${nome}`,
    );
    await alterar(outro.id, { apelidos: [nome] }).expect(409);
  });

  it('cadastros simultâneos com o mesmo apelido: só um passa', async () => {
    const apelido = nomeNovo();
    const respostas = await Promise.all(
      [1, 2, 3].map(() =>
        chamar('post', '/itens-catalogo', admin).send({
          nome: nomeNovo(),
          unidadeBaseId: unidades.kg,
          apelidos: [apelido],
        }),
      ),
    );
    expect(respostas.map((r) => r.status).sort()).toEqual([201, 409, 409]);
  });

  it('cadastro inválido: 400; unidade inexistente: 404', async () => {
    const enviar = (extra: object) =>
      chamar('post', '/itens-catalogo', admin).send({
        nome: nomeNovo(),
        unidadeBaseId: unidades.kg,
        ...extra,
      });
    const conversao = (unidadeId: number, fator: unknown) => ({
      conversoes: [{ unidadeId, fator }],
    });

    await enviar({ nome: ' ' }).expect(400);
    await enviar({ apelidos: null }).expect(400);
    await enviar({ apelidos: ['´'] }).expect(400);
    await enviar({ estoqueMinimo: -1 }).expect(400);
    await enviar(conversao(unidades.pct, 0)).expect(400);
    await enviar(conversao(unidades.pct, '5')).expect(400);
    await enviar(conversao(unidades.g, 0.001)).expect(400);
    await enviar(conversao(2_147_483_647, 5)).expect(404);
    await enviar({ unidadeBaseId: 2_147_483_647 }).expect(404);
  });

  it('altera só o que foi enviado; listas são substituídas', async () => {
    const nome = nomeNovo();
    const { id } = await criarItem({
      nome,
      estoqueMinimo: 3,
      apelidos: [`${nome} a`, `${nome} b`],
      conversoes: [{ unidadeId: unidades.pct, fator: 5 }],
    });

    const novo = nomeNovo();
    const renomeado = await alterar(id, { nome: novo }).expect(200);
    expect(renomeado.body).toMatchObject({
      nome: novo,
      estoqueMinimo: 3,
      conversoes: [{ fator: 5 }],
    });
    expect((renomeado.body as ItemCatalogoDto).apelidos).toHaveLength(2);
    // O nome antigo deixa de levar ao item; o novo passa a levar.
    await resolver(nome, 1, 'kg').expect(404);
    await resolver(novo, 1, 'kg').expect(200);

    const trocado = await alterar(id, {
      estoqueMinimo: null,
      apelidos: [`${nome} c`],
      conversoes: [{ unidadeId: unidades.cx, fator: 30 }],
    }).expect(200);
    expect(trocado.body).toMatchObject({
      nome: novo,
      estoqueMinimo: null,
      conversoes: [{ unidade: { sigla: 'cx' }, fator: 30 }],
    });
    expect((trocado.body as ItemCatalogoDto).apelidos).toHaveLength(1);
    await resolver(`${nome} a`, 1, 'kg').expect(404);
    await alterar(2_147_483_647, {}).expect(404);
  });

  it('unidade base: só muda sem histórico e com os valores convertidos', async () => {
    const { id } = await criarItem({
      estoqueMinimo: 2,
      conversoes: [{ unidadeId: unidades.pct, fator: 5 }],
    });
    const unidadeBaseId = unidades.g;
    await alterar(id, { unidadeBaseId }).expect(409);
    await alterar(id, { unidadeBaseId, conversoes: [] }).expect(409);
    await alterar(id, {
      unidadeBaseId,
      estoqueMinimo: 2000,
      conversoes: [{ unidadeId: unidades.pct, fator: 5000 }],
    }).expect(200);

    // Contagem zerada: o item fica sem saldo e não entra no inventário completo
    // do teste do estoque, que roda em paralelo no mesmo banco.
    await prisma.movimentacaoEstoque.create({
      data: {
        itemId: id,
        tipo: 'INVENTARIO',
        quantidade: 0,
        quantidadeContada: 0,
        usuarioId: admin.id,
      },
    });
    await alterar(id, {
      unidadeBaseId: unidades.kg,
      estoqueMinimo: 2,
      conversoes: [],
    }).expect(409);
  });

  it('exclui e reativa: excluído não é resolvido e guarda o nome', async () => {
    const { id, nome } = await criarItem();
    const rota = `/itens-catalogo/${id}`;
    const listar = async (situacao?: string) => {
      const res = await chamar('get', '/itens-catalogo')
        .query({ busca: nome.toUpperCase(), situacao })
        .expect(200);
      return (res.body as ItemCatalogoDto[]).map((i) => i.id);
    };

    expect(await listar()).toContain(id);
    await chamar('delete', rota, admin).expect(204);
    await chamar('delete', rota, admin).expect(204);
    expect(await listar()).not.toContain(id);
    expect(await listar('INATIVO')).toContain(id);
    await resolver(nome, 1, 'kg').expect(409);
    const res = await chamar('post', '/itens-catalogo', admin)
      .send({ nome, unidadeBaseId: unidades.kg })
      .expect(409);
    expect((res.body as { mensagem: string }).mensagem).toContain('excluído');

    await chamar('post', `${rota}/reativar`, admin).expect(200);
    await resolver(nome, 1, 'kg').expect(200);
    const auditoria = await prisma.auditoria.findMany({
      where: { entidade: 'itens_catalogo', entidadeId: String(id) },
      orderBy: { id: 'asc' },
    });
    expect(auditoria.map((a) => a.acao)).toEqual([
      'CRIAR',
      'EXCLUIR',
      'ATUALIZAR',
    ]);
  });
});
