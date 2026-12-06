import { CommonModule } from '@angular/common';
import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import {
  type ChamadoTriagemDetalhe,
  type ChamadoTriagemResumo,
  type EstadoChamadoTriagem,
  type InformacaoAusente,
  TriagemChamadosService,
} from './triagem-chamados.service';

@Component({
  selector: 'app-triagem-chamados',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './triagem-chamados.component.html',
  styleUrl: './triagem-chamados.component.css',
})
export class TriagemChamadosComponent implements OnInit {
  private readonly service = inject(TriagemChamadosService);
  private abortController?: AbortController;

  readonly chamados = signal<ChamadoTriagemResumo[]>([]);
  readonly selecionado = signal<ChamadoTriagemDetalhe | null>(null);
  readonly carregandoLista = signal(false);
  readonly enviando = signal(false);
  readonly erro = signal<string | null>(null);
  readonly aviso = signal<string | null>(null);

  novoTexto = '';
  complementoTexto = '';
  observacaoAnexo = '';
  arquivoSelecionado: File | null = null;

  readonly modoCorrecao = signal(false);
  revisorNome = '';
  revisorObservacao = '';
  correcaoSuficientes = true;
  correcaoItens: InformacaoAusente[] = [];

  readonly chamadoFinalizado = computed(() => {
    const estado = this.selecionado()?.estado;
    return estado === 'CONFIRMADO' || estado === 'CORRIGIDO';
  });

  async ngOnInit(): Promise<void> {
    await this.carregarLista();
  }

  async carregarLista(): Promise<void> {
    this.carregandoLista.set(true);
    try {
      const lista = await this.service.listar();
      this.chamados.set(lista);
    } catch (error) {
      this.erro.set(this.extrairErro(error));
    } finally {
      this.carregandoLista.set(false);
    }
  }

  async selecionarChamado(id: string): Promise<void> {
    this.erro.set(null);
    this.aviso.set(null);
    this.modoCorrecao.set(false);
    try {
      const detalhe = await this.service.buscarPorId(id);
      this.selecionado.set(detalhe);
      this.prepararFormularioCorrecao(detalhe);
    } catch (error) {
      this.erro.set(this.extrairErro(error));
    }
  }

  async abrirChamado(): Promise<void> {
    const texto = this.novoTexto.trim();
    if (texto.length < 10) {
      this.erro.set('Descreva o chamado com pelo menos 10 caracteres úteis.');
      return;
    }

    await this.executarComCancelamento(async (signal) => {
      const criado = await this.service.criar(texto, signal);
      this.novoTexto = '';
      this.selecionado.set(criado);
      this.prepararFormularioCorrecao(criado);
      await this.carregarLista();
      this.aviso.set('Chamado analisado e registrado no PostgreSQL.');
    });
  }

  async enviarComplemento(): Promise<void> {
    const atual = this.selecionado();
    if (!atual) return;

    const texto = this.complementoTexto.trim();
    if (texto.length < 3) {
      this.erro.set('Informe ao menos 3 caracteres no complemento.');
      return;
    }

    await this.executarComCancelamento(async (signal) => {
      const atualizado = await this.service.complementar(
        atual.id,
        texto,
        signal,
      );
      this.complementoTexto = '';
      this.selecionado.set(atualizado);
      this.prepararFormularioCorrecao(atualizado);
      await this.carregarLista();
      this.aviso.set('Complemento salvo e chamado reanalisado.');
    });
  }

  onArquivoSelecionado(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.arquivoSelecionado = input.files?.[0] ?? null;
  }

  async enviarAnexo(): Promise<void> {
    const atual = this.selecionado();
    if (!atual || !this.arquivoSelecionado) {
      this.erro.set('Selecione uma imagem (PNG/JPEG/WebP) ou arquivo TXT.');
      return;
    }

    const arquivo = this.arquivoSelecionado;
    await this.executarComCancelamento(async (signal) => {
      const atualizado = await this.service.anexarArquivo(
        atual.id,
        arquivo,
        this.observacaoAnexo,
        signal,
      );
      this.arquivoSelecionado = null;
      this.observacaoAnexo = '';
      this.selecionado.set(atualizado);
      this.prepararFormularioCorrecao(atualizado);
      await this.carregarLista();
      this.aviso.set('Evidência do anexo extraída e incorporada à análise.');
    });
  }

