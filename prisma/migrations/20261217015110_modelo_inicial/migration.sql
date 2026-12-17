-- CreateEnum
CREATE TYPE "papel_usuario" AS ENUM ('ADMIN', 'OPERADOR');

-- CreateEnum
CREATE TYPE "canal_origem" AS ENUM ('API', 'TELEGRAM', 'SISTEMA');

-- CreateEnum
CREATE TYPE "acao_auditoria" AS ENUM ('CRIAR', 'ATUALIZAR', 'EXCLUIR');

-- CreateEnum
CREATE TYPE "grandeza_unidade" AS ENUM ('CONTAGEM', 'MASSA', 'VOLUME', 'EMBALAGEM');

-- CreateEnum
CREATE TYPE "tipo_movimentacao" AS ENUM ('ENTRADA', 'BAIXA', 'RESERVA', 'LIBERACAO');

-- CreateEnum
CREATE TYPE "status_lista" AS ENUM ('ABERTA', 'ENCERRADA', 'CANCELADA');

-- CreateEnum
CREATE TYPE "status_reserva" AS ENUM ('ATIVA', 'CONSUMIDA', 'LIBERADA');

-- CreateEnum
CREATE TYPE "categoria_patrimonio" AS ENUM ('EQUIPAMENTO', 'MOVEL', 'UTENSILIO', 'OUTRO');

