// Importação da Dispensa por arquivo, ponta a ponta.
// Precisa do banco no ar com as migrations e o seed: npm run test:e2e
import 'dotenv/config';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import type { ImportacaoRegistradaDto } from '../src/dispensa/importacao-estoque.dto.js';
import type { InventarioRegistradoDto } from '../src/dispensa/inventario-estoque.dto.js';
import type { ItemCatalogoDto } from '../src/dispensa/item-catalogo.dto.js';
import type {
  MotivoEstoqueDto,
  MovimentacaoEstoqueDto,
  MovimentacaoRegistradaDto,
} from '../src/dispensa/movimentacao-estoque.dto.js';
import type { SaldoEstoqueDto } from '../src/dispensa/saldo-estoque.dto.js';
import type { UnidadeDto } from '../src/dispensa/unidade.dto.js';
import { PrismaService } from '../src/prisma/prisma.service.js';
import { criarUsuario } from './inventario-apoio.js';

// Dados fictícios, exclusivos deste teste (limpos no final).
const TEL_ADMIN = '5500000000981';
const TEL_OPERADOR = '5500000000982';
const PREFIXO = 'e2e importação:';
const CABECALHO = 'item;quantidade;unidade;validade';

async function limpar(prisma: PrismaService): Promise<void> {
  const usuario = { telefone: { in: [TEL_ADMIN, TEL_OPERADOR] } };
  await prisma.auditoria.deleteMany({ where: { usuario } });
  // Pelo usuário: o inventário completo também conta os itens que já estavam
  // no banco de desenvolvimento, e assim o saldo deles volta ao que era.
  await prisma.movimentacaoEstoque.deleteMany({ where: { usuario } });
  await prisma.itemCatalogo.deleteMany({
    where: { nome: { startsWith: PREFIXO } },
  });
  await prisma.chaveApi.deleteMany({ where: { usuario } });
  await prisma.usuario.deleteMany({ where: usuario });
}

/** O que importa comparar entre a importação e os endpoints de sempre. */
const essencial = (m: MovimentacaoEstoqueDto) => ({
  tipo: m.tipo,
  motivo: m.motivo?.codigo ?? null,
  variacao: m.variacao,
  quantidadeContada: m.quantidadeContada,
  quantidadeInformada: m.quantidadeInformada,
  unidadeInformada: m.unidadeInformada?.sigla ?? null,
  validades: m.validades,
  observacao: m.observacao,
});

