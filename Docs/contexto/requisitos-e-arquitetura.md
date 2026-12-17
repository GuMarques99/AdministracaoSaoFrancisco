# Requisitos e arquitetura: histórico do planejamento

> Resumo das conversas de planejamento. As decisões vigentes estão em [PARECER.md](../PARECER.md).

## Requisitos funcionais originais

**Gestão das chaves**
- Cadastro e identificação dos acessos de cada molho de chaves
- Localização dos molhos ("dono" de cada molho)
- Empréstimo temporário com responsável, data/hora de devolução e telefone
- Registro de devolução

**Gestão da dispensa**
- Cadastro e manutenção do inventário da dispensa
- Lista de necessidades (barraquinhas)
- Reserva de itens para a lista (Dispensa x Lista)
- Baixa de itens; inserção de novos itens e quantidades
- Extrato da lista (o que temos x o que é preciso)
- Encerramento da lista

**Gestão do inventário de itens**
- CRUD de itens (equipamentos, móveis, utensílios)
- Empréstimo de itens (dados, contato, data prevista)
- Extrato de itens emprestados

## Arquitetura proposta originalmente

```
Usuário (Telegram) → API
  → Controller: valida papel do usuário
  → Middleware de interpretação
      ├─ mensagem padronizada (regex)? → monta o model → Serviço → Repository → Banco
      └─ não padronizada               → Motor de IA → JSON padronizado (ou erro) → Serviço
  → (opcional) IA "humaniza" a resposta → Telegram
```

> **Revisão (16/12/2026):** como o back-end também atenderá um front-end, a interpretação de texto livre saiu da API e foi para o **adaptador do Telegram**. Ver PARECER, seção 2.

## Críticas e refinamentos acordados

| Tema | Conclusão |
|---|---|
| Roteamento | Botões (CallbackQuery) definem o contexto; o texto livre passa primeiro pelo **regex** e só vai para a IA se falhar |
| UX | No máximo **3 etapas**: Área (Chave/Dispensa/Itens) > Serviço (add/remover/reservar) > Solicitação ("1kg tomate"). A solicitação vai **inteira em uma única mensagem**, sem perguntas encadeadas |
| Saída da IA | Usar **saída estruturada** (JSON schema) ou *function calling* para eliminar respostas fora do formato |
| Humanização por IA | **Não usar no início**: dobra a latência. Respostas por template ("✅ 1kg de tomate adicionado à dispensa") |
| Identificação | Pelo **`user_id` do Telegram**, não pelo telefone (que pode estar oculto). No primeiro acesso, o usuário compartilha o contato para vincular o `user_id` ao cadastro |
| Usuários | Whitelist fechada com 3 pessoas; IDs desconhecidos são ignorados |
| Estado | O bot deve ser praticamente *stateless*. O **ForceReply** ajuda a manter o contexto da ação na resposta (detalhar na conversa sobre o bot) |
| Cache | **Sem Redis.** Se precisar de estado temporário, usar um `Map` em memória |
| Banco | **SQL (PostgreSQL)**: o domínio é relacional (pessoa ↔ chave ↔ datas de empréstimo) |
