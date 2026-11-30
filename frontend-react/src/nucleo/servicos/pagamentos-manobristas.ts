import { api, Parametros } from './api';

export type Situacao = 'PENDENTE' | 'PAGO' | 'ESTORNADO';
export type Forma = 'PIX' | 'DINHEIRO' | 'TRANSFERENCIA' | 'OUTRA';
export type TipoPix = 'CPF' | 'CNPJ' | 'TELEFONE' | 'EMAIL' | 'ALEATORIA';
export type Aba = 'diarias' | 'conferencia' | 'historico';

export interface FiltroPagamentos {
  inicio: string;
  fim: string;
  manobristaId: number;
  unidadeId: number;
  busca: string;
  situacao: Situacao | '';
}

export interface Pagina<T> {
  itens: T[];
  total: number;
  pagina: number;
  tamanho: number;
}

export interface Valores {
  aPagar: number;
  pago: number;
}
export interface Pendencia {
  manobristaId: number;
  manobrista: string;
  unidadeId: number;
  unidade: string;
  diarias: number;
  saldo: number;
}

export interface Resumo extends Valores {
  pendencias: Pendencia[];
  manobristasPendentes: number;
  pagamentos: number;
  unidades: (Valores & { unidade: string })[];
  meses: (Valores & { ano: number; mes: number })[];
}

export interface Candidato {
  fichaId: number;
  manobristaId: number;
  manobrista: string;
  unidade: string;
  unidadeId: number;
  data: string;
  turno: 'DIA' | 'NOITE';
  custo: number;
}

export interface Diaria extends Pick<Candidato, 'fichaId' | 'manobristaId' | 'manobrista' | 'unidade' | 'data' | 'custo'> {
  id: number;
  devido: number;
  pago: number;
  saldo: number;
  situacao: Situacao;
  pagamentoId: number | null;
  dataPagamento: string | null;
  revisao: number;
}

export interface Pagamento {
  id: number;
  manobrista: string;
  manobristaId: number;
  data: string;
  valor: number;
  forma: Forma;
  confirmador: string;
  confirmadoEm: string;
  estornadoEm: string | null;
  motivoEstorno: string | null;
  estornador: string | null;
  temComprovante: boolean;
  itens: { diariaId: number; fichaId: number; unidade: string; data: string; valor: number }[];
}

export interface Pix {
  tipo: TipoPix;
  chaveMascarada: string;
}

export interface Confirmacao {
  operacao: string;
  manobristaId: number;
  diarias: Pick<Diaria, 'id' | 'revisao'>[];
  data: string;
  forma: Forma;
  efetuado: true;
  valor: string;
}

const URL = '/pagamentos-manobristas';
/** O servidor aceita no máximo 100 diárias num mesmo pagamento. */
export const MAX_DIARIAS_POR_PAGAMENTO = 100;
/** Maior página que o servidor devolve (tamanho máximo de /diarias). */
const TAMANHO_MAXIMO = 50;
/** Trava de segurança da paginação (50 × 40 = 2.000 diárias de uma pessoa). */
const LIMITE_PAGINAS = 40;
/** Diárias ainda sem pagamento ativo: as nunca pagas e as que voltaram ao saldo por estorno. */
const SITUACOES_COM_SALDO: Situacao[] = ['PENDENTE', 'ESTORNADO'];

/** Só envia filtros preenchidos (o Angular omitia vazios e zeros). */
function params(filtro: FiltroPagamentos): Parametros {
  const saida: Parametros = {};
  for (const [chave, valor] of Object.entries(filtro)) if (valor) saida[chave] = valor;
  return saida;
}

