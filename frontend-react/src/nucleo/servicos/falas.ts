import { useEffect, useMemo, useState } from 'react';
import { moeda } from '../../compartilhado/formatos';
import { useUsuario } from '../estado/auth';
import { useFichas } from '../estado/fichas';
import { useUnidades } from '../estado/unidades';
import type { Ficha, NivelAcesso, PermissoesEfetivas } from '../modelos';
import { useBuscarDadosDasFalas } from './falas-servidor';
import { Fala, memoriaServico, MemoriaFalas, useFalaAtiva, diaSP } from './falas-estado';
import { ItemPendencia, PendenciaServidor, proximaMeiaNoiteSP, registrarAceno, rotaDoRascunho, usePendenciasStore, useSilenciado } from './pendencias';
import {
  ConquistasServidor, DiariasAPagar, falaComparacaoMes, falaDiarias, falaFechamentoMes, falaMelhorDia, falasConquistas, falasForaDoPadrao,
} from './falas-mes';
import { falaAniversario, falaEventoAmanha, falaNovidade, falaPico, primeiraFicha } from './falas-extras';
import { novidadesNaoVistas, useNovidadesVistas } from './novidades-vistas';
import type { Novidade } from '../onboarding/novidades';
import { arred, ativas, ativasComValores, diasEntre, plural, somarDias } from './falas-util';
import { formatarData } from './periodo';
import { rotaPermitida } from '../onboarding/ajuda-busca';
import { permissoesDe, podeAcessar, rotaInicial } from './permissoes';
import { lerRascunho, listarRascunhos, ResumoRascunho } from './rascunho-ficha';

export type { Fala } from './falas-estado';

/**
 * Motor de falas do Perdidinho: só fala com fato verificável + ação. Duas camadas:
 * - funções PURAS `(dados, nivel, hoje) → Fala[]` (`gerarFalas`) e as regras anti-irritação (`decidirBalao`);
 * - o hook `useMotorDeFalas`, que lê os stores, espera 1,5 s e publica a fala em `useFalaAtiva`
 *   (balão no desktop, faixa no celular). Tudo que vira balão também aparece em "Hoje o Perdidinho disse".
 * Limites: 2 balões/dia (1 faixa/dia no celular), 15 min entre eles (o aceno de urgência entra no mesmo intervalo),
 * uma fala por vez, por prioridade, vencendo à meia-noite de São Paulo. "Silenciar até amanhã" corta o balão.
 */

export const MAX_BALOES_DIA = 2;
export const MAX_FAIXAS_DIA = 1;
export const INTERVALO_BALAO_MS = 15 * 60_000;
export const ATRASO_BALAO_MS = 1500;
/** Fala 5: a partir de quantos dias seguidos no negativo, e a faixa em que fala de novo. */
export const NEGATIVO_MINIMO = 3;
export const NEGATIVO_REFORCO = 7;
/** Fala 6: a ficha mais antiga precisa ter pelo menos estes dias. */
export const PRONTA_ATRASO_MIN_DIAS = 2;

export { diasEntre, somarDias };

const HORA = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });

/* ------------------------------------------------------------------------- */
/* Geração das falas (puro)                                                   */
/* ------------------------------------------------------------------------- */

export interface RascunhoParaFala extends ResumoRascunho {
  unidadeId: number | null;
}

export interface DadosFalas {
  /** Fichas do usuário, como o servidor entregou (já no escopo dele). CANCELADA é ignorada nas contas. */
  fichas: Ficha[];
  unidades: { id: number; nome: string }[];
  pendencias: PendenciaServidor[];
  /** A resposta de /api/pendencias já chegou (sem ela, as falas 1 e 6 não acontecem). */
  pendenciasCarregadas: boolean;
  rascunhos: RascunhoParaFala[];
  /** Usuário logado (conquista de fichas lançadas por ele). */
  usuarioId?: number | null;
  /** Dados do servidor da etapa 2: nulos enquanto não chegaram (a fala correspondente não acontece). */
  servidor?: {
    conquistas: ConquistasServidor | null;
    /** Resultado do mês anterior (divisão de lucro; só o proprietário). */
    lucroMesAnterior: number | null;
    diarias: DiariasAPagar | null;
  };
  /** Conquistas já ditas: `{ [falaId]: dia }`. */
  conquistasDitasEm?: Record<string, string>;
  /** Etapa 3: novidades do nível ainda não vistas pelo usuário (mais nova primeiro). */
  novidadesNaoVistas?: Novidade[];
}


