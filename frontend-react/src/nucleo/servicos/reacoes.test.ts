import { DURACAO_REACAO_MS, encerrarReacao, reagir, REACOES, useReacao } from './reacoes';

describe('bus de reações do Perdidinho', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    encerrarReacao();
  });
  afterEach(() => {
    encerrarReacao();
    vi.useRealTimers();
  });

  it('mapeia cada situação do catálogo para um humor e um gesto', () => {
    expect(REACOES.fichaLancada).toEqual({ humor: 'feliz', gesto: 'sim' });
    expect(REACOES.fichaEnviada).toEqual({ humor: 'feliz', gesto: 'sim' });
    expect(REACOES.fichaDevolvida).toEqual({ humor: 'explicando', gesto: 'sim' });
    expect(REACOES.pagamentoConfirmado).toEqual({ humor: 'aliviado', gesto: 'suspiro' });
    expect(REACOES.comprovanteAnexado).toEqual({ humor: 'feliz', gesto: 'sim' });
    expect(REACOES.erroAoSalvar).toEqual({ humor: 'envergonhado', gesto: 'encolher' });
    expect(REACOES.reconectou).toEqual({ humor: 'aliviado', gesto: 'suspiro' });
    expect(REACOES.dataCorrigida).toEqual({ humor: 'feliz', gesto: 'sim' });
    expect(REACOES.excluido).toEqual({ humor: 'explicando', gesto: 'sim' });
    expect(REACOES.exclusaoRecusada).toEqual({ humor: 'explicando', gesto: 'nao' });
    expect(REACOES.buscaSemResultado).toEqual({ humor: 'envergonhado', gesto: 'encolher' });
  });

  it('nenhuma reação comemora, fica triste/chora ou se surpreende; excluir nunca é feliz', () => {
    for (const { humor } of Object.values(REACOES)) expect(['comemorando', 'triste', 'chorando', 'surpreso']).not.toContain(humor);
    expect(REACOES.excluido.humor).not.toBe('feliz');
  });

  it('volta ao humor de base em no máximo 1,5 s', () => {
    expect(DURACAO_REACAO_MS).toBeLessThanOrEqual(1500);
    reagir('pagamentoConfirmado');
    expect(useReacao.getState().atual).toMatchObject({ situacao: 'pagamentoConfirmado', humor: 'aliviado', gesto: 'suspiro' });
    vi.advanceTimersByTime(DURACAO_REACAO_MS - 1);
    expect(useReacao.getState().atual).not.toBeNull();
    vi.advanceTimersByTime(1);
    expect(useReacao.getState().atual).toBeNull();
  });

  it('uma reação por vez: a nova substitui a anterior (chave nova) e o prazo recomeça', () => {
    reagir('fichaLancada');
    const primeira = useReacao.getState().atual!.chave;
    vi.advanceTimersByTime(1000);
    reagir('erroAoSalvar');
    const atual = useReacao.getState().atual!;
    expect(atual.humor).toBe('envergonhado');
    expect(atual.chave).not.toBe(primeira);
    vi.advanceTimersByTime(1000); // a primeira já teria vencido; a segunda continua
    expect(useReacao.getState().atual?.humor).toBe('envergonhado');
    vi.advanceTimersByTime(500);
    expect(useReacao.getState().atual).toBeNull();
  });

  it('a mesma situação pedida duas vezes seguidas (dois ajudantes, StrictMode) é uma reação só', () => {
    reagir('reconectou');
    const chave = useReacao.getState().atual!.chave;
    reagir('reconectou');
    expect(useReacao.getState().atual!.chave).toBe(chave);
    vi.advanceTimersByTime(DURACAO_REACAO_MS);
    reagir('reconectou');
    expect(useReacao.getState().atual!.chave).not.toBe(chave);
  });
});
