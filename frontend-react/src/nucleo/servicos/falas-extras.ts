import type { Ficha, NivelAcesso } from '../modelos';
import { rotaPermitida } from '../onboarding/ajuda-busca';
import type { Novidade } from '../onboarding/novidades';
import type { Fala } from './falas-estado';
import { arred, ativas, diaSemanaIdx, plural, somarDias } from './falas-util';
import { DIAS_SEMANA } from './periodo';
import type { PendenciaServidor } from './pendencias';
import { textoDaNovidade } from './novidades-vistas';

/**
 * Falas 9, 15 e 16 do Perdidinho (etapa 3): evento de amanhã sem escala, aniversário de uso, dia cheio da unidade e
 * novidades. Puras: `(dados, hoje) → Fala | null`. Sem dado suficiente, a fala não acontece.
 */

export const AMOSTRAS_PICO_MINIMAS = 4;
export const SEMANAS_PICO = 8;
export const PICO_ATE_HORA = 12;

/* Fala 9 */

/** "Amanhã: {evento} em {unidade}, {hora}. Já combinou a equipe?" 1x por evento, na véspera (o servidor só devolve amanhã). */
export function falaEventoAmanha(pendencias: PendenciaServidor[], pendenciasCarregadas: boolean, validaAte: number): Fala | null {
  if (!pendenciasCarregadas) return null;
  const p = pendencias.find((x) => x.tipo === 'eventoAmanhaSemEscala');
  if (!p || p.quantidade <= 0 || !p.proximoNome || !p.proximaUnidade || !p.proximaHora || p.proximoId === undefined) return null;
  return {
    id: `eventoAmanha:${p.proximoId}`, numero: 9, canais: ['balao', 'painel'], prioridade: 2, noPainel: true, humor: 'pensando', gesto: 'encolher',
    texto: `Amanhã: ${p.proximoNome} em ${p.proximaUnidade}, ${p.proximaHora}. Já combinou a equipe?`,
    acao: { rotulo: 'Ver agenda', rota: p.rota || '/app/escalas' },
    chave: `evento:${p.proximoId}`, validaAte,
  };
}

/* Fala 15: aniversário */

/** Fichas que contam para "desde quando uso": as do usuário, para o operador; as visíveis a ele, para os demais. */
export function primeiraFicha(fichas: Ficha[], nivel: NivelAcesso, usuarioId: number | null | undefined): string | null {
  const dele = ativas(fichas).filter((f) => nivel !== 'Operador' || (usuarioId != null && f.responsavelId === usuarioId));
  return dele.reduce<string | null>((menor, f) => (menor === null || f.data < menor ? f.data : menor), null);
}

const bissexto = (ano: number) => (ano % 4 === 0 && ano % 100 !== 0) || ano % 400 === 0;

/** "Hoje faz {n} ano(s) de Park Flash." Só no dia (29/02 comemora em 28/02 nos anos comuns); menos de 1 ano, nada. */
export function falaAniversario(primeira: string | null, hoje: string, validaAte: number): Fala | null {
  if (!primeira) return null;
  const ano = Number(hoje.slice(0, 4));
  const anos = ano - Number(primeira.slice(0, 4));
  if (anos < 1) return null;
  const mesDia = primeira.slice(5);
  const diaCerto = hoje.slice(5) === mesDia || (mesDia === '02-29' && !bissexto(ano) && hoje.slice(5) === '02-28');
  if (!diaCerto) return null;
  return {
    id: 'aniversario', numero: 15, canais: ['balao', 'painel'], prioridade: 4, noPainel: true, humor: 'feliz', gesto: 'pulinho',
    texto: `Hoje faz ${anos} ${plural(anos, 'ano', 'anos')} de Park Flash.`, chave: `aniversario:${ano}`, validaAte,
  };
}

/* Fala 15: dia cheio */

export interface PicoDaUnidade {
  unidadeId: number;
  dia: number;
  media: number;
}