/** Todas as diárias com saldo (pendentes e estornadas) que atendem ao filtro, percorrendo as páginas. */
async function comSaldo(filtro: FiltroPagamentos): Promise<Diaria[]> {
  const porId = new Map<number, Diaria>();
  for (const situacao of SITUACOES_COM_SALDO) {
    const consulta = { ...filtro, situacao };
    for (let pagina = 0; pagina < LIMITE_PAGINAS; pagina++) {
      const dados = await pagamentosServico.listar<Diaria>('diarias', consulta, pagina, TAMANHO_MAXIMO);
      for (const d of dados.itens) if (d.saldo > 0) porId.set(d.id, d);
      if (dados.itens.length < TAMANHO_MAXIMO || (pagina + 1) * TAMANHO_MAXIMO >= dados.total) break;
      // Chegou à trava sem acabar: não dá para afirmar que não há mais nada.
      if (pagina === LIMITE_PAGINAS - 1) throw new Error('Diárias demais para conferir de uma vez.');
    }
  }
  return [...porId.values()];
}

export const pagamentosServico = {
  resumo: (filtro: FiltroPagamentos) => api.get<Resumo>(`${URL}/resumo`, params(filtro)),
  listar: <T>(aba: Aba, filtro: FiltroPagamentos, pagina: number, tamanho?: number) =>
    api.get<Pagina<T>>(`${URL}/${aba}`, { ...params(filtro), pagina, ...(tamanho ? { tamanho } : {}) }),
  /**
   * Todas as diárias com saldo de um manobrista (não só a página na tela), das mais antigas às mais novas.
   * Usa os mesmos filtros do resumo ("Quem falta pagar"), para o total bater com o que a pessoa viu.
   */
  async pendentesDoManobrista(filtro: FiltroPagamentos, manobristaId: number): Promise<Diaria[]> {
    const todas = await comSaldo({ ...filtro, manobristaId });
    return todas.filter((d) => d.manobristaId === manobristaId)
      .sort((a, b) => (a.data === b.data ? a.id - b.id : a.data < b.data ? -1 : 1));
  },
  /**
   * Das fichas de um pagamento, as que ficaram sem nenhuma diária com saldo (de qualquer manobrista).
   * Toda diária tem a data de trabalho da própria ficha: basta consultar as com saldo naqueles dias.
   */
  async fichasQuitadas(itens: Pick<Pagamento['itens'][number], 'fichaId' | 'data'>[]): Promise<number[]> {
    const fichas = new Set(itens.map((i) => i.fichaId));
    for (const data of new Set(itens.map((i) => i.data))) {
      const pendentes = await comSaldo({ inicio: data, fim: data, manobristaId: 0, unidadeId: 0, busca: '', situacao: '' });
      for (const d of pendentes) fichas.delete(d.fichaId);
    }
    return [...fichas];
  },
  reconhecer: (candidato: Candidato, valor: string) =>
    api.post<{ id: number }>(`${URL}/conferencia/${candidato.fichaId}`, {
      manobristaId: candidato.manobristaId, custoConferido: candidato.custo, valor,
      dataConferida: candidato.data, turnoConferido: candidato.turno, unidadeConferida: candidato.unidadeId,
    }),
  confirmar(dados: Confirmacao, anexo: File | null) {
    const corpo = new FormData();
    corpo.set('dados', new Blob([JSON.stringify(dados)], { type: 'application/json' }));
    if (anexo) corpo.set('comprovante', anexo);
    return api.post<Pagamento>(URL, corpo);
  },
  detalhar: (id: number) => api.get<Pagamento>(`${URL}/historico/${id}`),
  estornar: (id: number, motivo: string) => api.post<Pagamento>(`${URL}/historico/${id}/estorno`, { motivo }),
  /** Anula uma diária lançada errada que nunca foi paga (só a gestão). */
  anular: (diariaId: number, motivo: string) => api.post<void>(`${URL}/diarias/${diariaId}/anulacao`, { motivo }),
  comprovante: (id: number) => api.arquivo(`${URL}/historico/${id}/comprovante`),
  consultarPix: (id: number) => api.get<Pix>(`${URL}/pix/${id}`),
  salvarPix: (id: number, tipo: TipoPix, chave: string) => api.put<Pix>(`${URL}/pix/${id}`, { tipo, chave }),
  revelarPix: (id: number) => api.post<{ chave: string }>(`${URL}/pix/${id}/revelar`, {}),
};
