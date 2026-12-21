import { cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { useAuth } from '../../nucleo/estado/auth';
import type { PermissoesEfetivas } from '../../nucleo/modelos';
import { BarraInferior } from '../BarraInferior';

const LIBERADO: PermissoesEfetivas = { diasFichasPassadas: null, verValores: true, verPainelRelatorios: true, pagarManobristas: true, editarFichas: true };
afterEach(() => { cleanup(); useAuth.setState({ usuario: null, token: null }); });

function abrir(permissoes?: PermissoesEfetivas) {
  useAuth.setState({ usuario: { id: 2, nome: 'Bia', email: 'b@x.com', nivel: 'Gerente', permissoes }, token: 't' });
  render(<MemoryRouter><BarraInferior /></MemoryRouter>);
}

describe('barra inferior com permissões', () => {
  it('mostra Início e Despesas quando liberados', () => {
    abrir(LIBERADO);
    expect(screen.getByRole('link', { name: 'Início' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Despesas' })).toBeTruthy();
  });

  it('esconde Início sem Dashboard e Despesas sem "ver valores"', () => {
    abrir({ ...LIBERADO, verValores: false, verPainelRelatorios: false, editarFichas: false });
    expect(screen.queryByRole('link', { name: 'Início' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Despesas' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Fichas' })).toBeTruthy();
  });
});
