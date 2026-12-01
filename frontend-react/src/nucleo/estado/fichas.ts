import { create } from 'zustand';
import { AcaoFicha, Despesa, Ficha, RegistroFicha, Turno } from '../modelos';
import { api } from '../servicos/api';
import { despesasDaFicha, round2 } from '../servicos/calc';
import { falaEventos } from '../servicos/falas-estado';
import { anoDe, diaDaSemana, DIAS_SEMANA, diaDe, Filtro, formatarData, hojeIso, mesDe, noPeriodo, Periodo } from '../servicos/periodo';

const URL = '/fichas';

const maisRecentePrimeiro = (a: Ficha, b: Ficha) => b.data.localeCompare(a.data) || b.id - a.id;

export interface ResumoFichas {
  fichas: number;
  carros: number;
  bruto: number;
  liquido: number;
  despesas: number;
}

export interface PontoDia {
  rotulo: string;
  valor: number;
}

export interface ResumoMes {
  mes: number;
  fichas: number;
  carros: number;
  bruto: number;
  liquido: number;
}

export const useFichas = create<{ fichas: Ficha[] }>(() => ({ fichas: [] }));

/** Mês aberto por padrão nas telas: o da ficha mais recente (até hoje) ou o mês atual. */
export function periodoReferencia(fichas: Ficha[]): Periodo {
  const hoje = hojeIso();
  const maisRecente = fichas.map((f) => f.data).filter((data) => data <= hoje).sort().at(-1) ?? hoje;
  return { mes: mesDe(maisRecente), ano: anoDe(maisRecente) };
}

/** Anos com fichas ou despesas fixas mais o ano atual, do mais recente ao mais antigo. */
export function anosDisponiveis(fichas: Ficha[], despesas: Despesa[]): number[] {
  const anos = new Set([anoDe(hojeIso()), ...fichas.map((f) => anoDe(f.data)), ...despesas.map((d) => anoDe(d.data))]);
  return [...anos].sort((a, b) => b - a);
}

/** Fichas do período, já ordenadas da mais recente para a mais antiga. */
export function filtrarFichas(fichas: Ficha[], filtro: Filtro, nomeUnidade: (id: number) => string = () => ''): Ficha[] {
  const busca = filtro.busca?.trim().toLowerCase() ?? '';
  return fichas
    .filter((ficha) => noPeriodo(ficha, filtro))
    .filter((ficha) => {
      if (!busca) return true;
      return (
        nomeUnidade(ficha.unidadeId).toLowerCase().includes(busca) ||
        formatarData(ficha.data).includes(busca) ||
        ficha.data.includes(busca)
      );
    })
    .sort(maisRecentePrimeiro);
}

export function resumirFichas(fichas: Ficha[]): ResumoFichas {
  return fichas.reduce<ResumoFichas>(
    (total, ficha) => ({
      fichas: total.fichas + 1,
      carros: total.carros + ficha.totalCarros,
      bruto: round2(total.bruto + ficha.totalBruto),
      liquido: round2(total.liquido + ficha.totalLiquido),
      despesas: round2(total.despesas + despesasDaFicha(ficha)),
    }),
    { fichas: 0, carros: 0, bruto: 0, liquido: 0, despesas: 0 },
  );
}

/** Série de valor líquido por dia, do início ao fim do período. */
export function liquidoPorDia(fichas: Ficha[], limite = 9): PontoDia[] {
  const porDia = new Map<string, number>();
  for (const ficha of fichas) porDia.set(ficha.data, round2((porDia.get(ficha.data) ?? 0) + ficha.totalLiquido));
  return [...porDia.entries()]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .slice(0, limite)
    .reverse()
    .map(([data, valor]) => ({ rotulo: String(diaDe(data)).padStart(2, '0'), valor }));
}

/** Resumo de cada mês de um ano — base dos gráficos de evolução. */
export function resumoMensal(fichas: Ficha[], ano: number, unidadeId: number): ResumoMes[] {
  const meses = Array.from({ length: 12 }, (_, i) => ({ mes: i + 1, fichas: 0, carros: 0, bruto: 0, liquido: 0 }));
  const filtro = { mes: 0, ano, unidadeId };
  for (const ficha of fichas) {
    if (ficha.situacao === 'CANCELADA' || !noPeriodo(ficha, filtro)) continue;
    const mes = meses[mesDe(ficha.data) - 1];
    mes.fichas++;
    mes.carros += ficha.totalCarros;
    mes.bruto = round2(mes.bruto + ficha.totalBruto);
    mes.liquido = round2(mes.liquido + ficha.totalLiquido);
  }
  return meses;
}

/** Faturamento bruto somado por dia da semana (0 = domingo); fichas canceladas não contam. */
function brutoPorDiaDaSemana(fichas: Ficha[]): number[] {
  const totais = new Array(7).fill(0);
  for (const ficha of fichas) {
    if (ficha.situacao === 'CANCELADA') continue;
    const indice = DIAS_SEMANA.indexOf(diaDaSemana(ficha.data) as (typeof DIAS_SEMANA)[number]);
    totais[indice] = round2(totais[indice] + ficha.totalBruto);
  }
  return totais;
}

