// Carga inicial: unidades canônicas, apelidos, motivos do patrimônio e usuários.
// Idempotente: pode rodar várias vezes (usa upsert).
//   npm run db:seed
import 'dotenv/config';
import { fileURLToPath } from 'node:url';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../src/generated/prisma/client.js';
import { normalizarTermo } from '../../src/common/texto.js';
import { MOTIVOS_PATRIMONIO } from './motivos-patrimonio.js';
import { UNIDADES } from './unidades.js';
import { lerUsuarios } from './usuarios.js';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

async function seedUnidades(): Promise<void> {
  for (const u of UNIDADES) {
    const unidade = await prisma.unidade.upsert({
      where: { nome: u.nome },
      create: {
        nome: u.nome,
        sigla: u.sigla,
        grandeza: u.grandeza,
        fatorPadrao: u.fatorPadrao,
      },
      update: {
        sigla: u.sigla,
        grandeza: u.grandeza,
        fatorPadrao: u.fatorPadrao,
      },
    });

    const apelidos = new Set(
      [u.nome, u.sigla, ...u.apelidos].map(normalizarTermo),
    );
    for (const apelido of apelidos) {
      await prisma.unidadeApelido.upsert({
        where: { apelido },
        create: { apelido, unidadeId: unidade.id },
        update: { unidadeId: unidade.id },
      });
    }
  }
  console.log(`✔ ${UNIDADES.length} unidades e seus apelidos`);
}

async function seedMotivos(): Promise<void> {
  for (const { codigo, nome, tipo } of MOTIVOS_PATRIMONIO) {
    await prisma.motivoPatrimonio.upsert({
      where: { codigo },
      create: { codigo, nome, tipo },
      update: { nome, ativo: true },
    });
  }
  // Os que saíram da lista continuam no histórico, mas não são mais usados.
  const codigos = MOTIVOS_PATRIMONIO.map((m) => m.codigo);
  await prisma.motivoPatrimonio.updateMany({
    where: { codigo: { notIn: codigos } },
    data: { ativo: false },
  });
  console.log(`✔ ${MOTIVOS_PATRIMONIO.length} motivos do patrimônio`);
}

async function seedUsuarios(): Promise<void> {
  const caminho = fileURLToPath(new URL('./usuarios.json', import.meta.url));
  const usuarios = lerUsuarios(caminho);
  if (!usuarios) {
    console.warn(
      '⚠ prisma/seed/usuarios.json não encontrado: usuários não criados.\n' +
        '  Copie usuarios.example.json para usuarios.json e preencha.',
    );
    return;
  }

  for (const u of usuarios) {
    await prisma.usuario.upsert({
      where: { telefone: u.telefone },
      create: u,
      update: { nome: u.nome, papel: u.papel },
    });
  }
  console.log(`✔ ${usuarios.length} usuários`);
}

async function main(): Promise<void> {
  await seedUnidades();
  await seedMotivos();
  await seedUsuarios();
}

main()
  .catch((erro: unknown) => {
    console.error(erro);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