/** Fala 1: resumo de ontem. */
function falaResumoOntem(d: DadosFalas, hoje: string, validaAte: number): Fala | null {
  if (!d.pendenciasCarregadas) return null;
  const ontem = somarDias(hoje, -1);
  const deOntem = ativasComValores(d.fichas).filter((f) => f.data === ontem);
  if (!deOntem.length) return null;
  const carros = deOntem.reduce((s, f) => s + f.totalCarros, 0);
  const liquido = arred(deOntem.reduce((s, f) => s + f.totalLiquido, 0));
  const aConferir = d.pendencias.find((p) => p.tipo === 'prontas')?.quantidade ?? 0;
  const conferir = aConferir > 0 ? ` ${aConferir} ${plural(aConferir, 'ficha para conferir', 'fichas para conferir')}.` : '';
  // Dia ruim (líquido negativo): preocupado e encolhido, nunca festa. Dia bom: explica, com a cabeça de lado.
  const ruim = liquido < 0;
  return {
    id: 'resumoOntem', numero: 1, canais: ['balao', 'painel'], prioridade: 3, noPainel: true,
    humor: ruim ? 'pensando' : 'explicando', gesto: ruim ? 'encolher' : undefined,
    texto: ruim
      ? `Ontem fechou em ${moeda(liquido)}.${conferir}`
      : `Ontem: ${carros} ${plural(carros, 'carro', 'carros')}, ${moeda(liquido)} líquido das fichas.${conferir}`,
    acao: aConferir > 0
      ? { rotulo: 'Conferir', rota: '/app/fichas?situacao=PRONTA&mes=0' }
      : { rotulo: ruim ? 'Ver fichas' : 'Ver ontem', rota: `/app/fichas?mes=${Number(ontem.slice(5, 7))}&ano=${ontem.slice(0, 4)}&busca=${ontem}` },
    chave: `resumoOntem:${ontem}`, validaAte,
  };
}

export interface SequenciaNegativa {
  unidadeId: number;
  dias: number;
  /** Primeiro dia da sequência. */
  inicio: string;
}

/**
 * Por unidade: dias consecutivos de calendário, terminando ontem, COM fichas e soma do líquido abaixo de zero.
 * Um dia sem ficha quebra a sequência.
 */
export function sequenciasNegativas(fichas: Ficha[], hoje: string): SequenciaNegativa[] {
  const porUnidade = new Map<number, Map<string, number>>();
  for (const f of ativasComValores(fichas)) {
    const dias = porUnidade.get(f.unidadeId) ?? new Map<string, number>();
    dias.set(f.data, arred((dias.get(f.data) ?? 0) + f.totalLiquido));
    porUnidade.set(f.unidadeId, dias);
  }
  const saida: SequenciaNegativa[] = [];
  for (const [unidadeId, dias] of porUnidade) {
    let n = 0;
    let dia = somarDias(hoje, -1);
    while ((dias.get(dia) ?? 0) < 0 && dias.has(dia)) { n++; dia = somarDias(dia, -1); }
    if (n > 0) saida.push({ unidadeId, dias: n, inicio: somarDias(dia, 1) });
  }
  return saida;
}

