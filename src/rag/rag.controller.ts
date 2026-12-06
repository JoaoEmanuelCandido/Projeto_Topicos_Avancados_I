import { Controller, Get, HttpCode, Post } from '@nestjs/common';
import { IngestaoService } from './ingestao.service';
import { VetorizacaoService } from './vetorizacao.service';

@Controller('rag')
export class RagController {
  constructor(
    private readonly ingestao: IngestaoService,
    private readonly vetorizacao: VetorizacaoService,
  ) {}

  @Post('ingestao')
  @HttpCode(200)
  executarIngestao() {
    return this.ingestao.executar();
  }

  @Get('ingestao/status')
  statusIngestao() {
    return this.ingestao.status();
  }

  @Post('vetorizacao')
  @HttpCode(200)
  executarVetorizacao() {
    return this.vetorizacao.executar();
  }
}
