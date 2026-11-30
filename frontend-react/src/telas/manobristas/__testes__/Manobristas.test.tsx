import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useAuth } from '../../../nucleo/estado/auth';
import { manobristasServico, useManobristas } from '../../../nucleo/estado/manobristas';
import { Manobrista } from '../../../nucleo/modelos';
import Manobristas from '../Manobristas';

afterEach(() => {
  // Desmonta antes de limpar os stores (senão a tela re-renderiza vazia no meio da limpeza).
  cleanup();
  vi.restoreAllMocks();
  useManobristas.setState({ manobristas: [] });
  useAuth.setState({ usuario: null });
});

const abrirTela = () => render(<MemoryRouter><Manobristas /></MemoryRouter>);

describe('Manobristas', () => {
  it('no celular oferece "Desativar" com confirmação própria', () => {
    useAuth.setState({ usuario: { id: 1, nome: 'Dono', email: 'dono@email.com', nivel: 'Proprietário' } });
    useManobristas.setState({ manobristas: [{ id: 7, nome: 'Ana', telefone: '11999998888', cpf: '', ativo: true }] });
    abrirTela();
    fireEvent.click(screen.getByRole('button', { name: 'Desativar Ana' }));
    const dialogo = screen.getByRole('dialog', { name: 'Desativar Ana' });
    expect(within(dialogo).getByRole('button', { name: 'Desativar' })).toBeTruthy();
    expect(within(dialogo).queryByText('Confirmar exclusão')).toBeNull();
  });

  it('dois toques em salvar enviam uma vez só', () => {
    useManobristas.setState({ manobristas: [{ id: 7, nome: 'Ana', telefone: '11999998888', cpf: '', ativo: true }] });
    const salvar = vi.spyOn(manobristasServico, 'salvarManobrista').mockImplementation(() => new Promise<Manobrista>(() => undefined));
    abrirTela();
    fireEvent.click(screen.getByRole('button', { name: /Novo manobrista/ }));
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Ana' } });
    fireEvent.change(screen.getByLabelText('Telefone'), { target: { value: '11999998888' } });
    fireEvent.change(screen.getByLabelText('CPF'), { target: { value: '52998224725' } });
    const formulario = screen.getByLabelText('Nome').closest('form')!;
    fireEvent.submit(formulario);
    fireEvent.submit(formulario);
    expect(salvar).toHaveBeenCalledTimes(1);
    expect((screen.getByRole('button', { name: 'Salvando…' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
