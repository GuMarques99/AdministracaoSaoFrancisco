-- CreateTable
CREATE TABLE "chaves_api" (
    "id" SERIAL NOT NULL,
    "usuario_id" INTEGER NOT NULL,
    "prefixo" VARCHAR(16) NOT NULL,
    "hash" CHAR(64) NOT NULL,
    "descricao" VARCHAR(100),
    "ultimo_uso_em" TIMESTAMPTZ(3),
    "revogada_em" TIMESTAMPTZ(3),
    "criado_em" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chaves_api_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "chaves_api_prefixo_key" ON "chaves_api"("prefixo");

-- CreateIndex
CREATE UNIQUE INDEX "chaves_api_hash_key" ON "chaves_api"("hash");

-- CreateIndex
CREATE INDEX "chaves_api_usuario_id_idx" ON "chaves_api"("usuario_id");

-- AddForeignKey
ALTER TABLE "chaves_api" ADD CONSTRAINT "chaves_api_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CHECK constraints (escritas à mão: o schema.prisma não as representa).
-- O hash é sempre SHA-256 em hexadecimal minúsculo.
ALTER TABLE "chaves_api" ADD CONSTRAINT "chaves_api_hash_check"
  CHECK ("hash" ~ '^[0-9a-f]{64}$');
