import { aoAlterarDados, api, ErroHttp, mensagemDeErro, TEMPO_LIMITE_MS } from './api';

/** fetch que só responde quando o sinal é abortado (internet travada). */
function fetchTravado() {
  return vi.fn((_url: string, init: RequestInit) => new Promise<Response>((_, rejeitar) => {
    init.signal?.addEventListener('abort', () => rejeitar(new DOMException('abortado', 'AbortError')));
  }));
}

describe('api: tempo limite', () => {
  const original = (AbortSignal as unknown as { any?: unknown }).any;
  afterEach(() => {
    vi.useRealTimers();
    Object.defineProperty(AbortSignal, 'any', { value: original, configurable: true, writable: true });
  });

  it('sem AbortSignal.any (navegador antigo), desiste depois do limite com erro de conexão amigável', async () => {
    Object.defineProperty(AbortSignal, 'any', { value: undefined, configurable: true, writable: true });
    vi.useFakeTimers();
    vi.stubGlobal('fetch', fetchTravado());
    const pedido = api.post('/fichas', { a: 1 });
    const resultado = pedido.catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(TEMPO_LIMITE_MS + 10);
    const erro = await resultado;
    expect(erro).toBeInstanceOf(ErroHttp);
    expect((erro as ErroHttp).status).toBe(0);
    expect((erro as ErroHttp).demorou).toBe(true);
    expect(mensagemDeErro(erro)).toMatch(/não respondeu a tempo/);
  });

  it('com AbortSignal.any, o sinal de quem chamou continua cancelando (AbortError, sem aviso de erro)', async () => {
    vi.stubGlobal('fetch', fetchTravado());
    const controle = new AbortController();
    const pedido = api.get('/fichas', undefined, controle.signal).catch((e: unknown) => e);
    controle.abort();
    const erro = await pedido;
    expect(erro).toBeInstanceOf(DOMException);
    expect((erro as DOMException).name).toBe('AbortError');
  });

  it('sem AbortSignal.any, o cancelamento de quem chamou também é repassado', async () => {
    Object.defineProperty(AbortSignal, 'any', { value: undefined, configurable: true, writable: true });
    vi.stubGlobal('fetch', fetchTravado());
    const controle = new AbortController();
    const pedido = api.get('/fichas', undefined, controle.signal).catch((e: unknown) => e);
    controle.abort();
    expect(((await pedido) as DOMException).name).toBe('AbortError');
  });

  it('falha de rede vira status 0 com mensagem de conexão', async () => {
    vi.stubGlobal('fetch', vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))));
    const erro = await api.get('/x').catch((e: unknown) => e);
    expect((erro as ErroHttp).status).toBe(0);
    expect(mensagemDeErro(erro)).toMatch(/Sem conexão/);
  });
});

describe('api: aviso de alteração', () => {
  it('avisa depois de POST/PUT/DELETE bem-sucedidos, não em GET nem em erro', async () => {
    const ouvinte = vi.fn();
    const parar = aoAlterarDados(ouvinte);
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('{}', { status: 200 }))));
    await api.get('/fichas');
    await api.post('/fichas/1/transicao', { acao: 'FECHAR' });
    await api.delete('/fichas/1');
    vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response('{}', { status: 500 }))));
    await api.put('/fichas/1', {}).catch(() => undefined);
    parar();
    expect(ouvinte.mock.calls).toEqual([['/fichas/1/transicao'], ['/fichas/1']]);
  });
});
