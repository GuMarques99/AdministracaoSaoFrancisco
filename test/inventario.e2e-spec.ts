// Módulo Inventário, ponta a ponta (autorização, regras e concorrência no banco).
// Precisa do banco no ar com as migrations aplicadas: npm run test:e2e
import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import type { EmprestimoItemDto } from '../src/inventario/emprestimo-item.dto.js';
import type { ItemPatrimonioDto } from '../src/inventario/item-patrimonio.dto.js';
import type {
  LinhaExtratoDto,
  MotivoPatrimonioDto,
  MovimentacaoPatrimonioDto,
} from '../src/inventario/movimentacao-patrimonio.dto.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import {
  criarMotivo,
  criarUsuario,
  limpar,
  MOTIVO_ENTRADA,
  MOTIVO_INATIVO,
  MOTIVO_SAIDA,
  PREFIXO,
  TEL_ADMIN,
  TEL_OPERADOR,
  TEL_PESSOA,
} from './inventario-apoio.js';

const EM_UMA_HORA = () => new Date(Date.now() + 3_600_000).toISOString();

describe('Inventário (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let admin: { id: number; chave: string };
  let operador: { id: number; chave: string };
  let visitante: number;
  let motivo: { entrada: number; saida: number; inativo: number };
  let sequencia = 0;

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
    const pessoa = await prisma.pessoa.create({
      data: { nome: `${PREFIXO} Visitante`, telefone: TEL_PESSOA },
    });
    visitante = pessoa.id;
    motivo = {
      entrada: await criarMotivo(prisma, MOTIVO_ENTRADA, 'ENTRADA'),
      saida: await criarMotivo(prisma, MOTIVO_SAIDA, 'SAIDA'),
      inativo: await criarMotivo(prisma, MOTIVO_INATIVO, 'SAIDA', false),
    };
  });

  afterAll(async () => {
    await limpar(prisma);
    await app.close();
  });

  type Metodo = 'get' | 'post' | 'patch' | 'delete';
  const chamar = (metodo: Metodo, caminho: string, quem = operador) =>
    request(app.getHttpServer())[metodo](caminho).set('X-API-Key', quem.chave);

  async function criarItem(extra: object = {}): Promise<ItemPatrimonioDto> {
    const res = await chamar('post', '/itens-patrimonio', admin)
      .send({
        nome: `${PREFIXO} Cadeira ${++sequencia}`,
        categoria: 'MOVEL',
        quantidadeInicial: 50,
        ...extra,
      })
      .expect(201);
    return res.body as ItemPatrimonioDto;
  }

  const emprestar = (itemId: number, quantidade?: number) =>
    chamar('post', '/emprestimos-item').send({
      itemId,
      quantidade,
      pessoaId: visitante,
      devolucaoPrevista: EM_UMA_HORA(),
    });

  const movimentar = (id: number, motivoId: number, quantidade: number) =>
    chamar('post', `/itens-patrimonio/${id}/movimentacoes`).send({
      motivoId,
      quantidade,
    });

  const contar = (id: number, quantidadeContada: number) =>
    chamar('post', `/itens-patrimonio/${id}/contagens`).send({
      quantidadeContada,
    });

  const verMovimentacoes = async (id: number) =>
    (await chamar('get', `/itens-patrimonio/${id}/movimentacoes`).expect(200))
      .body as LinhaExtratoDto[];

  const devolver = (id: number) =>
    chamar('post', `/emprestimos-item/${id}/devolucao`);

  const verItem = async (id: number) =>
    (await chamar('get', `/itens-patrimonio/${id}`).expect(200))
      .body as ItemPatrimonioDto;

  const extrato = async (filtro: object) => {
    const res = await chamar('get', '/emprestimos-item')
      .query(filtro)
      .expect(200);
    return res.body as EmprestimoItemDto[];
  };

  it('sem API key: 401', async () => {
    const http = request(app.getHttpServer());
    await http.get('/itens-patrimonio').expect(401);
    await http.get('/emprestimos-item').expect(401);
    await http.get('/movimentacoes-patrimonio').expect(401);
    await http.get('/motivos-patrimonio').expect(401);
  });

  it('OPERADOR consulta, mas não altera o cadastro (403)', async () => {
    const rota = `/itens-patrimonio/${(await criarItem()).id}`;

    await chamar('get', '/itens-patrimonio').expect(200);
    await chamar('post', '/itens-patrimonio').send({}).expect(403);
    await chamar('patch', rota).send({}).expect(403);
    await chamar('delete', rota).expect(403);
    await chamar('post', `${rota}/reativar`).expect(403);
  });

  it('fluxo completo: o extrato acompanha empréstimos e devoluções', async () => {
    const { id, nome } = await criarItem();
    expect(await extrato({ itemId: id })).toEqual([]);

    const res = await emprestar(id, 30).expect(201);
    const primeiro = res.body as EmprestimoItemDto;
    expect(primeiro).toMatchObject({
      item: { id, nome },
      quantidade: 30,
      pessoa: { id: visitante, telefone: TEL_PESSOA },
      devolvidoEm: null,
      atrasado: false,
      registradoPor: { id: operador.id },
    });
    const segundo = (await emprestar(id, 20).expect(201))
      .body as EmprestimoItemDto;

    expect(await verItem(id)).toMatchObject({
      quantidadeTotal: 50,
      quantidadeEmprestada: 50,
      quantidadeDisponivel: 0,
      emprestimos: [{ id: primeiro.id }, { id: segundo.id }],
    });
    expect(await extrato({ itemId: id })).toEqual([primeiro, segundo]);

    // Nem o item nem a pessoa podem ser excluídos com empréstimo em aberto.
    await chamar('delete', `/itens-patrimonio/${id}`, admin).expect(409);
    await chamar('delete', `/pessoas/${visitante}`).expect(409);

    const devolucao = await devolver(primeiro.id).expect(200);
    expect(devolucao.body).toMatchObject({
      devolucaoRegistradaPor: { id: operador.id },
    });
    await devolver(primeiro.id).expect(409);

    expect(await verItem(id)).toMatchObject({
      quantidadeEmprestada: 20,
      quantidadeDisponivel: 30,
    });
    expect(await extrato({ itemId: id })).toEqual([segundo]);
    expect(await extrato({ itemId: id, situacao: 'DEVOLVIDO' })).toEqual([
      devolucao.body,
    ]);

    const trilha = await prisma.auditoria.findMany({
      where: { entidade: 'emprestimos_item', entidadeId: String(primeiro.id) },
      orderBy: { id: 'asc' },
    });
    expect(trilha.map((a) => a.acao)).toEqual(['CRIAR', 'ATUALIZAR']);
  });

  it('falta de saldo não impede o registro: o disponível fica negativo', async () => {
    const { id } = await criarItem({ quantidadeInicial: 10 });
    await emprestar(id, 12).expect(201);
    expect((await verItem(id)).quantidadeDisponivel).toBe(-2);

    // Uma contagem acerta o total: nada no local, 12 emprestadas.
    const res = await contar(id, 0).expect(201);
    expect(res.body).toMatchObject({ variacao: 2, quantidadeTotal: 12 });
    expect((await verItem(id)).quantidadeDisponivel).toBe(0);
  });

  it('item sem saldo continua no cadastro', async () => {
    const { id } = await criarItem({ quantidadeInicial: 0 });
    expect(await verItem(id)).toMatchObject({
      quantidadeTotal: 0,
      ativo: true,
    });
    expect(await verMovimentacoes(id)).toMatchObject([
      { tipo: 'INVENTARIO', variacao: 0, quantidadeTotal: 0 },
    ]);
  });

  it('histórico da quantidade, do inventário inicial à recontagem', async () => {
    const { id, nome } = await criarItem();

    // OPERADOR registra; o motivo define se entra ou sai.
    const entrada = await movimentar(id, motivo.entrada, 3).expect(201);
    expect(entrada.body).toMatchObject({
      item: { id, nome },
      tipo: 'ENTRADA',
      motivo: { codigo: MOTIVO_ENTRADA },
      variacao: 3,
      quantidadeContada: null,
      quantidadeTotal: 53,
      registradoPor: { id: operador.id },
    });
    await movimentar(id, motivo.saida, 2).expect(201);

    // Empréstimo e devolução não mudam o total nem entram no histórico.
    const emprestimo = await emprestar(id, 10).expect(201);
    expect((await verItem(id)).quantidadeTotal).toBe(51);

    // Há 10 fora: no local deveriam estar 41. Faltam 3.
    await contar(id, 38).expect(201);
    await devolver((emprestimo.body as EmprestimoItemDto).id).expect(200);
    await contar(id, 48).expect(201); // confere: variação zero

    const linhas = await verMovimentacoes(id);
    expect(
      linhas.map((l) => [
        l.tipo,
        l.variacao,
        l.quantidadeContada,
        l.quantidadeTotal,
      ]),
    ).toEqual([
      ['INVENTARIO', 50, 50, 50],
      ['ENTRADA', 3, null, 53],
      ['SAIDA', -2, null, 51],
      ['INVENTARIO', -3, 38, 48],
      ['INVENTARIO', 0, 48, 48],
    ]);
    expect(linhas[0].registradoPor.id).toBe(admin.id);
    expect(await verItem(id)).toMatchObject({
      quantidadeTotal: 48,
      quantidadeDisponivel: 48,
    });

    const auditadas = await prisma.auditoria.count({
      where: {
        entidade: 'movimentacoes_patrimonio',
        entidadeId: { in: linhas.map((l) => String(l.id)) },
      },
    });
    expect(auditadas).toBe(5);
  });

  it('lista as movimentações por motivo, tipo e item', async () => {
    const cadeira = await criarItem();
    const mesa = await criarItem();
    await movimentar(cadeira.id, motivo.saida, 1).expect(201);
    await movimentar(mesa.id, motivo.saida, 2).expect(201);
    await movimentar(mesa.id, motivo.entrada, 5).expect(201);

    const listar = async (filtro: object) => {
      const res = await chamar('get', '/movimentacoes-patrimonio')
        .query(filtro)
        .expect(200);
      return (res.body as MovimentacaoPatrimonioDto[]).map((m) => [
        m.item.id,
        m.variacao,
      ]);
    };
    expect((await listar({ motivoId: motivo.saida })).slice(0, 2)).toEqual([
      [mesa.id, -2],
      [cadeira.id, -1],
    ]);
    expect(await listar({ itemId: mesa.id, tipo: 'ENTRADA' })).toEqual([
      [mesa.id, 5],
    ]);
    expect(await listar({ itemId: mesa.id })).toHaveLength(3);
    await chamar('get', '/movimentacoes-patrimonio?tipo=X').expect(400);
  });

  it('motivos: lista só os ativos; inexistente: 404; inativo: 409', async () => {
    const res = await chamar('get', '/motivos-patrimonio').expect(200);
    const ids = (res.body as MotivoPatrimonioDto[]).map((m) => m.id);
    expect(ids).toEqual(expect.arrayContaining([motivo.entrada, motivo.saida]));
    expect(ids).not.toContain(motivo.inativo);

    const { id } = await criarItem();
    await movimentar(id, 2_147_483_647, 1).expect(404);
    await movimentar(id, motivo.inativo, 1).expect(409);
  });

  it('item excluído (409) ou inexistente (404): não movimenta nem conta', async () => {
    const { id } = await criarItem();
    await chamar('delete', `/itens-patrimonio/${id}`, admin).expect(204);
    await movimentar(id, motivo.saida, 1).expect(409);
    await contar(id, 1).expect(409);
    expect(await verMovimentacoes(id)).toHaveLength(1); // o histórico fica

    const inexistente = 2_147_483_647;
    await movimentar(inexistente, motivo.saida, 1).expect(404);
    await contar(inexistente, 1).expect(404);
    await chamar(
      'get',
      `/itens-patrimonio/${inexistente}/movimentacoes`,
    ).expect(404);
  });

  it('contagens simultâneas não lançam a mesma diferença duas vezes', async () => {
    for (let i = 0; i < 5; i++) {
      const { id } = await criarItem();
      const respostas = await Promise.all([1, 2, 3].map(() => contar(id, 48)));
      const variacoes = respostas.map(
        (r) => (r.body as LinhaExtratoDto).variacao,
      );
      expect(variacoes.sort((a, b) => a - b)).toEqual([-2, 0, 0]);
      expect((await verItem(id)).quantidadeTotal).toBe(48);
    }
  });

  it('emprestar e excluir ao mesmo tempo: só um passa', async () => {
    for (let i = 0; i < 5; i++) {
      const { id } = await criarItem();
      const [emprestimo, exclusao] = await Promise.all([
        emprestar(id),
        chamar('delete', `/itens-patrimonio/${id}`, admin),
      ]);
      expect([
        [201, 409], // emprestou: a exclusão foi recusada
        [409, 204], // excluiu: o empréstimo foi recusado
      ]).toContainEqual([emprestimo.status, exclusao.status]);
    }
  });

  it('extrato de atrasados, por pessoa', async () => {
    const { id } = await criarItem();
    const aberto = (await emprestar(id).expect(201)).body as EmprestimoItemDto;
    // Registrado com atraso: saiu há duas horas e o prazo venceu há uma.
    const emprestadoEm = new Date(Date.now() - 7_200_000).toISOString();
    const res = await chamar('post', '/emprestimos-item')
      .send({
        itemId: id,
        pessoaId: visitante,
        emprestadoEm,
        devolucaoPrevista: new Date(Date.now() - 3_600_000).toISOString(),
      })
      .expect(201);
    expect(res.body).toMatchObject({ emprestadoEm, atrasado: true });
    const { id: idAtrasado } = res.body as EmprestimoItemDto;
    const ids = async (situacao?: string) =>
      (await extrato({ itemId: id, pessoaId: visitante, situacao })).map(
        (e) => e.id,
      );

    expect(await ids()).toEqual([idAtrasado, aberto.id]);
    expect(await ids('ATRASADO')).toEqual([idAtrasado]);
    expect(await ids('TODOS')).toEqual([aberto.id, idAtrasado]);

    await devolver(idAtrasado).expect(200);
    expect(await ids('ATRASADO')).toEqual([]);
  });

  it('mostra um empréstimo pelo id; inexistente: 404', async () => {
    const criado = await emprestar((await criarItem()).id).expect(201);
    const { id, quantidade } = criado.body as EmprestimoItemDto;
    expect(quantidade).toBe(1);

    const res = await chamar('get', `/emprestimos-item/${id}`).expect(200);
    expect(res.body).toEqual(criado.body);

    await chamar('get', '/emprestimos-item/2147483647').expect(404);
    await chamar('get', '/itens-patrimonio/2147483647').expect(404);
  });

  it('dados inválidos: 400', async () => {
    const { id } = await criarItem();
    const item = { nome: `${PREFIXO} Inválido`, categoria: 'MOVEL' };
    const emprestimo = {
      itemId: id,
      pessoaId: visitante,
      devolucaoPrevista: EM_UMA_HORA(),
    };
    const saida = { motivoId: motivo.saida, quantidade: 1 };
    const rota = `/itens-patrimonio/${id}`;

    const recusar = async (
      metodo: Metodo,
      caminho: string,
      corpos: object[],
    ) => {
      for (const corpo of corpos) {
        const res = await chamar(metodo, caminho, admin)
          .send(corpo)
          .expect(400);
        expect(res.body).toMatchObject({ erro: 'VALIDACAO' });
      }
    };
    await recusar('post', '/itens-patrimonio', [
      { ...item, nome: ' ' },
      { ...item, categoria: 'VEICULO' },
      { ...item, quantidadeInicial: -1 },
      { ...item, quantidadeInicial: null },
    ]);
    // A quantidade não se altera pelo cadastro.
    await recusar('patch', rota, [
      { quantidadeTotal: 10 },
      { quantidadeInicial: 10 },
      { categoria: null },
    ]);
    await recusar('post', `${rota}/movimentacoes`, [
      { ...saida, motivoId: undefined },
      { ...saida, quantidade: undefined },
      { ...saida, quantidade: 0 },
      { ...saida, quantidade: -1 },
    ]);
    await recusar('post', `${rota}/contagens`, [
      {},
      { quantidadeContada: -1 },
      { quantidadeContada: null },
    ]);
    await recusar('post', '/emprestimos-item', [
      { ...emprestimo, itemId: undefined },
      { ...emprestimo, quantidade: 0 },
      { ...emprestimo, quantidade: 1.5 },
      { ...emprestimo, quantidade: null },
      { ...emprestimo, emprestadoEm: null },
      { ...emprestimo, emprestadoEm: '2026-12-16' },
      { ...emprestimo, emprestadoEm: EM_UMA_HORA() },
      { ...emprestimo, devolucaoPrevista: '2020-12-20T18:00:00-03:00' },
    ]);
  });

  it('ciclo do cadastro: padrões, busca, alteração, exclusão e reativação', async () => {
    const nome = `${PREFIXO} Projetor Épson`;
    const { id, ...criado } = await criarItem({
      nome,
      categoria: 'EQUIPAMENTO',
      quantidadeInicial: undefined,
    });
    expect(criado).toMatchObject({ quantidadeTotal: 1, localizacao: null });
    const rota = `/itens-patrimonio/${id}`;

    await chamar('post', '/itens-patrimonio', admin)
      .send({ nome, categoria: 'OUTRO' })
      .expect(409);

    const buscar = async (filtro: object) => {
      const res = await chamar('get', '/itens-patrimonio')
        .query({ busca: 'projetor epson', ...filtro })
        .expect(200);
      return (res.body as ItemPatrimonioDto[]).map((i) => i.id);
    };
    expect(await buscar({ categoria: 'EQUIPAMENTO' })).toContain(id);
    expect(await buscar({ categoria: 'MOVEL' })).not.toContain(id);

    const alterado = await chamar('patch', rota, admin)
      .send({ localizacao: 'Secretaria' })
      .expect(200);
    expect(alterado.body).toMatchObject({
      nome,
      quantidadeTotal: 1,
      localizacao: 'Secretaria',
    });

    await chamar('delete', rota, admin).expect(204);
    expect(await buscar({})).not.toContain(id);
    expect(await buscar({ situacao: 'INATIVO' })).toContain(id);
    await emprestar(id).expect(409);

    await chamar('post', `${rota}/reativar`, admin).expect(200);
    await emprestar(id).expect(201);
  });
});
