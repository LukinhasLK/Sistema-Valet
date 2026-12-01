import { moeda } from '../../compartilhado/formatos';
import type { Ficha, NivelAcesso } from '../modelos';
import type { Fala } from './falas-estado';
import { arred, ativas, ativasComValores, diasEntre, diasNoMes, diaSemanaIdx, mesAnteriorDe, plural, somarDias } from './falas-util';
import { DIAS_SEMANA, MESES } from './periodo';

/**
 * Falas 2, 3, 4, 7, 8 e 14 do Perdidinho (etapa 2): comparação do mês, melhor e pior dia, fechamento do mês,
 * ficha fora do padrão, diárias a pagar e conquistas. Todas puras: `(dados, hoje) → Fala | null`.
 * Sem dado suficiente a fala não acontece, e nenhum texto leva número vazio.
 */

/** Fala 2: só a partir deste dia do mês e com diferença de pelo menos 5%. */
export const COMPARACAO_DIA_MINIMO = 7;
export const COMPARACAO_DIFERENCA_MINIMA = 0.05;
/** Fala 3: janela de 8 semanas, com dados em pelo menos 4 delas e 3 dias medidos por dia da semana. */
export const SEMANAS_JANELA = 8;
export const SEMANAS_MINIMAS = 4;
export const AMOSTRAS_MINIMAS_DIA = 3;
/** Fala 7: 8 fichas de comparação, nunca com menos de 4; fora do padrão = menos da metade da média. */
export const AMOSTRAS_FICHA = 8;
export const AMOSTRAS_FICHA_MINIMAS = 4;
export const FRACAO_FORA_DO_PADRAO = 0.5;
/** Fala 4: só nos primeiros dias do mês. */
export const FECHAMENTO_ATE_DIA = 3;
/** Fala 14: marcos de fichas lançadas e a folga (25%) em que ainda cabe comemorar. */
export const MARCOS_FICHAS = [1000, 500, 100] as const;
export const FOLGA_MARCO = 1.25;

const nomeMes = (mes: number) => MESES[mes - 1];
const carros = (n: number) => `${n} ${plural(n, 'carro', 'carros')}`;
const ano2 = (n: number) => String(n).padStart(2, '0');

/* ------------------------------------------------------------------------- */
/* Fala 2: o mês até a mesma data                                             */
/* ------------------------------------------------------------------------- */

function liquidoAte(fichas: Ficha[], ano: number, mes: number, ate: number): { liquido: number; fichas: number } {
  const doMes = fichas.filter((f) => Number(f.data.slice(0, 4)) === ano && Number(f.data.slice(5, 7)) === mes && Number(f.data.slice(8, 10)) <= ate);
  return { liquido: arred(doMes.reduce((s, f) => s + f.totalLiquido, 0)), fichas: doMes.length };
}

/** Compara os dias já fechados do mês (1 até ontem) com os mesmos dias do mês anterior, pelo líquido das fichas. */
export function falaComparacaoMes(fichas: Ficha[], hoje: string, validaAte: number): Fala | null {
  const dia = Number(hoje.slice(8, 10));
  if (dia < COMPARACAO_DIA_MINIMO) return null;
  const ate = dia - 1;
  const ano = Number(hoje.slice(0, 4));
  const mes = Number(hoje.slice(5, 7));
  const ant = mesAnteriorDe(hoje);
  if (diasNoMes(ant.ano, ant.mes) < ate) return null;
  const validas = ativasComValores(fichas);
  const atual = liquidoAte(validas, ano, mes, ate);
  const anterior = liquidoAte(validas, ant.ano, ant.mes, ate);
  if (!atual.fichas || !anterior.fichas || anterior.liquido <= 0) return null;
  const dif = (atual.liquido - anterior.liquido) / anterior.liquido;
  if (Math.abs(dif) < COMPARACAO_DIFERENCA_MINIMA) return null;
  const pct = Math.round(Math.abs(dif) * 100);
  return {
    // Acima: orgulhoso (espicha); abaixo: preocupado (encolhe).
    id: 'comparacaoMes', numero: 2, canais: ['painel'], prioridade: 3, noPainel: true,
    humor: dif > 0 ? 'orgulhoso' : 'pensando', gesto: dif > 0 ? 'espichar' : 'encolher',
    texto: `Até dia ${ate}, ${nomeMes(mes).toLowerCase()} está ${pct}% ${dif > 0 ? 'acima' : 'abaixo'} de ${nomeMes(ant.mes).toLowerCase()}.`,
    acao: { rotulo: 'Ver comparação', rota: '/app/dashboard' },
    chave: `comparacaoMes:${hoje}`, validaAte,
  };
}

