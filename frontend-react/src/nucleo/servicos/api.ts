/** Base da API. Em desenvolvimento o Vite encaminha /api para o Spring Boot (porta 8080). */
export const API_URL = '/api';

/** Erro de uma chamada à API. `status` 0 = sem conexão com o servidor (ou o servidor demorou demais). */
export class ErroHttp extends Error {
  constructor(readonly status: number, readonly corpo: unknown, readonly demorou = false) {
    super(`HTTP ${status}`);
    this.name = 'ErroHttp';
  }
}

/** Tempo máximo de uma chamada: com internet ruim, "Salvando…" não pode ficar travado para sempre. */
export const TEMPO_LIMITE_MS = 20_000;

/**
 * Junta o sinal de quem chamou (cancelar a busca ao sair da tela) com o tempo limite.
 * Usa `AbortSignal.any`/`AbortSignal.timeout` quando existem; senão, um AbortController com setTimeout.
 * `limpar` desfaz o relógio do fallback quando a resposta chega.
 */
function sinalComLimite(sinal: AbortSignal | undefined, ms: number): { sinal: AbortSignal; limite: AbortSignal; limpar: () => void } {
  const nativo = AbortSignal as typeof AbortSignal & { any?: (sinais: AbortSignal[]) => AbortSignal };
  if (typeof nativo.timeout === 'function' && typeof nativo.any === 'function') {
    const limite = nativo.timeout(ms);
    return { sinal: sinal ? nativo.any([sinal, limite]) : limite, limite, limpar: () => undefined };
  }
  const controle = new AbortController();
  const relogioLimite = new AbortController();
  const relogio = setTimeout(() => {
    relogioLimite.abort();
    controle.abort(new DOMException('Tempo esgotado', 'TimeoutError'));
  }, ms);
  const repassar = () => controle.abort(sinal?.reason);
  if (sinal?.aborted) repassar(); else sinal?.addEventListener('abort', repassar, { once: true });
  return {
    sinal: controle.signal,
    limite: relogioLimite.signal,
    limpar: () => { clearTimeout(relogio); sinal?.removeEventListener('abort', repassar); },
  };
}

/** Avisados a cada alteração que deu certo (POST/PUT/DELETE): pendências e avisos se atualizam. */
const ouvintesMutacao = new Set<(caminho: string) => void>();

/** Ouve as alterações bem-sucedidas na API. Devolve a função que para de ouvir. */
export function aoAlterarDados(ouvinte: (caminho: string) => void): () => void {
  ouvintesMutacao.add(ouvinte);
  return () => { ouvintesMutacao.delete(ouvinte); };
}

/** Avisados quando o servidor recusa uma chamada com 403 (a permissão do usuário pode ter mudado). */
const ouvintesNegado = new Set<(caminho: string) => void>();

export function aoSerNegado(ouvinte: (caminho: string) => void): () => void {
  ouvintesNegado.add(ouvinte);
  return () => { ouvintesNegado.delete(ouvinte); };
}

export type Parametros = Record<string, string | number | boolean | null | undefined>;

interface Opcoes {
  params?: Parametros;
  corpo?: unknown;
  sinal?: AbortSignal;
}

let obterToken: () => string | null = () => null;
let aoPerderSessao: (tokenUsado: string | null) => void = () => undefined;

/**
 * Liga a API à sessão: de onde vem o token e o que fazer quando o servidor responde 401.
 * `sessaoExpirada` recebe o token usado na requisição: um 401 atrasado de uma sessão anterior
 * (outro usuário no mesmo aparelho) não pode derrubar a sessão atual.
 */
export function configurarApi(config: { token: () => string | null; sessaoExpirada: (tokenUsado: string | null) => void }): void {
  obterToken = config.token;
  aoPerderSessao = config.sessaoExpirada;
}

