import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useAuth } from '../../../nucleo/estado/auth';
import { usuariosServico, useUsuarios } from '../../../nucleo/estado/usuarios';
import { Usuario } from '../../../nucleo/modelos';
import { apiFalsa } from '../../../testes/api-falsa';
import Usuarios from '../Usuarios';

const dono: Usuario = { id: 1, nome: 'Dono', email: 'dono@email.com', nivel: 'Proprietário', ativo: true };
const bruno: Usuario = { id: 2, nome: 'Bruno', email: 'bruno@email.com', nivel: 'Gerente', ativo: true, unidadeIds: [] };
const carla: Usuario = { id: 3, nome: 'Carla', email: 'carla@email.com', nivel: 'Operador', ativo: false, unidadeIds: [] };

afterEach(() => {
  // Desmonta antes de limpar os stores (senão a tela re-renderiza vazia no meio da limpeza).
  cleanup();
  vi.restoreAllMocks();
  useUsuarios.setState({ usuarios: [] });
  useAuth.setState({ usuario: null });
});

function abrirTela() {
  useAuth.setState({ usuario: dono });
  useUsuarios.setState({ usuarios: [dono, bruno, carla] });
  render(<MemoryRouter><Usuarios /></MemoryRouter>);
  fireEvent.click(screen.getByLabelText('Incluir contas desativadas'));
}

describe('Usuarios', () => {
  it('"Desativar" abre a confirmação com título e botão de desativação', () => {
    abrirTela();
    fireEvent.click(screen.getByRole('button', { name: 'Desativar Bruno' }));
    const dialogo = screen.getByRole('dialog', { name: 'Desativar Bruno' });
    expect(within(dialogo).getByRole('button', { name: 'Desativar' })).toBeTruthy();
  });

  it('conta desativada não mostra "Desativar" e pode ser reativada', async () => {
    const pedidos = apiFalsa({ 'POST /api/usuarios/3/reativacao': { corpo: { ...carla, ativo: true } } });
    abrirTela();
    expect(screen.queryByRole('button', { name: 'Desativar Carla' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Reativar Carla' }));
    const dialogo = screen.getByRole('dialog', { name: 'Reativar Carla' });
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Reativar' }));
    await waitFor(() => expect(useUsuarios.getState().usuarios.find((u) => u.id === 3)?.ativo).toBe(true));
    expect(pedidos.filter((p) => p.metodo === 'POST')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Desativar Carla' })).toBeTruthy();
  });

  it('mostra no diálogo a recusa do servidor (409) ao reativar', async () => {
    apiFalsa({ 'POST /api/usuarios/3/reativacao': { status: 409, corpo: { mensagem: 'Este usuário já está ativo.' } } });
    abrirTela();
    fireEvent.click(screen.getByRole('button', { name: 'Reativar Carla' }));
    const dialogo = screen.getByRole('dialog', { name: 'Reativar Carla' });
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Reativar' }));
    expect((await within(dialogo).findByRole('alert')).textContent).toBe('Este usuário já está ativo.');
    expect(useUsuarios.getState().usuarios.find((u) => u.id === 3)?.ativo).toBe(false);
  });

  it('login de sócio desativado não oferece "Reativar" (o servidor recusa)', () => {
    useAuth.setState({ usuario: dono });
    useUsuarios.setState({ usuarios: [dono, { ...carla, nivel: 'Sócio' }] });
    render(<MemoryRouter><Usuarios /></MemoryRouter>);
    fireEvent.click(screen.getByLabelText('Incluir contas desativadas'));
    expect(screen.queryByRole('button', { name: 'Reativar Carla' })).toBeNull();
    expect(screen.getByText('Crie um novo login')).toBeTruthy();
  });

  it('dois toques em salvar enviam uma vez só', () => {
    const salvar = vi.spyOn(usuariosServico, 'salvarUsuario').mockImplementation(() => new Promise<Usuario>(() => undefined));
    abrirTela();
    fireEvent.click(screen.getByRole('button', { name: /Novo usuário/ }));
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Dani' } });
    fireEvent.change(screen.getByLabelText('E-mail'), { target: { value: 'dani@email.com' } });
    fireEvent.change(screen.getByLabelText('Senha'), { target: { value: 'senha-forte-123' } });
    const formulario = screen.getByLabelText('Nome').closest('form')!;
    fireEvent.submit(formulario);
    fireEvent.submit(formulario);
    expect(salvar).toHaveBeenCalledTimes(1);
  });
});
