// Dados de apoio do teste e2e do Inventário.
import { gerarChaveApi } from '../src/auth/chave-api.js';
import type { PapelUsuario } from '../src/generated/prisma/client.js';
import type { PrismaService } from '../src/prisma/prisma.service.js';

// Dados fictícios, exclusivos deste teste (limpos no final).
export const TEL_ADMIN = '5500000000931';
export const TEL_OPERADOR = '5500000000932';
export const TEL_PESSOA = '5500000000933';
export const PREFIXO = 'e2e inventário:';
// Motivos próprios: o teste não depende do seed nem da lista definitiva.
export const MOTIVO_ENTRADA = 'E2E_ENTRADA';
export const MOTIVO_SAIDA = 'E2E_SAIDA';
export const MOTIVO_INATIVO = 'E2E_INATIVO';

export async function criarUsuario(
  prisma: PrismaService,
  papel: PapelUsuario,
  telefone: string,
) {
  const { chave, prefixo, hash } = gerarChaveApi();
  const { id } = await prisma.usuario.create({
    data: {
      nome: `${papel} e2e`,
      telefone,
      papel,
      chavesApi: { create: { prefixo, hash } },
    },
  });
  return { id, chave };
}

export async function criarMotivo(
  prisma: PrismaService,
  codigo: string,
  tipo: 'ENTRADA' | 'SAIDA',
  ativo = true,
): Promise<number> {
  const data = { codigo, nome: codigo, tipo, ativo };
  return (await prisma.motivoPatrimonio.create({ data })).id;
}

export async function limpar(prisma: PrismaService): Promise<void> {
  const usuario = { telefone: { in: [TEL_ADMIN, TEL_OPERADOR] } };
  await prisma.auditoria.deleteMany({ where: { usuario } });
  await prisma.emprestimoItem.deleteMany({
    where: { pessoa: { telefone: TEL_PESSOA } },
  });
  const item = { nome: { startsWith: PREFIXO } };
  await prisma.movimentacaoPatrimonio.deleteMany({
    where: { itemPatrimonio: item },
  });
  await prisma.itemPatrimonio.deleteMany({ where: item });
  await prisma.motivoPatrimonio.deleteMany({
    where: { codigo: { in: [MOTIVO_ENTRADA, MOTIVO_SAIDA, MOTIVO_INATIVO] } },
  });
  await prisma.pessoa.deleteMany({ where: { telefone: TEL_PESSOA } });
  await prisma.chaveApi.deleteMany({ where: { usuario } });
  await prisma.usuario.deleteMany({ where: usuario });
}
