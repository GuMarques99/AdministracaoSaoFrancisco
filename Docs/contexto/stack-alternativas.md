# Stack: alternativas consideradas

> A stack escolhida está em [PARECER.md](../PARECER.md), seção 3. Aqui fica apenas o porquê das escolhas.

## Linguagem: .NET x Node.js
- **.NET (C#):** maior proficiência do desenvolvedor, tipagem forte, EF Core, ótimo desempenho e a biblioteca `Telegram.Bot`.
- **Node.js (TypeScript):** ecossistema de IA mais rápido (SDKs oficiais, Vercel AI SDK, LangChain), modelo assíncrono adequado a I/O (Telegram → banco → resposta), bibliotecas de bot maduras (grammY, Telegraf) e pilha única com um futuro front.
- **Escolha: Node.js**, pela simplicidade e pelo valor de portfólio. Java foi descartado.

## Framework
| Opção | Perfil |
|---|---|
| **NestJS** ✅ | Estruturado: DI, Modules, Controllers, Guards, Swagger nativo. Muito parecido com o ASP.NET Core e valorizado no mercado |
| Fastify | Leve, rápido, validação por schema; arquitetura toda por nossa conta |
| Express | O mais conhecido, porém mais antigo; TypeScript e validação dependem de bibliotecas extras |

## ORM / acesso a dados
| Opção | Perfil |
|---|---|
| **Prisma** ✅ | O mais adotado no mercado Node/TS; migrations simples; Prisma Studio; `$queryRaw` para SQL puro |
| Drizzle | "SQL tipado"; mais próximo do SQL puro; leve |
| TypeORM / Sequelize | Legados; ainda comuns em projetos NestJS antigos |
| Knex / pg + Flyway | SQL puro com migrations em `.sql` |

Princípio que vale para qualquer escolha: **sempre usar migrations**.

## Banco
- **PostgreSQL** ✅: gratuito, roda bem em Linux e ARM, e o domínio é relacional.
- MongoDB (NoSQL) foi considerado e descartado, porque o modelo relacional se encaixa melhor.
- **Redis:** descartado por enquanto (3 usuários).
