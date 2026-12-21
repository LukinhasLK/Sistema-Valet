import { Usuario } from '../modelos';
import { api } from '../servicos/api';
import { apiFalsa } from '../../testes/api-falsa';
import { contarRascunhos, salvarRascunho } from '../servicos/rascunho-ficha';
import { fichasServico } from './fichas';
import { aoMudarSessaoEmOutraAba, authServico, useAuth } from './auth';

const dario: Usuario = { id: 3, nome: 'Dario', email: 'dario@email.com', nivel: 'Operador' };
/** Cargas iniciais permitidas ao Operador (sem despesas e usuários). */
const cargas = { '/api/unidades': { corpo: [] }, '/api/manobristas': { corpo: [] }, '/api/fichas': { corpo: [] } };

describe('autenticação', () => {
  beforeEach(() => {
    localStorage.clear();
    authServico.logout();
  });

  it('autentica pela API e guarda apenas o token', async () => {
    const pedidos = apiFalsa({ 'POST /api/auth/login': { corpo: { token: 'jwt-de-teste', usuario: dario } }, ...cargas });
    expect(await authServico.login('dario@email.com', '123456')).toBe(true);
    expect(useAuth.getState().usuario).toEqual(dario);
    expect(pedidos.map((p) => p.url).sort()).toEqual(['/api/auth/login', '/api/fichas', '/api/manobristas', '/api/unidades']);
    const salvo = Object.values(localStorage).join(' ');
    expect(salvo).toContain('jwt-de-teste');
    expect(salvo).not.toContain('123456');
  });

  it('Gerente sem "Ver valores" entra sem buscar despesas (o 403 derrubaria o login)', async () => {
    const pedro: Usuario = {
      id: 2, nome: 'Pedro', email: 'pedro@email.com', nivel: 'Gerente',
      permissoes: { diasFichasPassadas: 0, verValores: false, verPainelRelatorios: false, pagarManobristas: false, editarFichas: false },
    };
    const pedidos = apiFalsa({
      'POST /api/auth/login': { corpo: { token: 'jwt-gerente', usuario: pedro } }, ...cargas,
      '/api/despesas': { status: 403, corpo: { mensagem: 'Seu perfil não pode ver valores.' } },
    });
    expect(await authServico.login('pedro@email.com', '123456')).toBe(true);
    expect(useAuth.getState().usuario?.id).toBe(2);
    expect(pedidos.map((p) => p.url)).not.toContain('/api/despesas');
  });

  it('retorna false quando o servidor recusa as credenciais', async () => {
    apiFalsa({ 'POST /api/auth/login': { status: 401, corpo: { mensagem: 'E-mail ou senha incorretos.' } } });
    expect(await authServico.login('dario@email.com', 'errada')).toBe(false);
    expect(useAuth.getState().usuario).toBeNull();
  });

  it('senha aceita mas a carga dos dados falha (sinal ruim): não entra, e o rascunho da ficha fica', async () => {
    salvarRascunho(dario.id, null, { observacoes: 'ficha pela metade' });
    apiFalsa({
      'POST /api/auth/login': { corpo: { token: 'jwt-de-teste', usuario: dario } }, ...cargas,
      '/api/fichas': { status: 503, corpo: { mensagem: 'Servidor reiniciando.' } },
    });
    await expect(authServico.login('dario@email.com', '123456')).rejects.toThrow();
    expect(useAuth.getState().token).toBeNull();
    expect(useAuth.getState().usuario).toBeNull();
    expect(contarRascunhos(dario.id)).toBe(1);
  });

  it('sair de propósito continua apagando os rascunhos (aparelho compartilhado)', async () => {
    apiFalsa({ 'POST /api/auth/login': { corpo: { token: 'jwt-de-teste', usuario: dario } }, ...cargas });
    await authServico.login('dario@email.com', '123456');
    salvarRascunho(dario.id, null, { observacoes: 'ficha pela metade' });
    authServico.logout();
    expect(contarRascunhos(dario.id)).toBe(0);
  });

  describe('outra aba do mesmo navegador', () => {
    async function entrar() {
      apiFalsa({ 'POST /api/auth/login': { corpo: { token: 'jwt-de-teste', usuario: dario } }, ...cargas });
      await authServico.login('dario@email.com', '123456');
    }

    it('saiu na outra aba: esta sai também e esquece os dados', async () => {
      await entrar();
      const limpar = vi.spyOn(fichasServico, 'limpar');
      const recarregar = vi.fn();
      aoMudarSessaoEmOutraAba(null, recarregar);
      expect(useAuth.getState().token).toBeNull();
      expect(useAuth.getState().usuario).toBeNull();
      expect(limpar).toHaveBeenCalled();
      expect(recarregar).not.toHaveBeenCalled();
      limpar.mockRestore();
    });

    it('outro usuário entrou na outra aba: esta larga a sessão antiga, recarrega e não apaga o token novo', async () => {
      await entrar();
      localStorage.setItem('parkflash.v3.token', JSON.stringify('jwt-do-operador')); // gravado pela outra aba
      const recarregar = vi.fn();
      aoMudarSessaoEmOutraAba(JSON.stringify('jwt-do-operador'), recarregar);
      expect(useAuth.getState().usuario).toBeNull();
      expect(recarregar).toHaveBeenCalledTimes(1);
      expect(localStorage.getItem('parkflash.v3.token')).toBe(JSON.stringify('jwt-do-operador'));
    });

    it('o mesmo token não muda nada', async () => {
      await entrar();
      const recarregar = vi.fn();
      aoMudarSessaoEmOutraAba(JSON.stringify('jwt-de-teste'), recarregar);
      expect(useAuth.getState().usuario).toEqual(dario);
      expect(recarregar).not.toHaveBeenCalled();
    });

    it('o evento storage do navegador chega até a sessão', async () => {
      await entrar();
      window.dispatchEvent(new StorageEvent('storage', { key: 'parkflash.v3.token', newValue: null, storageArea: localStorage }));
      expect(useAuth.getState().usuario).toBeNull();
      await entrar();
      window.dispatchEvent(new StorageEvent('storage', { key: 'parkflash.v3.outra-coisa', newValue: null, storageArea: localStorage }));
      expect(useAuth.getState().usuario).toEqual(dario);
    });
  });

  it('envia o token nas chamadas e encerra a sessão em 401', async () => {
    apiFalsa({ 'POST /api/auth/login': { corpo: { token: 'jwt-de-teste', usuario: dario } }, ...cargas });
    await authServico.login('dario@email.com', '123456');
    const pedidos = apiFalsa({ '/api/unidades': { status: 401, corpo: { mensagem: 'Sessão expirada.' } } });
    await expect(api.get('/unidades')).rejects.toThrow();
    expect(pedidos[0].cabecalhos.Authorization).toBe('Bearer jwt-de-teste');
    expect(useAuth.getState().usuario).toBeNull();
    expect(useAuth.getState().token).toBeNull();
  });

  it('sem rede ao abrir o app, mantém o login e mostra "sem conexão"', async () => {
    vi.useFakeTimers();
    try {
      useAuth.setState({ token: 'jwt-salvo' });
      vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('Failed to fetch'); }));
      const restaurando = authServico.restaurarSessao();
      await vi.advanceTimersByTimeAsync(5000);
      await restaurando;
      expect(useAuth.getState().token).toBe('jwt-salvo');
      expect(useAuth.getState().semConexao).toBe(true);
      expect(useAuth.getState().usuario).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it('servidor fora do ar (5xx) também não apaga o login', async () => {
    vi.useFakeTimers();
    try {
      useAuth.setState({ token: 'jwt-salvo' });
      apiFalsa({ '/api/auth/me': { status: 503 } });
      const restaurando = authServico.restaurarSessao();
      await vi.advanceTimersByTimeAsync(5000);
      await restaurando;
      expect(useAuth.getState().token).toBe('jwt-salvo');
    } finally {
      vi.useRealTimers();
    }
  });

  it('token vencido (401) ao abrir o app encerra a sessão', async () => {
    useAuth.setState({ token: 'jwt-vencido' });
    apiFalsa({ '/api/auth/me': { status: 401 } });
    await authServico.restaurarSessao();
    expect(useAuth.getState().token).toBeNull();
    expect(useAuth.getState().semConexao).toBe(false);
  });

  it('um 401 atrasado da sessão anterior não derruba o usuário seguinte', async () => {
    // Usuário A fez uma requisição; enquanto ela não volta, A sai e B entra no mesmo aparelho.
    let liberar: (r: Response) => void = () => undefined;
    useAuth.setState({ token: 'jwt-de-a', usuario: dario });
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((r) => { liberar = r; })));
    const deA = api.get('/fichas');
    useAuth.setState({ token: 'jwt-de-b', usuario: { ...dario, id: 9, nome: 'B' } });
    liberar(new Response(null, { status: 401 }));
    await expect(deA).rejects.toThrow();
    expect(useAuth.getState().token).toBe('jwt-de-b');
    expect(useAuth.getState().usuario?.nome).toBe('B');
  });

  it('troca a senha pela API', async () => {
    const pedidos = apiFalsa({ 'PUT /api/auth/senha': { status: 204 } });
    await authServico.trocarSenha('123456', 'nova-senha');
    expect(pedidos[0].metodo).toBe('PUT');
    expect(pedidos[0].corpo).toEqual({ senhaAtual: '123456', novaSenha: 'nova-senha' });
  });

  describe('permissões atualizadas', () => {
    const comTudo = { diasFichasPassadas: null, verValores: true, verPainelRelatorios: true, pagarManobristas: true, editarFichas: true };

    it('relê /auth/me e atualiza as permissões da sessão, respeitando o intervalo mínimo', async () => {
      apiFalsa({ 'POST /api/auth/login': { corpo: { token: 'jwt', usuario: { ...dario, nivel: 'Gerente', permissoes: comTudo } } }, ...cargas, '/api/despesas': { corpo: [] } });
      await authServico.login('dario@email.com', '123456');
      const pedidos = apiFalsa({ '/api/auth/me': { corpo: { ...dario, nivel: 'Gerente', permissoes: { ...comTudo, verPainelRelatorios: false } } } });
      await authServico.atualizarPermissoes(0);
      expect(useAuth.getState().usuario?.permissoes?.verPainelRelatorios).toBe(false);
      await authServico.atualizarPermissoes(60_000);
      expect(pedidos.filter((p) => p.url === '/api/auth/me')).toHaveLength(1);
    });

    it('um 403 da API dispara a releitura das permissões', async () => {
      apiFalsa({ 'POST /api/auth/login': { corpo: { token: 'jwt', usuario: { ...dario, nivel: 'Gerente', permissoes: comTudo } } }, ...cargas, '/api/despesas': { corpo: [] } });
      await authServico.login('dario@email.com', '123456');
      // Garante que a última releitura ficou "antiga" o bastante para o 403 poder disparar outra.
      await authServico.atualizarPermissoes(0);
      await new Promise((r) => setTimeout(r, 5));
      const pedidos = apiFalsa({
        '/api/despesas': { status: 403, corpo: { mensagem: 'Seu perfil não vê valores.' } },
        '/api/auth/me': { corpo: { ...dario, nivel: 'Gerente', permissoes: { ...comTudo, verValores: false, verPainelRelatorios: false } } },
      });
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(Date.now() + 10_000);
      await expect(api.get('/despesas')).rejects.toThrow();
      vi.useRealTimers();
      await vi.waitFor(() => expect(useAuth.getState().usuario?.permissoes?.verValores).toBe(false));
      expect(pedidos.some((p) => p.url === '/api/auth/me')).toBe(true);
    });
  });
});
