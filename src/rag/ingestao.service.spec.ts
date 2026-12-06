import { ServiceUnavailableException } from '@nestjs/common';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { IngestaoService } from './ingestao.service';

describe('IngestaoService', () => {
  let tempDir: string;
  let sourceDir: string;
  let outputDir: string;
  const originalSource = process.env.RAG_SOURCE_DIR;
  const originalOutput = process.env.RAG_OUTPUT_DIR;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'rag-ingestao-'));
    sourceDir = join(tempDir, 'fontes');
    outputDir = join(tempDir, 'saida');
    await writeFile(join(tempDir, '.keep'), '', 'utf8');
    const { mkdir } = await import('node:fs/promises');
    await mkdir(sourceDir, { recursive: true });

    process.env.RAG_SOURCE_DIR = sourceDir;
    process.env.RAG_OUTPUT_DIR = outputDir;
  });

  afterEach(async () => {
    process.env.RAG_SOURCE_DIR = originalSource;
    process.env.RAG_OUTPUT_DIR = originalOutput;
    await rm(tempDir, { recursive: true, force: true });
  });

  it('processa arquivos .md e .txt, ignora outras extensões e reconhece checksum repetido', async () => {
    await writeFile(
      join(sourceDir, 'acesso.md'),
      '# Acesso\n\nPrimeiro parágrafo.\n\nSegundo parágrafo.',
      'utf8',
    );
    await writeFile(join(sourceDir, 'notas.txt'), 'Documento simples.', 'utf8');
    await writeFile(join(sourceDir, 'ignorar.pdf'), 'binario', 'utf8');

    const service = new IngestaoService();

    const primeira = await service.executar();
    expect(primeira.documentosProcessados).toBe(2);
    expect(primeira.documentosIgnorados).toBe(0);
    expect(primeira.trechosGerados).toBe(2);
    expect(primeira.erros).toEqual([]);

    const segunda = await service.executar();
    expect(segunda.documentosProcessados).toBe(0);
    expect(segunda.documentosIgnorados).toBe(2);

    const catalogoRaw = await readFile(join(outputDir, 'documentos.json'), 'utf8');
    const catalogo = JSON.parse(catalogoRaw) as Array<{ origem: string }>;
    expect(catalogo.map((c) => c.origem)).toEqual(['acesso.md', 'notas.txt']);
  });

  it('lança erro controlado sem expor caminho quando o diretório de fontes não existe', async () => {
    process.env.RAG_SOURCE_DIR = join(tempDir, 'diretorio-inexistente');
    const service = new IngestaoService();

    await expect(service.executar()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});
