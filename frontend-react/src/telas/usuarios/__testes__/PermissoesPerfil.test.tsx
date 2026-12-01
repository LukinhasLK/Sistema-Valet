import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useAviso } from '../../../nucleo/estado/aviso';
import { apiFalsa } from '../../../testes/api-falsa';
import PermissoesPerfil from '../PermissoesPerfil';

const GERENTE = { perfil: 'Gerente', diasFichasPassadas: null, verValores: true, verPainelRelatorios: true, pagarManobristas: true, editarFichas: true };
const OPERADOR = { perfil: 'Operador', diasFichasPassadas: null, verValores: true, verPainelRelatorios: false, pagarManobristas: false, editarFichas: false };

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  useAviso.setState({ aviso: null });
});

const abrir = () => render(<MemoryRouter><PermissoesPerfil /></MemoryRouter>);
const cartao = async (perfil: string) => within(await screen.findByRole('region', { name: perfil }));

describe('PermissoesPerfil', () => {
  it('carrega um cartão por perfil, e o Operador só tem caixas passados e ver valores', async () => {
    apiFalsa({ 'GET /api/permissoes-perfil': { corpo: [GERENTE, OPERADOR] } });
    abrir();
    const gerente = await cartao('Gerente');
    expect(gerente.getByRole('switch', { name: 'Ver valores em dinheiro' })).toHaveProperty('checked', true);
    expect(gerente.getByRole('switch', { name: 'Dashboard e relatórios' })).toBeTruthy();
    expect(gerente.getByRole('switch', { name: 'Pagar manobristas' })).toBeTruthy();
    expect(gerente.getByRole('switch', { name: 'Editar e excluir fichas' })).toBeTruthy();
    expect(gerente.getByText('Vale para todos os gerentes, na hora.')).toBeTruthy();
    const operador = await cartao('Operador');
    expect(operador.getAllByRole('switch')).toHaveLength(1);
    expect(operador.getByRole('switch', { name: 'Ver valores em dinheiro' })).toBeTruthy();
    expect(operador.getByLabelText('Caixas passados')).toBeTruthy();
  });

  it('desligar "Ver valores" desliga e trava Dashboard e Editar fichas, com explicação', async () => {
    apiFalsa({ 'GET /api/permissoes-perfil': { corpo: [GERENTE, OPERADOR] } });
    abrir();
    const gerente = await cartao('Gerente');
    fireEvent.click(gerente.getByRole('switch', { name: 'Ver valores em dinheiro' }));
    const painel = gerente.getByRole('switch', { name: 'Dashboard e relatórios' }) as HTMLInputElement;
    const editar = gerente.getByRole('switch', { name: 'Editar e excluir fichas' }) as HTMLInputElement;
    expect(painel.checked).toBe(false);
    expect(painel.disabled).toBe(true);
    expect(editar.checked).toBe(false);
    expect(editar.disabled).toBe(true);
    expect(gerente.getAllByText('Precisa de “Ver valores em dinheiro” ligado.')).toHaveLength(2);
    // Pagar manobristas não depende de ver valores.
    expect((gerente.getByRole('switch', { name: 'Pagar manobristas' }) as HTMLInputElement).disabled).toBe(false);
  });

  it('salva o Gerente com os dias escolhidos e avisa que já vale', async () => {
    const pedidos = apiFalsa({
      'GET /api/permissoes-perfil': { corpo: [GERENTE, OPERADOR] },
      'PUT /api/permissoes-perfil/Gerente': (p) => ({ corpo: { perfil: 'Gerente', ...(p.corpo as object) } }),
    });
    abrir();
    const gerente = await cartao('Gerente');
    const salvar = gerente.getByRole('button', { name: 'Salvar Gerente' }) as HTMLButtonElement;
    expect(salvar.disabled).toBe(true);
    fireEvent.change(gerente.getByLabelText('Caixas passados'), { target: { value: '7' } });
    fireEvent.click(gerente.getByRole('switch', { name: 'Pagar manobristas' }));
    expect(gerente.getByText('Vê as fichas de hoje e dos 7 dias anteriores, mais a noite do dia anterior a isso.')).toBeTruthy();
    fireEvent.click(salvar);
    await waitFor(() => expect(useAviso.getState().aviso?.texto).toContain('Permissões do Gerente salvas'));
    const put = pedidos.find((p) => p.metodo === 'PUT');
    expect(put?.url).toContain('/permissoes-perfil/Gerente');
    expect(put?.corpo).toEqual({ diasFichasPassadas: 7, verValores: true, verPainelRelatorios: false, pagarManobristas: false, editarFichas: true });
    await waitFor(() => expect((gerente.getByRole('button', { name: 'Salvar Gerente' }) as HTMLButtonElement).disabled).toBe(true));
  });

  it('o Operador é salvo com os outros três desligados', async () => {
    const pedidos = apiFalsa({
      'GET /api/permissoes-perfil': { corpo: [GERENTE, OPERADOR] },
      'PUT /api/permissoes-perfil/Operador': (p) => ({ corpo: { perfil: 'Operador', ...(p.corpo as object) } }),
    });
    abrir();
    const operador = await cartao('Operador');
    fireEvent.change(operador.getByLabelText('Caixas passados'), { target: { value: '0' } });
    fireEvent.click(operador.getByRole('button', { name: 'Salvar Operador' }));
    await waitFor(() => expect(pedidos.some((p) => p.metodo === 'PUT')).toBe(true));
    expect(pedidos.find((p) => p.metodo === 'PUT')?.corpo).toEqual({
      diasFichasPassadas: 0, verValores: true, verPainelRelatorios: false, pagarManobristas: false, editarFichas: false,
    });
  });

  it('qualquer limite de dias desliga e trava Dashboard e relatórios, com a explicação', async () => {
    apiFalsa({ 'GET /api/permissoes-perfil': { corpo: [GERENTE, OPERADOR] } });
    abrir();
    const gerente = await cartao('Gerente');
    const painel = gerente.getByRole('switch', { name: 'Dashboard e relatórios' }) as HTMLInputElement;
    expect(painel.checked).toBe(true);
    fireEvent.change(gerente.getByLabelText('Caixas passados'), { target: { value: '30' } });
    expect(painel.checked).toBe(false);
    expect(painel.disabled).toBe(true);
    expect(gerente.getByText('Dashboard e relatórios mostram o ano inteiro; para ligá-los, deixe Caixas passados em Sem limite.')).toBeTruthy();
    // Voltando para "Sem limite" destrava (continua desligado até a pessoa ligar).
    fireEvent.change(gerente.getByLabelText('Caixas passados'), { target: { value: 'sem' } });
    expect(painel.disabled).toBe(false);
    expect(painel.checked).toBe(false);
  });

  it('"Outro número de dias" não mostra erro antes de digitar; mostra depois', async () => {
    apiFalsa({ 'GET /api/permissoes-perfil': { corpo: [GERENTE, OPERADOR] } });
    abrir();
    const gerente = await cartao('Gerente');
    fireEvent.change(gerente.getByLabelText('Caixas passados'), { target: { value: 'outro' } });
    expect(gerente.queryByRole('alert')).toBeNull();
    const campo = gerente.getByLabelText('Quantos dias atrás (0 a 365)');
    fireEvent.blur(campo);
    expect(gerente.getByRole('alert').textContent).toBe('Informe um número de 0 a 365.');
  });

  it('aceita um número livre de dias e recusa fora de 0 a 365', async () => {
    apiFalsa({ 'GET /api/permissoes-perfil': { corpo: [GERENTE, OPERADOR] } });
    abrir();
    const gerente = await cartao('Gerente');
    fireEvent.change(gerente.getByLabelText('Caixas passados'), { target: { value: 'outro' } });
    const campo = gerente.getByLabelText('Quantos dias atrás (0 a 365)');
    fireEvent.change(campo, { target: { value: '400' } });
    expect(gerente.getByRole('alert').textContent).toBe('Informe um número de 0 a 365.');
    expect((gerente.getByRole('button', { name: 'Salvar Gerente' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(campo, { target: { value: '45' } });
    expect(gerente.queryByRole('alert')).toBeNull();
    expect((gerente.getByRole('button', { name: 'Salvar Gerente' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('mostra no cartão a recusa 400 do servidor', async () => {
    apiFalsa({
      'GET /api/permissoes-perfil': { corpo: [GERENTE, OPERADOR] },
      'PUT /api/permissoes-perfil/Gerente': { status: 400, corpo: { status: 400, mensagem: 'Sem ver valores, o gerente não pode editar fichas.', campos: {} } },
    });
    abrir();
    const gerente = await cartao('Gerente');
    fireEvent.click(gerente.getByRole('switch', { name: 'Pagar manobristas' }));
    fireEvent.click(gerente.getByRole('button', { name: 'Salvar Gerente' }));
    expect((await gerente.findByRole('alert')).textContent).toBe('Sem ver valores, o gerente não pode editar fichas.');
    expect(useAviso.getState().aviso).toBeNull();
  });

  it('mostra erro de carregamento e tenta de novo', async () => {
    let tentativa = 0;
    apiFalsa({ 'GET /api/permissoes-perfil': () => (++tentativa === 1 ? { status: 403, corpo: { mensagem: 'Só o proprietário vê isto.' } } : { corpo: [GERENTE, OPERADOR] }) });
    abrir();
    expect((await screen.findByRole('alert')).textContent).toBe('Só o proprietário vê isto.');
    fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
    expect(await screen.findByRole('region', { name: 'Gerente' })).toBeTruthy();
  });
});
