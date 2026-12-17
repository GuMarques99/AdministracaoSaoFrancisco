import { ErroValidacao } from './erros/erro-validacao.js';
import {
  estaAtrasado,
  exigirDatasValidas,
  exigirPrazoFuturo,
  filtroEmprestimo,
} from './emprestimo.js';

const AGORA = new Date('2026-12-17T12:00:00Z');
const ANTES = new Date('2026-12-17T11:59:59Z');
const DEPOIS = new Date('2026-12-17T12:00:01Z');

describe('estaAtrasado', () => {
  it.each([
    ['prazo vencido, em aberto', ANTES, null, true],
    ['dentro do prazo', DEPOIS, null, false],
    ['prazo vencido, mas devolvido', ANTES, AGORA, false],
  ])('%s', (_caso, devolucaoPrevista, devolvidoEm, esperado) => {
    expect(estaAtrasado({ devolucaoPrevista, devolvidoEm }, AGORA)).toBe(
      esperado,
    );
  });
});

describe('filtroEmprestimo', () => {
  it.each([
    [undefined, { devolvidoEm: null }],
    ['ABERTO' as const, { devolvidoEm: null }],
    [
      'ATRASADO' as const,
      { devolvidoEm: null, devolucaoPrevista: { lt: AGORA } },
    ],
    ['DEVOLVIDO' as const, { devolvidoEm: { not: null } }],
    ['TODOS' as const, {}],
  ])('situação %s', (situacao, filtro) => {
    expect(filtroEmprestimo(situacao, AGORA)).toEqual(filtro);
  });
});

describe('exigirPrazoFuturo', () => {
  it('aceita só datas depois de agora', () => {
    expect(() => exigirPrazoFuturo(DEPOIS, AGORA)).not.toThrow();
    expect(() => exigirPrazoFuturo(AGORA, AGORA)).toThrow(ErroValidacao);
    expect(() => exigirPrazoFuturo(ANTES, AGORA)).toThrow(ErroValidacao);
  });
});

describe('exigirDatasValidas', () => {
  const MUITO_ANTES = new Date('2026-12-15T12:00:00Z');

  it.each([
    ['começa agora, prazo futuro', AGORA, DEPOIS],
    ['registro atrasado, prazo futuro', ANTES, DEPOIS],
    ['registro atrasado, prazo já vencido', MUITO_ANTES, ANTES],
  ])('aceita: %s', (_caso, emprestadoEm, prazo) => {
    expect(() => exigirDatasValidas(emprestadoEm, prazo, AGORA)).not.toThrow();
  });

  it.each([
    ['início no futuro', DEPOIS, new Date('2026-12-20T12:00:00Z')],
    ['prazo antes do início', AGORA, ANTES],
    ['prazo igual ao início', ANTES, ANTES],
  ])('recusa: %s', (_caso, emprestadoEm, prazo) => {
    expect(() => exigirDatasValidas(emprestadoEm, prazo, AGORA)).toThrow(
      ErroValidacao,
    );
  });
});
