import {
  Injectable,
  InternalServerErrorException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { PoolClient } from 'pg';
import { DatabaseService } from '../database/database.service';
import {
  DocumentoCatalogado,
  RespostaEmbeddingOllama,
  ResultadoVetorizacao,
  TrechoDocumento,
  TrechoRecuperado,
} from './tipos';

@Injectable()
export class VetorizacaoService {
  private readonly ollamaUrl =
    process.env.OLLAMA_URL ??
    process.env.OLLAMA_BASE_URL ??
    'http://ollama:11434';
  private readonly modelo =
    process.env.EMBEDDING_MODEL ?? 'nomic-embed-text';
  private readonly dimensoes = Number(
    process.env.EMBEDDING_DIMENSIONS ?? 768,
  );
  private readonly diretorio =
    process.env.RAG_OUTPUT_DIR ?? '/app/data/rag';

  constructor(private readonly database: DatabaseService) {}

  async executar(): Promise<ResultadoVetorizacao> {
    const documentos = await this.lerDocumentos();
    const trechos = await this.lerTrechos();
    const client = await this.database.connect();
    const erros: ResultadoVetorizacao['erros'] = [];
    let processados = 0;

    try {
      await client.query('BEGIN');

      for (const documento of documentos) {
        await this.salvarDocumento(client, documento);
      }

      for (const trecho of trechos) {
        try {
          if (!trecho.texto || !trecho.texto.trim()) {
            throw new Error('Trecho vazio não pode ser vetorizado');
          }

          const embedding = await this.gerarEmbedding(trecho.texto);
          await this.salvarTrecho(client, trecho, embedding);
          processados += 1;
        } catch (error: unknown) {
          erros.push({
            trechoId: trecho.id,
            mensagem:
              error instanceof Error ? error.message : 'Falha desconhecida',
          });
        }
      }

      await client.query('COMMIT');
    } catch (error: unknown) {
      await client.query('ROLLBACK');
      throw new InternalServerErrorException(
        error instanceof Error
          ? error.message
          : 'Não foi possível executar a vetorização',
      );
    } finally {
      client.release();
    }

    return {
      documentosProcessados: documentos.length,
      trechosProcessados: processados,
      erros,
    };
  }

  async buscarTrechosSimilares(
    texto: string,
    limite = 3,
  ): Promise<TrechoRecuperado[]> {
    const consulta = texto.trim();
    if (!consulta) {
      return [];
    }

    try {
      const embedding = await this.gerarEmbedding(consulta);
      const vetor = `[${embedding.join(',')}]`;

      const { rows } = await this.database.query<{
        id: string;
        origem: string;
        titulo: string;
        texto: string;
        distancia: number;
      }>(
        `SELECT
          t.id,
          t.origem,
          d.titulo,
          t.texto,
          (t.embedding <=> $1::vector) AS distancia
         FROM rag_trechos t
         INNER JOIN rag_documentos d ON d.id = t.documento_id
         ORDER BY t.embedding <=> $1::vector
         LIMIT $2`,
        [vetor, limite],
      );

      return rows;
    } catch {
      return [];
    }
  }

  private async gerarEmbedding(texto: string): Promise<number[]> {
    const resposta = await fetch(`${this.ollamaUrl}/api/embed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: this.modelo, input: texto }),
    });

    if (!resposta.ok) {
      throw new Error(`Ollama respondeu com HTTP ${resposta.status}`);
    }

    const corpo = (await resposta.json()) as RespostaEmbeddingOllama;
    const embedding = corpo.embeddings?.[0];

    if (!Array.isArray(embedding)) {
      throw new Error('Ollama não retornou um embedding');
    }
    if (embedding.length !== this.dimensoes) {
      throw new Error(
        `Dimensão recebida: ${embedding.length}; esperada: ${this.dimensoes}`,
      );
    }
    if (!embedding.every(Number.isFinite)) {
      throw new Error('O embedding contém valores inválidos');
    }

    return embedding;
  }

  private async salvarDocumento(
    client: PoolClient,
    documento: DocumentoCatalogado,
  ): Promise<void> {
    await client.query(
      `INSERT INTO rag_documentos
        (id, titulo, origem, checksum, processado_em)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (id) DO UPDATE SET
         titulo = EXCLUDED.titulo,
         origem = EXCLUDED.origem,
         checksum = EXCLUDED.checksum,
         processado_em = EXCLUDED.processado_em`,
      [
        documento.id,
        documento.titulo,
        documento.origem,
        documento.checksum,
        documento.processadoEm,
      ],
    );
  }

  private async salvarTrecho(
    client: PoolClient,
    trecho: TrechoDocumento,
    embedding: number[],
  ): Promise<void> {
    const vetor = `[${embedding.join(',')}]`;

    await client.query(
      `INSERT INTO rag_trechos
        (id, documento_id, ordem, texto, origem,
         modelo_embedding, embedding)
       VALUES ($1, $2, $3, $4, $5, $6, $7::vector)
       ON CONFLICT (id) DO UPDATE SET
         texto = EXCLUDED.texto,
         origem = EXCLUDED.origem,
         modelo_embedding = EXCLUDED.modelo_embedding,
         embedding = EXCLUDED.embedding,
         vetorizado_em = NOW()`,
      [
        trecho.id,
        trecho.documentoId,
        trecho.ordem,
        trecho.texto,
        trecho.origem,
        this.modelo,
        vetor,
      ],
    );
  }

  private async lerDocumentos(): Promise<DocumentoCatalogado[]> {
    try {
      const conteudo = await readFile(
        join(this.diretorio, 'documentos.json'),
        'utf8',
      );
      return JSON.parse(conteudo) as DocumentoCatalogado[];
    } catch {
      throw new ServiceUnavailableException(
        'Catálogo de ingestão não encontrado; execute POST /rag/ingestao antes',
      );
    }
  }

  private async lerTrechos(): Promise<TrechoDocumento[]> {
    try {
      const conteudo = await readFile(
        join(this.diretorio, 'trechos.jsonl'),
        'utf8',
      );
      return conteudo
        .split('\n')
        .filter((linha) => linha.trim())
        .map((linha) => JSON.parse(linha) as TrechoDocumento);
    } catch {
      throw new ServiceUnavailableException(
        'Arquivo de trechos não encontrado; execute POST /rag/ingestao antes',
      );
    }
  }
}
