import { Injectable } from '@angular/core';

export type EstadoChamadoTriagem =
  | 'AGUARDANDO_COMPLEMENTACAO'
  | 'AGUARDANDO_REVISAO_HUMANA'
  | 'SUFICIENTE'
  | 'CONFIRMADO'
  | 'CORRIGIDO';

export type OrigemAlteracao = 'USUARIO' | 'IA' | 'REVISOR';

export type TipoInteracao =
  | 'PERGUNTA_IA'
  | 'COMPLEMENTO_USUARIO'
  | 'ANEXO_MULTIMODAL'
  | 'REVISAO_HUMANA';

export interface InformacaoAusente {
  informacao: string;
  motivo: string;
  pergunta: string;
}

export interface ResultadoInformacoesAusentes {
  suficientes: boolean;
  informacoesAusentes: InformacaoAusente[];
  revisaoHumana: boolean;
}

export interface ChamadoInteracao {
  id: string;
  chamadoId: string;
  tipo: TipoInteracao;
  informacaoChave: string | null;
  conteudo: string;
  origem: OrigemAlteracao;
  criadoEm: string;
}

export interface ChamadoTriagemResumo {
  id: string;
  textoOriginal: string;
  estado: EstadoChamadoTriagem;
  motivoRevisaoHumana: string | null;
  revisadoPor: string | null;
  origemUltimaAlteracao: OrigemAlteracao;
  criadoEm: string;
  atualizadoEm: string;
  revisadoEm: string | null;
}

export interface ChamadoTriagemDetalhe extends ChamadoTriagemResumo {
  resultadoIa: ResultadoInformacoesAusentes | null;
  resultadoRevisado: ResultadoInformacoesAusentes | null;
  interacoes: ChamadoInteracao[];
}

export interface RevisaoPayload {
  acao: 'CONFIRMAR' | 'CORRIGIR';
  revisor: string;
  suficientes?: boolean;
  informacoesAusentes?: InformacaoAusente[];
  observacao?: string;
}

@Injectable({ providedIn: 'root' })
export class TriagemChamadosService {
  private readonly baseUrl = 'http://localhost:3000/chamados/triagem';

  async listar(): Promise<ChamadoTriagemResumo[]> {
    const response = await fetch(this.baseUrl);
    return this.tratarResposta<ChamadoTriagemResumo[]>(response);
  }

  async buscarPorId(id: string): Promise<ChamadoTriagemDetalhe> {
    const response = await fetch(`${this.baseUrl}/${encodeURIComponent(id)}`);
    return this.tratarResposta<ChamadoTriagemDetalhe>(response);
  }

  async criar(
    texto: string,
    signal?: AbortSignal,
  ): Promise<ChamadoTriagemDetalhe> {
    const response = await fetch(this.baseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ texto }),
      signal,
    });
    return this.tratarResposta<ChamadoTriagemDetalhe>(response);
  }

  async complementar(
    id: string,
    complemento: string,
    signal?: AbortSignal,
  ): Promise<ChamadoTriagemDetalhe> {
    const response = await fetch(
      `${this.baseUrl}/${encodeURIComponent(id)}/complementar`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ complemento }),
        signal,
      },
    );
    return this.tratarResposta<ChamadoTriagemDetalhe>(response);
  }

  async anexarArquivo(
    id: string,
    arquivo: File,
    observacao?: string,
    signal?: AbortSignal,
  ): Promise<ChamadoTriagemDetalhe> {
    const formData = new FormData();
    formData.append('arquivo', arquivo);
    if (observacao && observacao.trim()) {
      formData.append('observacao', observacao.trim());
    }

    const response = await fetch(
      `${this.baseUrl}/${encodeURIComponent(id)}/anexo`,
      {
        method: 'POST',
        body: formData,
        signal,
      },
    );
    return this.tratarResposta<ChamadoTriagemDetalhe>(response);
  }

  async revisar(
    id: string,
    payload: RevisaoPayload,
  ): Promise<ChamadoTriagemDetalhe> {
    const response = await fetch(
      `${this.baseUrl}/${encodeURIComponent(id)}/revisao`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
    );
    return this.tratarResposta<ChamadoTriagemDetalhe>(response);
  }

  private async tratarResposta<T>(response: Response): Promise<T> {
    if (response.ok) {
      return (await response.json()) as T;
    }

    let mensagem = `Erro HTTP ${response.status}`;
    try {
      const corpo = (await response.json()) as {
        message?: string | string[];
      };
      if (Array.isArray(corpo.message)) {
        mensagem = corpo.message.join(' | ');
      } else if (typeof corpo.message === 'string' && corpo.message.trim()) {
        mensagem = corpo.message;
      }
    } catch {
      // mantém mensagem padrão quando o corpo não é JSON
    }

    throw new Error(mensagem);
  }
}
