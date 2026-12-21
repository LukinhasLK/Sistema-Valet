import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { unidadesServico, useUnidades } from '../../../nucleo/estado/unidades';
import { Unidade } from '../../../nucleo/modelos';
import Unidades from '../Unidades';

afterEach(() => {
  // Desmonta antes de limpar os stores (senão a tela re-renderiza vazia no meio da limpeza).
  cleanup();
  vi.restoreAllMocks();
  useUnidades.setState({ unidades: [] });
});

describe('Unidades', () => {
  it('"Desativar" (também no celular) abre a confirmação de desativação, não a de exclusão', () => {
    useUnidades.setState({ unidades: [{ id: 1, nome: 'Centro', endereco: 'Rua A', ativa: true }, { id: 2, nome: 'Praia', endereco: 'Av. B', ativa: false }] });
    render(<MemoryRouter><Unidades /></MemoryRouter>);
    expect(screen.queryByRole('button', { name: 'Desativar Praia' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Desativar Centro' }));
    const dialogo = screen.getByRole('dialog', { name: 'Desativar Centro' });
    expect(within(dialogo).getByRole('button', { name: 'Desativar' })).toBeTruthy();
    expect(within(dialogo).queryByRole('button', { name: 'Excluir' })).toBeNull();
  });

  it('dois toques em salvar enviam uma vez só', () => {
    // Com uma unidade na lista (o estado vazio anima a ilustração, o que o jsdom não suporta).
    useUnidades.setState({ unidades: [{ id: 2, nome: 'Praia', endereco: 'Av. B', ativa: true }] });
    const salvar = vi.spyOn(unidadesServico, 'salvarUnidade').mockImplementation(() => new Promise<Unidade>(() => undefined));
    render(<MemoryRouter><Unidades /></MemoryRouter>);
    fireEvent.click(screen.getByRole('button', { name: /Nova unidade/ }));
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Centro' } });
    fireEvent.change(screen.getByLabelText('Endereço'), { target: { value: 'Rua A, 10' } });
    fireEvent.change(screen.getByLabelText('Telefone'), { target: { value: '11999998888' } });
    const formulario = screen.getByLabelText('Nome').closest('form')!;
    fireEvent.submit(formulario);
    fireEvent.submit(formulario);
    expect(salvar).toHaveBeenCalledTimes(1);
    expect((screen.getByRole('button', { name: 'Salvando…' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