/* ------------------------------------------------------------------------- */
/* Fala 3: melhor e pior dia da semana                                        */
/* ------------------------------------------------------------------------- */

export interface DesempenhoDia {
  dia: string;
  media: number;
}

/**
 * Média de carros por dia da semana nas últimas 8 semanas completas (terminando ontem). Precisa de dados em pelo menos
 * 4 semanas; só entram dias da semana com 3 ou mais dias medidos. Devolve o melhor e o pior, ou nulo se não der para comparar.
 */
export function melhorEPiorDia(fichas: Ficha[], hoje: string): { melhor: DesempenhoDia; pior: DesempenhoDia } | null {
  const inicio = somarDias(hoje, -SEMANAS_JANELA * 7);
  const fim = somarDias(hoje, -1);
  const porDia = new Map<string, number>();
  for (const f of ativas(fichas)) {
    if (f.data >= inicio && f.data <= fim) porDia.set(f.data, (porDia.get(f.data) ?? 0) + f.totalCarros);
  }
  const semanas = new Set([...porDia.keys()].map((d) => Math.floor(diasEntre(inicio, d) / 7)));
  if (semanas.size < SEMANAS_MINIMAS) return null;
  const grupos = new Map<number, number[]>();
  for (const [data, total] of porDia) {
    const idx = diaSemanaIdx(data);
    grupos.set(idx, [...(grupos.get(idx) ?? []), total]);
  }
  const medias = [...grupos.entries()]
    .filter(([, totais]) => totais.length >= AMOSTRAS_MINIMAS_DIA)
    .map(([idx, totais]) => ({ idx, valor: totais.reduce((s, n) => s + n, 0) / totais.length }));
  if (medias.length < 2) return null;
  const ordenadas = [...medias].sort((a, b) => b.valor - a.valor || a.idx - b.idx);
  const melhor = ordenadas[0];
  const pior = ordenadas[ordenadas.length - 1];
  if (Math.round(melhor.valor) === Math.round(pior.valor)) return null;
  const nome = (idx: number) => DIAS_SEMANA[idx].toLowerCase();
  return { melhor: { dia: nome(melhor.idx), media: Math.round(melhor.valor) }, pior: { dia: nome(pior.idx), media: Math.round(pior.valor) } };
}

/** Toda segunda-feira. */
export function falaMelhorDia(fichas: Ficha[], hoje: string, validaAte: number): Fala | null {
  if (diaSemanaIdx(hoje) !== 1) return null;
  const r = melhorEPiorDia(fichas, hoje);
  if (!r) return null;
  return {
    // A fala começa pelo melhor dia: orgulhoso. (O pior dia, sozinho, seria só explicando.)
    id: 'melhorDia', numero: 3, canais: ['painel'], prioridade: 4, noPainel: true, humor: 'orgulhoso', gesto: 'espichar',
    texto: `Nas últimas ${SEMANAS_JANELA} semanas, ${r.melhor.dia} foi o melhor dia (${carros(r.melhor.media)}) e ${r.pior.dia} o mais fraco.`,
    acao: { rotulo: 'Ver por dia', rota: '/app/dashboard' },
    chave: `melhorDia:${hoje}`, validaAte,
  };
}

/* ------------------------------------------------------------------------- */
/* Fala 4: fechamento do mês                                                  */
/* ------------------------------------------------------------------------- */

interface EntradaFechamento {
  fichas: Ficha[];
  nivel: NivelAcesso;
  /** Resultado do mês anterior vindo da divisão de lucro (só o proprietário a vê); nulo = indisponível. */
  lucro: number | null;
}

