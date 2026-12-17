# IA: notas para a conversa futura

> A integração com IA está **adiada** (Fase 5, issue #18). Estas são as conclusões das pesquisas até agora.

## Papel da IA no sistema
- **Somente como fallback** do parser: quando o regex não reconhecer a mensagem livre ("comprei 2 pacotes de arroz pra barraquinha"), a IA extrai a intenção e os parâmetros em **JSON**.
- **Não** será usada para "humanizar" respostas no início, porque isso dobra a latência.
- Com 3 usuários e o regex resolvendo a maioria dos casos, o volume de chamadas será baixo.

## Garantir o formato da resposta
- **Saída estruturada:** enviar um **JSON schema** com a requisição. No Gemini: `responseMimeType: "application/json"` + `responseSchema`. O modelo fica obrigado a devolver JSON válido nesse formato.
- **Function calling:** descrever funções (ex.: `adicionar_item_dispensa(nome, quantidade, unidade)`); o modelo devolve a chamada com os parâmetros.
- Mesmo assim, **validar a resposta com Zod** antes de chamar o serviço.

## Especialização do agente
- **Não fazer fine-tuning.** Usar um **prompt de sistema** com o contexto (assistente da comunidade, serviços disponíveis, schema esperado), enviado junto com a mensagem do usuário.

## Provedores
- **Gemini:** a assinatura Google One **não** serve para integração. É preciso gerar uma chave de API no **Google AI Studio**, que tem plano gratuito.
  - ⚠️ No plano gratuito, os dados podem ser usados pelo Google para melhorar os modelos. Avaliar o impacto com dados pessoais (nomes, telefones).
- Alternativas pagas de baixo custo (OpenAI, Anthropic) também suportam saída estruturada. Verificar os modelos atuais no momento da implementação.

## IA local (futuro, com hardware melhor)
- Ferramenta: **Ollama** (ou llama.cpp). Expõe uma API REST local na porta `11434`, inclusive compatível com o formato da OpenAI.
- Modelos pequenos bastam para extrair JSON: Llama 3.2 (1B/3B), Qwen 2.5 (1.5B–7B), Phi-3.5 Mini (3.8B), ou versões mais novas equivalentes.
- **Hardware mínimo:**
  - CPU: i5 de 10ª/11ª geração ou Ryzen 5 3600 (AVX2), 16 GB de RAM, SSD NVMe. Modelo 3B quantizado (4-bit): ~1–2 s por frase curta.
  - GPU: GTX 1660 Super (6 GB VRAM) ou RTX 3060 (12 GB). Modelos 7B com resposta quase instantânea. A VRAM é o fator crítico.
- O servidor i3 de 4 GB e as VPS gratuitas **não** comportam LLM local.
- Como o `LlmParser` dependerá de uma interface, trocar a API externa pelo Ollama será só uma questão de configuração.
