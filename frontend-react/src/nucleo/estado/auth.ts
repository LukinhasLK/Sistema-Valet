import { create } from 'zustand';
import { Usuario } from '../modelos';
import { api, aoSerNegado, configurarApi, ErroHttp } from '../servicos/api';
import { permissoesDe, podeAcessar, registrarLeitorDePermissoes } from '../servicos/permissoes';
import { desligarPushDaSessao, liberarAparelhoDeOutroUsuario } from '../servicos/push-dispositivo';
import { carregar, chaveSalva, remover, salvar } from '../servicos/storage';
import { onboardingServico } from '../onboarding/estado';
import { memoriaServico } from '../servicos/falas-estado';
import { descartarRascunhosDoUsuario } from '../servicos/rascunho-ficha';
import { despesasServico } from './despesas';
import { fichasServico } from './fichas';
import { manobristasServico } from './manobristas';
import { sociosServico } from './socios';
import { unidadesServico } from './unidades';
import { usuariosServico } from './usuarios';

const CHAVE_TOKEN = 'parkflash.token';
/** Nome real da chave no localStorage (o storage acrescenta a versão). */
const CHAVE_TOKEN_SALVA = chaveSalva(CHAVE_TOKEN);

interface RespostaLogin {
  token: string;
  usuario: Usuario;
}

/**
 * Sessão via JWT emitido por POST /api/auth/login. O token só prova quem é o usuário:
 * as permissões valem no servidor, e o nível exibido aqui vem sempre da API.
 */
export const useAuth = create<{ token: string | null; usuario: Usuario | null; semConexao: boolean }>(() => ({
  token: carregar<string | null>(CHAVE_TOKEN, null),
  usuario: null,
  /** Há sessão salva, mas o servidor não respondeu ao abrir o app (sem sinal, deploy): o login é mantido. */
  semConexao: false,
}));

const esperar = (ms: number) => new Promise((fim) => setTimeout(fim, ms));
/** Falha passageira: sem rede (status 0) ou servidor fora do ar (5xx). Não é motivo para pedir a senha de novo. */
const passageira = (erro: unknown) => erro instanceof ErroHttp && (erro.status === 0 || erro.status >= 500);

export const useUsuario = () => useAuth((s) => s.usuario);
export const useNivel = () => useAuth((s) => s.usuario?.nivel ?? null);
/** Permissões efetivas da sessão (o objeto só muda quando a sessão muda). */
export const usePermissoes = () => useAuth((s) => permissoesDe(s.usuario));
export const inicialDe = (usuario: Usuario | null) => usuario?.nome.charAt(0).toUpperCase() ?? '?';

/** Carrega só o que o nível pode ver — o servidor recusaria o resto com 403. */
async function carregarDados({ nivel, permissoes }: Pick<Usuario, 'nivel' | 'permissoes'>): Promise<void> {
  // O sócio não vê a operação: a tela dele busca o que precisa sozinha.
  // As permissões do perfil entram aqui: um 403 em algo que o perfil não vê derrubaria o login.
  if (!podeAcessar(nivel, 'fichas', permissoes)) return;
  await Promise.all([
    unidadesServico.carregar(),
    manobristasServico.carregar(),
    podeAcessar(nivel, 'socios', permissoes) ? sociosServico.carregar() : Promise.resolve(),
    fichasServico.carregar(),
    podeAcessar(nivel, 'despesas', permissoes) ? despesasServico.carregar() : Promise.resolve(),
    podeAcessar(nivel, 'usuarios', permissoes) ? usuariosServico.carregar() : Promise.resolve(),
  ]);
}

/** Ao voltar para a aba, as permissões são relidas no máximo a cada minuto; após um 403, no máximo a cada 5 s. */
export const INTERVALO_PERMISSOES_MS = 60_000;
const INTERVALO_APOS_403_MS = 5_000;
let ultimaAtualizacao = 0;
let atualizandoPermissoes = false;

