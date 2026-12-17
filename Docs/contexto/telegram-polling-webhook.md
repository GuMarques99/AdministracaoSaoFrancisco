# Telegram: long-polling x webhook

## Diferença

| | Long-polling (`getUpdates`) | Webhook (`setWebhook`) |
|---|---|---|
| Quem inicia | Nossa aplicação busca as mensagens (*pull*) | O Telegram envia um POST para nós (*push*) |
| IP público / HTTPS | **Não precisa** | Obrigatório (HTTPS com certificado válido) |
| Domínio | Não precisa | Precisa (ou túnel: Cloudflare Tunnel, ngrok) |
| Configuração | Simples | Média/alta (proxy reverso, TLS) |
| Recursos | Uma conexão sempre aberta em loop | Só processa quando chega algo |
| Indicado para | Desenvolvimento e bots pequenos | Produção com alto tráfego |

O Telegram só permite **um modo por vez**: com um webhook registrado, o `getUpdates` fica desativado.

## Decisão
**Long-polling em desenvolvimento e em produção.** São 3 usuários, não há domínio e não é preciso abrir portas nem configurar TLS.

## Fluxo de trabalho
1. **Desenvolvimento (Windows):** a aplicação roda localmente e busca as mensagens no Telegram. Não precisa de ngrok nem de IP público.
2. **Produção:** `docker build`, depois subir o container na VPS, que continua em long-polling.
3. ⚠️ **Pare a instância local antes de subir a de produção** se as duas usam o **mesmo token**. Duas instâncias consumindo `getUpdates` entram em conflito. Considere ter **um bot de desenvolvimento** (token separado, criado no @BotFather).

## Migração futura para webhook
- Isolar a recepção de mensagens atrás de uma configuração: `TELEGRAM_MODE=polling|webhook` no `.env`. A regra de negócio não muda.
- Ativar: `https://api.telegram.org/bot<TOKEN>/setWebhook?url=https://<dominio>/webhook/telegram`
- Voltar para polling: `https://api.telegram.org/bot<TOKEN>/deleteWebhook`