/** Fala 5: unidade no negativo há 3+ dias (de novo ao chegar a 7). */
function falasUnidadeNegativa(d: DadosFalas, hoje: string, validaAte: number): Fala[] {
  return sequenciasNegativas(d.fichas, hoje)
    .filter((s) => s.dias >= NEGATIVO_MINIMO)
    .flatMap((s) => {
      const unidade = d.unidades.find((u) => u.id === s.unidadeId);
      if (!unidade) return [];
      const faixa = s.dias >= NEGATIVO_REFORCO ? NEGATIVO_REFORCO : NEGATIVO_MINIMO;
      const ano = hoje.slice(0, 4);
      return [{
        id: `unidadeNegativa:${s.unidadeId}`, numero: 5, canais: ['balao', 'painel'], prioridade: 1, noPainel: false,
        humor: 'pensando', gesto: 'encolher', quantidade: s.dias,
        texto: `${unidade.nome} fechou no negativo ${s.dias} dias seguidos.`,
        acao: { rotulo: `Ver ${unidade.nome}`, rota: `/app/fichas?unidadeId=${s.unidadeId}&mes=0&ano=${ano}` },
        chave: `${s.inicio}:${faixa}`, validaAte,
      } satisfies Fala];
    });
}

/** Fala 6: fichas PRONTA esperando há mais de 1 dia (dado do servidor). */
function falaProntasAtrasadas(d: DadosFalas, hoje: string, validaAte: number): Fala | null {
  if (!d.pendenciasCarregadas) return null;
  const p = d.pendencias.find((x) => x.tipo === 'prontasAtrasadas');
  if (!p || p.quantidade <= 0 || !p.maisAntigaData || !p.maisAntigaUnidade) return null;
  if (diasEntre(p.maisAntigaData, hoje) < PRONTA_ATRASO_MIN_DIAS) return null;
  const n = p.quantidade;
  const data = formatarData(p.maisAntigaData);
  return {
    id: 'prontasAtrasadas', numero: 6, canais: ['balao', 'painel'], prioridade: 2, noPainel: true, humor: 'apontando',
    texto: n === 1
      ? `1 ficha espera há mais de 1 dia. É de ${data}, ${p.maisAntigaUnidade}.`
      : `${n} fichas esperando há mais de 1 dia. A mais antiga é de ${data}, ${p.maisAntigaUnidade}.`,
    acao: { rotulo: 'Conferir a mais antiga', rota: p.rota || '/app/fichas?situacao=PRONTA&mes=0&ordem=antigas' },
    chave: `prontasAtrasadas:${hoje}`, validaAte,
  };
}

/** Fala 11: ficha começada e não lançada. */
function falasRascunho(d: DadosFalas, hoje: string, validaAte: number): Fala[] {
  return d.rascunhos.map((r) => {
    const unidade = r.unidadeId !== null ? d.unidades.find((u) => u.id === r.unidadeId)?.nome : undefined;
    const quando = new Date(r.salvoEm);
    const hora = HORA.format(quando);
    const dia = diaSP(quando);
    const em = dia === hoje ? `às ${hora}` : `em ${formatarData(dia).slice(0, 5)} às ${hora}`;
    return {
      id: `rascunho:${r.fichaId ?? 'nova'}`, numero: 11, canais: ['balao', 'painel'], prioridade: 2, noPainel: false, humor: 'apontando',
      texto: `Você começou uma ficha${unidade ? ` de ${unidade}` : ''} ${em}. Continuar?`,
      acao: { rotulo: 'Continuar ficha', rota: rotaDoRascunho(r) },
      chave: `rascunho:${hoje}`, validaAte,
    } satisfies Fala;
  });
}

/**
 * Falas vivas de hoje para o usuário. Sócio não recebe nenhuma nesta etapa; o operador recebe só as de ficha
 * (11 aqui; 10 e 12 são inline nas telas) e nunca valores em dinheiro.
 */
