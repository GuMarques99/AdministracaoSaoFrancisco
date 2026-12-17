import { ArgumentMetadata } from '@nestjs/common';
import { IsString, MaxLength, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { criarValidationPipe, ErroValidacao } from './erro-validacao.js';

class EnderecoDto {
  @IsString()
  rua: string;
}

class PessoaDto {
  @IsString()
  @MaxLength(5)
  nome: string;

  @ValidateNested()
  @Type(() => EnderecoDto)
  endereco: EnderecoDto;
}

const metadata: ArgumentMetadata = { type: 'body', metatype: PessoaDto };

describe('ValidationPipe global', () => {
  const pipe = criarValidationPipe();

  it('aceita corpo válido e devolve a instância do DTO', async () => {
    const resultado: unknown = await pipe.transform(
      { nome: 'Ana', endereco: { rua: 'A' } },
      metadata,
    );
    expect(resultado).toBeInstanceOf(PessoaDto);
  });

  it('lista os problemas por campo, inclusive aninhados', async () => {
    const erro = (await pipe
      .transform({ nome: 'Nome comprido', endereco: { rua: 1 } }, metadata)
      .catch((e: unknown) => e)) as ErroValidacao;

    expect(erro).toBeInstanceOf(ErroValidacao);
    expect(erro.detalhes.map((d) => d.campo)).toEqual(['nome', 'endereco.rua']);
  });

  it('rejeita campos que não existem no DTO', async () => {
    const erro = (await pipe
      .transform(
        { nome: 'Ana', endereco: { rua: 'A' }, papel: 'ADMIN' },
        metadata,
      )
      .catch((e: unknown) => e)) as ErroValidacao;

    expect(erro.detalhes).toEqual([
      { campo: 'papel', problemas: ['property papel should not exist'] },
    ]);
  });
});
