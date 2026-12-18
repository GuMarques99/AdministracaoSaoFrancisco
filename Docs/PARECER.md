# Parecer Técnico e Decisões: Gestão São Francisco

> Consolidação das conversas de planejamento e das decisões tomadas em 16/12/2026.
> Este documento é a referência de arquitetura do projeto. Atualize-o sempre que uma decisão mudar.
>
> Material de apoio (resumo das pesquisas): [`contexto/`](contexto/)
> - [Requisitos e arquitetura](contexto/requisitos-e-arquitetura.md) · [Telegram: polling x webhook](contexto/telegram-polling-webhook.md) · [Docker e PostgreSQL](contexto/docker-postgres.md) · [Hospedagem](contexto/hospedagem.md) · [IA](contexto/ia.md) · [Stack: alternativas](contexto/stack-alternativas.md)

---

## 1. Visão geral

Sistema de gestão para a Comunidade São Francisco, com três áreas:

| Área | Funcionalidades |
|---|---|
| **Chaves** | Cadastro de molhos e chaves; "dono" (responsável fixo) de cada molho; empréstimo temporário (responsável, telefone, data/hora prevista de devolução); registro de devolução |
| **Dispensa / Listas** | Inventário da dispensa; listas de necessidades (barraquinhas); reserva de itens da dispensa para uma lista; baixa e entrada de itens; extrato da lista (o que temos x o que falta); encerramento da lista |
| **Inventário de itens** | CRUD de equipamentos, móveis e utensílios; empréstimo (dados, contato, data prevista); extrato de itens emprestados |

- **Usuários:** 3 pessoas autorizadas previamente. Não há cadastro externo nem autoatribuição de papéis.
- **Ordem de desenvolvimento:** o **back-end completo vem primeiro**. Ele atende o bot do Telegram e um eventual front-end futuro.

---

## 2. Arquitetura

### 2.1 Monólito modular com adaptadores de entrada ✅ DECIDIDO

O núcleo de regras de negócio não conhece o canal de entrada. O Telegram e o futuro front são **adaptadores** que usam os mesmos serviços.

```
                ┌──────────────────────────┐
 Front (futuro) │  REST API (JSON + DTOs)  │──┐
                └──────────────────────────┘  │     ┌───────────────┐    ┌────────────┐
                ┌──────────────────────────┐  ├──►  │ Services      │──► │ PostgreSQL │
 Telegram ────► │  Bot Adapter (grammY)    │──┘     │ (regras)      │    └────────────┘
                │  menus + parser(regex/IA)│        └───────────────┘
                └──────────────────────────┘
```

- **Serviços de domínio** só recebem dados estruturados (ex.: `{ itemId, quantidade, unidadeId }`).
- A **interpretação de texto livre** (regex e, no futuro, IA) fica **dentro do adaptador do Telegram**, não na API. Um front web envia JSON, nunca "1kg tomate".
- **Autenticação por canal:**
  - Bot: whitelist pelo `user_id` do Telegram.
  - API REST: **API key por usuário** no header `X-API-Key`. No banco fica só o hash SHA-256 (tabela `chaves_api`); a chave pode ser revogada. Decidido em 16/12/2026. Um JWT com login pode vir quando o front existir.
  - A tabela `usuarios` não depende do canal; `telegram_id` é opcional.

### 2.2 Prompt do Antigravity: ❌ DESCARTADO
O prompt gerado na conversa ".NET vs Node" serviu apenas de contexto. Ele contradizia decisões posteriores: humanização por IA no fluxo simples, webhook e Express.

---

## 3. Stack ✅ DECIDIDA

| Camada | Escolha | Observação |
|---|---|---|
| Linguagem | **Node.js (LTS ativa) + TypeScript** | |
| Framework | **NestJS** | Estrutura semelhante ao ASP.NET Core: injeção de dependência, Modules, Controllers, Guards. Swagger nativo |
| Banco | **PostgreSQL** | Relacional, por causa do domínio |
| ORM / Migrations | **Prisma** | Migrations versionadas desde a 1ª tabela; `$queryRaw` para relatórios complexos |
| Validação | **class-validator** nos DTOs da API; **Zod** para a saída da IA (Fase 5) | class-validator é o padrão do Nest e gera o Swagger pelo plugin do CLI. O `nestjs-zod` ainda não suporta o NestJS 12. Decidido em 16/12/2026 |
| Bot | **grammY**, em **long-polling** | Sem domínio, HTTPS ou IP público. Webhook pode vir depois |
| Testes | **Vitest/Jest** | Prioridade: serviços de domínio e parsers |
| Containers | **Docker / Docker Compose** | Adotado por etapas (ver seção 5) |
| Cache | **Nenhum** (sem Redis) | Desnecessário para 3 usuários |

