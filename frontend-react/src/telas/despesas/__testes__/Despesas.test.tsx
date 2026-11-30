import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { despesasServico, useDespesas } from '../../../nucleo/estado/despesas';
import { useUnidades } from '../../../nucleo/estado/unidades';
import { Despesa } from '../../../nucleo/modelos';
import Despesas from '../Despesas';

afterEach(() => {
  // Desmonta antes de limpar os stores (senão a tela re-renderiza vazia no meio da limpeza).
  cleanup();
  vi.restoreAllMocks();
  useDespesas.setState({ despesas: [] });
  useUnidades.setState({ unidades: [] });
});

const abrirTela = () => render(<MemoryRouter><Despesas /></MemoryRouter>);

describe('Despesas', () => {
  it('tela vazia oferece "Nova despesa" e a opção se chama "Ver só as canceladas"', () => {
    abrirTela();
    expect(screen.getByLabelText('Ver só as canceladas')).toBeTruthy();
    // Um no cabeçalho e outro no estado vazio.
    expect(screen.getAllByRole('button', { name: /Nova despesa/ })).toHaveLength(2);
  });

  it('dois toques em salvar enviam a despesa uma vez só e o botão mostra "Salvando…"', async () => {
    useUnidades.setState({ unidades: [{ id: 1, nome: 'Centro', endereco: 'Rua A' }] });
    let concluir: (d: Despesa) => void = () => undefined;
    const adicionar = vi.spyOn(despesasServico, 'adicionar').mockImplementation(() => new Promise((ok) => { concluir = ok; }));
    abrirTela();
    fireEvent.click(screen.getAllByRole('button', { name: /Nova despesa/ })[0]);
    fireEvent.change(document.getElementById('d-unidade')!, { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText('Descrição'), { target: { value: 'Aluguel do terreno' } });
    fireEvent.change(screen.getByLabelText('Valor (R$)'), { target: { value: '1500' } });
    const formulario = screen.getByLabelText('Descrição').closest('form')!;
    expect(formulario.dataset.sujo).toBe('true');
    fireEvent.submit(formulario);
    fireEvent.submit(formulario);
    expect(adicionar).toHaveBeenCalledTimes(1);
    const botao = screen.getByRole('button', { name: 'Salvando…' }) as HTMLButtonElement;
    expect(botao.disabled).toBe(true);
    concluir({ id: 9, data: '2026-11-30', unidadeId: 1, categoria: 'Outros', descricao: 'Aluguel do terreno', valor: 1500 });
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Salvando…' })).toBeNull());
  });
});
