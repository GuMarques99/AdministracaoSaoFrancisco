import { ConflictException, NotFoundException } from '@nestjs/common';
import type { Ator, AuditoriaService } from '../auditoria/auditoria.service.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import type { ItemDetalhado } from './item-patrimonio.dto.js';
import { ItensPatrimonioService } from './itens-patrimonio.service.js';
import type { MovimentacoesPatrimonioService } from './movimentacoes-patrimonio.service.js';

const ATOR: Ator = { usuarioId: 7, canal: 'API' };
const DATAS = { criadoEm: new Date(0), atualizadoEm: new Date(0) };
const ONTEM = new Date(Date.now() - 86_400_000);
const AMANHA = new Date(Date.now() + 86_400_000);
const CONTATO = { id: 2, nome: 'José', telefone: '5511999999999' };

const emprestimo = (id: number, quantidade: number, prazo = AMANHA) =>
  ({
    id,
    quantidade,
    devolucaoPrevista: prazo,
    devolvidoEm: null,
    pessoa: { ...CONTATO, observacao: null, ativo: true, ...DATAS },
  }) as ItemDetalhado['emprestimos'][number];

function item(extra: Partial<ItemDetalhado> = {}): ItemDetalhado {
  return {
    id: 1,
    nome: 'Cadeira plástica',
    descricao: null,
    categoria: 'MOVEL',
    localizacao: null,
    ativo: true,
    emprestimos: [],
    ...DATAS,
    ...extra,
  };
}