/** Dia da semana com maior faturamento bruto no período (ignora fichas canceladas). */
export function melhorDiaDaSemana(fichas: Ficha[]): { dia: string; total: number } | null {
  if (!fichas.some((f) => f.situacao !== 'CANCELADA')) return null;
  const totais = brutoPorDiaDaSemana(fichas);
  const melhor = totais.indexOf(Math.max(...totais));
  return { dia: DIAS_SEMANA[melhor], total: totais[melhor] };
}

/** Dia da semana com menor faturamento bruto entre os que tiveram ficha (ignora canceladas). */
export function piorDiaDaSemana(fichas: Ficha[]): { dia: string; total: number } | null {
  const ativas = fichas.filter((f) => f.situacao !== 'CANCELADA');
  if (!ativas.length) return null;
  const totais = brutoPorDiaDaSemana(ativas);
  const comFicha = new Set(ativas.map((f) => DIAS_SEMANA.indexOf(diaDaSemana(f.data) as (typeof DIAS_SEMANA)[number])));
  const pior = [...comFicha].reduce((p, i) => (totais[i] < totais[p] ? i : p));
  return { dia: DIAS_SEMANA[pior], total: totais[pior] };
}

/** Quantos dias cada manobrista trabalhou no mês/ano e quanto recebeu. */
export function diariasPorManobrista(fichas: Ficha[], mes: number, ano: number): Map<number, { dias: number; total: number }> {
  const mapa = new Map<number, { dias: number; total: number }>();
  for (const ficha of fichas) {
    if (anoDe(ficha.data) !== ano || (mes !== 0 && mesDe(ficha.data) !== mes)) continue;
    for (const m of ficha.manobristas) {
      const atual = mapa.get(m.manobristaId) ?? { dias: 0, total: 0 };
      mapa.set(m.manobristaId, { dias: atual.dias + 1, total: round2(atual.total + m.diaria) });
    }
  }
  return mapa;
}

const atuais = () => useFichas.getState().fichas;

let inicioControle: Promise<string | null> | null = null;

export const fichasServico = {
  /** Início do controle de diárias (uma vez só, com cache); null se não conseguir buscar. */
  inicioControleDiarias(): Promise<string | null> {
    inicioControle ??= api.get<{ inicio: string | null }>(`${URL}/controle-diarias`)
      .then((r) => r.inicio ?? null)
      .catch(() => { inicioControle = null; return null; });
    return inicioControle;
  },
  async carregar() {
    useFichas.setState({ fichas: await api.get<Ficha[]>(URL) });
  },
  limpar() {
    useFichas.setState({ fichas: [] });
    falaEventos.limparFichaLancada();
  },
  detalhe: (id: number) => api.get<Ficha>(`${URL}/${id}`),
  porId: (id: number) => atuais().find((f) => f.id === id),
  /** Já existe ficha para a mesma data, unidade e turno? */
  existeDuplicada(ficha: Pick<Ficha, 'data' | 'unidadeId' | 'turno'>, ignorarId?: number) {
    return atuais().some(
      (f) => f.id !== ignorarId && f.data === ficha.data && f.unidadeId === ficha.unidadeId && f.turno === ficha.turno,
    );
  },
  usaUnidade: (unidadeId: number) => atuais().some((f) => f.unidadeId === unidadeId),
  usaManobrista: (manobristaId: number) => atuais().some((f) => f.manobristas.some((m) => m.manobristaId === manobristaId)),
  /** O servidor recalcula carros, bruto e líquido e devolve a ficha salva. */
  async adicionar(ficha: Omit<Ficha, 'id'>) {
    const nova = await api.post<Ficha>(URL, ficha);
    useFichas.setState(({ fichas }) => ({ fichas: [nova, ...fichas].sort(maisRecentePrimeiro) }));
    // Fala 12: só ficha NOVA (edição não comemora); a lista de Fichas mostra o recado.
    falaEventos.fichaLancada({ fichaId: nova.id, unidadeId: nova.unidadeId, carros: nova.totalCarros });
    return nova;
  },
  async atualizar(ficha: Ficha) {
    const salva = await api.put<Ficha>(`${URL}/${ficha.id}`, ficha);
    useFichas.setState(({ fichas }) => ({ fichas: fichas.map((f) => (f.id === salva.id ? salva : f)).sort(maisRecentePrimeiro) }));
    return salva;
  },
  async transicao(id: number, acao: AcaoFicha, justificativa?: string) {
    const ficha = await api.post<Ficha>(`${URL}/${id}/transicao`, { acao, justificativa });
    useFichas.setState(({ fichas }) => ({ fichas: fichas.map((item) => (item.id === id ? ficha : item)) }));
    return ficha;
  },
  /** Proprietário: corrige data/turno (e as diárias), mesmo com diária paga. O servidor registra o motivo no histórico. */
  async corrigirData(id: number, corpo: { data: string; turno?: Turno; motivo: string }) {
    const { mesesAfetados, ...ficha } = await api.post<Ficha & { mesesAfetados?: string[] }>(`${URL}/${id}/correcao-data`, corpo);
    useFichas.setState(({ fichas }) => ({ fichas: fichas.map((item) => (item.id === id ? ficha : item)).sort(maisRecentePrimeiro) }));
    return { ficha, mesesAfetados: mesesAfetados ?? [] };
  },
  historico: (id: number) => api.get<RegistroFicha[]>(`${URL}/${id}/historico`),
  async excluir(id: number) {
    await api.delete(`${URL}/${id}`);
    useFichas.setState(({ fichas }) => ({ fichas: fichas.filter((f) => f.id !== id) }));
  },
};
