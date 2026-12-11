# Central de Triagem Acadêmica

Projeto final de Tópicos Avançados I feito por Robério Batista e João Emanuel.

A ideia do sistema é ajudar na triagem de chamados acadêmicos que chegam incompletos. Quando um chamado é aberto, o backend consulta a IA local (Ollama) com apoio da base de conhecimento no PostgreSQL (`pgvector`) para apontar o que ainda falta informar antes do atendimento. O usuário pode complementar com texto ou anexos (imagem ou `.txt`) sem a IA ficar repetindo perguntas já feitas, e no final uma pessoa revisa para confirmar ou corrigir o resultado.

## O que tem no projeto

- **Triagem de chamados:** tela principal no Angular para abrir chamados, acompanhar o histórico, enviar complementos ou anexos (PNG, JPEG, WebP ou TXT até 5 MB) e fazer a revisão humana (confirmar ou corrigir).
- **Chat com streaming:** segunda aba no frontend para conversar direto com o modelo local recebendo a resposta aos poucos, com botão para cancelar.
- **RAG com `pgvector`:** lê os arquivos `.md` e `.txt` da pasta `base-conhecimento/`, gera embeddings com `nomic-embed-text` e usa os trechos mais parecidos como apoio na triagem.
- **Outros endpoints na API:** classificação de chamados em 5 categorias (`ACESSO`, `FINANCEIRO`, `MATRICULA`, `DOCUMENTOS`, `OUTROS`), análise isolada de informações ausentes, chat em memória (`/conversas`, expira em 30 min) e um ambiente separado de fine-tuning LoRA em `src/treinamento/`.

## Stack

- Angular 22 (`http://localhost:4200`)
- NestJS 10 / Node 20 (`http://localhost:3000`)
- PostgreSQL 16 + `pgvector` (`localhost:5432`)
- Ollama (`localhost:11434`) usando `gemma3:4b` e `nomic-embed-text`
- Docker Compose

## Como rodar

1. Suba os containers:

```bash
docker compose up -d --build
```

Se precisar ajustar `LOCAL_UID`/`LOCAL_GID` ou usar o container opcional `trainer` (que pede `HF_TOKEN`), copie `.env.example` para `.env`.

2. Baixe os modelos usados pelo backend (já configurados no `compose.yaml`):

```bash
docker compose exec ollama ollama pull gemma3:4b
docker compose exec ollama ollama pull nomic-embed-text
```

3. (Opcional) Carregue e vetorize os arquivos de `base-conhecimento/` para ativar o apoio do RAG:

```bash
curl -X POST http://localhost:3000/rag/ingestao
curl -X POST http://localhost:3000/rag/vetorizacao
```

4. Acesse o frontend em `http://localhost:4200`. Para testar as rotas diretamente, há uma coleção pronta na pasta `bruno/`.

## Estrutura das pastas

- `src/`: API NestJS (`chamados`, `rag`, `ia`, `conversas`, `database` e `treinamento`)
- `frontend/`: projeto Angular
- `database/init.sql`: criação das tabelas e da extensão `vector`
- `base-conhecimento/`: arquivos de apoio usados no RAG (`acesso.md`, `financeiro.md`, `documentos.txt`, `checklist-diagnostico.md`)
- `bruno/`: coleção de requisições para testar a API localmente
- `compose.yaml`: serviços do Docker Compose (`postgres`, `ollama`, `backend`, `frontend` e profile `training`)

## Rotas principais

**Triagem (`/chamados/triagem`)**
- `GET /chamados/triagem`: lista os chamados salvos
- `GET /chamados/triagem/:id`: detalhes do chamado, resposta da IA, revisão e histórico
- `POST /chamados/triagem`: abre um novo chamado e faz a primeira análise
- `POST /chamados/triagem/:id/complementar`: adiciona complemento em texto e reanalisa
- `POST /chamados/triagem/:id/anexo`: envia imagem (PNG/JPEG/WebP) ou TXT (`arquivo` + `observacao` opcional) e reanalisa
- `POST /chamados/triagem/:id/revisao`: registra confirmação (`CONFIRMAR`) ou correção (`CORRIGIR`)

**Classificação e RAG**
- `POST /chamados/classificar`: classifica o texto em uma das 5 categorias
- `POST /chamados/informacoes-ausentes`: analisa informações faltantes sem salvar no banco
- `POST /rag/ingestao` | `GET /rag/ingestao/status` | `POST /rag/vetorizacao`

**IA e Conversas**
- `POST /ia/responder` | `POST /ia/responder-stream` | `POST /ia/analisar-arquivo`
- `POST /conversas` | `POST /conversas/:sessionId/mensagens` | `GET /conversas/:sessionId/mensagens` | `DELETE /conversas/:sessionId`

## Testes e build

```bash
# Testes unitários do backend (Jest, roda sem precisar do Ollama ou Postgres)
docker compose run --rm --no-deps backend npm test

# Build do backend e do frontend
docker compose run --rm --no-deps backend npm run build
docker compose run --rm --no-deps frontend npm run build

# Avaliação do classificador com o Ollama rodando
docker compose exec backend npm run avaliar:chamados
```

## Observações

- O frontend fala só com o backend NestJS (`localhost:3000`); o Postgres e o Ollama ficam na rede do Docker.
- Se alguém mandar senha, token ou código de autenticação no texto, o backend mascara para `[SEGREDO_REMOVIDO]` antes de enviar para o modelo ou salvar no banco, e marca o chamado para revisão humana.
- A resposta da IA passa por validação de JSON e é bloqueada se pedir dados sensíveis (como senha, token ou CPF completo).
- Nos anexos, só o texto extraído pela IA é salvo no histórico; o arquivo em si não vai para o banco.
- Não há login/autenticação no projeto (o nome do revisor é digitado manualmente na tela) e o histórico de `/conversas` fica apenas em memória por 30 minutos.
