// Valida as variáveis de ambiente na subida da aplicação: se faltar algo,
// a API nem sobe (falha rápido, com mensagem clara).
const AMBIENTES = ['development', 'test', 'production'] as const;
export type Ambiente = (typeof AMBIENTES)[number];

export interface EnvironmentVariables {
  DATABASE_URL: string;
  PORT: number;
  /** Opcional; padrão development. Em production o Swagger fica desligado. */
  NODE_ENV: Ambiente;
}

export function validateEnv(
  config: Record<string, unknown>,
): EnvironmentVariables {
  const databaseUrl = config.DATABASE_URL;
  if (typeof databaseUrl !== 'string' || databaseUrl.trim() === '') {
    throw new Error(
      'DATABASE_URL não definida. Copie .env.example para .env e preencha.',
    );
  }
  if (!/^postgres(ql)?:\/\//.test(databaseUrl)) {
    throw new Error('DATABASE_URL deve começar com postgresql://');
  }

  const port = Number(config.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`PORT inválida: ${String(config.PORT)}`);
  }

  const nodeEnv = config.NODE_ENV ?? 'development';
  if (typeof nodeEnv !== 'string' || !AMBIENTES.includes(nodeEnv as Ambiente)) {
    throw new Error(
      `NODE_ENV inválido: ${JSON.stringify(nodeEnv)} (use ${AMBIENTES.join(', ')})`,
    );
  }

  return {
    DATABASE_URL: databaseUrl,
    PORT: port,
    NODE_ENV: nodeEnv as Ambiente,
  };
}
