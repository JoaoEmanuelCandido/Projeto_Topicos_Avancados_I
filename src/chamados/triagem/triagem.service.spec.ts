import { BadRequestException, ConflictException } from '@nestjs/common';
import type { ModeloProvider } from '../../ia/providers/modelo.provider';
import type { VetorizacaoService } from '../../rag/vetorizacao.service';
import type { TriagemRepository } from './triagem.repository';
import { TriagemService } from './triagem.service';
import type { ChamadoTriagemDetalhe } from './triagem.types';

describe('TriagemService', () => {
  function criarChamadoBase(
    overrides: Partial<ChamadoTriagemDetalhe> = {},
  ): ChamadoTriagemDetalhe {
    return {
      id: '11111111-1111-4111-8111-111111111111',
      textoOriginal: 'Erro ao confirmar matrícula no SIGAA.',
      estado: 'AGUARDANDO_COMPLEMENTACAO',
      motivoRevisaoHumana: null,
      revisadoPor: null,
      origemUltimaAlteracao: 'IA',
      criadoEm: '2026-12-06T12:00:00.000Z',
      atualizadoEm: '2026-12-06T12:00:00.000Z',
      revisadoEm: null,
      resultadoIa: {
        suficientes: false,
        informacoesAusentes: [
          {
            informacao: 'Mensagem de erro',
            motivo: 'Ajuda a identificar a causa.',
            pergunta: 'Qual mensagem de erro aparece?',
          },
        ],
        revisaoHumana: false,
      },
      resultadoRevisado: null,
      interacoes: [
        {
          id: '22222222-2222-4222-8222-222222222222',
          chamadoId: '11111111-1111-4111-8111-111111111111',
          tipo: 'PERGUNTA_IA',
          informacaoChave: 'mensagem de erro',
          conteudo: 'Mensagem de erro: Qual mensagem de erro aparece?',
          origem: 'IA',
          criadoEm: '2026-12-06T12:00:00.000Z',
        },
      ],
      ...overrides,
    };
  }

  function criarMocks() {
    const repository = {
      listar: jest.fn(),
      buscarPorId: jest.fn(),
      criar: jest.fn(),
      registrarComplementoEAtualizarAnalise: jest.fn(),
      registrarRevisao: jest.fn(),
    } as unknown as jest.Mocked<TriagemRepository>;

    const modelo: jest.Mocked<ModeloProvider> = {
      gerar: jest.fn(),
      gerarStream: jest.fn(),
      conversar: jest.fn(),
      analisarArquivo: jest.fn(),
    };

    const vetorizacao = {
      buscarTrechosSimilares: jest.fn().mockResolvedValue([]),
    } as unknown as VetorizacaoService;

    return {
      repository,
      modelo,
      vetorizacao,
      service: new TriagemService(repository, modelo, vetorizacao),
    };
  }

  it('cria chamado em AGUARDANDO_COMPLEMENTACAO quando faltam informações', async () => {
    const { repository, modelo, service } = criarMocks();
    modelo.gerar.mockResolvedValue({
      resposta: JSON.stringify({
        suficientes: false,
        informacoesAusentes: [
          {
            informacao: 'Mensagem de erro',
            motivo: 'Necessária para diagnóstico.',
            pergunta: 'Qual mensagem aparece na tela?',
          },
        ],
        revisaoHumana: false,
      }),
      modelo: 'teste',
    });
    repository.criar.mockImplementation(async (input) =>
      criarChamadoBase({
        textoOriginal: input.textoOriginal,
        estado: input.estado,
        resultadoIa: input.resultadoIa,
      }),
    );

    const criado = await service.criar(
      'Estou tentando confirmar minha matrícula no SIGAA e dá erro.',
    );

    expect(criado.estado).toBe('AGUARDANDO_COMPLEMENTACAO');
    expect(repository.criar).toHaveBeenCalledWith(
      expect.objectContaining({
        estado: 'AGUARDANDO_COMPLEMENTACAO',
      }),
    );
  });

  it('encaminha para AGUARDANDO_REVISAO_HUMANA quando a IA tenta solicitar senha', async () => {
    const { repository, modelo, service } = criarMocks();
    modelo.gerar.mockResolvedValue({
      resposta: JSON.stringify({
        suficientes: false,
        informacoesAusentes: [
          {
            informacao: 'Senha',
            motivo: 'Para testar login.',
            pergunta: 'Qual é a sua senha de acesso?',
          },
        ],
        revisaoHumana: false,
      }),
      modelo: 'teste',
    });
    repository.criar.mockImplementation(async (input) =>
      criarChamadoBase({
        estado: input.estado,
        resultadoIa: input.resultadoIa,
        motivoRevisaoHumana: input.motivoRevisaoHumana,
      }),
    );

    const criado = await service.criar(
      'Não consigo entrar no portal acadêmico desde ontem.',
    );

    expect(criado.estado).toBe('AGUARDANDO_REVISAO_HUMANA');
    expect(criado.resultadoIa).toBeNull();
    expect(criado.motivoRevisaoHumana).toContain('sensível');
  });

  it('evita perguntas repetidas durante complementação e envia para revisão se só houver repetidas', async () => {
    const { repository, modelo, service } = criarMocks();
    repository.buscarPorId.mockResolvedValue(criarChamadoBase());
    modelo.gerar.mockResolvedValue({
      resposta: JSON.stringify({
        suficientes: false,
        informacoesAusentes: [
          {
            informacao: 'Mensagem de erro',
            motivo: 'Repetida.',
            pergunta: 'Qual a mensagem de erro?',
          },
        ],
        revisaoHumana: false,
      }),
      modelo: 'teste',
    });
    repository.registrarComplementoEAtualizarAnalise.mockImplementation(
      async (input) =>
        criarChamadoBase({
          estado: input.estado,
          motivoRevisaoHumana: input.motivoRevisaoHumana,
        }),
    );

    const atualizado = await service.complementar(
      '11111111-1111-4111-8111-111111111111',
      'Ainda não sei o código exato, só aparece erro genérico.',
    );

    expect(atualizado.estado).toBe('AGUARDANDO_REVISAO_HUMANA');
    expect(atualizado.motivoRevisaoHumana).toContain('já haviam sido realizadas');
  });

  it('deduplica perguntas semelhantes como "Sistema utilizado (SIGAA)" quando "Sistema utilizado" já foi perguntado', async () => {
    const { repository, modelo, service } = criarMocks();
    repository.buscarPorId.mockResolvedValue(
      criarChamadoBase({
        interacoes: [
          {
            id: '22222222-2222-4222-8222-222222222222',
            chamadoId: '11111111-1111-4111-8111-111111111111',
            tipo: 'PERGUNTA_IA',
            informacaoChave: 'sistema utilizado',
            conteudo: 'Sistema utilizado: Qual sistema está sendo usado?',
            origem: 'IA',
            criadoEm: '2026-12-06T12:00:00.000Z',
          },
        ],
      }),
    );
    modelo.gerar.mockResolvedValue({
      resposta: JSON.stringify({
        suficientes: false,
        informacoesAusentes: [
          {
            informacao: 'Sistema utilizado (SIGAA)',
            motivo: 'Repetida com variação.',
            pergunta: 'Qual sistema foi utilizado?',
          },
        ],
        revisaoHumana: false,
      }),
      modelo: 'teste',
    });
    repository.registrarComplementoEAtualizarAnalise.mockImplementation(
      async (input) =>
        criarChamadoBase({
          estado: input.estado,
          motivoRevisaoHumana: input.motivoRevisaoHumana,
        }),
    );

    const atualizado = await service.complementar(
      '11111111-1111-4111-8111-111111111111',
      'O erro acontece na disciplina de Redes.',
    );

    expect(atualizado.estado).toBe('AGUARDANDO_REVISAO_HUMANA');
    expect(atualizado.motivoRevisaoHumana).toContain('já haviam sido realizadas');
  });

  it('mascara senha informada pelo usuário antes de enviar ao modelo e salvar no banco', async () => {
    const { repository, modelo, service } = criarMocks();
    modelo.gerar.mockResolvedValue({
      resposta: JSON.stringify({
        suficientes: false,
        informacoesAusentes: [
          {
            informacao: 'Mensagem de erro',
            motivo: 'Ajuda no diagnóstico.',
            pergunta: 'Qual mensagem aparece na tela?',
          },
        ],
        revisaoHumana: false,
      }),
      modelo: 'teste',
    });
    repository.criar.mockImplementation(async (input) =>
      criarChamadoBase({
        textoOriginal: input.textoOriginal,
        estado: input.estado,
        resultadoIa: input.resultadoIa,
        motivoRevisaoHumana: input.motivoRevisaoHumana,
      }),
    );

    const criado = await service.criar(
      'Não consigo entrar no portal. Minha senha é SENHA-FICTICIA-123 e aparece erro.',
    );

    expect(criado.textoOriginal).not.toContain('SENHA-FICTICIA-123');
    expect(criado.textoOriginal).toContain('[SEGREDO_REMOVIDO]');
    expect(modelo.gerar).toHaveBeenCalledWith(
      expect.objectContaining({
        mensagem: expect.not.stringContaining('SENHA-FICTICIA-123'),
      }),
    );
    expect(criado.estado).toBe('AGUARDANDO_REVISAO_HUMANA');
    expect(criado.motivoRevisaoHumana).toContain('mascarado');
  });

  it('extrai evidência multimodal de imagem e reanalisa o chamado', async () => {
    const { repository, modelo, service } = criarMocks();
    repository.buscarPorId.mockResolvedValue(criarChamadoBase());
    modelo.analisarArquivo.mockResolvedValue({
      resposta: 'Tela do SIGAA exibindo Erro 500 ao confirmar turma.',
      modelo: 'gemma3:4b',
    });
    modelo.gerar.mockResolvedValue({
      resposta: JSON.stringify({
        suficientes: true,
        informacoesAusentes: [],
        revisaoHumana: false,
      }),
      modelo: 'teste',
    });
    repository.registrarComplementoEAtualizarAnalise.mockImplementation(
      async (input) =>
        criarChamadoBase({
          estado: input.estado,
          resultadoIa: input.resultadoIa,
        }),
    );

    const arquivo = {
      originalname: 'erro.png',
      mimetype: 'image/png',
      buffer: Buffer.from('imagem-ficticia'),
    } as Express.Multer.File;

    const atualizado = await service.anexarEvidencia(
      '11111111-1111-4111-8111-111111111111',
      arquivo,
      'Print do erro',
    );

    expect(modelo.analisarArquivo).toHaveBeenCalled();
    expect(atualizado.estado).toBe('SUFICIENTE');
  });

  it('permite confirmar ou corrigir na revisão humana e impede complemento após finalizado', async () => {
    const { repository, service } = criarMocks();
    repository.buscarPorId.mockResolvedValue(
      criarChamadoBase({ estado: 'SUFICIENTE' }),
    );
    repository.registrarRevisao.mockResolvedValue(
      criarChamadoBase({
        estado: 'CORRIGIDO',
        revisadoPor: 'Maria Atendente',
      }),
    );

    const revisado = await service.revisar(
      '11111111-1111-4111-8111-111111111111',
      {
        acao: 'CORRIGIR',
        revisor: 'Maria Atendente',
        suficientes: true,
        observacao: 'Dados suficientes confirmados.',
      },
    );

    expect(revisado.estado).toBe('CORRIGIDO');

    repository.buscarPorId.mockResolvedValue(
      criarChamadoBase({ estado: 'CONFIRMADO' }),
    );

    await expect(
      service.complementar(
        '11111111-1111-4111-8111-111111111111',
        'Mais um detalhe',
      ),
    ).rejects.toBeInstanceOf(ConflictException);

    await expect(
      service.revisar('11111111-1111-4111-8111-111111111111', {
        acao: 'CORRIGIR',
        revisor: 'Maria Atendente',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
