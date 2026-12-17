# Docker, PostgreSQL e migrations: conceitos

> Material de apoio para aprender Docker durante o projeto. A configuração real será criada na Fase 0 (issue #2).

## Como o Docker se relaciona com o banco
- **Não é preciso instalar o PostgreSQL** no Windows. O Docker baixa a **imagem** oficial (ex.: `postgres:17-alpine`) e cria um **container**, um servidor de banco isolado.
- Na primeira subida, o container cria um **banco vazio** usando as variáveis de ambiente `POSTGRES_USER`, `POSTGRES_PASSWORD` e `POSTGRES_DB`.
- **Mapeamento de porta** (`ports: "5432:5432"`): expõe a porta do container na máquina local. A aplicação conecta em
  `postgresql://<usuario>:<senha>@localhost:5432/<banco>`.
- **Volume** (`postgres_data:/var/lib/postgresql/data`): guarda os dados fora do container, então eles sobrevivem a `docker compose down`.
- O comando `docker compose up -d` sobe tudo em segundo plano; `docker compose down` para.

## Quem cria as tabelas?
O Docker entrega o banco **vazio**. As tabelas vêm das **migrations**, executadas pela aplicação ou pelo ORM:

```
[Docker] sobe o Postgres (banco vazio) → [porta 5432] → [Prisma] aplica as migrations → tabelas criadas
```

Existe também a pasta `/docker-entrypoint-initdb.d/`: arquivos `.sql` colocados nela rodam **só na primeira criação** do container. Não usaremos esse recurso para o schema, porque as migrations versionadas são melhores.

## Por que migrations em vez de um script `.sql` único
- Funcionam como um **histórico de versões do banco** (parecido com o Git): cada alteração vira um arquivo ordenado.
- Garantem que desenvolvimento e produção tenham a mesma estrutura.
- No Prisma: `npx prisma migrate dev` (desenvolvimento) e `npx prisma migrate deploy` (produção).

## Boas práticas definidas
- Não usar a chave `version:` no compose (obsoleta).
- Senhas só no `.env` (fora do Git); o compose lê os valores de lá.
- Fixar a versão maior da imagem do Postgres.
- Em produção, **não expor a porta 5432** para a internet.
