import { PermissoesEfetivas } from '../modelos';
import { permissoesDe, podeAcessar, rotaInicial } from './permissoes';

describe('permissoes', () => {
  it('Proprietário acessa tudo', () => {
    for (const rota of ['dashboard', 'socios', 'usuarios', 'divisao-lucro', 'fichas/:id/editar']) {
      expect(podeAcessar('Proprietário', rota)).toBe(true);
    }
  });

  it('Gerente não vê sócios, usuários nem divisão de lucro', () => {
    expect(podeAcessar('Gerente', 'dashboard')).toBe(true);
    expect(podeAcessar('Gerente', 'despesas')).toBe(true);
    expect(podeAcessar('Gerente', 'socios')).toBe(false);
    expect(podeAcessar('Gerente', 'usuarios')).toBe(false);
    expect(podeAcessar('Gerente', 'divisao-lucro')).toBe(false);
  });

  it('Operador só lança fichas e vê manobristas', () => {
    expect(podeAcessar('Operador', 'fichas')).toBe(true);
    expect(podeAcessar('Operador', 'fichas/nova')).toBe(true);
    expect(podeAcessar('Operador', 'manobristas')).toBe(true);
    expect(podeAcessar('Operador', 'perfil')).toBe(true);
    expect(podeAcessar('Operador', 'fichas/:id/editar')).toBe(false);
    expect(podeAcessar('Operador', 'dashboard')).toBe(false);
    expect(podeAcessar('Operador', 'relatorios')).toBe(false);
  });

  it('pagamentos são exclusivos de Gerente e Proprietário', () => {
    expect(podeAcessar('Proprietário', 'pagamentos-manobristas')).toBe(true);
    expect(podeAcessar('Gerente', 'pagamentos-manobristas')).toBe(true);
    expect(podeAcessar('Operador', 'pagamentos-manobristas')).toBe(false);
    expect(podeAcessar(null, 'pagamentos-manobristas')).toBe(false);
  });

  it('sem usuário não acessa nada', () => {
    expect(podeAcessar(null, 'perfil')).toBe(false);
  });

  it('escolhe a tela inicial pelo nível', () => {
    expect(rotaInicial('Gerente')).toBe('/app/dashboard');
    expect(rotaInicial('Operador')).toBe('/app/fichas');
  });

  describe('permissões efetivas do perfil', () => {
    const tudo: PermissoesEfetivas = { diasFichasPassadas: null, verValores: true, verPainelRelatorios: true, pagarManobristas: true, editarFichas: true };

    it('sem o campo, vale tudo liberado (servidor antigo)', () => {
      expect(permissoesDe({})).toEqual(tudo);
      expect(permissoesDe(null)).toEqual(tudo);
      expect(podeAcessar('Gerente', 'dashboard', undefined)).toBe(true);
    });

    it('Dashboard, Relatórios e Carros por mês seguem "Dashboard e relatórios"', () => {
      const sem = { ...tudo, verPainelRelatorios: false };
      for (const rota of ['dashboard', 'relatorios', 'carros-por-mes']) {
        expect(podeAcessar('Gerente', rota, sem)).toBe(false);
        expect(podeAcessar('Gerente', rota, tudo)).toBe(true);
      }
      expect(podeAcessar('Gerente', 'fichas', sem)).toBe(true);
      expect(podeAcessar('Gerente', 'despesas', sem)).toBe(true);
    });

    it('Pagamentos seguem "Pagar manobristas" e edição segue "Editar e excluir fichas"', () => {
      expect(podeAcessar('Gerente', 'pagamentos-manobristas', { ...tudo, pagarManobristas: false })).toBe(false);
      expect(podeAcessar('Gerente', 'fichas/:id/editar', { ...tudo, editarFichas: false })).toBe(false);
      expect(podeAcessar('Gerente', 'fichas/:id/editar', tudo)).toBe(true);
    });

    it('a permissão nunca libera o que o nível não tem', () => {
      expect(podeAcessar('Operador', 'dashboard', tudo)).toBe(false);
      expect(podeAcessar('Gerente', 'usuarios', tudo)).toBe(false);
      expect(podeAcessar('Gerente', 'permissoes', tudo)).toBe(false);
      expect(podeAcessar('Proprietário', 'permissoes', tudo)).toBe(true);
    });

    it('sem "ver valores", Despesas fica inacessível (o servidor responde 403)', () => {
      expect(podeAcessar('Gerente', 'despesas', tudo)).toBe(true);
      expect(podeAcessar('Gerente', 'despesas', { ...tudo, verValores: false })).toBe(false);
      expect(podeAcessar('Proprietário', 'despesas', tudo)).toBe(true);
    });

    it('a tela inicial não manda para o Dashboard quando ele está desligado', () => {
      expect(rotaInicial('Gerente', { ...tudo, verPainelRelatorios: false })).toBe('/app/fichas');
      expect(rotaInicial('Gerente', tudo)).toBe('/app/dashboard');
      expect(rotaInicial('Gerente')).toBe('/app/dashboard');
      expect(rotaInicial('Sócio', { ...tudo, verPainelRelatorios: false })).toBe('/app/sociedade');
    });
  });
});