export function falaFechamentoMes({ fichas, nivel, lucro }: EntradaFechamento, hoje: string, validaAte: number): Fala | null {
  if (Number(hoje.slice(8, 10)) > FECHAMENTO_ATE_DIA) return null;
  const ant = mesAnteriorDe(hoje);
  const doMes = ativas(fichas).filter((f) => Number(f.data.slice(0, 4)) === ant.ano && Number(f.data.slice(5, 7)) === ant.mes);
  if (!doMes.length) return null;
  const nome = nomeMes(ant.mes);
  const chave = `fechamentoMes:${ant.ano}-${ano2(ant.mes)}`;
  const abertas = doMes.filter((f) => f.situacao !== 'FECHADA').length;
  if (abertas > 0) {
    return {
      id: 'fechamentoMes', numero: 4, canais: ['balao', 'painel'], prioridade: 2, noPainel: true, humor: 'apontando',
      texto: `${nome} acabou, mas ${abertas} ${plural(abertas, 'ficha segue aberta', 'fichas seguem abertas')}.`,
      acao: { rotulo: 'Ver fichas', rota: `/app/fichas?mes=${ant.mes}&ano=${ant.ano}` },
      chave, validaAte,
    };
  }
  if (nivel !== 'Proprietário' || lucro === null || !Number.isFinite(lucro)) return null;
  // Lucro: orgulhoso (sem pulo). Prejuízo: preocupado e encolhido, nunca festa. Zero: só explica.
  const positivo = lucro > 0;
  const tom: Pick<Fala, 'humor' | 'gesto' | 'texto'> = positivo
    ? { humor: 'orgulhoso', gesto: 'espichar', texto: `${nome} fechou com ${moeda(lucro)} de lucro.` }
    : lucro < 0
      ? { humor: 'pensando', gesto: 'encolher', texto: `${nome} fechou em ${moeda(lucro)}. Veja o que pesou.` }
      : { humor: 'explicando', texto: `${nome} fechou sem lucro nem prejuízo.` };
  return {
    id: 'fechamentoMes', numero: 4, canais: ['balao', 'painel'], prioridade: 2, noPainel: true, ...tom,
    acao: { rotulo: positivo ? 'Dividir lucro' : 'Ver divisão', rota: `/app/divisao-lucro?mes=${ant.mes}&ano=${ant.ano}` },
    chave, validaAte,
  };
}

/* ------------------------------------------------------------------------- */
/* Fala 7: ficha fora do padrão                                               */
/* ------------------------------------------------------------------------- */

export interface ForaDoPadrao {
  carros: number;
  media: number;
  /** "nesta segunda-feira", "neste sábado". */
  quando: string;
}

/**
 * A ficha tem menos da metade da média de carros das últimas 8 fichas do mesmo dia da semana, mesma unidade e mesmo
 * turno (anteriores a ela). Nunca com menos de 4 amostras; CANCELADA nunca entra.
 */
export function fichaForaDoPadrao(ficha: Ficha, fichas: Ficha[]): ForaDoPadrao | null {
  if (ficha.situacao === 'CANCELADA') return null;
  const idx = diaSemanaIdx(ficha.data);
  const amostras = ativas(fichas)
    .filter((f) => f.id !== ficha.id && f.unidadeId === ficha.unidadeId && f.turno === ficha.turno && f.data < ficha.data && diaSemanaIdx(f.data) === idx)
    .sort((a, b) => b.data.localeCompare(a.data) || b.id - a.id)
    .slice(0, AMOSTRAS_FICHA);
  if (amostras.length < AMOSTRAS_FICHA_MINIMAS) return null;
  const media = amostras.reduce((s, f) => s + f.totalCarros, 0) / amostras.length;
  if (media <= 0 || ficha.totalCarros >= media * FRACAO_FORA_DO_PADRAO) return null;
  const nome = DIAS_SEMANA[idx].toLowerCase();
  return { carros: ficha.totalCarros, media: Math.round(media), quando: `${idx === 0 || idx === 6 ? 'neste' : 'nesta'} ${nome}` };
}

export const textoForaDoPadrao = (r: ForaDoPadrao) =>
  `${carros(r.carros)} ${r.quando}, bem abaixo da média de ${r.media}. Vale conferir.`;

/** Até 5 fichas PRONTA (as mais recentes) fora do padrão entram no histórico do painel. */
export function falasForaDoPadrao(fichas: Ficha[], validaAte: number): Fala[] {
  return ativas(fichas)
    .filter((f) => f.situacao === 'PRONTA')
    .sort((a, b) => b.data.localeCompare(a.data) || b.id - a.id)
    .flatMap((f) => {
      const r = fichaForaDoPadrao(f, fichas);
      if (!r) return [];
      return [{
        // Fora do padrão é uma pergunta, não um problema: curioso (a cabeça de lado já é o "inclinar").
        id: `fichaForaPadrao:${f.id}`, numero: 7, canais: ['painel'], prioridade: 1, noPainel: true, humor: 'curioso',
        texto: textoForaDoPadrao(r),
        acao: { rotulo: 'Ver ficha', rota: `/app/fichas?detalhe=${f.id}` },
        chave: `fichaForaPadrao:${f.id}`, validaAte,
      } satisfies Fala];
    })
    .slice(0, 5);
}

