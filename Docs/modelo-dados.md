# Modelo de dados

> Fonte da verdade: [`prisma/schema.prisma`](../prisma/schema.prisma) e as migrations em [`prisma/migrations/`](../prisma/migrations/).
> Decisões de domínio: [PARECER.md, seção 4](PARECER.md#4-decisões-de-domínio).

## Convenções

| Tema | Regra |
|---|---|
| Nomes | Tabelas e colunas em `snake_case`, em português. No código (Prisma), models em `PascalCase` singular e campos em `camelCase` |
| Chaves primárias | `id` inteiro autoincremento. `BIGINT` nas tabelas de histórico (`auditoria`, `movimentacoes_estoque`, `movimentacoes_patrimonio`) |
| Datas | `timestamptz` (com fuso). `criado_em` e `atualizado_em` nos cadastros |
| Exclusão | Cadastros não são apagados: `ativo = false`. As FKs usam `RESTRICT` para proteger o histórico |
| Quantidades da dispensa | `numeric(12,3)`, **sempre na unidade base do item** |
| Telefones | Só dígitos, com DDI e DDD (ex.: `5511999999999`) |
| Apelidos | Normalizados: minúsculas, sem acento (`normalizarTermo` em `src/common/texto.ts`) |
| Regras no banco | `CHECK` constraints e índices parciais garantem as regras para qualquer canal (API, bot ou SQL direto) |

## Diagrama

```mermaid
erDiagram
    usuarios ||--o{ auditoria : "faz"
    usuarios ||--o{ chaves_api : "autentica com"
    pessoas ||--o{ molhos : "é dona de"
    molhos ||--o{ chaves : "contém"
    molhos ||--o{ emprestimos_chave : "emprestado"
    chaves ||--o{ emprestimos_chave : "emprestada avulsa"
    pessoas ||--o{ emprestimos_chave : "pega"
    usuarios ||--o{ emprestimos_chave : "registra"

    unidades ||--o{ unidade_apelidos : "tem"
    unidades ||--o{ itens_catalogo : "é base de"
    unidades ||--o{ item_conversoes : "converte"
    itens_catalogo ||--o{ item_apelidos : "tem"
    itens_catalogo ||--o{ item_conversoes : "tem"
    itens_catalogo ||--o{ movimentacoes_estoque : "movimenta"
    usuarios ||--o{ movimentacoes_estoque : "registra"

    usuarios ||--o{ listas : "cria/encerra"
    listas ||--o{ itens_lista : "precisa de"
    itens_catalogo ||--o{ itens_lista : "é pedido em"
    itens_lista ||--o{ reservas : "reserva"
    reservas ||--o{ movimentacoes_estoque : "gera"
    motivos_estoque ||--o{ movimentacoes_estoque : "explica"
    movimentacoes_estoque ||--o{ validades_movimentacao : "informa"

    itens_patrimonio ||--o{ movimentacoes_patrimonio : "movimenta"
    motivos_patrimonio ||--o{ movimentacoes_patrimonio : "explica"
    usuarios ||--o{ movimentacoes_patrimonio : "registra"
    itens_patrimonio ||--o{ emprestimos_item : "emprestado"
    pessoas ||--o{ emprestimos_item : "pega"
    usuarios ||--o{ emprestimos_item : "registra"

    usuarios {
        int id PK
        varchar nome
        varchar telefone UK
        bigint telegram_id UK
        papel_usuario papel
        bool ativo
    }
    auditoria {
        bigint id PK
        int usuario_id FK
        canal_origem canal
        acao_auditoria acao
        varchar entidade
        varchar entidade_id
        jsonb dados
    }
    chaves_api {
        int id PK
        int usuario_id FK
        varchar prefixo UK
        char hash UK
        timestamptz revogada_em
    }
    pessoas {
        int id PK
        varchar nome
        varchar telefone
        bool ativo
    }
    unidades {
        int id PK
        varchar nome UK
        varchar sigla UK
        grandeza_unidade grandeza
        numeric fator_padrao
    }
    unidade_apelidos {
        int id PK
        int unidade_id FK
        varchar apelido UK
    }
    molhos {
        int id PK
        varchar nome UK
        int dono_id FK
        bool ativo
    }
    chaves {
        int id PK
        int molho_id FK
        varchar identificacao
        bool ativo
    }
    emprestimos_chave {
        int id PK
        int molho_id FK
        int chave_id FK
        int pessoa_id FK
        timestamptz devolucao_prevista
        timestamptz devolvido_em
    }
    itens_catalogo {
        int id PK
        varchar nome UK
        int unidade_base_id FK
        numeric estoque_minimo
        int alerta_vencimento_dias
    }
    item_apelidos {
        int id PK
        int item_id FK
        varchar apelido UK
    }
    item_conversoes {
        int id PK
        int item_id FK
        int unidade_id FK
        numeric fator
    }
    motivos_estoque {
        int id PK
        varchar codigo UK
        varchar nome
        tipo_movimentacao tipo
        bool ativo
    }
    movimentacoes_estoque {
        bigint id PK
        int item_id FK
        tipo_movimentacao tipo
        numeric quantidade
        numeric quantidade_contada
        int motivo_id FK
        int reserva_id FK
        int usuario_id FK
    }
    validades_movimentacao {
        bigint movimentacao_id PK
        date validade PK
        numeric quantidade
    }
    parametros {
        int id PK
        int alerta_vencimento_dias
    }
    listas {
        int id PK
        varchar nome
        date data_evento
        status_lista status
    }
    itens_lista {
        int id PK
        int lista_id FK
        int item_id FK
        numeric quantidade_necessaria
    }
    reservas {
        int id PK
        int item_lista_id FK
        numeric quantidade
        status_reserva status
    }
    itens_patrimonio {
        int id PK
        varchar nome UK
        categoria_patrimonio categoria
    }
    motivos_patrimonio {
        int id PK
        varchar codigo UK
        varchar nome
        tipo_movimentacao_patrimonio tipo
        bool ativo
    }
    movimentacoes_patrimonio {
        bigint id PK
        int item_patrimonio_id FK
        tipo_movimentacao_patrimonio tipo
        int motivo_id FK
        int variacao
        int quantidade_contada
        int usuario_id FK
    }
    emprestimos_item {
        int id PK
        int item_patrimonio_id FK
        int pessoa_id FK
        int quantidade
        timestamptz devolucao_prevista
        timestamptz devolvido_em
    }
```

## Tabelas por área

### Acesso
- **`usuarios`**: as pessoas autorizadas a usar o sistema. O papel `ADMIN` gerencia cadastros (usuários, catálogo, unidades); `OPERADOR` registra o dia a dia. O `telefone` vincula o contato compartilhado no Telegram ao cadastro e preenche o `telegram_id`.
- **`auditoria`**: quem fez o quê, por qual canal (`API`, `TELEGRAM`, `SISTEMA`), com os dados antes e depois em `jsonb`. Os serviços gravam pela `AuditoriaService`, de preferência na mesma transação da operação.
- **`chaves_api`**: as credenciais da API REST, uma ou mais por usuário. Guarda só o `hash` (SHA-256) e um `prefixo` para identificar a chave. Uma chave com `revogada_em` preenchido deixa de funcionar. Criada na migration `chaves_api` (issue #4).

### Pessoas
- **`pessoas`**: quem pega emprestado ou é dono de um molho. Não usa o sistema. Dados mínimos: nome e telefone. `ADMIN` e `OPERADOR` podem cadastrar. Não pode ser excluída (`ativo = false`) enquanto tiver empréstimo em aberto ou for dona de um molho ativo. O telefone não é único: pessoas da mesma família podem compartilhar o número.

### Unidades
- **`unidades`**: unidades canônicas. A `grandeza` permite converter automaticamente dentro do mesmo tipo pelo `fator_padrao` (`500 g` → `0,5 kg`; `1 dz` → `12 un`). Embalagens (`pacote`, `caixa`...) não têm fator fixo: o tamanho depende do item.
- **`unidade_apelidos`**: formas de escrever cada unidade (`kg`, `quilo`, `quilos` → Quilograma).

### Chaves
- **`molhos`**: o molho e o seu dono (a pessoa com quem o molho fica).
- **`chaves`**: as chaves do molho e o que cada uma abre.
- **`emprestimos_chave`**: empréstimo de um **molho inteiro ou de uma chave avulsa**, nunca os dois (`CHECK`). Um índice único parcial impede dois empréstimos em aberto do mesmo molho ou da mesma chave. As demais regras ficam no serviço, que trava o molho durante a operação:
  - o que já está emprestado **não** impede o registro de outro empréstimo;
  - o mesmo molho ou a mesma chave passou para outra pessoa: o empréstimo anterior é encerrado na data do novo;
  - uma chave avulsa e o molho dela são independentes: quem está com o molho pode repassar uma chave isolada, e os dois ficam em aberto. Cada devolução encerra só o seu;
  - o registro pode ser atrasado (data do empréstimo opcional). Se for anterior ao empréstimo em aberto, já nasce encerrado, e o atual não muda;
  - molho, chave ou pessoa excluídos não entram em empréstimos novos;
  - não se exclui um molho ou uma chave com empréstimo em aberto.
- **Onde está o molho** não é gravado: é quem pegou emprestado ou, se ele não está emprestado, o dono.
- **Acesso:** `ADMIN` cadastra molhos e chaves; `ADMIN` e `OPERADOR` consultam, emprestam e registram devoluções.

### Dispensa
- **`itens_catalogo`**: catálogo fechado de itens, cada um com a sua unidade base.
- **`item_apelidos`**: sinônimos que levam ao item canônico (`tomate italiano` → Tomate). O próprio nome, normalizado, também fica aqui: assim o banco impede que o nome de um item seja apelido de outro. Os apelidos de um item excluído continuam reservados.
- **`item_conversoes`**: medidas próprias do item (Arroz: `1 pacote = 5 kg`; Tomate: `1 un = 0,15 kg`). Unidades que já convertem sozinhas não entram.
- **Resolução** (`ResolucaoService`): transforma o que o usuário escreveu em item canônico e quantidade na unidade base (`2 pacotes de arroz` → Arroz, 10 kg):
  - a unidade é convertida pela conversão do item, pelo fator da grandeza ou pelos dois juntos (`1 dz` de tomate = 12 un = 1,8 kg);
  - sem unidade informada, vale Unidade (`10 ovos`);
  - o resultado tem 3 casas, com a metade arredondada para cima;
  - item ou unidade não reconhecidos, ou unidade sem conversão para o item, geram erro. O sistema não adivinha.
- **Unidade base:** não muda depois que o item tem movimentações ou está em listas.
- **Acesso:** `ADMIN` altera o catálogo; `ADMIN` e `OPERADOR` consultam. As unidades são mantidas só pelo seed.
- **`movimentacoes_estoque`**: histórico de tudo o que acontece com o estoque. Guarda a quantidade convertida para a unidade base e também como o usuário informou (`2 pacotes`). Só recebe linhas novas; um erro se corrige com outra movimentação ou com uma contagem. A ordem é a do registro (`id`).
  - `ENTRADA` e `BAIXA`: o dia a dia. A falta de saldo **não** impede a baixa, nem o uso do que está reservado: o item já saiu. O disponível fica negativo, e o item aparece como "precisa de acerto";
  - `INVENTARIO`: uma contagem. Informa-se o que foi encontrado (`quantidade_contada`), **incluindo o reservado**, e o sistema grava em `quantidade` a diferença, que pode ser negativa ou zero. Também é assim que se registra o estoque inicial;
  - `RESERVA` e `LIBERACAO`: geradas pelas listas. Só registram: não mudam o estoque físico;
  - as linhas geradas pelas listas (liberações e baixas do encerramento) não têm `quantidade_informada`: só a reserva guarda como o usuário informou.
- **Inventário**: pode ser de um item, de um grupo ou da dispensa inteira, sempre numa operação só:
  - não é preciso dar baixa do que se perdeu: conta-se o que sobrou;
  - os itens fora da lista não mudam, e a resposta mostra quais ainda têm saldo. Num inventário completo (`zerarNaoInformados`), eles ficam com saldo zero;
  - é tudo ou nada: com um item não reconhecido ou repetido, nenhum é gravado, e a resposta aponta todos os problemas.
- **`motivos_estoque`**: por que o item entrou ou saiu (`Compra`, `Vencido`). A lista vem do seed. O motivo é opcional: sem ele, a baixa vale como `Consumo` e a entrada fica como não informada (nulo).
- **`validades_movimentacao`**: as validades informadas, na unidade base (issue #36). Opcionais, só na `ENTRADA` (uma) e no `INVENTARIO` (uma por data). O que não tem linha aqui entrou ou foi contado sem validade. A baixa e a reserva não informam lote. Uma validade já passada é aceita e aparece como vencida.
  - **Contagem com validades:** o mesmo item vem em várias linhas, uma por data, que se somam. A diferença é lançada sobre o total, e as validades contadas passam a ser o quadro do item;
  - linhas do mesmo item em unidades diferentes (`2 caixas` e `3 un`) guardam como informado o total na unidade base.
- **Vencimentos** (`GET /vencimentos-estoque`): o que resta de cada validade de um item ativo, com os dias para vencer e a situação: `VENCIDO` (a data passou) ou `VENCENDO` (faltam o prazo ou menos; 0 = vence hoje). "Hoje" é o dia em São Paulo. Item sem validade informada não aparece.
- **Prazo do alerta:** `itens_catalogo.alerta_vencimento_dias`, quando preenchido, vale no lugar do prazo global (`parametros`). Os dois vão de 0 a 365 dias.
- **Importação por arquivo** (`POST /importacoes-estoque`, issue #37): um `.csv` ou `.txt` de formato fixo, que não tem tabela própria. Cada linha vira uma movimentação, pelos mesmos serviços da contagem e da entrada:
  - cabeçalho obrigatório `item;quantidade;unidade;validade`, separador `;`, decimal com vírgula (`2,5`; ponto é recusado, para `1.500` não ser ambíguo) e validade `dd/mm/aaaa`, opcional. UTF-8, com ou sem BOM; se não for UTF-8, o arquivo é lido como Windows-1252, o CSV comum do Excel;
  - item e unidade são reconhecidos pelos apelidos; a unidade vazia vale a unidade base do item. Linha sem quantidade é ignorada;
  - o efeito é escolhido no envio: `CONTAGEM` (como `POST /inventarios-estoque`, com `zerarNaoInformados` e o mesmo item em várias linhas, uma por validade) ou `ENTRADA` (cada linha soma ao saldo; motivo opcional, para o arquivo inteiro);
  - tudo ou nada: com qualquer problema, nada é gravado, e a resposta aponta todos, como `linha N`. A importação não cria itens;
  - até 500 linhas com quantidade e 1 MB;
  - `GET /importacoes-estoque/modelo` baixa o modelo: uma linha por item ativo, em ordem alfabética, com o nome e a unidade base preenchidos. Vai com BOM, para o Excel abrir os acentos certos;
  - o leitor ([`leitor-estoque.ts`](../src/dispensa/leitor-estoque.ts)) não usa o banco, para o bot ler arquivo ou texto colado do mesmo jeito.
- **Acesso ao estoque:** `ADMIN` e `OPERADOR` consultam, registram entradas e baixas, fazem inventários, importam arquivos, informam validades e consultam os vencimentos. Só `ADMIN` altera os prazos do alerta.

### Parâmetros
- **`parametros`**: ajustes que o `ADMIN` altera sem mexer no código (`PATCH /parametros`). Uma linha só (`id = 1`), criada pela migration. Por enquanto, só o prazo global do alerta de vencimento (padrão: 7 dias). Cada alteração vai para a auditoria.

### Listas de necessidades
- **`listas`**: uma barraquinha ou evento. `ABERTA` → `ENCERRADA` ou `CANCELADA`. Só a lista aberta muda.
- **`itens_lista`**: o que a lista precisa (um registro por item), informado como na dispensa (`5 pacotes de arroz`) e guardado na unidade base. A criação com vários itens é tudo ou nada.
- **`reservas`**: quantidade da dispensa separada para um item da lista. `ATIVA` → `CONSUMIDA` (virou baixa) ou `LIBERADA` (voltou ao disponível). Cada reserva gera uma movimentação `RESERVA`, e cada liberação, uma `LIBERACAO`.
- **Reserva** (decidido em 17/12/2026):
  - não passa do que falta na lista (necessária − reservado). Para reservar mais, aumenta-se a quantidade necessária;
  - acima do disponível, é recusada e a resposta informa o disponível. Com `forcar`, é aceita: o disponível fica negativo e o item aparece como "precisa de acerto".
- **Liberação parcial**: quando a quantidade necessária cai abaixo do reservado, o excedente é liberado, a começar pelas reservas mais recentes. A última alcançada pode ser liberada só em parte: ela continua ativa, com o que sobrou.
- **Encerramento**: por padrão, tudo o que está reservado vira baixa (motivo `Consumo`). Por item, pode-se informar quanto foi consumido:
  - menos que o reservado: o que sobrou é liberado, pela mesma regra da liberação parcial;
  - mais que o reservado: o excedente também vira baixa, porque o item já foi usado. Num item sem reserva, o consumo gera uma reserva já `CONSUMIDA`, para ficar ligado à lista;
  - é tudo ou nada: com um item não reconhecido, repetido ou fora da lista, nada é gravado.
- **Cancelamento**: libera todas as reservas.
- Um item só sai da lista se nunca teve reserva: as reservas ficam no histórico.
- **Acesso:** `ADMIN` e `OPERADOR` criam, alteram, reservam, encerram e cancelam.
- **Concorrência:** cada operação trava a lista e, quando mexe no disponível, os itens (nessa ordem).

### Inventário de itens (patrimônio)
- **`itens_patrimonio`**: equipamentos, móveis e utensílios. A quantidade não fica gravada no item: é a soma das movimentações (`Cadeira plástica`: 50; `Projetor`: 1).
- **`movimentacoes_patrimonio`**: histórico da quantidade de cada item. Só recebe linhas novas; um erro se corrige com outra movimentação. A ordem é a do registro (`id`). Empréstimos não entram aqui, porque não mudam o total.
  - `INVENTARIO`: uma contagem. A primeira, gravada com o cadastro do item, é o **inventário inicial**. Nas seguintes, informa-se só o que foi encontrado (`quantidade_contada`), sem as emprestadas, e o sistema lança a diferença, mesmo que seja zero;
  - `ENTRADA` e `SAIDA`: têm um motivo e uma observação livre;
  - se uma unidade emprestada se perdeu, registre a devolução e depois a saída.
- **`motivos_patrimonio`**: por que a quantidade mudou (`Extraviado`, `Compra`). A lista vem do seed e o motivo define se é entrada ou saída.
- **`emprestimos_item`**: empréstimo de uma quantidade de um item. A devolução é sempre total. As demais regras ficam no serviço, que trava o item durante a operação:
  - a falta de saldo **não** impede o registro: o empréstimo já aconteceu. O disponível fica negativo e mostra que o cadastro precisa de acerto;
  - o total pode ser zero (item sem saldo) ou menor que a quantidade emprestada;
  - o registro pode ser atrasado: a data do empréstimo é opcional (padrão: agora) e o prazo pode já ter vencido;
  - item ou pessoa excluídos não entram em empréstimos novos;
  - não se exclui um item com empréstimo em aberto.
- **Acesso:** `ADMIN` cadastra itens; `ADMIN` e `OPERADOR` consultam, emprestam, devolvem, registram entradas e saídas e fazem contagens.

## Como os saldos são calculados

Os saldos **não ficam gravados**: são calculados a partir do histórico, o que garante a auditoria e evita divergências.

```
estoque físico (item)  = Σ ENTRADA − Σ BAIXA + Σ INVENTARIO   (movimentacoes_estoque)
reservado (item)       = Σ reservas ATIVAS            (reservas → itens_lista)
disponível (item)      = estoque físico − reservado

extrato da lista       = por item: necessária x reservado → falta; consumido = Σ baixas das reservas

patrimônio total       = Σ variacao                   (movimentacoes_patrimonio)
patrimônio disponível  = total − Σ emprestimos_item em aberto
```

Movimentações do tipo `RESERVA` e `LIBERACAO` são só registro (auditoria). Não alteram o estoque físico.

### O que resta de cada validade

Também é calculado, nunca gravado ([`validades.ts`](../src/dispensa/validades.ts)). O estoque físico é repartido entre as validades supondo que sai primeiro o que não tem data e, depois, o que vence primeiro. Assim o alerta erra para mais, o que é o mais prudente para comida. Da movimentação mais antiga para a mais recente:

- `ENTRADA`: soma à sua validade, ou ao que não tem data;
- `BAIXA`: consome o que não tem data e, depois, a validade mais próxima. O que passar do que consta vira uma falta, descontada do que entrar depois;
- `INVENTARIO` com validades: o quadro passa a ser o contado de cada data, e o resto do total fica sem data. A falta é zerada;
- `INVENTARIO` sem validades: só a diferença. O que sobrou fica sem data, e o que faltou sai como numa baixa.

Ex.: entraram 10 kg de arroz sem data e 5 kg com validade em 10/01; com saldo de 8 kg, restam 5 kg com validade em 10/01 e 3 kg sem data.

Para 3 usuários e poucos milhares de movimentações, as somas são instantâneas. Se um dia ficarem lentas, dá para manter um saldo gravado, atualizado na mesma transação.

## Regras garantidas pelo banco

| Regra | Como |
|---|---|
| Um empréstimo em aberto por molho, por chave | Índice único parcial `WHERE devolvido_em IS NULL` |
| Empréstimo de chave: molho **ou** chave | `CHECK (num_nonnulls(molho_id, chave_id) = 1)` |
| Devolução prevista depois do empréstimo; devolução registrada com o usuário | `CHECK` nas datas e em `devolvido_em` / `devolucao_registrada_por_id` |
| Quantidades e fatores positivos | `CHECK (> 0)`, exceto a diferença das contagens da dispensa |
| Movimentação da dispensa: motivo só em entrada e baixa; quantidade contada só na contagem | `CHECK` em `movimentacoes_estoque` |
| Uma linha por validade em cada movimentação; prazos do alerta entre 0 e 365 dias | Chave primária de `validades_movimentacao`; `CHECK` em `itens_catalogo` e `parametros` |
| Parâmetros numa linha só | `CHECK (id = 1)` |
| Movimentação do patrimônio: sinal conforme o tipo; motivo só em entrada e saída; quantidade contada só na contagem | `CHECK` em `movimentacoes_patrimonio` |
| Telefone só com dígitos | `CHECK (telefone ~ '^[0-9]{10,15}$')` |
| Apelidos normalizados | `CHECK (apelido = lower(btrim(apelido)))` |
| Embalagem sem fator fixo; demais com fator | `CHECK` em `unidades` |
| Lista aberta ⇔ sem data de encerramento; reserva ativa ⇔ sem data de finalização | `CHECK` |
| Histórico protegido | FKs com `RESTRICT` (exceto apelidos, conversões, itens de lista e validades, que acompanham o pai) |

> As `CHECK` constraints ficam escritas à mão nas migrations, porque o `schema.prisma` não as representa. O Prisma não tenta removê-las nas migrations seguintes.

## Seed

`npm run db:seed` (idempotente: pode rodar várias vezes):
- **Unidades canônicas e apelidos**: definidos em [`prisma/seed/unidades.ts`](../prisma/seed/unidades.ts).
- **Catálogo da dispensa**: definido em [`prisma/seed/catalogo.ts`](../prisma/seed/catalogo.ts). Por enquanto tem os itens básicos (grãos, laticínios, hortifrúti, bebidas, limpeza e descartáveis); a lista completa será montada na issue #33. O seed só acrescenta: cria o que falta e mantém o que já está no banco. O estoque mínimo, se informado, só vale na criação do item.
- **Motivos da dispensa**: definidos em [`prisma/seed/motivos-estoque.ts`](../prisma/seed/motivos-estoque.ts). Funcionam como os do patrimônio.
- **Motivos do patrimônio**: definidos em [`prisma/seed/motivos-patrimonio.ts`](../prisma/seed/motivos-patrimonio.ts). Um motivo retirado da lista fica inativo, sem sumir do histórico.
- **Usuários**: lidos de `prisma/seed/usuarios.json`, que **não vai para o Git** (o repositório é público). Modelo: [`usuarios.example.json`](../prisma/seed/usuarios.example.json).