describe('Dispensa: importação por arquivo (e2e)', () => {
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

  /** Envia o arquivo com os campos do formulário. */
  const importar = (
    conteudo: string | Buffer,
    campos: Record<string, string | number | boolean>,
    nome = 'estoque.csv',
  ) => {
    let req = chamar('post', '/importacoes-estoque');
    for (const [campo, valor] of Object.entries(campos)) {
      req = req.field(campo, String(valor));
    }
    const bytes =
      typeof conteudo === 'string' ? Buffer.from(conteudo) : conteudo;
    return req.attach('arquivo', bytes, nome);
  };
  const arquivo = (...linhas: string[]) => [CABECALHO, ...linhas].join('\n');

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

  /** Item em kg, com pacote de 5 kg. */
  async function criarItem(
    nome = `Item ${++sequencia}`,
  ): Promise<ItemCatalogoDto> {
    const res = await chamar('post', '/itens-catalogo', admin)
      .send({
        nome: `${PREFIXO} ${nome}`,
        unidadeBaseId: unidades.kg,
        conversoes: [{ unidadeId: unidades.pct, fator: 5 }],
      })
      .expect(201);
    return res.body as ItemCatalogoDto;
  }

  async function saldoDe(id: number): Promise<SaldoEstoqueDto> {
    const res = await chamar('get', `/estoque/${id}`).expect(200);
    return res.body as SaldoEstoqueDto;
  }

  it('sem API key: 401', async () => {
    const http = request(app.getHttpServer());
    await http.get('/importacoes-estoque/modelo').expect(401);
    await http.post('/importacoes-estoque').expect(401);
  });

  it('modelo: o catálogo ativo, em ordem, com BOM e para baixar', async () => {
    const b = await criarItem('B modelo');
    const a = await criarItem('A modelo');
    const excluido = await criarItem('C modelo');
    await chamar('delete', `/itens-catalogo/${excluido.id}`, admin).expect(204);

    const res = await chamar('get', '/importacoes-estoque/modelo')
      .buffer(true)
      .parse((r, pronto) => {
        const partes: Buffer[] = [];
        r.on('data', (p: Buffer) => partes.push(p));
        r.on('end', () => pronto(null, Buffer.concat(partes).toString('utf8')));
      })
      .expect(200);
    expect(res.headers['content-type']).toMatch(/^text\/csv/);
    expect(res.headers['content-disposition']).toBe(
      'attachment; filename="modelo-estoque.csv"',
    );
    const texto = res.body as string;
    expect(texto.startsWith(`\uFEFF${CABECALHO}\r\n`)).toBe(true);
    const linhas = texto.split('\r\n');
    const posicao = (nome: string) => linhas.indexOf(`${nome};;kg;`);
    expect(posicao(a.nome)).toBeGreaterThan(0);
    expect(posicao(a.nome)).toBeLessThan(posicao(b.nome));
    expect(texto).not.toContain(excluido.nome);
  });

  it('o modelo baixado, preenchido e enviado de volta é importado sem ajustes', async () => {
    const arroz = await criarItem();
    const feijao = await criarItem();
    const modelo = await chamar('get', '/importacoes-estoque/modelo')
      .buffer(true)
      .parse((r, pronto) => {
        const partes: Buffer[] = [];
        r.on('data', (p: Buffer) => partes.push(p));
        r.on('end', () => pronto(null, Buffer.concat(partes)));
      })
      .expect(200);
    const preenchido = (modelo.body as Buffer)
      .toString('utf8')
      .replace(`${arroz.nome};;kg;`, `${arroz.nome};2,5;kg;10/01/2027`)
      .replace(`${feijao.nome};;kg;`, `${feijao.nome};3;;`);

    const res = await importar(preenchido, { tipo: 'CONTAGEM' }).expect(201);
    const corpo = res.body as ImportacaoRegistradaDto;
    expect(corpo.tipo).toBe('CONTAGEM');
    expect(
      corpo.movimentacoes.map((m) => [m.item.id, m.quantidadeContada]),
    ).toEqual([
      [arroz.id, 2.5],
      [feijao.id, 3],
    ]);
    expect(corpo.movimentacoes[0].validades).toEqual([
      { validade: '2027-01-10', quantidade: 2.5 },
    ]);
    expect(corpo.linhasSemQuantidade).toBeGreaterThan(0);
    expect((await saldoDe(feijao.id)).fisico).toBe(3);
  });

  it('uma linha inválida não grava nada e informa o número da linha', async () => {
    const { id, nome } = await criarItem();
    const res = await importar(
      arquivo(
        `${nome};2;kg;`,
        'Item que não existe;1;kg;',
        `${nome};1;kg;31/02/2027`,
        `${nome};1;litros;`,
      ),
      { tipo: 'ENTRADA' },
    ).expect(400);
    const { detalhes } = res.body as {
      detalhes: { campo: string; problemas: string[] }[];
    };
    expect(detalhes.map((d) => d.campo)).toEqual([
      'linha 3',
      'linha 4',
      'linha 5',
    ]);
    expect(detalhes[0].problemas[0]).toContain('não está no catálogo');
    expect((await saldoDe(id)).fisico).toBe(0);
  });

  it('CONTAGEM dá o mesmo resultado que POST /inventarios-estoque', async () => {
    const [porArquivo, porApi] = [await criarItem(), await criarItem()];
    for (const { nome } of [porArquivo, porApi]) {
      await chamar('post', '/movimentacoes-estoque')
        .send({ tipo: 'ENTRADA', item: nome, quantidade: 10, unidade: 'kg' })
        .expect(201);
    }

    const linhas = (nome: string) => [
      { item: nome, quantidade: 1, unidade: 'pct', validade: '2027-01-10' },
      { item: nome, quantidade: 2.5, unidade: 'kg', validade: null },
    ];
    const res = await importar(
      arquivo(
        `${porArquivo.nome};1;pct;10/01/2027`,
        `${porArquivo.nome};2,5;kg;`,
      ),
      { tipo: 'CONTAGEM', observacao: 'Contagem de sábado' },
    ).expect(201);
    const api = await chamar('post', '/inventarios-estoque')
      .send({ itens: linhas(porApi.nome), observacao: 'Contagem de sábado' })
      .expect(201);

    const [daImportacao] = (res.body as ImportacaoRegistradaDto).movimentacoes;
    const [daApi] = (api.body as InventarioRegistradoDto).movimentacoes;
    expect(essencial(daImportacao)).toEqual(essencial(daApi));
    expect(daImportacao.saldo.fisico).toBe(daApi.saldo.fisico);
    expect(daImportacao.saldo.fisico).toBe(7.5);
  });

  it('ENTRADA dá o mesmo resultado que POST /movimentacoes-estoque', async () => {
    const [porArquivo, porApi] = [await criarItem(), await criarItem()];
    const res = await importar(
      arquivo(
        `${porArquivo.nome};2;pct;10/01/2027`,
        `${porArquivo.nome};1,5;;`,
      ),
      { tipo: 'ENTRADA', motivoId: motivos.DOACAO_RECEBIDA },
    ).expect(201);
    const corpo = res.body as ImportacaoRegistradaDto;

    const viaApi: MovimentacaoRegistradaDto[] = [];
    for (const dados of [
      { quantidade: 2, unidade: 'pct', validade: '2027-01-10' },
      { quantidade: 1.5, unidade: 'kg' },
    ]) {
      const api = await chamar('post', '/movimentacoes-estoque')
        .send({
          tipo: 'ENTRADA',
          item: porApi.nome,
          motivoId: motivos.DOACAO_RECEBIDA,
          ...dados,
        })
        .expect(201);
      viaApi.push(api.body as MovimentacaoRegistradaDto);
    }
    expect(corpo.movimentacoes.map(essencial)).toEqual(viaApi.map(essencial));
    expect(corpo.naoInformados).toEqual([]);
    expect((await saldoDe(porArquivo.id)).fisico).toBe(11.5);
  });

  it('o arquivo salvo no Excel em português é aceito', async () => {
    const feijao = await criarItem(`Feijão ${++sequencia}`);
    // "CSV (separado por vírgulas)": Windows-1252, CRLF e ";" a mais no fim.
    const texto = `Item;Quantidade;Unidade;Validade;\r\n${feijao.nome};1,250;kg;05/03/2027;\r\n;;;;\r\n`;
    const res = await importar(Buffer.from(texto, 'latin1'), {
      tipo: 'CONTAGEM',
    }).expect(201);
    expect((res.body as ImportacaoRegistradaDto).movimentacoes).toMatchObject([
      { item: { id: feijao.id }, quantidadeContada: 1.25 },
    ]);
  });

  it('inventário completo: o que não está no arquivo fica zerado', async () => {
    const [contado, esquecido] = [await criarItem(), await criarItem()];
    await chamar('post', '/movimentacoes-estoque')
      .send({
        tipo: 'ENTRADA',
        item: esquecido.nome,
        quantidade: 4,
        unidade: 'kg',
      })
      .expect(201);
    const res = await importar(arquivo(`${contado.nome};1;;`), {
      tipo: 'CONTAGEM',
      zerarNaoInformados: true,
    }).expect(201);
    expect((res.body as ImportacaoRegistradaDto).naoInformados).toEqual([]);
    expect((await saldoDe(esquecido.id)).fisico).toBe(0);
  });

  it('envio errado: 400 sem gravar', async () => {
    const { nome } = await criarItem();
    const valido = arquivo(`${nome};1;kg;`);
    await importar(valido, {
      tipo: 'CONTAGEM',
      motivoId: motivos.COMPRA,
    }).expect(400);
    await importar(valido, {
      tipo: 'ENTRADA',
      zerarNaoInformados: true,
    }).expect(400);
    await importar(valido, { tipo: 'SAIDA' }).expect(400);
    await importar(valido, { tipo: 'ENTRADA' }, 'estoque.xlsx').expect(400);
    await importar(arquivo(`${nome};0;kg;`), { tipo: 'ENTRADA' }).expect(400);
    await importar(arquivo(`${nome};;kg;`), { tipo: 'ENTRADA' }).expect(400);
    await chamar('post', '/importacoes-estoque')
      .field('tipo', 'ENTRADA')
      .expect(400);
  });

  it('arquivo grande demais: 413', async () => {
    const res = await importar(Buffer.alloc(1024 * 1024 + 1, 'a'), {
      tipo: 'ENTRADA',
    }).expect(413);
    expect(res.body).toMatchObject({ mensagem: 'Arquivo grande demais' });
  });
});
