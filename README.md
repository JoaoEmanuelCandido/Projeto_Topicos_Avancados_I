# Central de Triagem Acadêmica — Identificação de Informações Ausentes

Projeto final desenvolvido por **Robério Batista & João Emanuel**, integrando **Angular**, **NestJS**, **PostgreSQL com pgvector**, **Ollama** e **Docker Compose** para auxiliar na abertura, complementação iterativa, análise multimodal e revisão humana de chamados acadêmicos.

## Problema e Proposta

Chamados de atendimento acadêmico chegam frequentemente com dados insuficientes, exigindo trocas manuais repetitivas antes do início do atendimento. A aplicação:

1. Recebe a abertura do chamado pelo frontend Angular;
2. Consulta referências de diagnóstico via busca vetorial (RAG + `pgvector`) quando disponíveis;
3. Solicita ao Ollama a identificação de informações críticas ausentes;
4. Valida rigorosamente o contrato JSON e bloqueia perguntas sobre segredos (senhas, tokens, CPF completo);
5. Persiste chamado, perguntas já feitas, complementos, anexos e revisão humana no PostgreSQL;
6. Permite complementação iterativa (texto e anexos PNG/JPEG/WebP/TXT) sem repetir perguntas anteriores;
7. Garante revisão humana explícita para confirmar ou corrigir o resultado proposto pela IA.

## Arquitetura

```mermaid
flowchart LR
    U[Usuário] --> A[Angular :4200]
    A --> N[NestJS :3000]
    N --> V[Validação e Regras]
    V --> O[Ollama :11434]
    O --> V
    V --> P[(PostgreSQL + pgvector :5432)]
    V --> H[Revisão Humana]
    N -. apoio RAG .-> R[Ingestão + Embeddings]
    N -. evolução futura .-> T[Tool Calling autorizado]
```

## Como executar com Docker Compose

1. Copie `.env.example` para `.env` caso queira definir `HF_TOKEN` (para treinamento) ou ajustar UID/GID:
   ```bash
   cp .env.example .env
   ```
2. Suba os serviços principais (`postgres`, `ollama`, `backend`, `frontend`):
   ```bash
   docker compose up -d --build
   ```
3. Garanta os modelos necessários no Ollama:
   ```bash
   docker compose exec ollama ollama pull llama3.2:latest
   docker compose exec ollama ollama pull nomic-embed-text
   # Opcional para análise visual de imagens (anexos PNG/JPEG/WebP):
   docker compose exec ollama ollama pull gemma3:4b
   ```
   > **Observação sobre `OLLAMA_MODEL`:** o `compose.yaml` vem configurado com `OLLAMA_MODEL: llama3.2-suporte` (modelo ajustado no Encontro 15). Para usar o fluxo JSON estruturado de triagem/informações ausentes ou análise visual de imagens com melhor aderência, utilize `llama3.2:latest` ou `gemma3:4b` em `OLLAMA_MODEL`.

4. (Opcional) Execute a ingestão e vetorização da base de conhecimento em `base-conhecimento/`:
   ```bash
   POST http://localhost:3000/rag/ingestao
   POST http://localhost:3000/rag/vetorizacao
   ```

5. Acesse a aplicação Angular em `http://localhost:4200`.

## Endpoints principais

### Triagem e Workflow (Projeto Final — Feature 4)
- `GET /chamados/triagem` — lista chamados registrados no PostgreSQL.
- `GET /chamados/triagem/:id` — retorna detalhes, proposta da IA, decisão revisada e histórico de interações.
- `POST /chamados/triagem` — cria chamado e executa primeira análise de informações ausentes.
- `POST /chamados/triagem/:id/complementar` — adiciona complemento do solicitante, evita repetir perguntas já realizadas e reavalia.
- `POST /chamados/triagem/:id/anexo` — recebe `multipart/form-data` (`arquivo` PNG/JPEG/WebP/TXT + `observacao` opcional), extrai evidência e reavalia o chamado.
- `POST /chamados/triagem/:id/revisao` — registra confirmação (`CONFIRMAR`) ou correção (`CORRIGIR`) por uma pessoa revisora.

### Classificação e Análise Isolada
- `POST /chamados/classificar` — classifica chamado nas 5 categorias fechadas (`ACESSO`, `FINANCEIRO`, `MATRICULA`, `DOCUMENTOS`, `OUTROS`).
- `POST /chamados/informacoes-ausentes` — endpoint direto da Feature 4 (Encontro 12).