---

## 4. Decisões de domínio

### 4.1 Unidades de medida padronizadas ✅ DECIDIDO
- Há um conjunto de **unidades canônicas** (ex.: `Unidade`, `Quilograma`, `Litro`).
- Cada unidade canônica tem **apelidos** que o sistema reconhece: `UN`, `unid`, `unidades` → **Unidade**; `kg`, `quilo` → **Quilograma**.
- Cada item do catálogo tem uma **unidade base**.
- Cada item pode ter **conversões próprias**. Ex.: para *Arroz*, `pacote = 5 kg`.
  - "5kg de arroz" → registra **5 kg**
  - "2 pacotes de arroz" → registra **10 kg**

### 4.2 Catálogo de itens fechado, com sinônimos ✅ DECIDIDO
- Os itens são **cadastrados previamente** no banco. A carga inicial será montada no momento oportuno.
- Cada item tem **apelidos/sinônimos** que levam ao item canônico: "tomate longa-vida", "tomate italiano" e "tomate" → **Tomate**.
- **Edição do catálogo:** só `ADMIN`; `OPERADOR` consulta. Decidido em 17/12/2026.
- **Carga inicial:** não será manual. Entra pelo seed ou por SQL, com a lista definida em conjunto na issue #30. Decidido em 17/12/2026.
- **Carga pelo seed**, que fica versionado por enquanto e sai antes da versão final. A #30 carrega os itens básicos; a lista completa de unidades, apelidos e itens será montada na issue #33. Decidido em 17/12/2026.
- **Item vendido em mais de um tamanho:** uma unidade base e um tamanho padrão por embalagem (arroz em kg, pacote = 5 kg). Outros tamanhos são informados na unidade base (`1 kg`). Decidido em 17/12/2026.
- **Limpeza e descartáveis** entram na dispensa. Decidido em 17/12/2026.
- A busca aproximada (`pg_trgm`) fica como **fallback opcional**. A resolução principal é pela tabela de sinônimos.

