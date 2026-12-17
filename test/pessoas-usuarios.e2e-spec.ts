// Pessoas e usuários, ponta a ponta (autorização, validação e banco).
// Precisa do banco no ar com as migrations aplicadas: npm run test:e2e
import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { gerarChaveApi } from '../src/auth/chave-api.js';
import type { PapelUsuario } from '../src/generated/prisma/client.js';
import type { PessoaDto } from '../src/pessoas/pessoa.dto.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import type { UsuarioDto } from '../src/usuarios/usuario.dto.js';

// Telefones fictícios, exclusivos deste teste (limpos no final).
const TEL_ADMIN = '5500000000911';
const TEL_OPERADOR = '5500000000912';
const TEL_PESSOA = '5500000000913';
const MOLHO = 'Molho e2e pessoas';

describe('Pessoas e usuários (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let admin: { id: number; chave: string };
  let operador: { id: number; chave: string };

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

  async function limpar(): Promise<void> {
    const usuario = { telefone: { in: [TEL_ADMIN, TEL_OPERADOR] } };
    await prisma.auditoria.deleteMany({ where: { usuario } });
    await prisma.molho.deleteMany({ where: { nome: MOLHO } });
    await prisma.pessoa.deleteMany({ where: { telefone: TEL_PESSOA } });
    await prisma.chaveApi.deleteMany({ where: { usuario } });
    await prisma.usuario.deleteMany({ where: usuario });
  }

  type Metodo = 'get' | 'post' | 'patch' | 'delete';
  const chamar = (metodo: Metodo, caminho: string, quem = operador) =>
    request(app.getHttpServer())[metodo](caminho).set('X-API-Key', quem.chave);

  async function criarPessoa(nome = 'José e2e'): Promise<PessoaDto> {
    const res = await chamar('post', '/pessoas')
      .send({ nome, telefone: TEL_PESSOA })
      .expect(201);
    return res.body as PessoaDto;
  }

  describe('/pessoas', () => {
    it('exige API key', () => {
      return request(app.getHttpServer()).get('/pessoas').expect(401);
    });

    it('ciclo completo: cria, busca, altera, exclui e reativa, com auditoria', async () => {
      const pessoa = await criarPessoa('  José e2e  ');
      expect(pessoa).toMatchObject({
        nome: 'José e2e',
        telefone: TEL_PESSOA,
        observacao: null,
        ativo: true,
      });
      const rota = `/pessoas/${pessoa.id}`;
      const idsDaBusca = async () => {
        const res = await chamar('get', '/pessoas')
          .query({ busca: 'jose E2E' })
          .expect(200);
        return (res.body as PessoaDto[]).map((p) => p.id);
      };
      expect(await idsDaBusca()).toContain(pessoa.id);

      const alterada = await chamar('patch', rota)
        .send({ observacao: 'Cozinha' })
        .expect(200);
      expect(alterada.body).toMatchObject({
        nome: 'José e2e',
        observacao: 'Cozinha',
      });

      await chamar('delete', rota).expect(204);
      expect(await idsDaBusca()).not.toContain(pessoa.id);
      const excluida = await chamar('get', rota).expect(200);
      expect(excluida.body).toMatchObject({ ativo: false });

      await chamar('post', `${rota}/reativar`).expect(200);
      expect(await idsDaBusca()).toContain(pessoa.id);

      const trilha = await prisma.auditoria.findMany({
        where: { entidade: 'pessoas', entidadeId: String(pessoa.id) },
        orderBy: { id: 'asc' },
      });
      expect(trilha.map((a) => a.acao)).toEqual([
        'CRIAR',
        'ATUALIZAR',
        'EXCLUIR',
        'ATUALIZAR',
      ]);
      expect(trilha.every((a) => a.usuarioId === operador.id)).toBe(true);
    });

    it.each([
      ['telefone com máscara', { nome: 'A', telefone: '(11) 99999-9999' }],
      ['nome em branco', { nome: '   ', telefone: TEL_PESSOA }],
      ['sem telefone', { nome: 'A' }],
      ['campo desconhecido', { nome: 'A', telefone: TEL_PESSOA, ativo: false }],
    ])('POST recusa %s (400)', async (_caso, corpo) => {
      const res = await chamar('post', '/pessoas').send(corpo).expect(400);
      expect(res.body).toMatchObject({ erro: 'VALIDACAO' });
    });

    it('PATCH: nome nulo é recusado; observação nula limpa o campo', async () => {
      const { id } = await criarPessoa();

      await chamar('patch', `/pessoas/${id}`).send({ nome: null }).expect(400);
      await chamar('patch', `/pessoas/${id}`)
        .send({ observacao: 'x' })
        .expect(200);
      const res = await chamar('patch', `/pessoas/${id}`)
        .send({ observacao: null })
        .expect(200);
      expect(res.body).toMatchObject({ observacao: null });
    });

    it('id inexistente: 404; id inválido: 400', async () => {
      await chamar('get', '/pessoas/2147483647').expect(404);
      await chamar('get', '/pessoas/99999999999').expect(400);
      await chamar('get', '/pessoas/abc').expect(400);
    });

    it('DELETE: 409 enquanto a pessoa for dona de um molho', async () => {
      const { id } = await criarPessoa();
      await prisma.molho.create({ data: { nome: MOLHO, donoId: id } });

      const res = await chamar('delete', `/pessoas/${id}`).expect(409);
      expect(res.body).toMatchObject({ erro: 'CONFLITO' });

      await prisma.molho.deleteMany({ where: { nome: MOLHO } });
      await chamar('delete', `/pessoas/${id}`).expect(204);
    });
  });

  describe('/usuarios', () => {
    it('OPERADOR não acessa (403)', async () => {
      await chamar('get', '/usuarios').expect(403);
      await chamar('get', `/usuarios/${operador.id}`).expect(403);
    });

    it('ADMIN lista e filtra por papel', async () => {
      const res = await chamar('get', '/usuarios?papel=OPERADOR', admin).expect(
        200,
      );
      const usuarios = res.body as UsuarioDto[];

      expect(usuarios.map((u) => u.id)).toContain(operador.id);
      expect(usuarios.every((u) => u.papel === 'OPERADOR')).toBe(true);
    });

    it('ADMIN vê um usuário, sem o telegram_id', async () => {
      const res = await chamar('get', `/usuarios/${admin.id}`, admin).expect(
        200,
      );
      expect(res.body).toEqual({
        id: admin.id,
        nome: 'ADMIN e2e',
        telefone: TEL_ADMIN,
        papel: 'ADMIN',
        ativo: true,
        telegramVinculado: false,
      });
    });

    it('papel inválido no filtro: 400', () => {
      return chamar('get', '/usuarios?papel=DONO', admin).expect(400);
    });

    it('não há cadastro de usuário pela API (404)', () => {
      return chamar('post', '/usuarios', admin).send({}).expect(404);
    });
  });
});