export function gerarFalas(dados: DadosFalas, nivel: NivelAcesso | null | undefined, hoje: Date = new Date(), permissoes?: PermissoesEfetivas | null): Fala[] {
  if (nivel !== 'Proprietário' && nivel !== 'Gerente' && nivel !== 'Operador') return [];
  const dia = diaSP(hoje);
  const validaAte = proximaMeiaNoiteSP(hoje);
  const falas: Fala[] = [];
  if (nivel !== 'Operador') {
    const um = falaResumoOntem(dados, dia, validaAte);
    if (um) falas.push(um);
    falas.push(...falasUnidadeNegativa(dados, dia, validaAte));
    const seis = falaProntasAtrasadas(dados, dia, validaAte);
    if (seis) falas.push(seis);
    // Etapa 2: resumos do mês, fichas fora do padrão e diárias (nunca para o operador: têm dinheiro ou visão de gestão).
    for (const f of [
      falaComparacaoMes(dados.fichas, dia, validaAte),
      falaMelhorDia(dados.fichas, dia, validaAte),
      falaFechamentoMes({ fichas: dados.fichas, nivel, lucro: dados.servidor?.lucroMesAnterior ?? null }, dia, validaAte),
      falaDiarias(dados.servidor?.diarias, dia, validaAte),
    ]) if (f) falas.push(f);
    falas.push(...falasForaDoPadrao(dados.fichas, validaAte));
    // Etapa 3: evento de amanhã sem escala e dia cheio da unidade (gestão).
    for (const f of [falaEventoAmanha(dados.pendencias, dados.pendenciasCarregadas, validaAte), falaPico(dados.fichas, dados.unidades, dia, hoje, validaAte)]) if (f) falas.push(f);
  }
  const aniversario = falaAniversario(primeiraFicha(dados.fichas, nivel, dados.usuarioId), dia, validaAte);
  if (aniversario) falas.push(aniversario);
  const novidade = falaNovidade(dados.novidadesNaoVistas ?? [], nivel, validaAte);
  if (novidade) falas.push(novidade);
  falas.push(...falasConquistas({
    fichas: dados.fichas, usuarioId: dados.usuarioId, nivel, conquistas: dados.servidor?.conquistas, ditasEm: dados.conquistasDitasEm ?? {},
  }, dia, validaAte));
  falas.push(...falasRascunho(dados, dia, validaAte));
  falas.sort((a, b) => a.prioridade - b.prioridade || a.numero - b.numero);
  // Ação que leva a uma tela que o perfil não abre (Dashboard, Pagamentos…) sai da fala; o texto continua.
  const liberadas = falas.map((f) => (f.acao && !rotaPermitida(nivel, f.acao.rota, permissoesDe({ permissoes: permissoes ?? undefined })) ? { ...f, acao: undefined } : f));
  return limitarComemoracao(liberadas, dados.conquistasDitasEm ?? {}, dia);
}

/**
 * `comemorando` no máximo uma vez por dia: fica com a conquista que já foi dita hoje (se houver) ou com a primeira;
 * as outras do mesmo dia comemoram de leve (`feliz`, sem o pulo). Puro: não muda as falas recebidas.
 */
export function limitarComemoracao(falas: Fala[], ditasEm: Record<string, string>, hoje: string): Fala[] {
  const festas = falas.filter((f) => f.humor === 'comemorando');
  if (festas.length <= 1) return falas;
  const fica = festas.find((f) => ditasEm[f.id] === hoje) ?? festas[0];
  return falas.map((f) => (f.humor === 'comemorando' && f !== fica ? { ...f, humor: 'feliz' } : f));
}

/** Fala 5 vira item ATENÇÃO do painel enquanto a sequência durar. */
export function itensDeAtencaoDasFalas(falas: Fala[]): ItemPendencia[] {
  return falas.filter((f) => f.numero === 5 && f.quantidade).map((f) => ({
    id: f.id, tipo: 'unidadeNegativa', nivel: 'ATENCAO' as const, quantidade: f.quantidade ?? 0,
    rota: f.acao?.rota ?? null, texto: f.texto,
  }));
}

/* ------------------------------------------------------------------------- */
/* Regras anti-irritação (puro)                                               */
/* ------------------------------------------------------------------------- */

export type CanalDeJanela = 'balao' | 'faixa';

