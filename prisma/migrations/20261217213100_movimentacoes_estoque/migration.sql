-- AlterTable
ALTER TABLE "movimentacoes_estoque" ADD COLUMN     "motivo_id" INTEGER,
ADD COLUMN     "quantidade_contada" DECIMAL(12,3);

-- CreateTable
CREATE TABLE "motivos_estoque" (
    "id" SERIAL NOT NULL,
    "codigo" VARCHAR(50) NOT NULL,
    "nome" VARCHAR(100) NOT NULL,
    "tipo" "tipo_movimentacao" NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "motivos_estoque_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "motivos_estoque_codigo_key" ON "motivos_estoque"("codigo");

-- CreateIndex
CREATE INDEX "movimentacoes_estoque_motivo_id_idx" ON "movimentacoes_estoque"("motivo_id");

-- AddForeignKey
ALTER TABLE "movimentacoes_estoque" ADD CONSTRAINT "movimentacoes_estoque_motivo_id_fkey" FOREIGN KEY ("motivo_id") REFERENCES "motivos_estoque"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CHECK constraints (escritas à mão: o schema.prisma não as representa).
-- O motivo explica uma entrada ou uma baixa. É opcional: nulo = não informado.
ALTER TABLE "motivos_estoque" ADD CONSTRAINT "motivos_estoque_tipo_check"
  CHECK ("tipo" IN ('ENTRADA', 'BAIXA'));
ALTER TABLE "movimentacoes_estoque" ADD CONSTRAINT "movimentacoes_estoque_motivo_check"
  CHECK ("motivo_id" IS NULL OR "tipo" IN ('ENTRADA', 'BAIXA'));
-- Na contagem, a quantidade é a diferença encontrada: qualquer valor vale. E
-- contar zero é um resultado possível.
ALTER TABLE "movimentacoes_estoque" DROP CONSTRAINT "movimentacoes_estoque_quantidade_check";
ALTER TABLE "movimentacoes_estoque" ADD CONSTRAINT "movimentacoes_estoque_quantidade_check"
  CHECK ("tipo" = 'INVENTARIO' OR ("quantidade" > 0 AND ("quantidade_informada" IS NULL OR "quantidade_informada" > 0)));
ALTER TABLE "movimentacoes_estoque" ADD CONSTRAINT "movimentacoes_estoque_contagem_check"
  CHECK (("tipo" = 'INVENTARIO') = ("quantidade_contada" IS NOT NULL)
    AND ("quantidade_contada" IS NULL OR "quantidade_contada" >= 0)
    AND ("quantidade_informada" IS NULL OR "quantidade_informada" >= 0));
