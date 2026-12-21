import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { useAuth } from './nucleo/estado/auth';
import type { NivelAcesso, PermissoesEfetivas } from './nucleo/modelos';
import { ComPermissao, Inicio } from './rotas';

const LIBERADO: PermissoesEfetivas = { diasFichasPassadas: null, verValores: true, verPainelRelatorios: true, pagarManobristas: true, editarFichas: true };
const entrar = (nivel: NivelAcesso, permissoes?: PermissoesEfetivas) =>
  useAuth.setState({ usuario: { id: 2, nome: 'Bia', email: 'b@x.com', nivel, permissoes }, token: 't' });

afterEach(() => { cleanup(); useAuth.setState({ usuario: null, token: null }); });

function abrir(inicial: string) {
  render(
    <MemoryRouter initialEntries={[inicial]}>
      <Routes>
        <Route path="/" element={<Inicio />} />
        <Route path="/app/dashboard" element={<ComPermissao rota="dashboard"><p>PAINEL</p></ComPermissao>} />
        <Route path="/app/despesas" element={<ComPermissao rota="despesas"><p>DESPESAS</p></ComPermissao>} />
        <Route path="/app/pagamentos-manobristas" element={<ComPermissao rota="pagamentos-manobristas"><p>PAGAMENTOS</p></ComPermissao>} />
        <Route path="/app/fichas" element={<p>FICHAS</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('guardas de rota com permissões do perfil', () => {
  it('Gerente sem Dashboard e relatórios é mandado para Fichas', () => {
    entrar('Gerente', { ...LIBERADO, verPainelRelatorios: false });
    abrir('/app/dashboard');
    expect(screen.getByText('FICHAS')).toBeTruthy();
  });

  it('Gerente com tudo liberado (ou sem o campo) abre o Dashboard', () => {
    entrar('Gerente');
    abrir('/app/dashboard');
    expect(screen.getByText('PAINEL')).toBeTruthy();
  });

  it('a entrada "/" vai para Fichas quando o Dashboard está desligado', () => {
    entrar('Gerente', { ...LIBERADO, verPainelRelatorios: false });
    abrir('/');
    expect(screen.getByText('FICHAS')).toBeTruthy();
  });

  it('sem "ver valores", Despesas fica inacessível', () => {
    entrar('Gerente', { ...LIBERADO, verValores: false, verPainelRelatorios: false, editarFichas: false });
    abrir('/app/despesas');
    expect(screen.getByText('FICHAS')).toBeTruthy();
  });

  it('sem "pagar manobristas", Pagamentos fica inacessível', () => {
    entrar('Gerente', { ...LIBERADO, pagarManobristas: false });
    abrir('/app/pagamentos-manobristas');
    // Sem Pagamentos, volta para a tela inicial do perfil (Dashboard continua liberado).
    expect(screen.queryByText('PAGAMENTOS')).toBeNull();
    expect(screen.getByText('PAINEL')).toBeTruthy();
  });
});