### 4.3 Estoque como histórico de movimentações ✅ DECIDIDO
- Cada entrada, baixa, reserva e liberação é registrada em `movimentacoes_estoque`, com usuário e data.
- O saldo vem das movimentações (ou é mantido junto com elas). Isso dá auditoria e extratos, e permite desfazer operações.
- **Baixa acima do saldo:** é aceita e sinalizada, como no patrimônio. Substitui o que previa a issue #9. Decidido em 17/12/2026.
- **Baixa e inventário convivem:** cada gasto pode ser uma baixa avulsa, sem inventariar de novo. Quando não se sabe quanto foi consumido, perdido ou jogado fora, conta-se o que sobrou, de um item, de um grupo ou da dispensa inteira, e o sistema lança a diferença. Decidido em 17/12/2026.
- **Motivo opcional:** Compra, Doação recebida, Consumo, Vencido e Estragado. Sem motivo, a baixa vale como Consumo e a entrada fica como não informada. Decidido em 17/12/2026.
- **Validade (issue #36):** opcional na entrada e na contagem; a baixa e a reserva não escolhem lote. O que resta de cada validade é calculado, supondo que sai primeiro o que não tem data e, depois, o que vence primeiro: o alerta erra para mais. Na contagem, o mesmo item vem em várias linhas, uma por validade, e as validades contadas passam a ser o quadro do item. Uma validade já vencida é aceita. Decidido em 18/12/2026.
- **Importação por arquivo (issue #37):** CSV ou TXT de formato fixo (`item;quantidade;unidade;validade`, como no Excel em português), com o efeito escolhido no envio: `CONTAGEM` ou `ENTRADA`. Tudo ou nada, com os problemas apontados por linha; não cria itens. Há um modelo para baixar, já com o catálogo. O leitor fica separado, para o bot usar o mesmo. Decidido em 18/12/2026.
- **Alerta de vencimento:** prazo global em dias, alterado pelo `ADMIN` na tabela `parametros`, e prazo opcional por item, que vale no lugar do global. `ADMIN` e `OPERADOR` informam validades e consultam os vencimentos. Decidido em 18/12/2026.

### 4.4 Reserva Dispensa x Lista ✅ DECIDIDO
- Separar **quantidade disponível** de **quantidade reservada**.
- Ao **encerrar** uma lista, a reserva vira **baixa** ou é **liberada**.
- **Reserva acima do disponível:** é recusada e informa o disponível. Com `forcar`, é aceita e o disponível fica negativo. Decidido em 17/12/2026.
- **Encerramento:** por padrão consome tudo o que está reservado. Também dá para informar o consumo de cada item: o que sobrou da reserva é liberado. Decidido em 17/12/2026.
- **Cancelamento** libera as reservas. **Quantidade necessária menor que o reservado** libera o excedente, pela mesma regra do consumo parcial. Decidido em 17/12/2026.

### 4.5 Pessoas externas ✅ DECIDIDO
- Quem recebe empréstimos (chaves ou itens) não é usuário do sistema.
- Haverá um cadastro de **pessoas** com **dados mínimos** (nome e telefone).
- `ADMIN` e `OPERADOR` podem consultar, cadastrar, alterar e excluir pessoas. Decidido em 17/12/2026.
- Uma pessoa **com pendência não pode ser excluída**: empréstimo em aberto ou molho ativo em seu nome. Decidido em 17/12/2026.
- O telefone **não é único** entre pessoas.
- A busca filtra em memória, sem paginação. Se o volume exigir, passa a ser paginada no banco.

### 4.6 Lembretes de devolução ✅ DECIDIDO
- Job agendado que avisa, pelo Telegram, sobre empréstimos (chaves e itens) com devolução atrasada.

### 4.7 Modelo de dados ✅ DECIDIDO (Fase 1)

| Grupo | Tabelas |
|---|---|
| Acesso | `usuarios` (papel, `telegram_id`), `auditoria` |
| Pessoas | `pessoas` |
| Unidades | `unidades`, `unidade_apelidos` |
| Chaves | `molhos`, `chaves`, `emprestimos_chave` |
| Dispensa | `itens_catalogo` (unidade base), `item_apelidos`, `item_conversoes`, `movimentacoes_estoque`, `motivos_estoque`, `validades_movimentacao`, `listas`, `itens_lista`, `reservas` |
| Parâmetros | `parametros` (uma linha) |
| Inventário | `itens_patrimonio`, `movimentacoes_patrimonio`, `motivos_patrimonio`, `emprestimos_item` |

Detalhamento (colunas, constraints, diagrama e cálculo dos saldos): [modelo-dados.md](modelo-dados.md).

Decisões tomadas na modelagem (16/12/2026):
- **Papéis:** `ADMIN` gerencia cadastros; `OPERADOR` registra o dia a dia.
- **Dono do molho:** uma **pessoa** (cadastro de pessoas), não um usuário do sistema.
- **Empréstimo de chaves:** de um **molho inteiro ou de uma chave avulsa**. Os dois são independentes: com o molho emprestado a A, uma chave isolada pode ir para B, e ambos ficam em aberto. Se o molho ou a chave passa **por inteiro** de A para B, o empréstimo de A é encerrado. Decidido em 17/12/2026 (substitui a regra da issue #6, que recusava a chave avulsa com o molho fora).
- **Cadastro de molhos e chaves:** só `ADMIN`. `OPERADOR` consulta, empresta e registra devoluções. Decidido em 17/12/2026.
- **Patrimônio com quantidade:** ex.: *Cadeira plástica* com 50 unidades, das quais se emprestam 10. Itens únicos têm quantidade 1.
- **Cadastro do patrimônio:** só `ADMIN`, como nos molhos; mais por facilidade de uso do que por segurança. `OPERADOR` consulta, empresta e registra devoluções. Decidido em 17/12/2026.
- **O sistema não barra o registro dos operadores:** se algo está sendo registrado, é porque já aconteceu. No patrimônio, um empréstimo acima do saldo é aceito e o disponível fica negativo; o registro atrasado informa a data em que o item saiu. Decidido em 17/12/2026.
- **Histórico das quantidades do patrimônio:** parte de um inventário inicial, e toda mudança depois dele é uma movimentação com motivo, registrada por `ADMIN` ou `OPERADOR`. O total é a soma das movimentações e nunca é editado direto. O inventário será repetido periodicamente: informa-se o que foi contado, e o sistema lança a diferença. Decidido em 17/12/2026. A lista de motivos ainda será validada.
- **Item de patrimônio sem unidades:** continua no cadastro com quantidade zero; não precisa ser excluído. Decidido em 17/12/2026.
- **Unidades com grandeza:** além das conversões por item (4.1), unidades da mesma grandeza convertem entre si por um fator fixo (`500 g` → `0,5 kg`; `1 dúzia` → `12 un`). Embalagens (pacote, caixa) continuam dependendo do item.
- **Saldos calculados**, não gravados: estoque físico = entradas − baixas ± diferenças das contagens; disponível = físico − reservas ativas.
- **Toda exclusão é lógica** (`ativo = false` nos cadastros), para preservar o histórico. Reforçado em 17/12/2026.

---

## 5. Docker: adoção por etapas ✅ DECIDIDO

Um dos objetivos do projeto é **aprender a dominar o Docker**. A adoção será gradual e explicada:

1. **Desenvolvimento:** Docker **só para o PostgreSQL** (`docker compose`). A aplicação Node roda direto no Windows.
2. **Deploy:** `Dockerfile` multi-stage da aplicação e `compose` de produção (app + banco).

Boas práticas que ficam definidas:
- Não usar a chave `version:` no compose (obsoleta).
- Senhas e segredos só no `.env` (que não vai para o Git), nunca escritos no compose.
- Fixar a versão maior da imagem do Postgres.
- **Em produção, a porta 5432 nunca fica exposta à internet.**

---

## 6. Hospedagem: 🟡 DIREÇÃO INICIAL, MAS EM ABERTO

**Ponto de partida:** Oracle Cloud Always Free, com a conta convertida para **Pay As You Go**.

Cuidados:
- A conta *Pay As You Go* evita que a Oracle **recupere instâncias gratuitas ociosas**, mas exige **atenção para não usar recursos fora do Always Free**. Configurar **alerta de orçamento** e conferir cada recurso criado.
- A máquina gratuita é **ARM64**: as imagens Docker precisam ser ARM ou multi-arquitetura.
- **Backup diário** com `pg_dump`, armazenado fora da VPS.

Alternativas mantidas em aberto:
- **Plano B:** servidor próprio (Linux, i3 5ª geração, 4 GB de RAM).
- VPS paga de baixo custo (Hetzner, DigitalOcean etc.).

Descartadas:
- **Render / serverless gratuitos:** incompatíveis com long-polling, porque a instância "dorme" sem tráfego HTTP de entrada.
- **Celular Samsung A51:** sem Docker (sem root) ou com alto risco (postmarketOS).

---

## 7. Temas para conversas futuras

| Tema | Situação |
|---|---|
| **Bot do Telegram:** fluxo de menus em até 3 níveis, gramática das mensagens, ForceReply e estado mínimo, vínculo por "compartilhar contato" | 🔜 A conversar. Fora do escopo do back-end inicial |
| **IA:** `LlmParser` (Gemini com saída estruturada) como fallback do `RegexParser`, privacidade dos dados no free tier, futuro modelo local (Ollama) | 🔜 A conversar |
| **Repositório público** (portfólio) | ✅ Público. Atenção redobrada: nenhum segredo, token ou dado pessoal real no Git |
| Webhook (quando houver domínio) | Futuro |
| Front-end web | Futuro |

Já definido para a IA: **não haverá humanização de respostas por IA** no início; as respostas usam templates no código. O parser será uma interface (`MessageParser`), para que a IA possa ser plugada depois sem afetar o resto.

---

## 8. Plano de desenvolvimento

> Cada item abaixo é uma issue no repositório e uma tarefa no [board do projeto](https://github.com/users/GuMarques99/projects/1).

### Fase 0: Ambiente
- Instalar Node LTS, Docker Desktop (WSL2) e Git
- Criar a estrutura NestJS com ESLint, Prettier, `.env.example` e `.gitignore`
- `docker-compose.yml` apenas com o PostgreSQL
- Prisma conectado e primeira migration
- README inicial

### Fase 1: Modelagem de dados
- Detalhar as tabelas da seção 4.7 (colunas, FKs, constraints, índices)
- Migrations com Prisma
- Seed: 3 usuários, unidades canônicas e apelidos

### Fase 2: API REST (núcleo)
- Um módulo por área, em ordem crescente de complexidade: **Chaves → Inventário → Dispensa/Listas**
- DTOs validados, Swagger, Guard de autenticação
- Testes unitários dos serviços (reserva, baixa, conversão de unidades, devolução)

### Fase 3: Adaptador Telegram *(depois da conversa sobre o bot)*
- grammY em long-polling, middleware de whitelist, menus, `RegexParser`, templates de resposta
- Job de lembretes de devolução

### Fase 4: Containerização e deploy
- `Dockerfile` multi-stage e compose de produção (banco sem porta pública)
- Criação da VPS, deploy, restart automático, logs e backup diário
- (Opcional) CI com GitHub Actions: lint, testes e build

### Fase 5: Evolução
- `LlmParser` com IA como fallback
- Webhook e front-end web consumindo a mesma API
