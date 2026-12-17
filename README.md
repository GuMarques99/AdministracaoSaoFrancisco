# AdministracaoSaoFrancisco

Aplicação para gestão de tarefas e inventário da Comunidade São Francisco: chaves, dispensa/listas de necessidades e inventário de itens. O back-end atende um bot do Telegram e um futuro front-end.

**Stack:** Node.js + TypeScript · NestJS · PostgreSQL · Prisma · grammY · Docker

## Documentação
- [Parecer técnico e decisões](Docs/PARECER.md): referência de arquitetura
- [Material de contexto](Docs/contexto/): resumo das pesquisas de planejamento
- [Board do projeto](https://github.com/users/GuMarques99/projects/1)

## Fluxo de trabalho
1. **Toda tarefa é uma issue** no board.
2. **Cada issue tem sua branch**, criada a partir da `main` e vinculada à issue, no padrão `<tipo>/<n>-<resumo>`:
   `gh issue develop <n> --name <tipo>/<n>-<resumo> --base main`

   | Tipo | Uso | Exemplo |
   |---|---|---|
   | `feature` | Nova funcionalidade | `feature/6-modulo-chaves` |
   | `bugfix` | Correção de erro | `bugfix/25-saldo-negativo` |
   | `chore` | Organização, configuração, infraestrutura, documentação | `chore/1-organizacao-repositorio` |
3. Os commits são feitos na branch da tarefa, **nunca direto na `main`**.
4. Ao concluir, abre-se um **Pull Request** para a `main` com `Closes #<n>` na descrição.
5. O PR é **revisado e aprovado** antes do merge. A `main` contém apenas código testado e aprovado.
