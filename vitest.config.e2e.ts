import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // Um arquivo por vez: todos usam o mesmo banco, e o inventário completo da
    // dispensa zera o saldo dos itens criados pelos outros testes.
    fileParallelism: false,
  },
});
