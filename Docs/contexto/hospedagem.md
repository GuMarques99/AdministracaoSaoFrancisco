# Hospedagem: opções avaliadas

> Decisão vigente: [PARECER.md](../PARECER.md), seção 6. Os limites dos planos gratuitos mudam com frequência: **confirme nas páginas oficiais** antes de decidir.

## Requisito que define a escolha
O bot usa **long-polling**: o processo precisa ficar **sempre ligado**. Também haverá um job agendado de lembretes. Isso descarta plataformas que "dormem" sem tráfego HTTP.

## Opções

| Opção | Custo | Prós | Contras |
|---|---|---|---|
| **Oracle Cloud Always Free (ARM Ampere)** | Grátis | Muitos recursos para o nosso uso; liberdade total (qualquer stack via Docker) | Exige cartão; às vezes falta capacidade para criar a instância; **recupera instâncias ociosas** (contorno: conta *Pay As You Go*); arquitetura **ARM64** |
| AWS / GCP / Azure free tier | Grátis (AWS por 12 meses) | Provedores conhecidos | ~1 GB de RAM; exige otimização |
| Hetzner | ~€ 4–5/mês | Ótimo custo-benefício, estável | Pago |
| Contabo | ~€ 5–6/mês | Muitos recursos pelo preço | Pago |
| DigitalOcean / Vultr / Linode | ~US$ 4–6/mês | Fáceis de configurar | Pago; 1 GB de RAM |
| **Servidor próprio** (Linux, i3 5ª geração, 4 GB) | Energia/internet | Já disponível; long-polling dispensa IP fixo | Depende da rede e da energia de casa |
| Render / Railway / Fly.io | Grátis/baixo | Deploy simples | **Render grátis dorme após ~15 min**: incompatível com long-polling |
| Supabase / Neon (Postgres gerenciado) | Grátis | Banco sem manutenção | ~0,5 GB; Supabase pausa após ~7 dias sem uso |
| Celular antigo (Samsung A51) | Grátis | Curioso; a bateria funciona como nobreak | Sem root não roda Docker; o postmarketOS exige desbloquear o bootloader (risco de inutilizar o aparelho) |

## Cuidados na Oracle (direção inicial)
- Converter para **Pay As You Go** para evitar a recuperação de instâncias ociosas, mas **configurar um alerta de orçamento** e usar apenas recursos *Always Free*.
- **ARM64:** as imagens oficiais de Node e Postgres suportam. Atenção a dependências nativas antigas.
- **Backup diário** (`pg_dump`) guardado fora da VPS.
- IA local (LLM) **não cabe** em VPS gratuita. Se houver IA, usar uma API externa.
