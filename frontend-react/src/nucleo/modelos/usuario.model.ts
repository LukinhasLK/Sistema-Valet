export type NivelAcesso = 'Proprietário' | 'Gerente' | 'Operador' | 'Sócio';

export const NIVEIS_ACESSO: NivelAcesso[] = ['Proprietário', 'Gerente', 'Operador', 'Sócio'];

/** O que a pessoa logada pode fazer (efetivo: o Proprietário sempre tem tudo liberado). */
export interface PermissoesEfetivas {
  /** null = sem limite; 0 = só hoje; N = hoje e os N dias anteriores. */
  diasFichasPassadas: number | null;
  verValores: boolean;
  verPainelRelatorios: boolean;
  pagarManobristas: boolean;
  editarFichas: boolean;
}

/** Permissões configuráveis de um perfil (tela do Proprietário). */
export interface PermissoesPerfil extends PermissoesEfetivas {
  perfil: 'Gerente' | 'Operador';
}

export interface Usuario {
  id: number;
  nome: string;
  email: string;
  nivel: NivelAcesso;
  ativo?: boolean;
  unidadeIds?: number[];
  /** Só no nível Sócio: qual sócio este login representa. */
  socioId?: number | null;
  /** Vem de /auth/me. Sem o campo (servidor antigo), vale tudo liberado. */
  permissoes?: PermissoesEfetivas;
  /** Só existe no modo demonstração (localStorage); no back end fica com hash BCrypt. */
  senha?: string;
}
