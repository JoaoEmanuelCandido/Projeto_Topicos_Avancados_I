CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS rag_documentos (
  id VARCHAR(64) PRIMARY KEY,
  titulo TEXT NOT NULL,
  origem TEXT NOT NULL UNIQUE,
  checksum VARCHAR(64),
  processado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS rag_trechos (
  id VARCHAR(96) PRIMARY KEY,
  documento_id VARCHAR(64) NOT NULL
    REFERENCES rag_documentos(id) ON DELETE CASCADE,
  ordem INTEGER NOT NULL,
  texto TEXT NOT NULL,
  origem TEXT NOT NULL,
  modelo_embedding TEXT NOT NULL,
  embedding vector(768) NOT NULL,
  vetorizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (documento_id, ordem)
);

CREATE TABLE IF NOT EXISTS chamados_triagem (
  id UUID PRIMARY KEY,
  texto_original TEXT NOT NULL,
  estado VARCHAR(40) NOT NULL,
  resultado_ia JSONB,
  resultado_revisado JSONB,
  motivo_revisao_humana TEXT,
  revisado_por TEXT,
  origem_ultima_alteracao VARCHAR(20) NOT NULL DEFAULT 'USUARIO',
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  revisado_em TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS chamados_interacoes (
  id UUID PRIMARY KEY,
  chamado_id UUID NOT NULL REFERENCES chamados_triagem(id) ON DELETE CASCADE,
  tipo VARCHAR(30) NOT NULL,
  informacao_chave TEXT,
  conteudo TEXT NOT NULL,
  origem VARCHAR(20) NOT NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chamados_interacoes_chamado_id
  ON chamados_interacoes (chamado_id, criado_em);
