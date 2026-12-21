/** Funções puras do seletor de data e hora. Valores no formato datetime-local "AAAA-MM-DDTHH:MM" (hora de parede, sem fuso). */

const COMPLETO = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

export const dataHoraValida = (v: string | null | undefined): v is string => !!v && COMPLETO.test(v);

const paraMs = (v: string): number => {
  const [, a, m, d, h, mi] = COMPLETO.exec(v.slice(0, 16))!;
  return Date.UTC(+a, +m - 1, +d, +h, +mi);
};
const deMs = (ms: number) => new Date(ms).toISOString().slice(0, 16);

export const parteData = (v: string) => v.slice(0, 10);
export const parteHora = (v: string) => (v.length >= 16 ? v.slice(11, 16) : '');

export const somarHoras = (v: string, horas: number): string => deMs(paraMs(v) + horas * 3_600_000);
export const somarDias = (v: string, dias: number): string => somarHoras(v, dias * 24);

/** Minutos entre dois valores completos (negativo se `fim` vem antes). */
export const minutosEntre = (inicio: string, fim: string): number => (paraMs(fim) - paraMs(inicio)) / 60_000;

/** Máscara HH:MM enquanto digita: só dígitos, o ":" entra sozinho a partir do terceiro. */
export function mascararHora(texto: string): string {
  const d = texto.replace(/\D/g, '').slice(0, 4);
  return d.length <= 2 ? d : `${d.slice(0, 2)}:${d.slice(2)}`;
}

export type LeituraHora = { ok: true; hora: string } | { ok: false; erro: string };

/** "1830" → 18:30, "9" → 09:00, "930" → 09:30. */
export function lerHora(texto: string): LeituraHora {
  const d = texto.replace(/\D/g, '').slice(0, 4);
  if (!d) return { ok: false, erro: 'Digite a hora no formato 18:30' };
  let h: number; let m: number;
  if (d.length <= 2) { h = +d; m = 0; } else if (d.length === 3) { h = +d[0]; m = +d.slice(1); } else { h = +d.slice(0, 2); m = +d.slice(2); }
  if (h > 23 || m > 59) return { ok: false, erro: 'Hora inválida: use de 00:00 a 23:59' };
  return { ok: true, hora: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}` };
}

export function formatarDuracao(minutos: number): string {
  if (minutos < 60) return `${minutos}min`;
  const h = Math.floor(minutos / 60);
  const m = minutos % 60;
  return m ? `${h}h${String(m).padStart(2, '0')}` : `${h}h`;
}

const noDia = (v: string, opcoes: Intl.DateTimeFormatOptions) => new Date(paraMs(v)).toLocaleDateString('pt-BR', { ...opcoes, timeZone: 'UTC' });

/** "sáb., 29/11" */
export const diaCurto = (v: string) => `${noDia(v, { weekday: 'short' })}, ${noDia(v, { day: '2-digit', month: '2-digit' })}`;
/** "sábado, 29 de novembro" */
export const diaLongo = (v: string) => noDia(v, { weekday: 'long', day: 'numeric', month: 'long' });

/** Opções da lista: de 30 em 30 minutos. */
export const HORAS_LISTA: string[] = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);

/** Índice da primeira opção >= hora (ou a última). */
export function indiceMaisProximo(hora: string): number {
  const i = HORAS_LISTA.findIndex((h) => h >= hora);
  return i < 0 ? HORAS_LISTA.length - 1 : i;
}

/** Se o fim cai no mesmo dia e <= início, passa para o dia seguinte. */
export function ajustarFim(inicio: string, fim: string): string {
  if (!dataHoraValida(inicio) || !dataHoraValida(fim)) return fim;
  if (parteData(inicio) === parteData(fim) && fim <= inicio) return somarDias(fim, 1);
  return fim;
}
