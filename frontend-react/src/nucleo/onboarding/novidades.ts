import type { NivelAcesso } from '../modelos';

/** Novidade da versão, mostrada uma vez por versão. */
export interface Novidade {
  id: string;
  /** AAAA-MM-DD */
  data: string;
  texto: string;
  rota?: string;
  niveis: NivelAcesso[] | 'todos';
}

export const NOVIDADES: Novidade[] = [
  {
    id: 'perdidinho-topo',
    data: '2026-11-28',
    texto: 'Novo: o Perdidinho no topo mostra seus avisos e pendências, sem o sino.',
    niveis: 'todos',
  },
  {
    id: 'ajuda-ao-lancar-ficha',
    data: '2026-11-28',
    texto: 'Novo: o Perdidinho explica o que falta ao lançar uma ficha.',
    rota: '/app/fichas/nova',
    niveis: ['Proprietário', 'Gerente', 'Operador'],
  },
  {
    id: 'resumo-de-ontem',
    data: '2026-11-28',
    texto: 'Novo: o Perdidinho conta quantos carros e quanto rendeu ontem.',
    rota: '/app/fichas',
    niveis: ['Proprietário', 'Gerente', 'Operador'],
  },
  {
    id: 'google-calendar-agenda',
    data: '2026-11-28',
    texto: 'Novo: veja Eventos e Escalas no Google Calendar do celular.',
    rota: '/app/eventos',
    niveis: ['Proprietário', 'Gerente'],
  },
  {
    id: 'excluir-unidade',
    data: '2026-11-28',
    texto: 'Novo: exclua uma unidade sem histórico; com histórico, ela é desativada.',
    rota: '/app/unidades',
    niveis: ['Proprietário'],
  },
];
