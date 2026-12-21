import { NivelAcesso, PermissoesEfetivas } from '../modelos';

/** Quem trabalha na operação. O Sócio só consulta a própria sociedade. */
const TODOS: NivelAcesso[] = ['Proprietário', 'Gerente', 'Operador'];
const GESTAO: NivelAcesso[] = ['Proprietário', 'Gerente'];
const PROPRIETARIO: NivelAcesso[] = ['Proprietário'];

/** Quem pode acessar cada rota de /app (mesma regra para menu e roleGuard). */
export const PERMISSOES: Record<string, NivelAcesso[]> = {
  dashboard: GESTAO,
  notificacoes: GESTAO,
  fichas: TODOS,
  'fichas/nova': TODOS,
  'fichas/:id/editar': GESTAO,
  relatorios: GESTAO,
  manobristas: TODOS,
  'pagamentos-manobristas': GESTAO,
  'divisao-lucro': PROPRIETARIO,
  despesas: GESTAO,
  'carros-por-mes': GESTAO,
  unidades: PROPRIETARIO,
  eventos: GESTAO,
  escalas: GESTAO,
  socios: PROPRIETARIO,
  usuarios: PROPRIETARIO,
  permissoes: PROPRIETARIO,
  sociedade: ['Proprietário', 'Sócio'],
  /** Atalho da barra inferior do celular, só para o sócio (o proprietário chega pelo menu). */
  'sociedade-atalho': ['Sócio'],
  perfil: [...TODOS, 'Sócio'],
};

/** Tudo liberado: vale para o Proprietário e quando o servidor não informa permissões (compatibilidade). */
export const PERMISSOES_LIBERADAS: PermissoesEfetivas = {
  diasFichasPassadas: null, verValores: true, verPainelRelatorios: true, pagarManobristas: true, editarFichas: true,
};

/** Rotas que o Proprietário pode desligar por perfil: qual permissão efetiva cada uma exige. */
const EXIGE_PERMISSAO: Record<string, 'verValores' | 'verPainelRelatorios' | 'pagarManobristas' | 'editarFichas'> = {
  /** O servidor recusa /api/despesas (403) para quem não vê valores. */
  despesas: 'verValores',
  dashboard: 'verPainelRelatorios',
  relatorios: 'verPainelRelatorios',
  'carros-por-mes': 'verPainelRelatorios',
  'pagamentos-manobristas': 'pagarManobristas',
  'fichas/:id/editar': 'editarFichas',
};

/**
 * Leitor da sessão para quem não é componente (tour, ajuda, falas). Registrado por auth.ts; sem sessão, tudo liberado.
 * Componentes devem ler `usePermissoes()` para re-renderizar quando as permissões mudarem.
 */
let leitorDaSessao: () => PermissoesEfetivas | undefined = () => undefined;
export const registrarLeitorDePermissoes = (leitor: () => PermissoesEfetivas | undefined): void => { leitorDaSessao = leitor; };
export const permissoesAtuais = (): PermissoesEfetivas => leitorDaSessao() ?? PERMISSOES_LIBERADAS;

/** Permissões efetivas de um usuário (ausência do campo = tudo liberado). */
export const permissoesDe = (usuario: { permissoes?: PermissoesEfetivas } | null | undefined): PermissoesEfetivas =>
  usuario?.permissoes ?? PERMISSOES_LIBERADAS;

/** Única fonte de verdade de acesso: o nível decide a rota e, para Gerente/Operador, as permissões do perfil restringem. */
export function podeAcessar(nivel: NivelAcesso | null | undefined, rota: string, permissoes?: PermissoesEfetivas | null): boolean {
  const niveis = PERMISSOES[rota];
  if (!nivel || !niveis?.includes(nivel)) return false;
  const exigida = EXIGE_PERMISSAO[rota];
  return !exigida || (permissoes ?? PERMISSOES_LIBERADAS)[exigida];
}

/** Tela inicial de cada nível após o login. */
export function rotaInicial(nivel: NivelAcesso | null | undefined, permissoes?: PermissoesEfetivas | null): string {
  if (nivel === 'Sócio') return '/app/sociedade';
  return podeAcessar(nivel, 'dashboard', permissoes) ? '/app/dashboard' : '/app/fichas';
}
