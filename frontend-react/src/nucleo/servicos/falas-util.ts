import { valoresOcultos, type Ficha } from '../modelos';

/** Utilitários puros das falas do Perdidinho (datas ISO sem fuso, plural, fichas ativas). */

export const plural = (n: number, um: string, varios: string) => (n === 1 ? um : varios);
export const arred = (n: number) => Math.round(n * 100) / 100;
/** CANCELADA nunca entra nas contas das falas. */
export const ativas = (fichas: Ficha[]) => fichas.filter((f) => f.situacao !== 'CANCELADA');
/** Fichas ativas com dinheiro à vista: falas de valores nunca usam as que o perfil não pode ver (chegam null). */
export const ativasComValores = (fichas: Ficha[]) => ativas(fichas).filter((f) => !valoresOcultos(f));

export function somarDias(dataIso: string, dias: number): string {
  const [a, m, d] = dataIso.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
}

export function diasEntre(deIso: string, ateIso: string): number {
  const t = (s: string) => { const [a, m, d] = s.split('-').map(Number); return Date.UTC(a, m - 1, d); };
  return Math.round((t(ateIso) - t(deIso)) / 86_400_000);
}

/** 0 = domingo … 6 = sábado. */
export function diaSemanaIdx(dataIso: string): number {
  const [a, m, d] = dataIso.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d)).getUTCDay();
}

export function diasNoMes(ano: number, mes: number): number {
  return new Date(Date.UTC(ano, mes, 0)).getUTCDate();
}

/** Mês anterior ao da data: `{ ano, mes (1–12) }`. */
export function mesAnteriorDe(dataIso: string): { ano: number; mes: number } {
  const ano = Number(dataIso.slice(0, 4));
  const mes = Number(dataIso.slice(5, 7));
  return mes === 1 ? { ano: ano - 1, mes: 12 } : { ano, mes: mes - 1 };
}
