// Configuração da CLI do Prisma (migrate, generate, studio).
// Desde o Prisma 7, a URL do banco fica aqui, e não no schema.prisma.
import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed/seed.ts',
  },
  datasource: {
    // process.env (e não env()) para o `prisma generate` funcionar mesmo sem
    // .env, por exemplo logo após o npm install. Os comandos de migrate exigem a URL.
    url: process.env.DATABASE_URL,
  },
});