function montarUrl(caminho: string, params?: Parametros): string {
  const busca = new URLSearchParams();
  for (const [chave, valor] of Object.entries(params ?? {})) {
    if (valor !== undefined && valor !== null && valor !== '') busca.set(chave, String(valor));
  }
  const consulta = busca.toString();
  return `${API_URL}${caminho}${consulta ? `?${consulta}` : ''}`;
}

async function requisitar(metodo: string, caminho: string, opcoes: Opcoes = {}): Promise<Response> {
  const cabecalhos: Record<string, string> = {};
  const token = obterToken();
  if (token) cabecalhos.Authorization = `Bearer ${token}`;

  let corpo: BodyInit | undefined;
  if (opcoes.corpo instanceof FormData) {
    corpo = opcoes.corpo;
  } else if (opcoes.corpo !== undefined) {
    corpo = JSON.stringify(opcoes.corpo);
    cabecalhos['Content-Type'] = 'application/json';
  }

  let resposta: Response;
  const { sinal, limite, limpar } = sinalComLimite(opcoes.sinal, TEMPO_LIMITE_MS);
  try {
    resposta = await fetch(montarUrl(caminho, opcoes.params), {
      method: metodo,
      headers: cabecalhos,
      body: corpo,
      signal: sinal,
    });
  } catch (erro) {
    // Tempo esgotado: vira erro de conexão (mensagem amigável), não um cancelamento silencioso.
    if (limite.aborted && !opcoes.sinal?.aborted) throw new ErroHttp(0, null, true);
    if (erro instanceof DOMException && erro.name === 'AbortError') throw erro;
    throw new ErroHttp(0, null);
  } finally {
    limpar();
  }

  if (!resposta.ok) {
    const texto = await resposta.text().catch(() => '');
    let dados: unknown = texto;
    try {
      dados = texto ? JSON.parse(texto) : null;
    } catch {
      /* corpo não é JSON */
    }
    // Sessão inválida: encerra e volta ao login (exceto na própria tentativa de login).
    if (resposta.status === 401 && !caminho.endsWith('/auth/login')) aoPerderSessao(token);
    if (resposta.status === 403) ouvintesNegado.forEach((ouvinte) => { try { ouvinte(caminho); } catch { /* ouvinte não derruba a chamada */ } });
    throw new ErroHttp(resposta.status, dados);
  }
  if (metodo !== 'GET') ouvintesMutacao.forEach((ouvinte) => { try { ouvinte(caminho); } catch { /* ouvinte não derruba a chamada */ } });
  return resposta;
}

async function json<T>(resposta: Response): Promise<T> {
  const texto = await resposta.text();
  return (texto ? JSON.parse(texto) : undefined) as T;
}

export const api = {
  get: async <T>(caminho: string, params?: Parametros, sinal?: AbortSignal) =>
    json<T>(await requisitar('GET', caminho, { params, sinal })),
  post: async <T>(caminho: string, corpo?: unknown) => json<T>(await requisitar('POST', caminho, { corpo: corpo ?? {} })),
  put: async <T>(caminho: string, corpo?: unknown) => json<T>(await requisitar('PUT', caminho, { corpo: corpo ?? {} })),
  delete: async (caminho: string) => {
    await requisitar('DELETE', caminho);
  },
  arquivo: async (caminho: string, params?: Parametros) => (await requisitar('GET', caminho, { params })).blob(),
};

/** Mensagem amigável a partir do erro HTTP (o back end devolve `{ mensagem }`). */
export function mensagemDeErro(erro: unknown, padrao = 'Não foi possível concluir a operação.'): string {
  if (erro instanceof ErroHttp) {
    if (erro.status === 0 && erro.demorou) return 'A internet está lenta e o servidor não respondeu a tempo. Confira a conexão e tente de novo.';
    if (erro.status === 0) return 'Sem conexão com a internet ou com o servidor. Confira a conexão e tente de novo.';
    const mensagem = (erro.corpo as { mensagem?: unknown } | null)?.mensagem;
    if (typeof mensagem === 'string' && mensagem) return mensagem;
  }
  return padrao;
}
