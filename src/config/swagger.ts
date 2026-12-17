import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { ErroRespostaDto } from '../common/erros/erro-resposta.dto.js';

export const CAMINHO_SWAGGER = 'docs';

/**
 * Documentação OpenAPI em /docs (JSON em /docs-json).
 * Só é montada fora de produção (ver main.ts).
 */
export function configurarSwagger(app: INestApplication): void {
  const config = new DocumentBuilder()
    .setTitle('Gestão São Francisco: API')
    .setDescription(
      'Chaves, dispensa/listas e inventário da Comunidade São Francisco.\n\n' +
        'Autenticação: clique em **Authorize** e informe a sua API key ' +
        '(gerada com `npm run chave-api -- criar`).',
    )
    .setVersion('0.1')
    .addApiKey({ type: 'apiKey', in: 'header', name: 'X-API-Key' }, 'api-key')
    .addSecurityRequirements('api-key')
    .build();

  const documento = SwaggerModule.createDocument(app, config, {
    extraModels: [ErroRespostaDto],
  });
  SwaggerModule.setup(CAMINHO_SWAGGER, app, documento, {
    swaggerOptions: { persistAuthorization: true },
  });
}
