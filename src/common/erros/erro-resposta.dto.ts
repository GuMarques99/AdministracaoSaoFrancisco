/** Problema de validação em um campo do corpo/consulta. */
export class DetalheErroDto {
  /** Caminho do campo (com pontos para objetos aninhados). @example telefone */
  campo: string;
  /** @example ["telefone deve ter só dígitos, com DDI e DDD"] */
  problemas: string[];
}

/** Formato de TODA resposta de erro da API. */
export class ErroRespostaDto {
  /** @example 400 */
  statusCode: number;
  /**
   * Código estável, para o cliente tratar sem depender do texto.
   * @example VALIDACAO
   */
  erro: string;
  /** Mensagem legível. @example Dados inválidos */
  mensagem: string;
  /** Presente em erros de validação e de regras do banco. */
  detalhes?: DetalheErroDto[];
  /** @example /pessoas */
  caminho: string;
  /** @example 2026-12-16T22:00:00.000Z */
  timestamp: string;
}