/**
 * Por unidade, a média de carros por dia da semana nas últimas 8 semanas (terminando ontem). O dia de hoje só é "cheio" se
 * tiver pelo menos 4 amostras, houver outro dia da semana com 4+ amostras para comparar e a média dele for a maior (sem empate).
 * Devolve o pico de hoje da unidade com maior média.
 */
export function picoDeHoje(fichas: Ficha[], hoje: string): PicoDaUnidade | null {
  const inicio = somarDias(hoje, -SEMANAS_PICO * 7);
  const fim = somarDias(hoje, -1);
  const idxHoje = diaSemanaIdx(hoje);
  const porUnidade = new Map<number, Map<string, number>>();
  for (const f of ativas(fichas)) {
    if (f.data < inicio || f.data > fim) continue;
    const dias = porUnidade.get(f.unidadeId) ?? new Map<string, number>();
    dias.set(f.data, (dias.get(f.data) ?? 0) + f.totalCarros);
    porUnidade.set(f.unidadeId, dias);
  }
  let melhor: PicoDaUnidade | null = null;
  for (const [unidadeId, dias] of porUnidade) {
    const grupos = new Map<number, number[]>();
    for (const [data, total] of dias) {
      const idx = diaSemanaIdx(data);
      grupos.set(idx, [...(grupos.get(idx) ?? []), total]);
    }
    const medias = [...grupos.entries()]
      .filter(([, totais]) => totais.length >= AMOSTRAS_PICO_MINIMAS)
      .map(([idx, totais]) => ({ idx, media: totais.reduce((s, n) => s + n, 0) / totais.length }));
    const hojeM = medias.find((m) => m.idx === idxHoje);
    if (!hojeM || medias.length < 2) continue;
    if (!medias.every((m) => m.idx === idxHoje || m.media < hojeM.media)) continue;
    const media = Math.round(arred(hojeM.media));
    if (media < 1) continue;
    if (!melhor || media > melhor.media) melhor = { unidadeId, dia: idxHoje, media };
  }
  return melhor;
}

const HORA_SP = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', hourCycle: 'h23' });

/** "{Dia} costuma ser cheio em {unidade}: {media} carros." Só no histórico, de manhã (antes das 12h de São Paulo). */
export function falaPico(fichas: Ficha[], unidades: { id: number; nome: string }[], hoje: string, agora: Date, validaAte: number): Fala | null {
  if (Number(HORA_SP.format(agora)) >= PICO_ATE_HORA) return null;
  const pico = picoDeHoje(fichas, hoje);
  const unidade = pico && unidades.find((u) => u.id === pico.unidadeId);
  if (!pico || !unidade) return null;
  return {
    id: `pico:${pico.unidadeId}`, numero: 15, canais: ['painel'], prioridade: 4, noPainel: true, humor: 'explicando',
    texto: `${DIAS_SEMANA[pico.dia]} costuma ser cheio em ${unidade.nome}: ${pico.media} ${plural(pico.media, 'carro', 'carros')}.`,
    acao: { rotulo: 'Ver escala', rota: '/app/escalas' },
    chave: `pico:${pico.unidadeId}:${hoje}`, validaAte,
  };
}

/* Fala 16 */

/** "Novo: {texto}" (+ "E mais N."), com link quando a novidade mais nova tem tela que o nível pode abrir. */
export function falaNovidade(naoVistas: Novidade[], nivel: NivelAcesso, validaAte: number): Fala | null {
  const texto = textoDaNovidade(naoVistas);
  if (!texto) return null;
  const rota = naoVistas[0].rota;
  return {
    // `surpreso` é só para urgência nova: novidade é curiosidade.
    id: 'novidade', numero: 16, canais: ['balao', 'painel'], prioridade: 4, noPainel: false, humor: 'curioso', gesto: 'pulinho', texto,
    acao: rota && rotaPermitida(nivel, rota) ? { rotulo: 'Ver como funciona', rota } : undefined,
    chave: `novidade:${naoVistas[0].id}`, validaAte,
  };
}