export const authServico = {
  /** Retorna false para credenciais erradas; outros erros (servidor fora do ar) são lançados. */
  async login(identificador: string, senha: string): Promise<boolean> {
    if (!identificador.trim() || !senha) return false;
    try {
      const resposta = await api.post<RespostaLogin>('/auth/login', { identificador: identificador.trim(), senha });
      salvar(CHAVE_TOKEN, resposta.token);
      liberarAparelhoDeOutroUsuario(resposta.usuario.id);
      useAuth.setState({ token: resposta.token, usuario: resposta.usuario });
      await carregarDados(resposta.usuario);
      return true;
    } catch (erro) {
      // Não é um "sair": se a senha foi aceita mas a carga dos dados falhou (sinal ruim), os rascunhos
      // de ficha ficam. É justamente o caso que o rascunho protege.
      encerrarSessao(false);
      if (erro instanceof ErroHttp && erro.status === 401) return false;
      throw erro;
    }
  },

  /** Na abertura do app: se houver token salvo, confirma com o servidor e recarrega os dados. */
  async restaurarSessao(): Promise<void> {
    if (!useAuth.getState().token) return;
    useAuth.setState({ semConexao: false });
    let usuario: Usuario | null = null;
    // Algumas tentativas antes de desistir: o valet abre o app no subsolo, ou o servidor está reiniciando.
    for (const espera of [0, 1500, 3000]) {
      if (espera) await esperar(espera);
      try {
        usuario = await api.get<Usuario>('/auth/me');
        break;
      } catch (erro) {
        if (!passageira(erro)) {
          // 401/403: token vencido ou inválido. Encerra a sessão, mas o aparelho continua autorizado para push.
          encerrarSessao(false);
          return;
        }
      }
    }
    if (!usuario) {
      // Continua sem conexão: mantém o token e mostra a tela "sem conexão" em vez de pedir a senha.
      useAuth.setState({ semConexao: true });
      return;
    }
    useAuth.setState({ usuario });
    await carregarDados(usuario).catch(() => undefined); // as telas recarregam quando a conexão voltar
  },

  /**
   * Relê /auth/me para as permissões acompanharem o que o Proprietário mudou, sem recarregar a página.
   * `intervaloMinimo`: não repete a consulta antes disso (ms). Falhas são ignoradas (a sessão não cai por isso).
   */
  async atualizarPermissoes(intervaloMinimo = INTERVALO_PERMISSOES_MS): Promise<void> {
    const { usuario, token } = useAuth.getState();
    if (!usuario || !token || atualizandoPermissoes || Date.now() - ultimaAtualizacao < intervaloMinimo) return;
    atualizandoPermissoes = true;
    ultimaAtualizacao = Date.now();
    try {
      const novo = await api.get<Usuario>('/auth/me');
      const atual = useAuth.getState();
      // Resposta de outra sessão (troca de usuário no meio) é descartada; sem mudança, não re-renderiza.
      if (atual.token !== token || atual.usuario?.id !== novo.id) return;
      if (JSON.stringify(atual.usuario) !== JSON.stringify({ ...atual.usuario, ...novo })) useAuth.setState({ usuario: { ...atual.usuario, ...novo } });
    } catch {
      /* sem rede ou erro passageiro: tenta de novo no próximo foco */
    } finally {
      atualizandoPermissoes = false;
    }
  },

  trocarSenha: (senhaAtual: string, novaSenha: string) => api.put<void>('/auth/senha', { senhaAtual, novaSenha }),

  /** Encerra o login em todos os aparelhos (e o link de agenda) e sai deste também. */
  async sairDeTodos(): Promise<void> {
    await api.post<void>('/auth/sair-de-todos');
    authServico.logout();
  },

  /**
   * Saída pedida pelo usuário: além de encerrar a sessão, revoga a inscrição de push
   * deste aparelho (o servidor deixa de enviar notificações desse usuário para cá).
   */
  logout(): void {
    encerrarSessao(true);
  },
};

/**
 * Encerra a sessão local. `revogarPush`:
 * - true (logout explícito): desliga as notificações deste aparelho para o usuário;
 * - false (sessão expirada): mantém a inscrição — o aparelho segue autorizado a receber
 *   avisos (sem conteúdo sensível) até o usuário sair da conta ou desativar no perfil.
 */
function encerrarSessao(revogarPush: boolean): void {
  const { usuario, token } = useAuth.getState();
  if (revogarPush) desligarPushDaSessao(usuario?.id, token);
  // Logout explícito apaga os rascunhos de ficha deste usuário (aparelho pode ser compartilhado).
  // Na sessão expirada eles ficam: é justamente o caso que o rascunho protege.
  if (revogarPush && usuario) {
    descartarRascunhosDoUsuario(usuario.id);
    memoriaServico.esquecer(usuario.id); // "já falei" do Perdidinho
  }
  remover(CHAVE_TOKEN);
  limparSessaoEmMemoria();
}

/** Zera o que esta aba tem em memória, sem tocar no token salvo (que pode já ser de outra sessão). */
function limparSessaoEmMemoria(): void {
  useAuth.setState({ token: null, usuario: null, semConexao: false });
  [unidadesServico, manobristasServico, sociosServico, fichasServico, despesasServico, usuariosServico].forEach((s) => s.limpar());
  onboardingServico.encerrarSessao();
}

/**
 * O token salvo mudou em OUTRA aba deste navegador (o evento `storage` não dispara na aba que mudou).
 * - Saiu lá: esta aba sai também, em vez de continuar mostrando e alterando dados de quem já saiu.
 * - Entrou lá (outro usuário ou novo login): esta aba recarrega e abre com a sessão nova, sem misturar
 *   dados de um usuário com o token de outro.
 * `valorSalvo` é o texto como está no localStorage (JSON) ou null quando a chave foi apagada.
 */
export function aoMudarSessaoEmOutraAba(valorSalvo: string | null, recarregar: () => void = () => window.location.reload()): void {
  let novo: string | null;
  try {
    novo = valorSalvo ? (JSON.parse(valorSalvo) as string | null) : null;
  } catch {
    novo = null; // valor ilegível: trata como "saiu"
  }
  if (novo === useAuth.getState().token) return;
  limparSessaoEmMemoria();
  if (novo) recarregar();
}

if (typeof window !== 'undefined') {
  const aoVoltar = () => { if (!document.hidden) void authServico.atualizarPermissoes(); };
  window.addEventListener('focus', aoVoltar);
  document.addEventListener('visibilitychange', aoVoltar);
  // `key === null`: o armazenamento inteiro foi limpo em outra aba.
  window.addEventListener('storage', (evento) => {
    if (evento.storageArea !== localStorage) return;
    if (evento.key === null) aoMudarSessaoEmOutraAba(null);
    else if (evento.key === CHAVE_TOKEN_SALVA) aoMudarSessaoEmOutraAba(evento.newValue);
  });
}
// Um 403 sugere que a permissão mudou: relê agora (o /auth/me em si nunca dispara isso, para não entrar em laço).
aoSerNegado((caminho) => { if (!caminho.endsWith('/auth/me')) void authServico.atualizarPermissoes(INTERVALO_APOS_403_MS); });

registrarLeitorDePermissoes(() => useAuth.getState().usuario?.permissoes);

// Toda chamada à API leva o token; um 401 com sessão aberta encerra a sessão (a rota protegida manda ao login).
configurarApi({
  token: () => useAuth.getState().token,
  sessaoExpirada: (tokenUsado) => {
    const { usuario, token } = useAuth.getState();
    if (usuario && tokenUsado === token) encerrarSessao(false);
  },
});