/* ------------------------------------------------------------------------- */
/* Fala 8: diárias a pagar                                                    */
/* ------------------------------------------------------------------------- */

export interface DiariasAPagar {
  manobristas: number;
  valor: number;
}

/** Só no painel (o sistema não guarda data de pagamento): 1x por dia, enquanto houver diária a pagar. */
export function falaDiarias(diarias: DiariasAPagar | null | undefined, hoje: string, validaAte: number): Fala | null {
  if (!diarias || diarias.manobristas <= 0 || !(diarias.valor > 0)) return null;
  return {
    id: 'diariasAPagar', numero: 8, canais: ['painel'], prioridade: 2, noPainel: true, humor: 'apontando',
    texto: `Diárias de ${diarias.manobristas} ${plural(diarias.manobristas, 'manobrista', 'manobristas')} a pagar: ${moeda(diarias.valor)}.`,
    acao: { rotulo: 'Pagar diárias', rota: '/app/pagamentos-manobristas' },
    chave: `diariasAPagar:${hoje}`, validaAte,
  };
}

/* ------------------------------------------------------------------------- */
/* Fala 14: conquistas (1x para sempre por usuário)                           */
/* ------------------------------------------------------------------------- */

export interface ConquistasServidor {
  mesAnteriorSemDevolucao: boolean;
  diariasMesAnteriorEmDia: boolean;
}

interface EntradaConquistas {
  fichas: Ficha[];
  usuarioId: number | null | undefined;
  nivel: NivelAcesso;
  conquistas: ConquistasServidor | null | undefined;
  /** `{ [falaId]: dia em que foi dita }`: conquista já dita some, menos no próprio dia (fica no histórico). */
  ditasEm: Record<string, string>;
}

export const ordinalDeFichas = (marco: number) => `Sua ${marco}ª ficha lançada.`;

export function falasConquistas({ fichas, usuarioId, nivel, conquistas, ditasEm }: EntradaConquistas, hoje: string, validaAte: number): Fala[] {
  const falas: Fala[] = [];
  const vale = (id: string) => ditasEm[id] === undefined || ditasEm[id] === hoje;
  // Conquista de verdade comemora (o pulo do humor, uma vez); diárias em dia é resultado bom: orgulhoso.
  const nova = (id: string, texto: string, festa = true): Fala => ({
    id, numero: 14, canais: ['balao', 'painel'], prioridade: 4, noPainel: true, texto, chave: 'sempre', validaAte,
    ...(festa ? { humor: 'comemorando' as const } : { humor: 'orgulhoso' as const, gesto: 'espichar' as const }),
  });

  if (usuarioId !== null && usuarioId !== undefined) {
    const total = ativas(fichas).filter((f) => f.responsavelId === usuarioId).length;
    const marco = MARCOS_FICHAS.find((m) => total >= m);
    if (marco !== undefined && total < marco * FOLGA_MARCO) {
      const id = `conquista:fichas:${marco}`;
      if (vale(id)) falas.push(nova(id, ordinalDeFichas(marco)));
    }
  }
  // Conquistas com dinheiro ou fechamento: só proprietário e gerente, com dado do servidor.
  if ((nivel === 'Proprietário' || nivel === 'Gerente') && conquistas) {
    const ant = mesAnteriorDe(hoje);
    const sufixo = `${ant.ano}-${ano2(ant.mes)}`;
    if (conquistas.mesAnteriorSemDevolucao && vale(`conquista:semDevolucao:${sufixo}`)) {
      falas.push(nova(`conquista:semDevolucao:${sufixo}`, `${nomeMes(ant.mes)} sem nenhuma ficha devolvida.`));
    }
    if (conquistas.diariasMesAnteriorEmDia && vale(`conquista:diariasEmDia:${sufixo}`)) {
      falas.push(nova(`conquista:diariasEmDia:${sufixo}`, `Diárias de ${nomeMes(ant.mes).toLowerCase()} pagas em dia.`, false));
    }
  }
  return falas;
}
