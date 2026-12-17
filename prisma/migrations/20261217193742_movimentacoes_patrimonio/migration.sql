-- CreateEnum
CREATE TYPE "tipo_movimentacao_patrimonio" AS ENUM ('INVENTARIO', 'ENTRADA', 'SAIDA');

-- AlterTable
-- A quantidade passa a ser a soma das movimentações. Nenhum dado se perde: até
-- aqui não havia como cadastrar itens (a API do Inventário nasce nesta versão).
ALTER TABLE "itens_patrimonio" DROP COLUMN "quantidade_total";

-- CreateTable
CREATE TABLE "motivos_patrimonio" (
    "id" SERIAL NOT NULL,
    "codigo" VARCHAR(50) NOT NULL,
    "nome" VARCHAR(100) NOT NULL,
    "tipo" "tipo_movimentacao_patrimonio" NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "motivos_patrimonio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "movimentacoes_patrimonio" (
    "id" BIGSERIAL NOT NULL,
    "item_patrimonio_id" INTEGER NOT NULL,
    "tipo" "tipo_movimentacao_patrimonio" NOT NULL,
    "motivo_id" INTEGER,
    "variacao" INTEGER NOT NULL,
    "quantidade_contada" INTEGER,
    "observacao" TEXT,
    "usuario_id" INTEGER NOT NULL,
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "movimentacoes_patrimonio_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "motivos_patrimonio_codigo_key" ON "motivos_patrimonio"("codigo");

-- CreateIndex
CREATE INDEX "movimentacoes_patrimonio_item_patrimonio_id_idx" ON "movimentacoes_patrimonio"("item_patrimonio_id");

-- CreateIndex
CREATE INDEX "movimentacoes_patrimonio_motivo_id_idx" ON "movimentacoes_patrimonio"("motivo_id");

-- AddForeignKey
ALTER TABLE "movimentacoes_patrimonio" ADD CONSTRAINT "movimentacoes_patrimonio_item_patrimonio_id_fkey" FOREIGN KEY ("item_patrimonio_id") REFERENCES "itens_patrimonio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimentacoes_patrimonio" ADD CONSTRAINT "movimentacoes_patrimonio_motivo_id_fkey" FOREIGN KEY ("motivo_id") REFERENCES "motivos_patrimonio"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimentacoes_patrimonio" ADD CONSTRAINT "movimentacoes_patrimonio_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CHECK constraints (escritas à mão: o schema.prisma não as representa).
-- O motivo explica uma entrada ou uma saída; a contagem não precisa dele.
ALTER TABLE "motivos_patrimonio" ADD CONSTRAINT "motivos_patrimonio_tipo_check"
  CHECK ("tipo" <> 'INVENTARIO');
ALTER TABLE "movimentacoes_patrimonio" ADD CONSTRAINT "movimentacoes_patrimonio_motivo_check"
  CHECK (("tipo" = 'INVENTARIO') = ("motivo_id" IS NULL));
-- O sinal da variação acompanha o tipo (na contagem, qualquer diferença vale).
ALTER TABLE "movimentacoes_patrimonio" ADD CONSTRAINT "movimentacoes_patrimonio_variacao_check"
  CHECK ("tipo" = 'INVENTARIO' OR ("tipo" = 'ENTRADA' AND "variacao" > 0) OR ("tipo" = 'SAIDA' AND "variacao" < 0));
ALTER TABLE "movimentacoes_patrimonio" ADD CONSTRAINT "movimentacoes_patrimonio_contagem_check"
  CHECK (("tipo" = 'INVENTARIO') = ("quantidade_contada" IS NOT NULL) AND ("quantidade_contada" IS NULL OR "quantidade_contada" >= 0));