  async confirmarResultadoIa(): Promise<void> {
    const atual = this.selecionado();
    if (!atual) return;

    const revisor = this.revisorNome.trim();
    if (revisor.length < 2) {
      this.erro.set('Informe o nome da pessoa revisora antes de confirmar.');
      return;
    }

    this.erro.set(null);
    this.aviso.set(null);
    this.enviando.set(true);
    try {
      const atualizado = await this.service.revisar(atual.id, {
        acao: 'CONFIRMAR',
        revisor,
        observacao: this.revisorObservacao.trim() || undefined,
      });
      this.selecionado.set(atualizado);
      this.modoCorrecao.set(false);
      await this.carregarLista();
      this.aviso.set('Resultado da IA confirmado por revisão humana.');
    } catch (error) {
      this.erro.set(this.extrairErro(error));
    } finally {
      this.enviando.set(false);
    }
  }

  abrirCorrecao(): void {
    const atual = this.selecionado();
    if (atual) {
      this.prepararFormularioCorrecao(atual);
    }
    this.modoCorrecao.set(true);
  }

  adicionarItemCorrecao(): void {
    this.correcaoSuficientes = false;
    this.correcaoItens = [
      ...this.correcaoItens,
      { informacao: '', motivo: '', pergunta: '' },
    ];
  }

  removerItemCorrecao(index: number): void {
    this.correcaoItens = this.correcaoItens.filter((_, i) => i !== index);
  }

  async salvarCorrecao(): Promise<void> {
    const atual = this.selecionado();
    if (!atual) return;

    const revisor = this.revisorNome.trim();
    if (revisor.length < 2) {
      this.erro.set('Informe o nome da pessoa revisora.');
      return;
    }

    this.erro.set(null);
    this.aviso.set(null);
    this.enviando.set(true);
    try {
      const atualizado = await this.service.revisar(atual.id, {
        acao: 'CORRIGIR',
        revisor,
        suficientes: this.correcaoSuficientes,
        informacoesAusentes: this.correcaoSuficientes
          ? []
          : this.correcaoItens,
        observacao: this.revisorObservacao.trim() || undefined,
      });
      this.selecionado.set(atualizado);
      this.modoCorrecao.set(false);
      await this.carregarLista();
      this.aviso.set('Correção humana registrada com sucesso.');
    } catch (error) {
      this.erro.set(this.extrairErro(error));
    } finally {
      this.enviando.set(false);
    }
  }

  cancelarRequisicao(): void {
    this.abortController?.abort();
  }

  labelEstado(estado: EstadoChamadoTriagem): string {
    const mapa: Record<EstadoChamadoTriagem, string> = {
      AGUARDANDO_COMPLEMENTACAO: 'Aguardando complementação',
      AGUARDANDO_REVISAO_HUMANA: 'Aguardando revisão humana',
      SUFICIENTE: 'Informações suficientes',
      CONFIRMADO: 'Confirmado',
      CORRIGIDO: 'Corrigido',
    };
    return mapa[estado];
  }

  private prepararFormularioCorrecao(detalhe: ChamadoTriagemDetalhe): void {
    const base = detalhe.resultadoRevisado ?? detalhe.resultadoIa;
    this.correcaoSuficientes = base?.suficientes ?? true;
    this.correcaoItens = base?.informacoesAusentes
      ? base.informacoesAusentes.map((item) => ({ ...item }))
      : [];
  }

  private async executarComCancelamento(
    acao: (signal: AbortSignal) => Promise<void>,
  ): Promise<void> {
    if (this.enviando()) return;

    this.erro.set(null);
    this.aviso.set(null);
    this.enviando.set(true);
    this.abortController = new AbortController();

    try {
      await acao(this.abortController.signal);
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') {
        this.aviso.set('Operação cancelada pelo usuário.');
      } else {
        this.erro.set(this.extrairErro(error));
      }
    } finally {
      this.enviando.set(false);
      this.abortController = undefined;
    }
  }

  private extrairErro(error: unknown): string {
    return error instanceof Error
      ? error.message
      : 'Ocorreu uma falha inesperada na comunicação com o backend.';
  }
}
