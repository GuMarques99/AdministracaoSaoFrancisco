-- AlterEnum
-- Fica numa migration só dela: o Postgres não deixa usar um valor novo de enum
-- na mesma transação que o cria, e a próxima migration o usa nos CHECKs.
ALTER TYPE "tipo_movimentacao" ADD VALUE 'INVENTARIO';