### RAG (Encontros 17 e 18)
- `POST /rag/ingestao` — lê `.txt` e `.md` de `base-conhecimento/` e gera `documentos.json` e `trechos.jsonl`.
- `GET /rag/ingestao/status` — exibe catálogo e contagem de trechos.
- `POST /rag/vetorizacao` — gera embeddings via `/api/embed` (`nomic-embed-text`, 768 dimensões) e persiste no PostgreSQL com `pgvector`.

### IA e Conversas (Encontros 06, 08, 09 e 14)
- `POST /ia/responder` | `POST /ia/responder-stream` | `POST /ia/analisar-arquivo`
- `POST /conversas` | `POST /conversas/:sessionId/mensagens` | `GET /conversas/:sessionId/mensagens` | `DELETE /conversas/:sessionId`

## Testes e Avaliação

Todos os comandos devem ser executados dentro do container `backend`:

```bash
# Testes unitários (sem dependência do Ollama ou PostgreSQL em execução)
docker compose run --rm --no-deps backend npm test

# Build do backend e frontend
docker compose run --rm --no-deps backend npm run build
docker compose run --rm --no-deps frontend npm run build

# Avaliação real do classificador de chamados com Ollama ativo
docker compose exec backend npm run avaliar:chamados
```

## Segurança, Privacidade e Limitações

- **Sem acesso direto do navegador**: o frontend Angular comunica-se apenas com o backend NestJS; Ollama e PostgreSQL ficam isolados na rede interna do Docker Compose.
- **Proteção contra solicitação de segredos**: o backend rejeita respostas da IA (e correções) que solicitem `senha`, `password`, `token`, `código de autenticação` ou `CPF completo`, encaminhando o chamado para `AGUARDANDO_REVISAO_HUMANA`.
- **Prompt injection e dados não confiáveis**: entradas de usuários, anexos TXT e referências recuperadas são delimitados por tags (`<chamado>`, `<complementos>`, `<documento>`, `<referencias_diagnostico>`).
- **Retenção de anexos**: apenas a evidência textual extraída é registrada em `chamados_interacoes`; bytes brutos de imagens não são gravados no banco.
- **Limitações atuais**: não há autenticação/autorização de usuários por sessão (o nome do revisor é informado manualmente para fins didáticos), e a análise visual depende de um modelo multimodal configurado em `OLLAMA_MODEL` (ex.: `gemma3:4b`).

---

# Avaliação de Classificação com Llama 3.2: Antes e Após o Treinamento

Esse repositório vem sendo desenvolvido e expandido a cada etapa da disciplina. Nesta etapa, o objetivo foi aplicar um ajuste fino (fine-tuning com LoRA via Docker) no modelo `llama3.2:1b` e avaliar como as respostas se comportam antes e depois desse treinamento, comparando o modelo original (`llama3.2:1b`) com o modelo ajustado (`llama3.2-suporte`).

A tarefa definida para o modelo foi classificar chamados de suporte em quatro categorias (`ACESSO`, `FINANCEIRO`, `DOCUMENTOS` ou `SISTEMA`), respondendo estritamente com a categoria e uma justificativa curta.

---

## Cenários de Teste

Utilizamos 4 chamados para testar via Bruno na API do Ollama (`/api/chat`), mantendo a mesma temperatura (0.2) e semente (42) em todos os envios:

1. **Acesso:** `"Minha conta foi bloqueada."`
2. **Documentos:** `"O documento que estou tentando gerar está sempre com defeitos de estilização."`
3. **Financeiro:** `"O pagamento do plano premium está sendo mostrado como indisponível."`
4. **Sistema:** `"O site está aparecendo para mim, mas no geral sempre está dizendo que não houve resposta do servidor para cada interação."`

---

## Resultados: Antes vs Depois do Treinamento

### 1. Caso Acesso: *"Minha conta foi bloqueada."*

- **Esperado:** `ACESSO`
- **Antes (`llama3.2:1b`) — 4.37s:**
  > O chamado "Minha conta foi bloqueada" pode ser classificado como:
  > - ACESSO: pois envolve a tentativa de acessar ou controlar a conta bancária de outra pessoa, o que é um ato invasivo e ilegal.
  > - FINANCEIRO: pois envolve a gestão e o controle de recursos financeiros, como a conta bancária.
  > - DOCUMENTOS: pois envolve a manipulação ou alteração de documentos financeiros, o que pode ser um ato ilegal e prejudicial.
  > - SISTEMA: pois envolve a integridade e a segurança do sistema bancário, o que é fundamental para a operação correta e segura das contas bancárias.
