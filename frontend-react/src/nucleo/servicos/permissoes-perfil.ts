import { PermissoesEfetivas, PermissoesPerfil } from '../modelos';
import { api } from './api';

const URL = '/permissoes-perfil';

/** Corpo do PUT: o que o Proprietário define para um perfil. */
export type DadosPermissoes = PermissoesEfetivas;

/** Permissões configuráveis por perfil (só o Proprietário). O servidor também valida e responde 400 com mensagem. */
export const permissoesPerfilServico = {
  listar: () => api.get<PermissoesPerfil[]>(URL),
  salvar: (perfil: PermissoesPerfil['perfil'], dados: DadosPermissoes) => api.put<PermissoesPerfil>(`${URL}/${perfil}`, dados),
};

/** Explicação para quem configura: o que "caixas passados" libera. */
export function textoDiasFichas(dias: number | null): string {
  if (dias === null) return 'Vê as fichas de qualquer data.';
  if (dias === 0) return 'Vê as fichas de hoje e o turno da noite de ontem.';
  if (dias === 1) return 'Vê as fichas de hoje e de ontem, mais a noite de anteontem.';
  return `Vê as fichas de hoje e dos ${dias} dias anteriores, mais a noite do dia anterior a isso.`;
}

/** Recado para quem tem o limite, na lista de fichas (null = sem limite, não há o que dizer). */
export function recadoDiasFichas(dias: number | null | undefined): string | null {
  if (dias === null || dias === undefined) return null;
  if (dias === 0) return 'Você vê os caixas de hoje e o turno da noite de ontem.';
  if (dias === 1) return 'Você vê os caixas de hoje e de ontem, mais a noite de anteontem.';
  return `Você vê os caixas dos últimos ${dias} dias, mais a noite do dia anterior.`;
}
