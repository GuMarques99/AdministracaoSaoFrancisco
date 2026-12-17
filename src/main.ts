import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import type { EnvironmentVariables } from './config/env.validation.js';
import { CAMINHO_SWAGGER, configurarSwagger } from './config/swagger.js';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();

  const config = app.get(ConfigService<EnvironmentVariables, true>);
  const port = config.get('PORT', { infer: true });
  const swagger = config.get('NODE_ENV', { infer: true }) !== 'production';
  if (swagger) configurarSwagger(app);

  await app.listen(port);
  Logger.log(`API ouvindo em http://localhost:${port}`, 'Bootstrap');
  if (swagger) {
    Logger.log(
      `Swagger em http://localhost:${port}/${CAMINHO_SWAGGER}`,
      'Bootstrap',
    );
  }
}
await bootstrap();
