import { dataHoraValida } from '../../compartilhado/dataHoraUtil';
import type { Escala, Evento } from '../../nucleo/servicos/agenda';

/**
 * O que falta (ou está errado) nos formulários de evento e escala, campo a campo, na ordem da tela.
 * As regras são as mesmas que já travavam o botão; agora viram mensagens em cada campo.
 */
export type Faltas = [campo: string, mensagem: string][];

const vazio = (texto: string | null | undefined) => !texto?.trim();
const quantidadeInvalida = (n: number | null | undefined) => n === null || n === undefined || Number.isNaN(n) || n < 0;
const valorNegativo = (n: number | null | undefined) => n !== null && n !== undefined && n < 0;

function periodo(inicio: string, fim: string): Faltas {
  const faltas: Faltas = [];
  if (!dataHoraValida(inicio)) faltas.push(['inicio', 'Informe a data e a hora de início.']);
  if (!dataHoraValida(fim)) faltas.push(['fim', 'Informe a data e a hora de término.']);
  else if (dataHoraValida(inicio) && inicio >= fim) faltas.push(['fim', 'O fim precisa ser depois do início.']);
  return faltas;
}

export function faltasEvento(ev: Evento): Faltas {
  const faltas: Faltas = [];
  if (vazio(ev.nome)) faltas.push(['nome', 'Informe o nome do evento.']);
  if (vazio(ev.contratante)) faltas.push(['contratante', 'Informe quem contratou.']);
  if (vazio(ev.local)) faltas.push(['local', 'Informe o local.']);
  if (ev.unidadeId === null) faltas.push(['unidade', 'Escolha a unidade responsável.']);
  faltas.push(...periodo(ev.inicio, ev.fim));
  if (vazio(ev.responsavel)) faltas.push(['responsavel', 'Informe o responsável.']);
  if (!ev.situacao) faltas.push(['situacao', 'Escolha a situação.']);
  if (quantidadeInvalida(ev.veiculosPrevistos)) faltas.push(['veiculos', 'Informe um número (0 se ainda não souber).']);
  if (quantidadeInvalida(ev.capacidade)) faltas.push(['capacidade', 'Informe um número (0 se ainda não souber).']);
  if (quantidadeInvalida(ev.equipePrevista)) faltas.push(['equipe', 'Informe um número (0 se ainda não souber).']);
  if (valorNegativo(ev.valorContratado)) faltas.push(['valor', 'Use um valor igual ou maior que zero.']);
  if (valorNegativo(ev.despesasPrevistas)) faltas.push(['despesas', 'Use um valor igual ou maior que zero.']);
  return faltas;
}

export function faltasEscala(es: Escala): Faltas {
  const faltas: Faltas = [];
  if (es.unidadeId === null) faltas.push(['unidade', 'Escolha a unidade.']);
  faltas.push(...periodo(es.inicio, es.fim));
  if (vazio(es.responsavel)) faltas.push(['responsavel', 'Informe o responsável.']);
  if (!es.situacao) faltas.push(['situacao', 'Escolha a situação.']);
  if (!es.manobristaIds.length) faltas.push(['manobristas', 'Selecione pelo menos um manobrista.']);
  return faltas;
}

/** Leva o foco (e a rolagem) ao campo; datas focam a parte "data" do seletor e grupos, a primeira opção. */
export function focarCampo(id: string): void {
  const el = document.getElementById(id) ?? document.getElementById(`${id}-data`);
  const alvo = el instanceof HTMLFieldSetElement ? el.querySelector<HTMLElement>('input, button') : el;
  alvo?.scrollIntoView?.({ block: 'center' });
  alvo?.focus();
}
