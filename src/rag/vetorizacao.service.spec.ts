import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DatabaseService } from '../database/database.service';
import { VetorizacaoService } from './vetorizacao.service';

describe('VetorizacaoService', () => {
  let tempDir: string;
  const originalOutput = process.env.RAG_OUTPUT_DIR;
  const originalFetch = global.fetch;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'rag-vetor-'));
    await mkdir(tempDir, { recursive: true });
    process.env.RAG_OUTPUT_DIR = tempDir;
  });

  afterEach(async () => {
    process.env.RAG_OUTPUT_DIR = originalOutput;
    global.fetch = originalFetch;
    await rm(tempDir, { recursive: true, force: true });
  });

  function criarDatabaseMock() {
    const query = jest.fn().mockResolvedValue({ rows: [] });
    const release = jest.fn();
    const connect = jest.fn().mockResolvedValue({ query, release });

    return {
      database: { connect, query } as unknown as DatabaseService,
      clientQuery: query,
      release,
    };
  }

  it('gera embedding válido e persiste documentos e trechos em transação', async () => {
    await writeFile(
      join(tempDir, 'documentos.json'),
      JSON.stringify([
        {
          id: 'doc-1',
          titulo: 'acesso',
          origem: 'acesso.md',
          extensao: '.md',
          checksum: 'abc',
          processadoEm: '2026-01-01T00:00:00.000Z',
          quantidadeTrechos: 1,
        },
      ]),
      'utf8',
    );
    await writeFile(
      join(tempDir, 'trechos.jsonl'),
      `${JSON.stringify({
        id: 'doc-1-0',
        documentoId: 'doc-1',
        ordem: 0,
        texto: 'Use Esqueci minha senha.',
        origem: 'acesso.md',
        titulo: 'acesso',
      })}\n`,
      'utf8',
    );

    const vetor = Array.from({ length: 768 }, (_, i) => i * 0.001);
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ model: 'nomic-embed-text', embeddings: [vetor] }),
    }) as unknown as typeof fetch;

    const { database, clientQuery, release } = criarDatabaseMock();
    const service = new VetorizacaoService(database);

    const resultado = await service.executar();

    expect(resultado).toEqual({
      documentosProcessados: 1,
      trechosProcessados: 1,
      erros: [],
    });
    expect(clientQuery).toHaveBeenCalledWith('BEGIN');
    expect(clientQuery).toHaveBeenCalledWith('COMMIT');
    expect(release).toHaveBeenCalled();
  });

  it('rejeita embedding com dimensão incompatível sem interromper o relatório', async () => {
    await writeFile(
      join(tempDir, 'documentos.json'),
      JSON.stringify([
        {
          id: 'doc-1',
          titulo: 'acesso',
          origem: 'acesso.md',
          extensao: '.md',
          checksum: 'abc',
          processadoEm: '2026-01-01T00:00:00.000Z',
          quantidadeTrechos: 1,
        },
      ]),
      'utf8',
    );
    await writeFile(
      join(tempDir, 'trechos.jsonl'),
      `${JSON.stringify({
        id: 'doc-1-0',
        documentoId: 'doc-1',
        ordem: 0,
        texto: 'Conteúdo válido',
        origem: 'acesso.md',
        titulo: 'acesso',
      })}\n`,
      'utf8',
    );

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        model: 'outro-modelo',
        embeddings: [Array.from({ length: 512 }, () => 0.1)],
      }),
    }) as unknown as typeof fetch;

    const { database } = criarDatabaseMock();
    const service = new VetorizacaoService(database);

    const resultado = await service.executar();

    expect(resultado.trechosProcessados).toBe(0);
    expect(resultado.erros).toHaveLength(1);
    expect(resultado.erros[0].mensagem).toContain('Dimensão recebida: 512');
  });
});