-- CreateTable
CREATE TABLE "usuarios" (
    "id" SERIAL NOT NULL,
    "nome" VARCHAR(100) NOT NULL,
    "telefone" VARCHAR(15),
    "telegram_id" BIGINT,
    "papel" "papel_usuario" NOT NULL DEFAULT 'OPERADOR',
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "usuarios_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auditoria" (
    "id" BIGSERIAL NOT NULL,
    "usuario_id" INTEGER,
    "canal" "canal_origem" NOT NULL,
    "acao" "acao_auditoria" NOT NULL,
    "entidade" VARCHAR(50) NOT NULL,
    "entidade_id" VARCHAR(50) NOT NULL,
    "dados" JSONB,
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auditoria_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pessoas" (
    "id" SERIAL NOT NULL,
    "nome" VARCHAR(100) NOT NULL,
    "telefone" VARCHAR(15) NOT NULL,
    "observacao" TEXT,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pessoas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "unidades" (
    "id" SERIAL NOT NULL,
    "nome" VARCHAR(50) NOT NULL,
    "sigla" VARCHAR(10) NOT NULL,
    "grandeza" "grandeza_unidade" NOT NULL,
    "fator_padrao" DECIMAL(12,6),

    CONSTRAINT "unidades_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "unidade_apelidos" (
    "id" SERIAL NOT NULL,
    "unidade_id" INTEGER NOT NULL,
    "apelido" VARCHAR(30) NOT NULL,

    CONSTRAINT "unidade_apelidos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "molhos" (
    "id" SERIAL NOT NULL,
    "nome" VARCHAR(100) NOT NULL,
    "descricao" TEXT,
    "dono_id" INTEGER,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "molhos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chaves" (
    "id" SERIAL NOT NULL,
    "molho_id" INTEGER NOT NULL,
    "identificacao" VARCHAR(100) NOT NULL,
    "descricao" TEXT,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "chaves_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "emprestimos_chave" (
    "id" SERIAL NOT NULL,
    "molho_id" INTEGER,
    "chave_id" INTEGER,
    "pessoa_id" INTEGER NOT NULL,
    "registrado_por_id" INTEGER NOT NULL,
    "emprestado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "devolucao_prevista" TIMESTAMPTZ(3) NOT NULL,
    "devolvido_em" TIMESTAMPTZ(3),
    "devolucao_registrada_por_id" INTEGER,
    "observacao" TEXT,
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "emprestimos_chave_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "itens_catalogo" (
    "id" SERIAL NOT NULL,
    "nome" VARCHAR(100) NOT NULL,
    "unidade_base_id" INTEGER NOT NULL,
    "estoque_minimo" DECIMAL(12,3),
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "itens_catalogo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "item_apelidos" (
    "id" SERIAL NOT NULL,
    "item_id" INTEGER NOT NULL,
    "apelido" VARCHAR(100) NOT NULL,

    CONSTRAINT "item_apelidos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "item_conversoes" (
    "id" SERIAL NOT NULL,
    "item_id" INTEGER NOT NULL,
    "unidade_id" INTEGER NOT NULL,
    "fator" DECIMAL(12,6) NOT NULL,

    CONSTRAINT "item_conversoes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "movimentacoes_estoque" (
    "id" BIGSERIAL NOT NULL,
    "item_id" INTEGER NOT NULL,
    "tipo" "tipo_movimentacao" NOT NULL,
    "quantidade" DECIMAL(12,3) NOT NULL,
    "quantidade_informada" DECIMAL(12,3),
    "unidade_informada_id" INTEGER,
    "reserva_id" INTEGER,
    "usuario_id" INTEGER NOT NULL,
    "observacao" TEXT,
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "movimentacoes_estoque_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "listas" (
    "id" SERIAL NOT NULL,
    "nome" VARCHAR(100) NOT NULL,
    "descricao" TEXT,
    "data_evento" DATE,
    "status" "status_lista" NOT NULL DEFAULT 'ABERTA',
    "criado_por_id" INTEGER NOT NULL,
    "encerrada_em" TIMESTAMPTZ(3),
    "encerrada_por_id" INTEGER,
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "listas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "itens_lista" (
    "id" SERIAL NOT NULL,
    "lista_id" INTEGER NOT NULL,
    "item_id" INTEGER NOT NULL,
    "quantidade_necessaria" DECIMAL(12,3) NOT NULL,
    "observacao" TEXT,
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "itens_lista_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reservas" (
    "id" SERIAL NOT NULL,
    "item_lista_id" INTEGER NOT NULL,
    "quantidade" DECIMAL(12,3) NOT NULL,
    "status" "status_reserva" NOT NULL DEFAULT 'ATIVA',
    "usuario_id" INTEGER NOT NULL,
    "finalizada_em" TIMESTAMPTZ(3),
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "reservas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "itens_patrimonio" (
    "id" SERIAL NOT NULL,
    "nome" VARCHAR(100) NOT NULL,
    "descricao" TEXT,
    "categoria" "categoria_patrimonio" NOT NULL,
    "quantidade_total" INTEGER NOT NULL DEFAULT 1,
    "localizacao" VARCHAR(150),
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "itens_patrimonio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "emprestimos_item" (
    "id" SERIAL NOT NULL,
    "item_patrimonio_id" INTEGER NOT NULL,
    "pessoa_id" INTEGER NOT NULL,
    "quantidade" INTEGER NOT NULL DEFAULT 1,
    "registrado_por_id" INTEGER NOT NULL,
    "emprestado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "devolucao_prevista" TIMESTAMPTZ(3) NOT NULL,
    "devolvido_em" TIMESTAMPTZ(3),
    "devolucao_registrada_por_id" INTEGER,
    "observacao" TEXT,
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizado_em" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "emprestimos_item_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "usuarios_telefone_key" ON "usuarios"("telefone");

-- CreateIndex
CREATE UNIQUE INDEX "usuarios_telegram_id_key" ON "usuarios"("telegram_id");

-- CreateIndex
CREATE INDEX "auditoria_entidade_entidade_id_idx" ON "auditoria"("entidade", "entidade_id");

-- CreateIndex
CREATE INDEX "auditoria_usuario_id_idx" ON "auditoria"("usuario_id");

-- CreateIndex
CREATE INDEX "auditoria_criado_em_idx" ON "auditoria"("criado_em");

-- CreateIndex
CREATE INDEX "pessoas_nome_idx" ON "pessoas"("nome");

-- CreateIndex
CREATE UNIQUE INDEX "unidades_nome_key" ON "unidades"("nome");

-- CreateIndex
CREATE UNIQUE INDEX "unidades_sigla_key" ON "unidades"("sigla");

-- CreateIndex
CREATE UNIQUE INDEX "unidade_apelidos_apelido_key" ON "unidade_apelidos"("apelido");

-- CreateIndex
CREATE INDEX "unidade_apelidos_unidade_id_idx" ON "unidade_apelidos"("unidade_id");

-- CreateIndex
CREATE UNIQUE INDEX "molhos_nome_key" ON "molhos"("nome");

-- CreateIndex
CREATE INDEX "molhos_dono_id_idx" ON "molhos"("dono_id");

-- CreateIndex
CREATE UNIQUE INDEX "chaves_molho_id_identificacao_key" ON "chaves"("molho_id", "identificacao");

-- CreateIndex
CREATE INDEX "emprestimos_chave_em_aberto_idx" ON "emprestimos_chave"("devolucao_prevista") WHERE (devolvido_em IS NULL);

-- CreateIndex
CREATE INDEX "emprestimos_chave_pessoa_id_idx" ON "emprestimos_chave"("pessoa_id");

-- CreateIndex
CREATE UNIQUE INDEX "emprestimos_chave_molho_em_aberto_key" ON "emprestimos_chave"("molho_id") WHERE (devolvido_em IS NULL);

-- CreateIndex
CREATE UNIQUE INDEX "emprestimos_chave_chave_em_aberto_key" ON "emprestimos_chave"("chave_id") WHERE (devolvido_em IS NULL);

-- CreateIndex
CREATE UNIQUE INDEX "itens_catalogo_nome_key" ON "itens_catalogo"("nome");

-- CreateIndex
CREATE INDEX "itens_catalogo_unidade_base_id_idx" ON "itens_catalogo"("unidade_base_id");

-- CreateIndex
CREATE UNIQUE INDEX "item_apelidos_apelido_key" ON "item_apelidos"("apelido");

-- CreateIndex
CREATE INDEX "item_apelidos_item_id_idx" ON "item_apelidos"("item_id");

-- CreateIndex
CREATE UNIQUE INDEX "item_conversoes_item_id_unidade_id_key" ON "item_conversoes"("item_id", "unidade_id");

-- CreateIndex
CREATE INDEX "movimentacoes_estoque_item_id_tipo_idx" ON "movimentacoes_estoque"("item_id", "tipo");

-- CreateIndex
CREATE INDEX "movimentacoes_estoque_reserva_id_idx" ON "movimentacoes_estoque"("reserva_id");

-- CreateIndex
CREATE INDEX "movimentacoes_estoque_criado_em_idx" ON "movimentacoes_estoque"("criado_em");

-- CreateIndex
CREATE INDEX "listas_status_idx" ON "listas"("status");

-- CreateIndex
CREATE INDEX "itens_lista_item_id_idx" ON "itens_lista"("item_id");

-- CreateIndex
CREATE UNIQUE INDEX "itens_lista_lista_id_item_id_key" ON "itens_lista"("lista_id", "item_id");

-- CreateIndex
CREATE INDEX "reservas_item_lista_id_status_idx" ON "reservas"("item_lista_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "itens_patrimonio_nome_key" ON "itens_patrimonio"("nome");

-- CreateIndex
CREATE INDEX "emprestimos_item_item_em_aberto_idx" ON "emprestimos_item"("item_patrimonio_id") WHERE (devolvido_em IS NULL);

-- CreateIndex
CREATE INDEX "emprestimos_item_em_aberto_idx" ON "emprestimos_item"("devolucao_prevista") WHERE (devolvido_em IS NULL);

-- CreateIndex
CREATE INDEX "emprestimos_item_pessoa_id_idx" ON "emprestimos_item"("pessoa_id");

-- AddForeignKey
ALTER TABLE "auditoria" ADD CONSTRAINT "auditoria_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "unidade_apelidos" ADD CONSTRAINT "unidade_apelidos_unidade_id_fkey" FOREIGN KEY ("unidade_id") REFERENCES "unidades"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "molhos" ADD CONSTRAINT "molhos_dono_id_fkey" FOREIGN KEY ("dono_id") REFERENCES "pessoas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chaves" ADD CONSTRAINT "chaves_molho_id_fkey" FOREIGN KEY ("molho_id") REFERENCES "molhos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emprestimos_chave" ADD CONSTRAINT "emprestimos_chave_molho_id_fkey" FOREIGN KEY ("molho_id") REFERENCES "molhos"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emprestimos_chave" ADD CONSTRAINT "emprestimos_chave_chave_id_fkey" FOREIGN KEY ("chave_id") REFERENCES "chaves"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emprestimos_chave" ADD CONSTRAINT "emprestimos_chave_pessoa_id_fkey" FOREIGN KEY ("pessoa_id") REFERENCES "pessoas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emprestimos_chave" ADD CONSTRAINT "emprestimos_chave_registrado_por_id_fkey" FOREIGN KEY ("registrado_por_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emprestimos_chave" ADD CONSTRAINT "emprestimos_chave_devolucao_registrada_por_id_fkey" FOREIGN KEY ("devolucao_registrada_por_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "itens_catalogo" ADD CONSTRAINT "itens_catalogo_unidade_base_id_fkey" FOREIGN KEY ("unidade_base_id") REFERENCES "unidades"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_apelidos" ADD CONSTRAINT "item_apelidos_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "itens_catalogo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_conversoes" ADD CONSTRAINT "item_conversoes_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "itens_catalogo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_conversoes" ADD CONSTRAINT "item_conversoes_unidade_id_fkey" FOREIGN KEY ("unidade_id") REFERENCES "unidades"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimentacoes_estoque" ADD CONSTRAINT "movimentacoes_estoque_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "itens_catalogo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimentacoes_estoque" ADD CONSTRAINT "movimentacoes_estoque_unidade_informada_id_fkey" FOREIGN KEY ("unidade_informada_id") REFERENCES "unidades"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimentacoes_estoque" ADD CONSTRAINT "movimentacoes_estoque_reserva_id_fkey" FOREIGN KEY ("reserva_id") REFERENCES "reservas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimentacoes_estoque" ADD CONSTRAINT "movimentacoes_estoque_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "listas" ADD CONSTRAINT "listas_criado_por_id_fkey" FOREIGN KEY ("criado_por_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "listas" ADD CONSTRAINT "listas_encerrada_por_id_fkey" FOREIGN KEY ("encerrada_por_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "itens_lista" ADD CONSTRAINT "itens_lista_lista_id_fkey" FOREIGN KEY ("lista_id") REFERENCES "listas"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "itens_lista" ADD CONSTRAINT "itens_lista_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "itens_catalogo"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservas" ADD CONSTRAINT "reservas_item_lista_id_fkey" FOREIGN KEY ("item_lista_id") REFERENCES "itens_lista"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservas" ADD CONSTRAINT "reservas_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emprestimos_item" ADD CONSTRAINT "emprestimos_item_item_patrimonio_id_fkey" FOREIGN KEY ("item_patrimonio_id") REFERENCES "itens_patrimonio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emprestimos_item" ADD CONSTRAINT "emprestimos_item_pessoa_id_fkey" FOREIGN KEY ("pessoa_id") REFERENCES "pessoas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emprestimos_item" ADD CONSTRAINT "emprestimos_item_registrado_por_id_fkey" FOREIGN KEY ("registrado_por_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "emprestimos_item" ADD CONSTRAINT "emprestimos_item_devolucao_registrada_por_id_fkey" FOREIGN KEY ("devolucao_registrada_por_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- =====================================================================
-- CHECK constraints (escritas à mão: o schema.prisma não as representa).
-- Regras que valem para qualquer canal (API, bot, SQL direto).
-- =====================================================================

-- Telefones: só dígitos, com DDI e DDD (10 a 15 dígitos).
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_telefone_check"
  CHECK ("telefone" ~ '^[0-9]{10,15}$');
ALTER TABLE "pessoas" ADD CONSTRAINT "pessoas_telefone_check"
  CHECK ("telefone" ~ '^[0-9]{10,15}$');

-- Unidades: EMBALAGEM não tem fator fixo; as demais têm fator > 0.
ALTER TABLE "unidades" ADD CONSTRAINT "unidades_fator_padrao_check"
  CHECK (("grandeza" = 'EMBALAGEM') = ("fator_padrao" IS NULL) AND ("fator_padrao" IS NULL OR "fator_padrao" > 0));

-- Apelidos sempre normalizados em minúsculas e sem espaços nas pontas.
ALTER TABLE "unidade_apelidos" ADD CONSTRAINT "unidade_apelidos_normalizado_check"
  CHECK ("apelido" = lower(btrim("apelido")) AND "apelido" <> '');
ALTER TABLE "item_apelidos" ADD CONSTRAINT "item_apelidos_normalizado_check"
  CHECK ("apelido" = lower(btrim("apelido")) AND "apelido" <> '');

-- Empréstimo de chave: exatamente um entre molho e chave avulsa; datas coerentes.
ALTER TABLE "emprestimos_chave" ADD CONSTRAINT "emprestimos_chave_alvo_check"
  CHECK (num_nonnulls("molho_id", "chave_id") = 1);
ALTER TABLE "emprestimos_chave" ADD CONSTRAINT "emprestimos_chave_datas_check"
  CHECK ("devolucao_prevista" > "emprestado_em" AND ("devolvido_em" IS NULL OR "devolvido_em" >= "emprestado_em"));
ALTER TABLE "emprestimos_chave" ADD CONSTRAINT "emprestimos_chave_devolucao_check"
  CHECK (("devolvido_em" IS NULL) = ("devolucao_registrada_por_id" IS NULL));

-- Dispensa: quantidades e fatores positivos.
ALTER TABLE "itens_catalogo" ADD CONSTRAINT "itens_catalogo_estoque_minimo_check"
  CHECK ("estoque_minimo" IS NULL OR "estoque_minimo" >= 0);
ALTER TABLE "item_conversoes" ADD CONSTRAINT "item_conversoes_fator_check"
  CHECK ("fator" > 0);
ALTER TABLE "movimentacoes_estoque" ADD CONSTRAINT "movimentacoes_estoque_quantidade_check"
  CHECK ("quantidade" > 0 AND ("quantidade_informada" IS NULL OR "quantidade_informada" > 0));
ALTER TABLE "movimentacoes_estoque" ADD CONSTRAINT "movimentacoes_estoque_reserva_check"
  CHECK ("tipo" NOT IN ('RESERVA', 'LIBERACAO') OR "reserva_id" IS NOT NULL);

-- Listas: aberta <=> sem data de encerramento; quem encerrou acompanha a data.
ALTER TABLE "listas" ADD CONSTRAINT "listas_encerramento_check"
  CHECK (("status" = 'ABERTA') = ("encerrada_em" IS NULL) AND ("encerrada_em" IS NULL) = ("encerrada_por_id" IS NULL));
ALTER TABLE "itens_lista" ADD CONSTRAINT "itens_lista_quantidade_check"
  CHECK ("quantidade_necessaria" > 0);

-- Reservas: ativa <=> sem data de finalização.
ALTER TABLE "reservas" ADD CONSTRAINT "reservas_quantidade_check"
  CHECK ("quantidade" > 0);
ALTER TABLE "reservas" ADD CONSTRAINT "reservas_finalizacao_check"
  CHECK (("status" = 'ATIVA') = ("finalizada_em" IS NULL));

-- Patrimônio e empréstimos de itens.
ALTER TABLE "itens_patrimonio" ADD CONSTRAINT "itens_patrimonio_quantidade_check"
  CHECK ("quantidade_total" >= 0);
ALTER TABLE "emprestimos_item" ADD CONSTRAINT "emprestimos_item_quantidade_check"
  CHECK ("quantidade" > 0);
ALTER TABLE "emprestimos_item" ADD CONSTRAINT "emprestimos_item_datas_check"
  CHECK ("devolucao_prevista" > "emprestado_em" AND ("devolvido_em" IS NULL OR "devolvido_em" >= "emprestado_em"));
ALTER TABLE "emprestimos_item" ADD CONSTRAINT "emprestimos_item_devolucao_check"
  CHECK (("devolvido_em" IS NULL) = ("devolucao_registrada_por_id" IS NULL));