/** Em que tela a fala pode aparecer: o balão, na tela inicial do perfil (Painel; Fichas para o operador); a faixa, no Painel ou em Fichas. */
export function rotaPermiteFala(pathname: string, nivel: NivelAcesso | null | undefined, canal: CanalDeJanela,
  permissoes?: PermissoesEfetivas | null): boolean {
  const limpo = pathname.replace(/\/+$/, '');
  if (canal === 'faixa') return limpo === '/app/dashboard' || limpo === '/app/fichas';
  // Gerente sem Dashboard começa em Fichas: o balão vai junto.
  return limpo === rotaInicial(nivel, permissoes);
}

interface EntradaBalao {
  falas: Fala[];
  memoria: MemoriaFalas;
  agora: number;
  silenciado: boolean;
  canal: CanalDeJanela;
}

/**
 * Qual fala (se alguma) pode virar balão/faixa agora: não silenciado, abaixo do limite do dia, 15 min desde o último
 * balão/aceno, ainda não dita neste período e não vencida; a de maior prioridade (menor número) vence.
 */
export function decidirBalao({ falas, memoria, agora, silenciado, canal }: EntradaBalao): Fala | null {
  if (silenciado) return null;
  const dia = diaSP(agora);
  const doDia = memoria.dia === dia ? memoria : { ...memoria, baloes: 0, faixas: 0 };
  if (canal === 'balao' ? doDia.baloes >= MAX_BALOES_DIA : doDia.faixas >= MAX_FAIXAS_DIA) return null;
  if (agora - doDia.ultimoEm < INTERVALO_BALAO_MS) return null;
  // Encanto (P4: conquista, aniversário, novidade) só vira balão se o dia não tiver nenhuma fala de prejuízo/erro ou de ação com prazo (P1/P2).
  const urgenteNoDia = falas.some((f) => f.prioridade <= 2 && f.canais.includes('balao'));
  return falas
    .filter((f) => f.canais.includes('balao') && f.validaAte > agora && memoria.ditas[f.id] !== f.chave && !(f.prioridade === 4 && urgenteNoDia))
    .sort((a, b) => a.prioridade - b.prioridade || a.numero - b.numero)[0] ?? null;
}

/* ------------------------------------------------------------------------- */
/* Fala 10: avisos inline na Nova ficha (puro)                                */
/* ------------------------------------------------------------------------- */

export interface MotivoFicha {
  texto: string;
  /** Campo (atributo `name`) ou seletor para "Ir para o campo". */
  campo?: string;
  /** Etapa do formulário no celular. */
  etapa?: number;
  /** Bloqueia o lançamento? Saldo negativo e afins NÃO bloqueiam. */
  bloqueia: boolean;
  /** Anunciar ao leitor de tela? (falso para textos com número que muda a cada tecla, como o saldo) */
  anunciar?: boolean;
}

export const textoTicketMenor = (ini: number, fim: number) => `O ticket final (${fim}) está menor que o inicial (${ini}).`;
export const textoSemForma = (nome: string) => `Faltou a forma de pagamento de ${nome}.`;
export const textoSaldo = (saldo: number) => `O saldo ficou ${moeda(saldo)}. Se estiver certo, pode lançar.`;
export const textoSemRecebimento = (carros: number) => `Nenhum recebimento lançado para ${carros} ${plural(carros, 'carro', 'carros')}. Confere?`;
export const textoTicketAnterior = (unidade: string, fim: number) => `A última ficha de ${unidade} terminou no ticket ${fim}.`;

/** Aviso da data: a partir de quantos dias atrás a data da ficha nova merece um "confere?". */
export const DATA_ANTIGA_DIAS = 3;

/**
 * Aviso (não bloqueia) para a data de uma ficha nova: antiga demais (mais de `DATA_ANTIGA_DIAS` dias atrás) ou no futuro.
 * Data de outro ano aparece com o ano; do mesmo ano, só dia/mês. Data dentro do normal: null.
 */
