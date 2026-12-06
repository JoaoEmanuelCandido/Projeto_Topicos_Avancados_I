import type { ResultadoInformacoesAusentes } from '../informacoes-ausentes';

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
