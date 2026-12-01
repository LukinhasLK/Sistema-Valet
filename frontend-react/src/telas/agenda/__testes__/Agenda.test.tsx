import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useAuth } from '../../../nucleo/estado/auth';
import { useUnidades } from '../../../nucleo/estado/unidades';
import { agendaServico, Evento } from '../../../nucleo/servicos/agenda';
import { apiFalsa } from '../../../testes/api-falsa';
import Agenda from '../Agenda';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  useUnidades.setState({ unidades: [] });
  useAuth.setState({ usuario: null, token: null });
});

function abrirTela(tipo: 'eventos' | 'escalas') {
  apiFalsa({ '/api/eventos': { corpo: [{ id: 1, nome: 'Feira', unidadeId: 1, inicio: '2026-12-05T08:00', fim: '2026-12-05T12:00', contratante: 'X', local: 'Y', responsavel: 'Z', situacao: 'PLANEJADO', veiculosPrevistos: 0, capacidade: 0, equipePrevista: 0, valorContratado: null, despesasPrevistas: null, observacoes: '' }] }, '/api/escalas': { corpo: [{ id: 2, unidadeId: 1, eventoId: null, inicio: '2026-12-05T08:00', fim: '2026-12-05T16:00', responsavel: 'Z', situacao: 'PLANEJADA', observacoes: '', manobristaIds: [] }] } });
  useUnidades.setState({ unidades: [{ id: 1, nome: 'Centro', endereco: 'Rua A' }, { id: 2, nome: 'Praia', endereco: 'Av. B' }] });
  render(<MemoryRouter initialEntries={['/?ver=lista']}><Agenda tipo={tipo} /></MemoryRouter>);
}

describe('Agenda', () => {
  it('"Salvar evento" fica ativo e, com falta, mostra o que falta em cada campo e foca o primeiro', async () => {
    const salvar = vi.spyOn(agendaServico, 'salvarEvento');
    abrirTela('eventos');
    fireEvent.click(screen.getByRole('button', { name: /Novo evento/ }));
    const botao = screen.getByRole('button', { name: 'Salvar evento' }) as HTMLButtonElement;
    expect(botao.disabled).toBe(false);
    expect(screen.getByLabelText('Valor contratado (opcional)')).toBeTruthy();

    fireEvent.click(botao);
    expect(salvar).not.toHaveBeenCalled();
    expect(screen.getByText('Informe o nome do evento.')).toBeTruthy();
    expect(screen.getByText('Informe quem contratou.')).toBeTruthy();
    expect(screen.getByText('Escolha a unidade responsável.')).toBeTruthy();
    const nome = screen.getByLabelText('Nome');
    expect(document.activeElement).toBe(nome);
    expect(nome.getAttribute('aria-invalid')).toBe('true');
    expect(nome.getAttribute('aria-describedby')).toBe('ev-nome-erro');

    // A mensagem some assim que o campo é preenchido.
    fireEvent.change(nome, { target: { value: 'Casamento' } });
    expect(screen.queryByText('Informe o nome do evento.')).toBeNull();
  });

  it('"Salvar escala" pede pelo menos um manobrista no próprio grupo', async () => {
    const salvar = vi.spyOn(agendaServico, 'salvarEscala');
    abrirTela('escalas');
    fireEvent.click(screen.getByRole('button', { name: /Nova escala/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Salvar escala' }));
    expect(salvar).not.toHaveBeenCalled();
    expect(screen.getByText('Selecione pelo menos um manobrista.')).toBeTruthy();
    expect(screen.getByText('Escolha a unidade.')).toBeTruthy();
    await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/Faltam \d+ informações/));
  });

  it('dois toques em "Salvar evento" enviam uma vez só', () => {
    const salvar = vi.spyOn(agendaServico, 'salvarEvento').mockImplementation(() => new Promise<Evento>(() => undefined));
    abrirTela('eventos');
    fireEvent.click(screen.getByRole('button', { name: /Novo evento/ }));
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Casamento' } });
    fireEvent.change(screen.getByLabelText('Contratante'), { target: { value: 'Ana' } });
    fireEvent.change(screen.getByLabelText('Local'), { target: { value: 'Salão' } });
    fireEvent.change(document.getElementById('ev-unidade')!, { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText('Responsável'), { target: { value: 'Bia' } });
    // Novo evento num dia do calendário já vem com horário; aqui preenche direto os campos de data e hora.
    for (const [id, valor] of [['ev-inicio-data', '2026-12-05'], ['ev-fim-data', '2026-12-05']] as const) {
      fireEvent.change(document.getElementById(id)!, { target: { value: valor } });
    }
    for (const [id, valor] of [['ev-inicio-hora', '08:00'], ['ev-fim-hora', '12:00']] as const) {
      const campo = document.getElementById(id)!;
      fireEvent.change(campo, { target: { value: valor } });
      fireEvent.blur(campo);
    }
    const formulario = screen.getByLabelText('Nome').closest('form')!;
    fireEvent.submit(formulario);
    fireEvent.submit(formulario);
    expect(salvar).toHaveBeenCalledTimes(1);
  });

  it('perfil sem "ver valores": sem Financeiro, sem valores e sem campos de valor no formulário', () => {
    useAuth.setState({
      usuario: {
        id: 2, nome: 'Bia', email: 'b@x.com', nivel: 'Gerente',
        permissoes: { diasFichasPassadas: null, verValores: false, verPainelRelatorios: false, pagarManobristas: true, editarFichas: false },
      },
      token: 't',
    });
    abrirTela('eventos');
    expect(screen.queryByRole('button', { name: 'Financeiro' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Novo evento/ }));
    expect(screen.queryByLabelText('Valor contratado (opcional)')).toBeNull();
    expect(screen.queryByLabelText('Despesas previstas (opcional)')).toBeNull();
  });

  it('com valores liberados, a lista tem o botão Financeiro', async () => {
    abrirTela('eventos');
    expect(await screen.findByRole('button', { name: 'Financeiro' })).toBeTruthy();
  });
});
