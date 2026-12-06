import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { DatabaseService } from '../../database/database.service';
import type { ResultadoInformacoesAusentes } from '../informacoes-ausentes';
import type {
  ChamadoInteracao,
  ChamadoTriagemDetalhe,
  ChamadoTriagemResumo,
  EstadoChamadoTriagem,
  OrigemAlteracao,
  TipoInteracao,
} from './triagem.types';

interface ChamadoTriagemRow {
  id: string;
  texto_original: string;
  estado: EstadoChamadoTriagem;
  resultado_ia: ResultadoInformacoesAusentes | null;
  resultado_revisado: ResultadoInformacoesAusentes | null;
  motivo_revisao_humana: string | null;
  revisado_por: string | null;
  origem_ultima_alteracao: OrigemAlteracao;
  criado_em: Date | string;
  atualizado_em: Date | string;
  revisado_em: Date | string | null;
}

interface ChamadoInteracaoRow {
  id: string;
  chamado_id: string;
  tipo: TipoInteracao;
  informacao_chave: string | null;
  conteudo: string;
  origem: OrigemAlteracao;
  criado_em: Date | string;
}

export interface NovaInteracaoInput {
  tipo: TipoInteracao;
  informacaoChave: string | null;
  conteudo: string;
  origem: OrigemAlteracao;
}

export interface CriarChamadoInput {
  textoOriginal: string;
  estado: EstadoChamadoTriagem;
  resultadoIa: ResultadoInformacoesAusentes | null;
  motivoRevisaoHumana: string | null;
  origemUltimaAlteracao: OrigemAlteracao;
  interacoesIniciais: NovaInteracaoInput[];
}

export interface AtualizarAnaliseInput {
  chamadoId: string;
  estado: EstadoChamadoTriagem;
  resultadoIa: ResultadoInformacoesAusentes | null;
  motivoRevisaoHumana: string | null;
  origemUltimaAlteracao: OrigemAlteracao;
  novasInteracoes: NovaInteracaoInput[];
}

export interface RegistrarRevisaoInput {
  chamadoId: string;
  estado: 'CONFIRMADO' | 'CORRIGIDO';
  resultadoRevisado: ResultadoInformacoesAusentes;
  revisadoPor: string;
  observacao?: string;
}

@Injectable()
export class TriagemRepository {
  constructor(private readonly database: DatabaseService) {}

  async listar(): Promise<ChamadoTriagemResumo[]> {
    const { rows } = await this.database.query<ChamadoTriagemRow>(
      `SELECT
        id,
        texto_original,
        estado,
        motivo_revisao_humana,
        revisado_por,
        origem_ultima_alteracao,
        criado_em,
        atualizado_em,
        revisado_em
       FROM chamados_triagem
       ORDER BY atualizado_em DESC
       LIMIT 50`,
    );

    return rows.map((row) => this.mapearResumo(row));
  }

  async buscarPorId(id: string): Promise<ChamadoTriagemDetalhe | null> {
    const { rows } = await this.database.query<ChamadoTriagemRow>(
      `SELECT
        id,
        texto_original,
        estado,
        resultado_ia,
        resultado_revisado,
        motivo_revisao_humana,
        revisado_por,
        origem_ultima_alteracao,
        criado_em,
        atualizado_em,
        revisado_em
       FROM chamados_triagem
       WHERE id = $1`,
      [id],
    );

    if (rows.length === 0) {
      return null;
    }

    const interacoesResult = await this.database.query<ChamadoInteracaoRow>(
      `SELECT
        id,
        chamado_id,
        tipo,
        informacao_chave,
        conteudo,
        origem,
        criado_em
       FROM chamados_interacoes
       WHERE chamado_id = $1
       ORDER BY criado_em ASC`,
      [id],
    );

    return this.mapearDetalhe(rows[0], interacoesResult.rows);
  }

