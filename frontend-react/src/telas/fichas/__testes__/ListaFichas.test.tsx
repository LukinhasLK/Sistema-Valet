import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuth } from '../../../nucleo/estado/auth';
import { fichasServico, useFichas } from '../../../nucleo/estado/fichas';
import { useUnidades } from '../../../nucleo/estado/unidades';
import type { Ficha, NivelAcesso, PermissoesEfetivas } from '../../../nucleo/modelos';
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

const entrar = (nivel: NivelAcesso, permissoes?: PermissoesEfetivas) =>
  useAuth.setState({ usuario: { id: 9, nome: 'Ana', email: 'a@x.com', nivel, permissoes }, token: 't' });
const LIBERADO: PermissoesEfetivas = { diasFichasPassadas: null, verValores: true, verPainelRelatorios: true, pagarManobristas: true, editarFichas: true };
/** Como o servidor devolve para quem não vê valores: dinheiro null, diárias e carros intactos. */
const fichaOculta = {
  ...ficha, valoresOcultos: true, valorDinheiro: null, valorCartao: null, valorPix: null, taxaMaquininha: null,
  totalBruto: null, totalLiquido: null, situacao: 'PRONTA', manobristas: [{ manobristaId: 3, diaria: 80 }],
  despesasAdicionais: null, valorInicialCaixa: null, valorFinalCaixa: null,
} as unknown as Ficha;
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
  it('valores ocultos: sem colunas, cartões nem R$ 0,00 de dinheiro; carros e tickets continuam', () => {
    entrar('Operador', { ...LIBERADO, verValores: false, verPainelRelatorios: false, pagarManobristas: false, editarFichas: false });
    useFichas.setState({ fichas: [fichaOculta] });
    const { container } = abrir();
    expect(container.textContent).not.toContain('R$');
    expect(screen.queryByText('Líquido')).toBeNull();
    expect(screen.queryByText('Total bruto')).toBeNull();
    expect(screen.getByText('Carros', { selector: 'th' })).toBeTruthy();
    expect(screen.getByText('#1 → #10')).toBeTruthy();
  });

  it('valores ocultos no detalhe: esconde caixa e saldo, mantém o custo da equipe', () => {
    entrar('Gerente', { ...LIBERADO, verValores: false, verPainelRelatorios: false, editarFichas: false });
    useFichas.setState({ fichas: [fichaOculta] });
    abrir();
    fireEvent.click(screen.getByRole('button', { name: 'Ver' }));
    const detalhe = screen.getByRole('dialog');
    expect(within(detalhe).getByText('Os valores em dinheiro desta ficha não aparecem para o seu perfil.')).toBeTruthy();
    expect(within(detalhe).queryByText('Saldo final')).toBeNull();
    expect(within(detalhe).queryByText('Dinheiro')).toBeNull();
    expect(within(detalhe).getByText(/Custo da equipe/)).toBeTruthy();
    expect(within(detalhe).getAllByText('R$ 80,00').length).toBeGreaterThan(0);
  });

  it('detalhe de ficha com despesas e caixa null (como vem do servidor) abre sem quebrar', () => {
    entrar('Gerente', { ...LIBERADO, verValores: false, verPainelRelatorios: false, editarFichas: false });
    useFichas.setState({ fichas: [fichaOculta] });
    abrir();
    fireEvent.click(screen.getByRole('button', { name: 'Ver' }));
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.queryByText('Despesas adicionais')).toBeNull();
    expect(screen.queryByText('Caixa inicial')).toBeNull();
  });

  it('com valores liberados, mostra bruto e líquido', () => {
    entrar('Gerente', LIBERADO);
    abrir();
    expect(screen.getByText('Total bruto')).toBeTruthy();
    expect(screen.getAllByText('R$ 100,00').length).toBeGreaterThan(0);
  });

  it('recado discreto dos dias que o perfil enxerga', () => {
    entrar('Operador', { ...LIBERADO, diasFichasPassadas: 0 });
    const { unmount } = abrir();
    expect(screen.getByText('Você vê os caixas de hoje e o turno da noite de ontem.')).toBeTruthy();
    unmount();
    entrar('Operador', { ...LIBERADO, diasFichasPassadas: 7 });
    abrir();
    expect(screen.getByText('Você vê os caixas dos últimos 7 dias, mais a noite do dia anterior.')).toBeTruthy();
  });

  it('sem limite de dias não há recado', () => {
    entrar('Gerente', LIBERADO);
    abrir();
    expect(screen.queryByText(/Você vê/)).toBeNull();
  });

  it('gerente sem "editar e excluir fichas" não vê Editar, Cancelar, Devolver nem Fechar', () => {
    entrar('Gerente', { ...LIBERADO, editarFichas: false });
    useFichas.setState({ fichas: [{ ...ficha, situacao: 'PRONTA' } as Ficha] });
    abrir();
    expect(screen.queryByRole('link', { name: 'Editar' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Cancelar ficha' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Ver' }));
    expect(screen.queryByRole('button', { name: 'Devolver para edição' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Confirmar fechamento' })).toBeNull();
  });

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