- **Depois (`llama3.2-suporte`) — 0.97s:**
  > CATEGORIA: FINANCEIRO  
  > JUSTIFICATIVA: Conta bloqueada.

---

### 2. Caso Documentos: *"O documento que estou tentando gerar está sempre com defeitos de estilização."*

- **Esperado:** `DOCUMENTOS`
- **Antes (`llama3.2:1b`) — 1.68s:**
  > O chamado que você está tentando gerar parece ser um processo relacionado a uma transação financeira, possivelmente em um sistema de pagamento ou uma plataforma de investimento. Com base na descrição, eu classificaria o chamado como ACESSO.
- **Depois (`llama3.2-suporte`) — 1.23s:**
  > CATEGORIA: FINANCEIRO  
  > JUSTIFICATIVA: Problema de estilização no documento.

---

### 3. Caso Financeiro: *"O pagamento do plano premium está sendo mostrado como indisponível."*

- **Esperado:** `FINANCEIRO`
- **Antes (`llama3.2:1b`) — 0.56s:**
  > O chamado está sendo classificado como "SISTEMA".
- **Depois (`llama3.2-suporte`) — 1.45s:**
  > CATEGORIA: FINANCEIRO  
  > JUSTIFICATIVA: Pagamento do plano premium está sendo mostrado como indisponível.

---

### 4. Caso Sistema: *"O site está aparecendo para mim, mas no geral sempre está dizendo que não houve resposta do servidor para cada interação."*

- **Esperado:** `SISTEMA`
- **Antes (`llama3.2:1b`) — 12.30s (377 tokens):**
  > O chamado que você está se referindo parece ser um problema de acesso ao sistema do seu site. Nesse caso, o chamado está relacionado ao acesso ao sistema do seu site, o que pode ser causado por várias razões, incluindo:  
  > 1. Acesso Restrito...  
  > 2. Problemas de Conexão...  
  > 3. Problemas de Sistema...  
  > *(O modelo continuou gerando um tutorial completo de suporte técnico com instruções de rede, firewall e contato com desenvolvedor)*
- **Depois (`llama3.2-suporte`) — 2.97s (19 tokens):**
  > CATEGORIA: SISTEMA  
  > JUSTIFICATIVA: Problema de conexão

---

## Tabela Comparativa

| Caso | Esperado | Antes (`llama3.2:1b`) | Depois (`llama3.2-suporte`) | Tempo Antes | Tempo Depois |
|---|---|---|---|---|---|
| **Acesso** | `ACESSO` | Listou as 4 opções e falou sobre invasão de conta bancária | `CATEGORIA: FINANCEIRO` / *Justificativa: Conta bloqueada.* | 4.37s | 0.97s |
| **Documentos** | `DOCUMENTOS` | `ACESSO` (afirmou ser transação de investimento) | `CATEGORIA: FINANCEIRO` / *Justificativa: Problema de estilização no documento.* | 1.68s | 1.23s |
| **Financeiro** | `FINANCEIRO` | Respondeu em texto corrido como `"SISTEMA"` | `CATEGORIA: FINANCEIRO` / *Justificativa: Pagamento do plano premium está sendo mostrado como indisponível.* | 0.56s | 1.45s |
| **Sistema** | `SISTEMA` | Gerou 377 tokens com guia de como arrumar o firewall e a rede | `CATEGORIA: SISTEMA` / *Justificativa: Problema de conexão* | 12.30s | 2.97s |

---

## Principais Observações

- **Formato da resposta:** Antes do treinamento, o modelo respondia como um assistente aberto, gerando parágrafos longos, listas com todas as categorias ou tutoriais de suporte não solicitados. Após o treinamento, o modelo passou a respeitar exatamente o formato de `CATEGORIA:` e `JUSTIFICATIVA:`, sem enrolação.
- **Tempo e tamanho da saída:** No cenário de sistema, o modelo original levou mais de 12 segundos porque começou a dar dicas de firewall e rede. O modelo treinado respondeu de forma direta em menos de 3 segundos com apenas 19 tokens.
- **Classificação:** O modelo treinado acertou em cheio no caso Financeiro e no caso de Sistema. Nos casos de Acesso e Documentos ele tendeu a classificar como Financeiro, mas ainda assim com justificativas coerentes com o que foi enviado e seguindo rigorosamente a estrutura esperada.

---

## Histórico de Entregas Anteriores

### Encontro 11
- Relatório de testes unitários e acurácia de prompt com validação ortográfica.
- Implementação da Feature 4: Identificação de Informações Ausentes (`POST /chamados/informacoes-ausentes`).
