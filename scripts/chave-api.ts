// Gerencia as API keys dos usuários.
//
//   npm run chave-api -- criar --telefone 5511999999999 --descricao "Notebook"
//   npm run chave-api -- listar
//   npm run chave-api -- revogar --prefixo sf_AbC12dEf
//
// A chave completa aparece UMA vez, na criação. Guarde-a num lugar seguro.
import 'dotenv/config';
import { parseArgs } from 'node:util';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { gerarChaveApi } from '../src/auth/chave-api.js';

const USO = `Uso:
  npm run chave-api -- criar --telefone <dígitos> [--descricao <texto>]
  npm run chave-api -- listar
  npm run chave-api -- revogar --prefixo <sf_...>`;

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

async function criar(telefone?: string, descricao?: string): Promise<void> {
  if (!telefone) throw new Error(`Informe --telefone.\n${USO}`);
  const usuario = await prisma.usuario.findUnique({ where: { telefone } });
  if (!usuario) throw new Error(`Nenhum usuário com o telefone ${telefone}`);
  if (!usuario.ativo) throw new Error(`O usuário ${usuario.nome} está inativo`);

  const { chave, prefixo, hash } = gerarChaveApi();
  await prisma.chaveApi.create({
    data: { usuarioId: usuario.id, prefixo, hash, descricao },
  });

  console.log(`✔ API key criada para ${usuario.nome} (${usuario.papel})\n`);
  console.log(`  ${chave}\n`);
  console.log('Guarde-a agora: ela não será mostrada de novo.');
  console.log('Use no header X-API-Key (ou no botão Authorize do Swagger).');
}

async function listar(): Promise<void> {
  const chaves = await prisma.chaveApi.findMany({
    include: { usuario: { select: { nome: true } } },
    orderBy: { criadoEm: 'asc' },
  });
  console.table(
    chaves.map((c) => ({
      prefixo: c.prefixo,
      usuario: c.usuario.nome,
      descricao: c.descricao ?? '',
      criada: c.criadoEm.toLocaleString('pt-BR'),
      ultimoUso: c.ultimoUsoEm?.toLocaleString('pt-BR') ?? '-',
      situacao: c.revogadaEm ? 'REVOGADA' : 'ativa',
    })),
  );
}

async function revogar(prefixo?: string): Promise<void> {
  if (!prefixo) throw new Error(`Informe --prefixo.\n${USO}`);
  const { count } = await prisma.chaveApi.updateMany({
    where: { prefixo, revogadaEm: null },
    data: { revogadaEm: new Date() },
  });
  if (count === 0) {
    throw new Error(`Nenhuma chave ativa com o prefixo ${prefixo}`);
  }
  console.log(`✔ Chave ${prefixo} revogada`);
}

async function main(): Promise<void> {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      telefone: { type: 'string' },
      descricao: { type: 'string' },
      prefixo: { type: 'string' },
    },
  });

  switch (positionals[0]) {
    case 'criar':
      return criar(values.telefone, values.descricao);
    case 'listar':
      return listar();
    case 'revogar':
      return revogar(values.prefixo);
    default:
      throw new Error(USO);
  }
}

main()
  .catch((erro: unknown) => {
    console.error(erro instanceof Error ? erro.message : erro);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