describe('ItensPatrimonioService', () => {
  const tx = {
    itemPatrimonio: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    emprestimoItem: { count: vi.fn() },
    movimentacaoPatrimonio: { aggregate: vi.fn(), groupBy: vi.fn() },
    $queryRaw: vi.fn(),
  };
  const auditoria = { registrar: vi.fn() };
  const movimentacoes = { registrarInventarioInicial: vi.fn() };
  const servico = new ItensPatrimonioService(
    {
      ...tx,
      $transaction: (fn: (t: typeof tx) => unknown) => fn(tx),
    } as unknown as PrismaService,
    auditoria as unknown as AuditoriaService,
    movimentacoes as unknown as MovimentacoesPatrimonioService,
  );

  const total = (variacao: number | null) =>
    tx.movimentacaoPatrimonio.aggregate.mockResolvedValue({
      _sum: { variacao },
    });

  beforeEach(() => {
    vi.resetAllMocks();
    tx.itemPatrimonio.findUnique.mockResolvedValue(item());
    tx.movimentacaoPatrimonio.groupBy.mockResolvedValue([]);
    total(50);
    tx.emprestimoItem.count.mockResolvedValue(0);
  });

  const nadaGravado = () => {
    expect(tx.itemPatrimonio.create).not.toHaveBeenCalled();
    expect(tx.itemPatrimonio.update).not.toHaveBeenCalled();
    expect(auditoria.registrar).not.toHaveBeenCalled();
  };

  describe('quantidades', () => {
    it('sem empréstimos: tudo disponível', async () => {
      await expect(servico.buscar(1)).resolves.toMatchObject({
        quantidadeTotal: 50,
        quantidadeEmprestada: 0,
        quantidadeDisponivel: 50,
        emprestimos: [],
      });
    });

    it('soma os empréstimos em aberto e mostra com quem estão', async () => {
      tx.itemPatrimonio.findUnique.mockResolvedValue(
        item({ emprestimos: [emprestimo(8, 10, ONTEM), emprestimo(9, 5)] }),
      );

      await expect(servico.buscar(1)).resolves.toMatchObject({
        quantidadeEmprestada: 15,
        quantidadeDisponivel: 35,
        emprestimos: [
          { id: 8, quantidade: 10, pessoa: CONTATO, atrasado: true },
          { id: 9, quantidade: 5, pessoa: CONTATO, atrasado: false },
        ],
      });
    });
  });

  it('saiu mais do que consta no cadastro: disponível negativo', async () => {
    total(8);
    tx.itemPatrimonio.findUnique.mockResolvedValue(
      item({ emprestimos: [emprestimo(8, 10)] }),
    );
    await expect(servico.buscar(1)).resolves.toMatchObject({
      quantidadeEmprestada: 10,
      quantidadeDisponivel: -2,
    });
  });

  describe('listar', () => {
    it.each([
      ['sem acento e sem maiúsculas', 'PLASTICA', [1]],
      ['sem resultado', 'mesa', []],
      ['sem busca: todos', undefined, [1, 2]],
    ])('%s', async (_caso, busca, ids) => {
      tx.itemPatrimonio.findMany.mockResolvedValue([
        item(),
        item({ id: 2, nome: 'Projetor' }),
      ]);
      const itens = await servico.listar({ busca });
      expect(itens.map((i) => i.id)).toEqual(ids);
    });

    it('cada item com o seu total; sem movimentações: zero', async () => {
      tx.itemPatrimonio.findMany.mockResolvedValue([item(), item({ id: 2 })]);
      tx.movimentacaoPatrimonio.groupBy.mockResolvedValue([
        { itemPatrimonioId: 1, _sum: { variacao: 48 } },
      ]);
      const itens = await servico.listar();
      expect(itens.map((i) => i.quantidadeTotal)).toEqual([48, 0]);
    });

    it('filtra por categoria e, por padrão, só os ativos', async () => {
      tx.itemPatrimonio.findMany.mockResolvedValue([]);
      await servico.listar({ categoria: 'MOVEL' });
      expect(tx.itemPatrimonio.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { ativo: true, categoria: 'MOVEL' } }),
      );
    });
  });

  it.each([
    ['informada', 50, 50],
    ['zero: item sem saldo', 0, 0],
    ['omitida: 1', undefined, 1],
  ])(
    'criar: abre o histórico com a quantidade inicial (%s)',
    async (_caso, quantidadeInicial, esperada) => {
      tx.itemPatrimonio.create.mockResolvedValue({ id: 1 });
      await servico.criar(ATOR, {
        nome: 'Cadeira',
        categoria: 'MOVEL',
        quantidadeInicial,
      });
      expect(movimentacoes.registrarInventarioInicial).toHaveBeenCalledWith(
        tx,
        ATOR,
        1,
        esperada,
      );
    },
  );

  it('criar: grava (textos em branco viram nulos) e audita', async () => {
    const criado = { id: 1, nome: 'Projetor' };
    tx.itemPatrimonio.create.mockResolvedValue(criado);

    await servico.criar(ATOR, {
      nome: 'Projetor',
      categoria: 'EQUIPAMENTO',
      descricao: '',
      localizacao: '',
    });

    expect(tx.itemPatrimonio.create).toHaveBeenCalledWith({
      data: {
        nome: 'Projetor',
        categoria: 'EQUIPAMENTO',
        descricao: null,
        localizacao: null,
      },
    });
    expect(auditoria.registrar).toHaveBeenCalledWith(
      ATOR,
      {
        acao: 'CRIAR',
        entidade: 'itens_patrimonio',
        entidadeId: 1,
        dados: { depois: criado },
      },
      tx,
    );
  });

  it('atualizar: grava só os campos enviados', async () => {
    await servico.atualizar(ATOR, 1, { localizacao: 'Depósito' });

    expect(tx.itemPatrimonio.update).toHaveBeenCalledWith({
      where: { id: 1 },
      data: { localizacao: 'Depósito' },
    });
    expect(auditoria.registrar).toHaveBeenCalledWith(
      ATOR,
      expect.objectContaining({ acao: 'ATUALIZAR', entidadeId: 1 }),
      tx,
    );
  });

  describe('inativar', () => {
    it('sem empréstimos em aberto: exclusão lógica, auditada', async () => {
      await servico.inativar(ATOR, 1);

      expect(tx.itemPatrimonio.update).toHaveBeenCalledWith({
        where: { id: 1 },
        data: { ativo: false },
      });
      expect(auditoria.registrar).toHaveBeenCalledWith(
        ATOR,
        expect.objectContaining({
          acao: 'EXCLUIR',
          entidade: 'itens_patrimonio',
        }),
        tx,
      );
    });

    it('com unidades emprestadas: 409', async () => {
      tx.emprestimoItem.count.mockResolvedValue(1);
      await expect(servico.inativar(ATOR, 1)).rejects.toBeInstanceOf(
        ConflictException,
      );
      nadaGravado();
    });

    it('já excluído: não faz nada', async () => {
      tx.itemPatrimonio.findUnique.mockResolvedValue(item({ ativo: false }));
      await servico.inativar(ATOR, 1);
      nadaGravado();
    });
  });

  describe('reativar', () => {
    it('item excluído: volta a ficar ativo', async () => {
      tx.itemPatrimonio.findUnique.mockResolvedValue(item({ ativo: false }));
      await servico.reativar(ATOR, 1);
      expect(tx.itemPatrimonio.update).toHaveBeenCalledWith({
        where: { id: 1 },
        data: { ativo: true },
      });
    });

    it('item já ativo: não grava nada', async () => {
      await servico.reativar(ATOR, 1);
      nadaGravado();
    });
  });

  it('404 se o item não existir', async () => {
    tx.itemPatrimonio.findUnique.mockResolvedValue(null);
    for (const operacao of [
      () => servico.buscar(9),
      () => servico.atualizar(ATOR, 9, {}),
      () => servico.inativar(ATOR, 9),
      () => servico.reativar(ATOR, 9),
    ]) {
      await expect(operacao()).rejects.toBeInstanceOf(NotFoundException);
    }
    nadaGravado();
  });
});
