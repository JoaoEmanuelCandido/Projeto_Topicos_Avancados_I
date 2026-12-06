import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ChamadosModule } from './chamados/chamados.module';
import { ConversasModule } from './conversas/conversas.module';
import { DatabaseModule } from './database/database.module';
import { IaModule } from './ia/ia.module';
import { RagModule } from './rag/rag.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
    }),
    DatabaseModule,
    IaModule,
    RagModule,
    ChamadosModule,
    ConversasModule,
  ],
})
export class AppModule {}
