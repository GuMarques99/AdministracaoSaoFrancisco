-- AlterTable
ALTER TABLE "itens_catalogo" ADD COLUMN     "alerta_vencimento_dias" INTEGER;

-- CreateTable
CREATE TABLE "validades_movimentacao" (
    "movimentacao_id" BIGINT NOT NULL,
    "validade" DATE NOT NULL,
    "quantidade" DECIMAL(12,3) NOT NULL,

    CONSTRAINT "validades_movimentacao_pkey" PRIMARY KEY ("movimentacao_id","validade")
);

-- CreateTable
CREATE TABLE "parametros" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "alerta_vencimento_dias" INTEGER NOT NULL DEFAULT 7,
    "atualizado_em" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "parametros_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "validades_movimentacao" ADD CONSTRAINT "validades_movimentacao_movimentacao_id_fkey" FOREIGN KEY ("movimentacao_id") REFERENCES "movimentacoes_estoque"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CHECK constraints (escritas à mão: o schema.prisma não as representa).
-- Prazos do alerta de vencimento: de 0 (só no dia) a um ano.
ALTER TABLE "itens_catalogo" ADD CONSTRAINT "itens_catalogo_alerta_vencimento_check"
  CHECK ("alerta_vencimento_dias" IS NULL OR "alerta_vencimento_dias" BETWEEN 0 AND 365);
ALTER TABLE "parametros" ADD CONSTRAINT "parametros_alerta_vencimento_check"
  CHECK ("alerta_vencimento_dias" BETWEEN 0 AND 365);
-- Uma linha só.
ALTER TABLE "parametros" ADD CONSTRAINT "parametros_linha_unica_check" CHECK ("id" = 1);
ALTER TABLE "validades_movimentacao" ADD CONSTRAINT "validades_movimentacao_quantidade_check"
  CHECK ("quantidade" > 0);

-- A linha dos parâmetros, com os valores padrão.
INSERT INTO "parametros" ("id", "atualizado_em") VALUES (1, CURRENT_TIMESTAMP);