export function avisoDaData(data: string, hoje: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return null;
  const dias = diasEntre(data, hoje);
  const curta = data.slice(0, 4) === hoje.slice(0, 4) ? formatarData(data).slice(0, 5) : formatarData(data);
  if (dias < 0) return `A data ${curta} ainda não chegou. Confere?`;
  if (dias > DATA_ANTIGA_DIAS) return `Essa ficha é de ${curta}, ${dias} dias atrás. Confere a data?`;
  return null;
}

/**
 * Aviso (não bloqueia): antes da virada do controle de diárias o sistema não controla pagamentos de diárias.
 * Só aparece com data anterior ao início e ao menos um manobrista com diária maior que zero.
 */
export function avisoDiariasForaDoControle(data: string, inicio: string | null, temDiaria: boolean): string | null {
  if (!inicio || !temDiaria || !/^\d{4}-\d{2}-\d{2}$/.test(data) || data >= inicio) return null;
  return `Antes de ${formatarData(inicio)} as diárias não entram no controle de pagamentos. A ficha salva normalmente.`;
}

/** A primeira fala + "e mais N". Sem motivos, nada. */
export function resumirMotivos(motivos: MotivoFicha[]): { texto: string; primeiro: MotivoFicha } | null {
  if (!motivos.length) return null;
  const mais = motivos.length - 1;
  return { texto: mais > 0 ? `${motivos[0].texto} (e mais ${mais})` : motivos[0].texto, primeiro: motivos[0] };
}

/**
 * Última ficha ativa da mesma unidade, anterior (data e turno) à que está sendo preenchida, dentro do mesmo mês.
 * A numeração dos tickets recomeça todo mês, então uma ficha de um mês anterior não serve de referência.
 */
export function ultimaFichaAntes(fichas: Ficha[], unidadeId: number, data: string, turno: string, ignorarId?: number): Ficha | null {
  const ordem = (f: Pick<Ficha, 'data' | 'turno'>) => `${f.data}${f.turno === 'noite' ? '1' : '0'}`;
  const alvo = ordem({ data, turno: turno as Ficha['turno'] });
  const mes = data.slice(0, 7);
  return ativas(fichas)
    .filter((f) => f.unidadeId === unidadeId && f.id !== ignorarId && f.data.slice(0, 7) === mes && ordem(f) < alvo)
    .sort((a, b) => ordem(b).localeCompare(ordem(a)) || b.id - a.id)[0] ?? null;
}

/* ------------------------------------------------------------------------- */
/* Hook: o motor no navegador                                                 */
/* ------------------------------------------------------------------------- */

function lerRascunhosParaFala(usuarioId: number, rotaAtual: string): RascunhoParaFala[] {
  return listarRascunhos(usuarioId)
    .filter((r) => rotaDoRascunho(r) !== rotaAtual)
    .map((r) => {
      const dados = lerRascunho<{ campos?: { unidadeId?: number | null } }>(usuarioId, r.fichaId)?.dados;
      const unidadeId = Number(dados?.campos?.unidadeId);
      return { ...r, unidadeId: Number.isInteger(unidadeId) && unidadeId > 0 ? unidadeId : null };
    });
}

interface OpcoesMotor {
  canal: CanalDeJanela;
  pathname: string;
  /** Campo focado, tour, convite, modal, paleta, painel aberto, outro Perdidinho com olhos à vista… */
  bloqueado: boolean;
  /** O painel do ajudante está aberto (o histórico precisa dos dados do servidor mesmo fora da tela inicial). */
  painelAberto?: boolean;
}

/**
 * Motor das falas: gera as falas vivas, escolhe a próxima e, depois de 1,5 s sem bloqueio, publica em `useFalaAtiva`.
 * Devolve as falas do histórico do painel e os itens ATENÇÃO derivados (fala 5).
 */
