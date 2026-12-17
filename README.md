# AdministracaoSaoFrancisco

Aplicação para gestão de tarefas e inventário da Comunidade São Francisco: chaves, dispensa/listas de necessidades e inventário de itens. O back-end atende um bot do Telegram e um futuro front-end.

**Stack:** Node.js + TypeScript · NestJS · PostgreSQL · Prisma · grammY · Docker

## Como subir o ambiente de desenvolvimento

### Pré-requisitos
- [Node.js](https://nodejs.org/) 22.12+ ou 24 (LTS)
- [Docker Desktop](https://www.docker.com/products/docker-desktop/) com WSL2, **aberto** (o ícone da baleia indica que o daemon está rodando)
- Git

### Passo a passo
```bash
# 1. Dependências (o postinstall já gera o Prisma Client em src/generated/)
npm ci

# 2. Variáveis de ambiente: copie o exemplo e troque a senha
#    (a senha aparece em POSTGRES_PASSWORD e dentro da DATABASE_URL)
cp .env.example .env

# 3. Sobe o PostgreSQL num container, em segundo plano (-d)
docker compose up -d
docker compose ps          # espere o STATUS ficar "healthy"

# 4. Aplica as migrations no banco (cria/atualiza as tabelas)
npm run prisma:migrate

# 5. Carga inicial: unidades, catálogo, motivos (dispensa e patrimônio) e usuários
#    Os usuários vêm de prisma/seed/usuarios.json, que fica fora do Git:
cp prisma/seed/usuarios.example.json prisma/seed/usuarios.json   # e edite
npm run db:seed

# 6. Sobe a API em modo watch (recarrega ao salvar)
npm run dev
```

Para conferir: abra http://localhost:3000/health. A resposta deve ser `{"status":"ok","database":"up"}`.

> No Docker, a **imagem** (`postgres:18-alpine`) é o "instalador" e o **container** é o servidor rodando.
> Os dados ficam no **volume** `postgres_data`, que sobrevive a `docker compose down`.
> Para apagar o banco e começar do zero: `docker compose down -v` (o `-v` remove o volume).
> A senha só é lida na **primeira** criação do volume. Se trocar a senha no `.env` depois, recrie o volume.

### Autenticação e Swagger
Toda rota da API exige uma **API key** no header `X-API-Key`. A exceção é o `/health`. Cada usuário tem a própria chave, e o sistema sabe quem fez cada ação (auditoria).

```bash
# Cria uma chave para um usuário já cadastrado (pelo telefone do seed)
npm run chave-api -- criar --telefone 5511999999999 --descricao "Meu notebook"
#   -> mostra a chave UMA única vez: guarde-a

npm run chave-api -- listar                         # chaves, dono, último uso
npm run chave-api -- revogar --prefixo sf_AbC12dEf  # desativa uma chave
```

Com a API no ar, a documentação interativa fica em http://localhost:3000/docs. Clique em **Authorize**, cole a chave e teste as rotas. O Swagger só é montado fora de produção (`NODE_ENV` diferente de `production`; o padrão é `development`).

Todo erro segue o mesmo formato:
```json
{ "statusCode": 401, "erro": "NAO_AUTENTICADO", "mensagem": "...", "caminho": "/auth/eu", "timestamp": "..." }
```
O campo `erro` é um código estável: `VALIDACAO`, `NAO_AUTENTICADO`, `ACESSO_NEGADO`, `NAO_ENCONTRADO`, `CONFLITO`, `REGRA_VIOLADA`, `ERRO_INTERNO` etc. Erros de validação e de regras do banco trazem `detalhes` por campo.

### Scripts
| Script | O que faz |
|---|---|
| `npm run dev` | API em modo watch |
| `npm run build` | Compila para `dist/` |
| `npm run start:prod` | Roda o build compilado |
| `npm test` | Testes unitários (Vitest) |
| `npm run test:e2e` | Testes ponta a ponta (precisam do banco no ar) |
| `npm run lint` | ESLint |
| `npm run format` | Formata com Prettier |
| `npm run db:up` / `db:down` | Atalhos para `docker compose up -d` / `down` |
| `npm run prisma:migrate` | Cria e aplica migrations (`prisma migrate dev`) |
| `npm run prisma:generate` | Regenera o Prisma Client após mudar o `schema.prisma` |
| `npm run db:seed` | Carga inicial (unidades, catálogo, motivos da dispensa e do patrimônio e usuários); pode rodar várias vezes |
| `npm run db:reset` | **Apaga o banco**, reaplica as migrations e roda o seed |
| `npm run prisma:studio` | Interface web para ver os dados |
| `npm run chave-api -- <criar\|listar\|revogar>` | Gerencia as API keys dos usuários |

> **npm 10 (Node 22):** `npm ci` funciona normalmente, mas `npm install <pacote>` pode falhar com
> `Cannot read properties of null (reading 'edgesOut')` (bug do npm com as dependências do Vitest).
> Use `npx npm@11 install <pacote>` ou atualize para o Node 24.

## Documentação
- [Parecer técnico e decisões](Docs/PARECER.md): referência de arquitetura
- [Material de contexto](Docs/contexto/): resumo das pesquisas de planejamento
- [Board do projeto](https://github.com/users/GuMarques99/projects/1)

## Fluxo de trabalho
1. **Toda tarefa é uma issue** no board.
2. **Cada issue tem sua branch**, criada a partir da `main` e vinculada à issue, no padrão `<tipo>/<n>-<resumo>`:
   `gh issue develop <n> --name <tipo>/<n>-<resumo> --base main`

   | Tipo | Uso | Exemplo |
   |---|---|---|
   | `feature` | Nova funcionalidade | `feature/6-modulo-chaves` |
   | `bugfix` | Correção de erro | `bugfix/25-saldo-negativo` |
   | `chore` | Organização, configuração, infraestrutura, documentação | `chore/1-organizacao-repositorio` |
3. Os commits são feitos na branch da tarefa, **nunca direto na `main`**.
4. Ao concluir, abre-se um **Pull Request** para a `main` com `Closes #<n>` na descrição.
5. O PR é **revisado e aprovado** antes do merge. A `main` contém apenas código testado e aprovado.
