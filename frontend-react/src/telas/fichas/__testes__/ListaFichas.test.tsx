import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuth } from '../../../nucleo/estado/auth';
import { fichasServico, useFichas } from '../../../nucleo/estado/fichas';
import { useUnidades } from '../../../nucleo/estado/unidades';
import type { Ficha, NivelAcesso } from '../../../nucleo/modelos';
import { falaEventos, useFalaEvento } from '../../../nucleo/servicos/falas-estado';
import { notificacoesServico } from '../../../nucleo/servicos/notificacoes';
import ListaFichas, { RECADO_MS } from '../ListaFichas';

vi.mock('../../../compartilhado/perdidinho/index', () => ({ PerdidinhoTardio: () => null }));
vi.mock('motion/react', async (original) => ({ ...(await original<typeof import('motion/react')>()), useReducedMotion: () => true }));

const ficha = {
  id: 7, data: '2026-11-20', unidadeId: 1, turno: 'dia', fichaInicio: 1, fichaFim: 10, fichasCanceladas: 0,
  totalCarros: 10, valorDinheiro: 100, valorCartao: 0, taxaMaquininha: 0, manobristas: [], despesasAdicionais: [],
  totalBruto: 100, totalLiquido: 100, situacao: 'EM_EDICAO',
} as Ficha;

const matchMediaOriginal = window.matchMedia;
function telaDesktop() {
  window.matchMedia = ((consulta: string) => ({
    matches: consulta === '(min-width: 768px)', media: consulta, onchange: null,
    addEventListener: () => undefined, removeEventListener: () => undefined,
    addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false,
  })) as typeof window.matchMedia;
}

const entrar = (nivel: NivelAcesso) => useAuth.setState({ usuario: { id: 9, nome: 'Ana', email: 'a@x.com', nivel }, token: 't' });
const abrir = () => render(<MemoryRouter initialEntries={['/app/fichas?mes=11&ano=2026']}><ListaFichas /></MemoryRouter>);

beforeEach(() => {
  telaDesktop();
  useUnidades.setState({ unidades: [{ id: 1, nome: 'Centro', endereco: '' }] });
  useFichas.setState({ fichas: [ficha] });
});
afterEach(() => {
  window.matchMedia = matchMediaOriginal;
  vi.restoreAllMocks();
  vi.useRealTimers();
  useAuth.setState({ usuario: null, token: null });
  useFichas.setState({ fichas: [] });
  useUnidades.setState({ unidades: [] });
  falaEventos.limparFichaLancada();
});

describe('ListaFichas', () => {
  it('a linha diz "Cancelar ficha" e a confirmação usa "Voltar" / "Sim, cancelar ficha"', async () => {
    entrar('Gerente');
    const excluir = vi.spyOn(fichasServico, 'excluir').mockResolvedValue();
    const resolver = vi.spyOn(notificacoesServico, 'resolver').mockResolvedValue();
    abrir();
    expect(screen.queryByRole('button', { name: 'Excluir' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar ficha' }));
    const dialogo = screen.getByRole('dialog', { name: 'Cancelar esta ficha?' });
    expect(within(dialogo).queryByRole('button', { name: 'Cancelar' })).toBeNull();
    fireEvent.click(within(dialogo).getByRole('button', { name: 'Voltar' }));
    expect(excluir).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar ficha' }));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Sim, cancelar ficha' })); });
    expect(excluir).toHaveBeenCalledWith(7);
    expect(resolver).toHaveBeenCalledWith('FICHA', 7, ['FICHA_AGUARDANDO_FECHAMENTO', 'PAGAMENTO_PENDENTE']);
  });

  it('o recado da ficha lançada flutua (fora do fluxo) e some sozinho', async () => {
    vi.useFakeTimers();
    entrar('Gerente');
    act(() => falaEventos.fichaLancada({ fichaId: 7, unidadeId: 1, carros: 10 }));
    abrir();
    const recado = screen.getByText('Ficha de Centro lançada: 10 carros. Bom trabalho!');
    expect(recado.closest('.recado-lancada')).toBeTruthy();
    await act(async () => { await vi.advanceTimersByTimeAsync(RECADO_MS + 50); });
    expect(useFalaEvento.getState().fichaLancada).toBeNull();
  });

  it('com o ponteiro em cima, o recado espera', async () => {
    vi.useFakeTimers();
    entrar('Gerente');
    act(() => falaEventos.fichaLancada({ fichaId: 7, unidadeId: 1, carros: 1 }));
    abrir();
    fireEvent.pointerEnter(document.querySelector('.recado-lancada')!);
    await act(async () => { await vi.advanceTimersByTimeAsync(RECADO_MS + 50); });
    expect(useFalaEvento.getState().fichaLancada).not.toBeNull();
  });

  it('operador sem unidade liberada vê o caminho para resolver', () => {
    entrar('Operador');
    useUnidades.setState({ unidades: [] });
    abrir();
    expect(screen.getByText('Você ainda não tem unidade liberada. Peça ao dono para liberar em Usuários.')).toBeTruthy();
  });

  it('atalhos de teclado ficam marcados para sumir em telas de toque', () => {
    entrar('Gerente');
    abrir();
    expect(document.querySelector('.atalhos')?.classList.contains('so-teclado')).toBe(true);
  });
});
