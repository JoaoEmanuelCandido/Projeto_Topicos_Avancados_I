import { Module } from '@nestjs/common';
import { IaModule } from '../ia/ia.module';
import { RagModule } from '../rag/rag.module';
import { AvaliadorClassificacaoService } from './avaliacao/avaliador-classificacao.service';
import { ChamadosController } from './chamados.controller';
import { ChamadosService } from './chamados.service';
import { TriagemController } from './triagem/triagem.controller';
import { TriagemRepository } from './triagem/triagem.repository';
import { TriagemService } from './triagem/triagem.service';

@Module({
  imports: [IaModule, RagModule],
  controllers: [ChamadosController, TriagemController],
  providers: [
    ChamadosService,
    AvaliadorClassificacaoService,
    TriagemService,
    TriagemRepository,
  ],
  exports: [AvaliadorClassificacaoService],
})
export class ChamadosModule {}
