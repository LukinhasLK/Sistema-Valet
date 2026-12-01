import { create } from 'zustand';
import type { HumorMascote } from '../onboarding/mascote';

/**
 * Reações de momento do Perdidinho ajudante (catálogo de emoções): algo acabou de acontecer no sistema
 * (ficha lançada, pagamento confirmado, erro ao salvar...) e ele reage por até 1,5 s, depois volta ao
 * humor de base. Ordem do humor no ajudante: reação > fala ativa > pendências > ócio.
 *
 * - Não ocupa a cota de falas (não passa por `memoriaServico`) e NÃO anuncia nada ao leitor de tela:
 *   a tela que chamou já mostra/anuncia a própria mensagem (aviso, erro do formulário), sem duplicar.
 * - Com "reduzir movimento" só a expressão muda (o Perdidinho não toca o gesto).
 * - Uma reação por vez: uma nova substitui a anterior (nunca duas emoções juntas).
 */

/** Gestos de momento do Perdidinho (iguais a `TipoReacao` do componente). */
export type GestoReacao = 'sim' | 'nao' | 'espichar' | 'encolher' | 'suspiro' | 'pulinho';

export type SituacaoReacao =
  | 'fichaLancada'
  | 'fichaEnviada'
  | 'fichaDevolvida'
  | 'pagamentoConfirmado'
  | 'comprovanteAnexado'
  | 'erroAoSalvar'
  | 'reconectou'
  | 'dataCorrigida'
  | 'excluido'
  | 'exclusaoRecusada'
  | 'buscaSemResultado';

/** Situação → humor + gesto (tabela do catálogo). */
export const REACOES: Record<SituacaoReacao, { humor: HumorMascote; gesto: GestoReacao | null }> = {
  fichaLancada: { humor: 'feliz', gesto: 'sim' },
  fichaEnviada: { humor: 'feliz', gesto: 'sim' },
  // Para quem devolveu: explica que a ficha voltou (o recado ao operador é outro, sem culpa).
  fichaDevolvida: { humor: 'explicando', gesto: 'sim' },
  pagamentoConfirmado: { humor: 'aliviado', gesto: 'suspiro' },
  comprovanteAnexado: { humor: 'feliz', gesto: 'sim' },
  erroAoSalvar: { humor: 'envergonhado', gesto: 'encolher' },
  reconectou: { humor: 'aliviado', gesto: 'suspiro' },
  dataCorrigida: { humor: 'feliz', gesto: 'sim' },
  // Excluir nunca é motivo de festa.
  excluido: { humor: 'explicando', gesto: 'sim' },
  exclusaoRecusada: { humor: 'explicando', gesto: 'nao' },
  buscaSemResultado: { humor: 'envergonhado', gesto: 'encolher' },
};

/** Quanto a reação dura antes de voltar ao humor de base. */
export const DURACAO_REACAO_MS = 1500;
/** A mesma situação pedida de novo dentro desta janela é a mesma reação (dois ajudantes montados, StrictMode). */
export const JANELA_REPETIDA_MS = 300;

export interface ReacaoAtiva {
  situacao: SituacaoReacao;
  humor: HumorMascote;
  gesto: GestoReacao | null;
  /** Muda a cada reação (o Perdidinho toca o gesto uma vez por chave). */
  chave: number;
}

export const useReacao = create<{ atual: ReacaoAtiva | null }>(() => ({ atual: null }));

let contador = 0;
let relogio: ReturnType<typeof setTimeout> | undefined;
let ultima: { situacao: SituacaoReacao; em: number } | null = null;

/** O Perdidinho ajudante reage a algo que acabou de acontecer (por até `DURACAO_REACAO_MS`). */
export function reagir(situacao: SituacaoReacao): void {
  const agora = Date.now();
  if (ultima && ultima.situacao === situacao && agora - ultima.em < JANELA_REPETIDA_MS && useReacao.getState().atual) return;
  ultima = { situacao, em: agora };
  const { humor, gesto } = REACOES[situacao];
  contador += 1;
  const chave = contador;
  clearTimeout(relogio);
  useReacao.setState({ atual: { situacao, humor, gesto, chave } });
  relogio = setTimeout(() => {
    relogio = undefined;
    if (useReacao.getState().atual?.chave === chave) useReacao.setState({ atual: null });
  }, DURACAO_REACAO_MS);
}

/** Encerra a reação na hora (logout, testes). */
export function encerrarReacao(): void {
  clearTimeout(relogio);
  relogio = undefined;
  ultima = null;
  if (useReacao.getState().atual) useReacao.setState({ atual: null });
}
