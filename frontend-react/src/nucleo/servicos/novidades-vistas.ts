import { create } from 'zustand';
import type { NivelAcesso } from '../modelos';
import { Novidade, NOVIDADES } from '../onboarding/novidades';
import { carregar, salvar } from './storage';

/** Fala 16: novidades que o usuário ainda não viu (memória por usuário no aparelho; marcadas ao abrir a gaveta do Perdidinho). */

const CHAVE = 'parkflash.novidadesVistas';
type Mapa = Record<string, string[]>;

export const useNovidadesVistas = create<{ mapa: Mapa }>(() => ({ mapa: carregar<Mapa>(CHAVE, {}) }));

/** Novidades do nível ainda não vistas, da mais nova para a mais antiga. */
export function novidadesNaoVistas(nivel: NivelAcesso | null | undefined, vistas: readonly string[] = [], base: Novidade[] = NOVIDADES): Novidade[] {
  if (!nivel) return [];
  return base
    .filter((n) => (n.niveis === 'todos' || n.niveis.includes(nivel)) && !vistas.includes(n.id))
    .map((n, i) => ({ n, i }))
    .sort((a, b) => b.n.data.localeCompare(a.n.data) || a.i - b.i)
    .map(({ n }) => n);
}

/** "Novo: …" sem repetir o prefixo, mais "E mais N." quando há outras. */
export function textoDaNovidade(naoVistas: Novidade[]): string | null {
  if (!naoVistas.length) return null;
  const texto = naoVistas[0].texto.trim();
  const base = /^novo:/i.test(texto) ? texto : `Novo: ${texto}`;
  const mais = naoVistas.length - 1;
  return mais > 0 ? `${base} E mais ${mais}.` : base;
}

export const novidadesServico = {
  marcarVistas(usuario: number, ids: string[]): void {
    if (!ids.length) return;
    const mapa = useNovidadesVistas.getState().mapa;
    const atuais = mapa[usuario] ?? [];
    const novas = ids.filter((id) => !atuais.includes(id));
    if (!novas.length) return;
    const proximo = { ...mapa, [usuario]: [...atuais, ...novas] };
    salvar(CHAVE, proximo);
    useNovidadesVistas.setState({ mapa: proximo });
  },
};
