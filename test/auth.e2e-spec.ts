// Autenticação, formato dos erros e Swagger, ponta a ponta.
// Precisa do banco no ar com as migrations aplicadas: npm run test:e2e
import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { gerarChaveApi } from '../src/auth/chave-api.js';
import { configurarSwagger } from '../src/config/swagger.js';
import { PrismaService } from '../src/prisma/prisma.service.js';

// Telefone fictício, exclusivo deste teste (limpo no final).
const TELEFONE = '5500000000901';

describe('Autenticação e erros (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let chaveValida: string;
  let chaveRevogada: string;

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = modulo.createNestApplication();
    configurarSwagger(app);
    await app.init();

    prisma = app.get(PrismaService);
    await limpar();
    const usuario = await prisma.usuario.create({
      data: { nome: 'Usuário e2e', telefone: TELEFONE, papel: 'OPERADOR' },
    });
    const valida = gerarChaveApi();
    const revogada = gerarChaveApi();
    await prisma.chaveApi.createMany({
      data: [
        { usuarioId: usuario.id, prefixo: valida.prefixo, hash: valida.hash },
        {
          usuarioId: usuario.id,
          prefixo: revogada.prefixo,
          hash: revogada.hash,
          revogadaEm: new Date(),
        },
      ],
    });
    chaveValida = valida.chave;
    chaveRevogada = revogada.chave;
  });

  afterAll(async () => {
    await limpar();
    await app.close();
  });

  async function limpar(): Promise<void> {
    await prisma.chaveApi.deleteMany({
      where: { usuario: { telefone: TELEFONE } },
    });
    await prisma.usuario.deleteMany({ where: { telefone: TELEFONE } });
  }

  const http = () => request(app.getHttpServer());

  it('/health é público', () => {
    return http().get('/health').expect(200);
  });

  it('rota protegida sem API key: 401 no formato padrão', async () => {
    const res = await http().get('/auth/eu').expect(401);

    expect(res.body).toEqual({
      statusCode: 401,
      erro: 'NAO_AUTENTICADO',
      mensagem: 'Informe a API key no header X-API-Key',
      caminho: '/auth/eu',
      timestamp: expect.any(String) as string,
    });
  });

  it('API key inexistente: 401', () => {
    return http().get('/auth/eu').set('X-API-Key', 'sf_nao-existe').expect(401);
  });

  it('API key revogada: 401', () => {
    return http().get('/auth/eu').set('X-API-Key', chaveRevogada).expect(401);
  });

  it('API key válida: 200 com o usuário dono da chave', async () => {
    const res = await http()
      .get('/auth/eu')
      .set('X-API-Key', chaveValida)
      .expect(200);

    expect(res.body).toMatchObject({ nome: 'Usuário e2e', papel: 'OPERADOR' });
  });

  it('rota inexistente: 404 no formato padrão', async () => {
    const res = await http()
      .get('/nao-existe')
      .set('X-API-Key', chaveValida)
      .expect(404);

    expect(res.body).toMatchObject({ statusCode: 404, erro: 'NAO_ENCONTRADO' });
  });

  it('Swagger expõe a documentação com a autenticação por API key', async () => {
    const res = await http().get('/docs-json').expect(200);
    const doc = res.body as {
      paths: Record<string, unknown>;
      components: { securitySchemes: Record<string, unknown> };
    };

    expect(Object.keys(doc.paths)).toEqual(
      expect.arrayContaining(['/health', '/auth/eu']),
    );
    expect(doc.components.securitySchemes).toHaveProperty('api-key');
  });
});
