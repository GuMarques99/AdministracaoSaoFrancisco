// Módulo Chaves, ponta a ponta (autorização, regras e concorrência no banco).
// Precisa do banco no ar com as migrations aplicadas: npm run test:e2e
import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { gerarChaveApi } from '../src/auth/chave-api.js';
import type { ChaveDto } from '../src/chaves/chave.dto.js';
import type { EmprestimoChaveDto } from '../src/chaves/emprestimo-chave.dto.js';
import type { MolhoDto } from '../src/chaves/molho.dto.js';
import type { PapelUsuario } from '../src/generated/prisma/client.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

// Dados fictícios, exclusivos deste teste (limpos no final).
const TEL_ADMIN = '5500000000921';
const TEL_OPERADOR = '5500000000922';
const TEL_PESSOA = '5500000000923';
const PREFIXO = 'e2e chaves:';
const EM_UMA_HORA = () => new Date(Date.now() + 3_600_000).toISOString();

describe('Chaves (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let admin: { id: number; chave: string };
  let operador: { id: number; chave: string };
  let dono: number;
  let visitante: number;
  let terceiro: number;
  let sequencia = 0;

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = modulo.createNestApplication();
    await app.init();

    prisma = app.get(PrismaService);
    await limpar();
    admin = await criarUsuario('ADMIN', TEL_ADMIN);
    operador = await criarUsuario('OPERADOR', TEL_OPERADOR);
    dono = await criarPessoa('Dona');
    visitante = await criarPessoa('Visitante');
    terceiro = await criarPessoa('Terceiro');
  });

  afterAll(async () => {
    await limpar();
    await app.close();
  });

  async function criarUsuario(papel: PapelUsuario, telefone: string) {
    const { chave, prefixo, hash } = gerarChaveApi();
    const { id } = await prisma.usuario.create({
      data: {
        nome: `${papel} e2e`,
        telefone,
        papel,
        chavesApi: { create: { prefixo, hash } },
      },
    });
    return { id, chave };
  }

  async function criarPessoa(nome: string): Promise<number> {
    const data = { nome: `${PREFIXO} ${nome}`, telefone: TEL_PESSOA };
    return (await prisma.pessoa.create({ data })).id;
  }

  async function limpar(): Promise<void> {
    const usuario = { telefone: { in: [TEL_ADMIN, TEL_OPERADOR] } };
    const molho = { nome: { startsWith: PREFIXO } };
    await prisma.auditoria.deleteMany({ where: { usuario } });
    await prisma.emprestimoChave.deleteMany({
      where: { pessoa: { telefone: TEL_PESSOA } },
    });
    await prisma.chave.deleteMany({ where: { molho } });
    await prisma.molho.deleteMany({ where: molho });
    await prisma.pessoa.deleteMany({ where: { telefone: TEL_PESSOA } });
    await prisma.chaveApi.deleteMany({ where: { usuario } });
    await prisma.usuario.deleteMany({ where: usuario });
  }

  type Metodo = 'get' | 'post' | 'patch' | 'delete';
  const chamar = (metodo: Metodo, caminho: string, quem = operador) =>
    request(app.getHttpServer())[metodo](caminho).set('X-API-Key', quem.chave);

  /** Molho com duas chaves, cadastrado pela API. */
  async function criarMolho() {
    const nome = `${PREFIXO} Salão ${++sequencia}`;
    const res = await chamar('post', '/molhos', admin)
      .send({ nome, donoId: dono })
      .expect(201);
    const { id } = res.body as MolhoDto;
    const chaves: number[] = [];
    for (const identificacao of ['Porta', 'Armário']) {
      const chave = await chamar('post', `/molhos/${id}/chaves`, admin)
        .send({ identificacao })
        .expect(201);
      chaves.push((chave.body as ChaveDto).id);
    }
    return { id, nome, porta: chaves[0], armario: chaves[1] };
  }

  const emprestar = (
    alvo: { molhoId?: number; chaveId?: number; emprestadoEm?: string },
    pessoaId = visitante,
  ) =>
    chamar('post', '/emprestimos-chave').send({
      ...alvo,
      pessoaId,
      devolucaoPrevista: EM_UMA_HORA(),
    });

  const verEmprestimo = async (id: number) =>
    (await chamar('get', `/emprestimos-chave/${id}`).expect(200))
      .body as EmprestimoChaveDto;

  const devolver = (id: number) =>
    chamar('post', `/emprestimos-chave/${id}/devolucao`);

  const verMolho = async (id: number) =>
    (await chamar('get', `/molhos/${id}`).expect(200)).body as MolhoDto;

  it('sem API key: 401', async () => {
    await request(app.getHttpServer()).get('/molhos').expect(401);
    await request(app.getHttpServer()).get('/emprestimos-chave').expect(401);
  });

  it('OPERADOR consulta, mas não altera o cadastro (403)', async () => {
    const molho = await criarMolho();

    await chamar('get', '/molhos').expect(200);
    await chamar('post', '/molhos').send({ nome: 'x' }).expect(403);
    await chamar('patch', `/molhos/${molho.id}`).send({}).expect(403);
    await chamar('delete', `/molhos/${molho.id}`).expect(403);
    await chamar('post', `/molhos/${molho.id}/reativar`).expect(403);
    await chamar('post', `/molhos/${molho.id}/chaves`).send({}).expect(403);
    await chamar('patch', `/chaves/${molho.porta}`).send({}).expect(403);
    await chamar('delete', `/chaves/${molho.porta}`).expect(403);
  });

  it('fluxo completo: empréstimo → devolução do molho', async () => {
    const molho = await criarMolho();
    expect(await verMolho(molho.id)).toMatchObject({
      dono: { id: dono },
      comQuem: { id: dono },
      emprestimo: null,
      chaves: [{ identificacao: 'Armário' }, { identificacao: 'Porta' }],
    });

    const res = await emprestar({ molhoId: molho.id }).expect(201);
    const emprestimo = res.body as EmprestimoChaveDto;
    expect(emprestimo).toMatchObject({
      molho: { id: molho.id, nome: molho.nome },
      chave: null,
      pessoa: { id: visitante, telefone: TEL_PESSOA },
      devolvidoEm: null,
      atrasado: false,
      registradoPor: { id: operador.id },
    });
    expect(await verMolho(molho.id)).toMatchObject({
      dono: { id: dono },
      comQuem: { id: visitante },
      emprestimo: { id: emprestimo.id },
    });

    // Não pode ser excluído enquanto está fora.
    await chamar('delete', `/molhos/${molho.id}`, admin).expect(409);

    const devolucao = await devolver(emprestimo.id).expect(200);
    expect(devolucao.body).toMatchObject({
      devolucaoRegistradaPor: { id: operador.id },
    });
    await devolver(emprestimo.id).expect(409);

    expect((await verMolho(molho.id)).comQuem?.id).toBe(dono);
    await emprestar({ molhoId: molho.id }).expect(201);

    const trilha = await prisma.auditoria.findMany({
      where: {
        entidade: 'emprestimos_chave',
        entidadeId: String(emprestimo.id),
      },
      orderBy: { id: 'asc' },
    });
    expect(trilha.map((a) => a.acao)).toEqual(['CRIAR', 'ATUALIZAR']);
  });

  it('chave avulsa fora: as outras chaves e o molho ainda podem sair', async () => {
    const molho = await criarMolho();
    const res = await emprestar({ chaveId: molho.porta }).expect(201);
    expect(res.body).toMatchObject({
      molho: { id: molho.id },
      chave: { id: molho.porta, identificacao: 'Porta' },
    });

    await chamar('delete', `/chaves/${molho.porta}`, admin).expect(409);
    await chamar('delete', `/molhos/${molho.id}`, admin).expect(409);

    const armario = await emprestar({ chaveId: molho.armario }).expect(201);
    await devolver((armario.body as EmprestimoChaveDto).id).expect(200);

    // O molho sai sem a Porta, que continua com quem a pegou.
    await emprestar({ molhoId: molho.id }).expect(201);
    expect(await verMolho(molho.id)).toMatchObject({
      emprestimo: { pessoa: { id: visitante } },
      chaves: [
        { identificacao: 'Armário', emprestimo: null },
        { identificacao: 'Porta', emprestimo: { pessoa: { id: visitante } } },
      ],
    });
  });

  it('molho com A, que empresta uma chave isolada a B: os dois em aberto', async () => {
    const molho = await criarMolho();
    const comA = (await emprestar({ molhoId: molho.id }).expect(201))
      .body as EmprestimoChaveDto;
    const comB = (
      await emprestar({ chaveId: molho.porta }, terceiro).expect(201)
    ).body as EmprestimoChaveDto;

    expect(await verMolho(molho.id)).toMatchObject({
      comQuem: { id: visitante },
      emprestimo: { id: comA.id, pessoa: { id: visitante } },
      chaves: [
        { identificacao: 'Armário', emprestimo: null },
        {
          identificacao: 'Porta',
          emprestimo: { id: comB.id, pessoa: { id: terceiro } },
        },
      ],
    });

    // Cada devolução encerra só o seu empréstimo.
    await devolver(comA.id).expect(200);
    expect((await verEmprestimo(comB.id)).devolvidoEm).toBeNull();
    await devolver(comB.id).expect(200);
  });

  it.each(['molho', 'chave'] as const)(
    'repasse do mesmo item (%s): encerra o primeiro e abre o segundo',
    async (tipo) => {
      const molho = await criarMolho();
      const alvo =
        tipo === 'molho' ? { molhoId: molho.id } : { chaveId: molho.porta };
      const primeiro = (await emprestar(alvo).expect(201))
        .body as EmprestimoChaveDto;
      const segundo = (await emprestar(alvo, terceiro).expect(201))
        .body as EmprestimoChaveDto;

      expect(segundo.devolvidoEm).toBeNull();
      expect(await verEmprestimo(primeiro.id)).toMatchObject({
        pessoa: { id: visitante },
        devolvidoEm: segundo.emprestadoEm,
        devolucaoRegistradaPor: { id: operador.id },
      });
      await devolver(primeiro.id).expect(409);
    },
  );

  it('repasse do molho não mexe na chave que está com outra pessoa', async () => {
    const molho = await criarMolho();
    const porta = (await emprestar({ chaveId: molho.porta }).expect(201))
      .body as EmprestimoChaveDto;
    await emprestar({ molhoId: molho.id }).expect(201);
    await emprestar({ molhoId: molho.id }, terceiro).expect(201);

    expect((await verMolho(molho.id)).comQuem?.id).toBe(terceiro);
    expect((await verEmprestimo(porta.id)).devolvidoEm).toBeNull();
  });

  it('registro atrasado de um empréstimo anterior ao atual: nasce encerrado', async () => {
    const molho = await criarMolho();
    const atual = (await emprestar({ molhoId: molho.id }).expect(201))
      .body as EmprestimoChaveDto;
    const emprestadoEm = new Date(Date.now() - 86_400_000).toISOString();
    const antigo = await emprestar(
      { molhoId: molho.id, emprestadoEm },
      terceiro,
    ).expect(201);

    expect(antigo.body).toMatchObject({
      emprestadoEm,
      devolvidoEm: atual.emprestadoEm,
    });
    expect((await verMolho(molho.id)).emprestimo?.id).toBe(atual.id);
  });

  it('repasses simultâneos: todos registrados, só um em aberto', async () => {
    const { id: molhoId } = await criarMolho();
    const respostas = await Promise.all(
      [1, 2, 3, 4].map(() => emprestar({ molhoId })),
    );
    expect(respostas.map((r) => r.status)).toEqual([201, 201, 201, 201]);

    const emAberto = await prisma.emprestimoChave.count({
      where: { molhoId, devolvidoEm: null },
    });
    expect(emAberto).toBe(1);
  });

  it('devolver e repassar ao mesmo tempo: a devolução não é sobrescrita', async () => {
    for (let i = 0; i < 5; i++) {
      const { id: molhoId } = await criarMolho();
      const { id } = (await emprestar({ molhoId }).expect(201))
        .body as EmprestimoChaveDto;
      const [devolucao, repasse] = await Promise.all([
        devolver(id),
        emprestar({ molhoId }, terceiro),
      ]);
      expect(repasse.status).toBe(201);
      // 409: o repasse chegou antes e já tinha encerrado o primeiro.
      expect([200, 409]).toContain(devolucao.status);
      const encerramentos = await prisma.auditoria.count({
        where: {
          entidade: 'emprestimos_chave',
          entidadeId: String(id),
          acao: 'ATUALIZAR',
        },
      });
      expect(encerramentos).toBe(1);
    }
  });

  it('emprestar e excluir ao mesmo tempo: só um passa', async () => {
    for (let i = 0; i < 5; i++) {
      const { id } = await criarMolho();
      const [emprestimo, exclusao] = await Promise.all([
        emprestar({ molhoId: id }),
        chamar('delete', `/molhos/${id}`, admin),
      ]);
      expect([
        [201, 409], // emprestou: a exclusão foi recusada
        [409, 204], // excluiu: o empréstimo foi recusado
      ]).toContainEqual([emprestimo.status, exclusao.status]);
    }
  });

  it('consulta de abertos, atrasados e devolvidos', async () => {
    const molho = await criarMolho();
    const aberto = await emprestar({ chaveId: molho.porta }).expect(201);
    const { id: idAberto } = aberto.body as EmprestimoChaveDto;
    // Registrado com atraso: saiu há duas horas e o prazo venceu há uma.
    const emprestadoEm = new Date(Date.now() - 7_200_000).toISOString();
    const res = await chamar('post', '/emprestimos-chave')
      .send({
        chaveId: molho.armario,
        pessoaId: visitante,
        emprestadoEm,
        devolucaoPrevista: new Date(Date.now() - 3_600_000).toISOString(),
      })
      .expect(201);
    expect(res.body).toMatchObject({ emprestadoEm, atrasado: true });
    const { id: idAtrasado } = res.body as EmprestimoChaveDto;
    const ids = async (situacao?: string) => {
      const res = await chamar('get', '/emprestimos-chave')
        .query({ molhoId: molho.id, pessoaId: visitante, situacao })
        .expect(200);
      return (res.body as EmprestimoChaveDto[]).map((e) => e.id);
    };

    expect(await ids()).toEqual([idAtrasado, idAberto]);
    expect(await ids('ATRASADO')).toEqual([idAtrasado]);

    await devolver(idAtrasado).expect(200);
    expect(await ids('ATRASADO')).toEqual([]);
    expect(await ids('DEVOLVIDO')).toEqual([idAtrasado]);
    expect(await ids('TODOS')).toEqual([idAberto, idAtrasado]);
  });

  it('mostra um empréstimo pelo id; inexistente: 404', async () => {
    const molho = await criarMolho();
    const criado = await emprestar({ chaveId: molho.porta }).expect(201);
    const { id } = criado.body as EmprestimoChaveDto;

    const res = await chamar('get', `/emprestimos-chave/${id}`).expect(200);
    expect(res.body).toEqual(criado.body);

    await chamar('get', '/emprestimos-chave/2147483647').expect(404);
  });

  it('empréstimo inválido: 400', async () => {
    const molho = await criarMolho();
    const valido = {
      molhoId: molho.id,
      pessoaId: visitante,
      devolucaoPrevista: EM_UMA_HORA(),
    };
    const invalidos = [
      { ...valido, molhoId: undefined },
      { ...valido, chaveId: molho.porta },
      { ...valido, pessoaId: undefined },
      { ...valido, pessoaId: 99_999_999_999 },
      { ...valido, devolucaoPrevista: '2099-12-20' },
      { ...valido, devolucaoPrevista: '2020-12-20T18:00:00-03:00' },
      { ...valido, emprestadoEm: null },
      { ...valido, emprestadoEm: EM_UMA_HORA() },
    ];
    for (const corpo of invalidos) {
      const res = await chamar('post', '/emprestimos-chave')
        .send(corpo)
        .expect(400);
      expect(res.body).toMatchObject({ erro: 'VALIDACAO' });
    }
  });

  it('nomes repetidos: 409; mesma identificação em outro molho: ok', async () => {
    const molho = await criarMolho();
    await criarMolho(); // também tem "Porta"

    await chamar('post', '/molhos', admin)
      .send({ nome: molho.nome })
      .expect(409);
    await chamar('post', `/molhos/${molho.id}/chaves`, admin)
      .send({ identificacao: 'Porta' })
      .expect(409);
  });

  it('altera uma chave; identificação repetida no molho: 409', async () => {
    const molho = await criarMolho();
    const rota = `/chaves/${molho.porta}`;

    const res = await chamar('patch', rota, admin)
      .send({ identificacao: 'Portão', descricao: 'Fita azul' })
      .expect(200);
    expect(res.body).toMatchObject({
      id: molho.porta,
      molhoId: molho.id,
      identificacao: 'Portão',
      descricao: 'Fita azul',
    });

    await chamar('patch', rota, admin)
      .send({ identificacao: 'Armário' })
      .expect(409);
    const { chaves } = await verMolho(molho.id);
    expect(chaves.map((c) => c.identificacao)).toEqual(['Armário', 'Portão']);
  });

  it('ciclo do cadastro: altera, exclui e reativa', async () => {
    const molho = await criarMolho();
    const rota = `/molhos/${molho.id}`;

    const alterado = await chamar('patch', rota, admin)
      .send({ donoId: null, descricao: 'Chaveiro azul' })
      .expect(200);
    expect(alterado.body).toMatchObject({
      nome: molho.nome,
      descricao: 'Chaveiro azul',
      dono: null,
      comQuem: null,
    });

    await chamar('delete', `/chaves/${molho.porta}`, admin).expect(204);
    await emprestar({ chaveId: molho.porta }).expect(409);
    await chamar('post', `/chaves/${molho.porta}/reativar`, admin).expect(200);

    await chamar('delete', rota, admin).expect(204);
    await emprestar({ molhoId: molho.id }).expect(409);
    await emprestar({ chaveId: molho.porta }).expect(409);
    await chamar('post', `${rota}/reativar`, admin).expect(200);
    await emprestar({ molhoId: molho.id }).expect(201);
  });
});
