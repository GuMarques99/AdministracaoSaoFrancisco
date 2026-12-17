// Regras comuns aos empréstimos de chaves e de itens do inventário.
import { ErroValidacao } from './erros/erro-validacao.js';

/** ABERTO inclui os atrasados. */
export const SITUACOES_EMPRESTIMO = [
  'ABERTO',
  'ATRASADO',
  'DEVOLVIDO',
  'TODOS',
] as const;
export type SituacaoEmprestimo = (typeof SITUACOES_EMPRESTIMO)[number];

interface Prazo {
  devolucaoPrevista: Date;
  devolvidoEm: Date | null;
}

/** Em aberto e com o prazo vencido. */
export function estaAtrasado(
  { devolucaoPrevista, devolvidoEm }: Prazo,
  agora = new Date(),
): boolean {
  return devolvidoEm === null && devolucaoPrevista < agora;
}

/** Condição do Prisma equivalente à situação. */
export function filtroEmprestimo(
  situacao: SituacaoEmprestimo = 'ABERTO',
  agora = new Date(),
) {
  switch (situacao) {
    case 'ABERTO':
      return { devolvidoEm: null };
    case 'ATRASADO':
      return { devolvidoEm: null, devolucaoPrevista: { lt: agora } };
    case 'DEVOLVIDO':
      return { devolvidoEm: { not: null } };
    case 'TODOS':
      return {};
  }
}

export function exigirPrazoFuturo(devolucaoPrevista: Date, agora: Date): void {
  if (devolucaoPrevista <= agora) {
    throw new ErroValidacao([
      {
        campo: 'devolucaoPrevista',
        problemas: ['devolucaoPrevista deve ser uma data futura'],
      },
    ]);
  }
}

/**
 * Datas de um empréstimo que pode ser registrado com atraso: o início não é
 * futuro e o prazo vem depois dele. O prazo pode já ter vencido.
 */
export function exigirDatasValidas(
  emprestadoEm: Date,
  devolucaoPrevista: Date,
  agora: Date,
): void {
  const erro = (campo: string, problema: string) =>
    new ErroValidacao([{ campo, problemas: [problema] }]);

  if (emprestadoEm > agora) {
    throw erro('emprestadoEm', 'emprestadoEm não pode ser uma data futura');
  }
  if (devolucaoPrevista <= emprestadoEm) {
    throw erro(
      'devolucaoPrevista',
      'devolucaoPrevista deve ser depois da data do empréstimo (emprestadoEm ou, se omitida, agora)',
    );
  }
}