  async criar(input: CriarChamadoInput): Promise<ChamadoTriagemDetalhe> {
    const id = randomUUID();
    const client = await this.database.connect();

    try {
      await client.query('BEGIN');

      await client.query(
        `INSERT INTO chamados_triagem (
          id,
          texto_original,
          estado,
          resultado_ia,
          motivo_revisao_humana,
          origem_ultima_alteracao
        ) VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          id,
          input.textoOriginal,
          input.estado,
          input.resultadoIa ? JSON.stringify(input.resultadoIa) : null,
          input.motivoRevisaoHumana,
          input.origemUltimaAlteracao,
        ],
      );

      for (const interacao of input.interacoesIniciais) {
        await this.inserirInteracao(client, id, interacao);
      }

      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }

    const criado = await this.buscarPorId(id);
    if (!criado) {
      throw new Error('Falha ao recarregar chamado recém-criado');
    }
    return criado;
  }

  async registrarComplementoEAtualizarAnalise(
    input: AtualizarAnaliseInput,
  ): Promise<ChamadoTriagemDetalhe> {
    const client = await this.database.connect();

    try {
      await client.query('BEGIN');

      for (const interacao of input.novasInteracoes) {
        await this.inserirInteracao(client, input.chamadoId, interacao);
      }

      await client.query(
        `UPDATE chamados_triagem
         SET
           estado = $2,
           resultado_ia = $3,
           motivo_revisao_humana = $4,
           origem_ultima_alteracao = $5,
           atualizado_em = NOW()
         WHERE id = $1`,
        [
          input.chamadoId,
          input.estado,
          input.resultadoIa ? JSON.stringify(input.resultadoIa) : null,
          input.motivoRevisaoHumana,
          input.origemUltimaAlteracao,
        ],
      );

      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }

    const atualizado = await this.buscarPorId(input.chamadoId);
    if (!atualizado) {
      throw new Error('Chamado não encontrado após atualização');
    }
    return atualizado;
  }

  async registrarRevisao(
    input: RegistrarRevisaoInput,
  ): Promise<ChamadoTriagemDetalhe> {
    const client = await this.database.connect();

    try {
      await client.query('BEGIN');

      await client.query(
        `UPDATE chamados_triagem
         SET
           estado = $2,
           resultado_revisado = $3,
           revisado_por = $4,
           origem_ultima_alteracao = 'REVISOR',
           revisado_em = NOW(),
           atualizado_em = NOW()
         WHERE id = $1`,
        [
          input.chamadoId,
          input.estado,
          JSON.stringify(input.resultadoRevisado),
          input.revisadoPor,
        ],
      );

      const resumoInteracao = input.observacao
        ? `${input.estado} por ${input.revisadoPor}: ${input.observacao}`
        : `${input.estado} por ${input.revisadoPor}`;

      await this.inserirInteracao(client, input.chamadoId, {
        tipo: 'REVISAO_HUMANA',
        informacaoChave: null,
        conteudo: resumoInteracao,
        origem: 'REVISOR',
      });

      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }

    const atualizado = await this.buscarPorId(input.chamadoId);
    if (!atualizado) {
      throw new Error('Chamado não encontrado após revisão');
    }
    return atualizado;
  }

  private async inserirInteracao(
    client: PoolClient,
    chamadoId: string,
    interacao: NovaInteracaoInput,
  ): Promise<void> {
    await client.query(
      `INSERT INTO chamados_interacoes (
        id,
        chamado_id,
        tipo,
        informacao_chave,
        conteudo,
        origem
      ) VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        randomUUID(),
        chamadoId,
        interacao.tipo,
        interacao.informacaoChave,
        interacao.conteudo,
        interacao.origem,
      ],
    );
  }

  private mapearResumo(row: ChamadoTriagemRow): ChamadoTriagemResumo {
    return {
      id: row.id,
      textoOriginal: row.texto_original,
      estado: row.estado,
      motivoRevisaoHumana: row.motivo_revisao_humana,
      revisadoPor: row.revisado_por,
      origemUltimaAlteracao: row.origem_ultima_alteracao,
      criadoEm: this.toIso(row.criado_em),
      atualizadoEm: this.toIso(row.atualizado_em),
      revisadoEm: row.revisado_em ? this.toIso(row.revisado_em) : null,
    };
  }

  private mapearDetalhe(
    row: ChamadoTriagemRow,
    interacoes: ChamadoInteracaoRow[],
  ): ChamadoTriagemDetalhe {
    return {
      ...this.mapearResumo(row),
      resultadoIa: row.resultado_ia,
      resultadoRevisado: row.resultado_revisado,
      interacoes: interacoes.map((item) => this.mapearInteracao(item)),
    };
  }

  private mapearInteracao(row: ChamadoInteracaoRow): ChamadoInteracao {
    return {
      id: row.id,
      chamadoId: row.chamado_id,
      tipo: row.tipo,
      informacaoChave: row.informacao_chave,
      conteudo: row.conteudo,
      origem: row.origem,
      criadoEm: this.toIso(row.criado_em),
    };
  }

  private toIso(valor: Date | string): string {
    return valor instanceof Date ? valor.toISOString() : new Date(valor).toISOString();
  }
}