export function useMotorDeFalas({ canal, pathname, bloqueado, painelAberto = false }: OpcoesMotor): { falas: Fala[]; itensAtencao: ItemPendencia[] } {
  const usuario = useUsuario();
  const usuarioId = usuario?.id ?? null;
  const nivel = usuario?.nivel ?? null;
  const fichas = useFichas((s) => s.fichas);
  const unidades = useUnidades((s) => s.unidades);
  const servidor = usePendenciasStore((s) => (s.usuarioId === usuarioId ? s.itens : null));
  const carregadoEm = usePendenciasStore((s) => s.carregadoEm);
  const silenciado = useSilenciado();
  const vistas = useNovidadesVistas((s) => (usuarioId !== null ? s.mapa[usuarioId] : undefined));
  const [versao, setVersao] = useState(0);
  const permissoes = permissoesDe(usuario);
  const rotaOk = rotaPermiteFala(pathname, nivel, canal, permissoes);
  const servidorDados = useBuscarDadosDasFalas(usuarioId, nivel, rotaOk || painelAberto, permissoes.pagarManobristas);
  const [abaOculta, setAbaOculta] = useState(() => typeof document !== 'undefined' && document.hidden);

  // Rascunho mora no aparelho; relógio: reavalia o intervalo de 15 min e a virada do dia.
  useEffect(() => {
    const reler = () => setVersao((n) => n + 1);
    const oculta = () => setAbaOculta(document.hidden);
    const relogio = setInterval(reler, 60_000);
    window.addEventListener('focus', reler);
    window.addEventListener('storage', reler);
    document.addEventListener('visibilitychange', oculta);
    return () => {
      clearInterval(relogio);
      window.removeEventListener('focus', reler);
      window.removeEventListener('storage', reler);
      document.removeEventListener('visibilitychange', oculta);
      useFalaAtiva.setState({ ativa: null });
    };
  }, []);

  const falas = useMemo(() => {
    if (usuarioId === null) return [];
    const rascunhos = podeAcessar(nivel, 'fichas/nova') ? lerRascunhosParaFala(usuarioId, pathname) : [];
    return gerarFalas(
      {
        fichas, unidades, pendencias: servidor ?? [], pendenciasCarregadas: servidor !== null && carregadoEm > 0, rascunhos,
        usuarioId, servidor: servidorDados, conquistasDitasEm: memoriaServico.ler(usuarioId).ditasEm ?? {},
        novidadesNaoVistas: novidadesNaoVistas(nivel, vistas),
      },
      nivel, new Date(), permissoes,
    );
    // `carregadoEm`, `pathname` e `versao` são gatilhos de releitura (resposta nova, troca de tela, relógio).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usuarioId, nivel, fichas, unidades, servidor, servidorDados, carregadoEm, pathname, versao, vistas, permissoes]);

  const itensAtencao = useMemo(() => itensDeAtencaoDasFalas(falas), [falas]);

  const candidata = useMemo(
    () => (usuarioId !== null && rotaOk
      ? decidirBalao({ falas, memoria: memoriaServico.ler(usuarioId), agora: Date.now(), silenciado, canal })
      : null),
    // `versao` re-lê a memória e o relógio.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [usuarioId, rotaOk, falas, silenciado, canal, versao],
  );

  // Bloqueio ou saída da tela: a fala que está à vista sai (já contou como dita).
  useEffect(() => {
    if (bloqueado || !rotaOk || silenciado) useFalaAtiva.setState({ ativa: null });
  }, [bloqueado, rotaOk, silenciado]);

  // 1,5 s depois de tudo livre, a fala nasce.
  useEffect(() => {
    if (!candidata || usuarioId === null || bloqueado || abaOculta || useFalaAtiva.getState().ativa) return;
    const espera = setTimeout(() => {
      // Modal aberto: espera a próxima reavaliação (o relógio de 1 min).
      if (document.querySelector('[aria-modal="true"], dialog[open]')) return;
      const agora = Date.now();
      memoriaServico.registrar(usuarioId, candidata, canal, agora);
      registrarAceno([], agora); // o aceno de urgência espera o mesmo intervalo
      useFalaAtiva.setState({ ativa: candidata });
      setVersao((n) => n + 1);
    }, ATRASO_BALAO_MS);
    return () => clearTimeout(espera);
  }, [candidata, usuarioId, bloqueado, abaOculta, canal]);

  return { falas, itensAtencao };
}
