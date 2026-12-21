import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuth } from '../../../nucleo/estado/auth';
import { avisos } from '../../../nucleo/estado/aviso';
import { fichasServico, useFichas } from '../../../nucleo/estado/fichas';
import { useManobristas } from '../../../nucleo/estado/manobristas';
import { useUnidades } from '../../../nucleo/estado/unidades';
import type { Ficha, NivelAcesso } from '../../../nucleo/modelos';
import { ErroHttp } from '../../../nucleo/servicos/api';
import NovaFicha, { TEXTO_PAGO_DATA_FUTURA } from '../NovaFicha';

// O Perdidinho de verdade (GSAP) não interessa aqui.
vi.mock('../../../compartilhado/perdidinho/index', () => ({ PerdidinhoTardio: () => null }));

function entrar(nivel: NivelAcesso) {
  useAuth.setState({ usuario: { id: 9, nome: 'Ana', email: 'a@x.com', nivel }, token: 't' });
}

function abrir() {
  return render(
    <MemoryRouter initialEntries={['/app/fichas/nova']}>
      <Routes>
        <Route path="/app/fichas/nova" element={<NovaFicha />} />
        <Route path="/app/fichas" element={<p>Lista de fichas</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

/** Preenche o mínimo para lançar: unidade, tickets e o manobrista da primeira linha. */
function preencher() {
  fireEvent.click(screen.getByRole('button', { name: /^Unidade / }));
  fireEvent.click(screen.getByRole('option', { name: 'Centro' }));
  fireEvent.change(screen.getByLabelText('Ticket inicial'), { target: { value: '1' } });
  fireEvent.change(screen.getByLabelText('Ticket final'), { target: { value: '11' } });
  fireEvent.click(screen.getByRole('button', { name: /^Manobrista / }));
  fireEvent.click(screen.getByRole('option', { name: 'Zé' }));
}

const matchMediaOriginal = window.matchMedia;

beforeEach(() => {
  // Desktop: todas as seções à vista e o botão "Lançar Ficha" no resumo.
  window.matchMedia = ((consulta: string) => ({
    matches: consulta === '(min-width: 768px)', media: consulta, onchange: null,
    addEventListener: () => undefined, removeEventListener: () => undefined,
    addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false,
  })) as typeof window.matchMedia;
  localStorage.clear();
  vi.spyOn(fichasServico, 'inicioControleDiarias').mockResolvedValue(null);
  useUnidades.setState({ unidades: [{ id: 1, nome: 'Centro', endereco: 'Rua A' }] });
  useManobristas.setState({ manobristas: [{ id: 5, nome: 'Zé', telefone: '', cpf: '' }] } as never);
  useFichas.setState({ fichas: [] });
});
afterEach(() => {
  window.matchMedia = matchMediaOriginal;
  vi.restoreAllMocks();
  useAuth.setState({ usuario: null, token: null });
  useUnidades.setState({ unidades: [] });
});

describe('NovaFicha', () => {
  it('perfil sem "ver valores": digita os recebimentos, mas a prévia de totais e saldo fica escondida', async () => {
    useAuth.setState({
      usuario: {
        id: 9, nome: 'Ana', email: 'a@x.com', nivel: 'Operador',
        permissoes: { diasFichasPassadas: null, verValores: false, verPainelRelatorios: false, pagarManobristas: false, editarFichas: false },
      },
      token: 't',
    });
    const adicionar = vi.spyOn(fichasServico, 'adicionar').mockResolvedValue({ id: 1 } as Ficha);
    abrir();
    preencher();
    fireEvent.change(screen.getByLabelText('Valor em Dinheiro (R$)'), { target: { value: '300' } });
    expect(screen.getByLabelText('Valor em Cartão (R$)')).toBeTruthy();
    expect(screen.getByLabelText('Valor em Pix (R$)')).toBeTruthy();
    expect(screen.queryByText('= Saldo final')).toBeNull();
    expect(screen.queryByText('Total Dinheiro')).toBeNull();
    expect(screen.queryByLabelText('Valor líquido cartão')).toBeNull();
    expect(screen.getByText(/Os totais e o saldo ficam com a gestão/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Lançar Ficha' }));
    await waitFor(() => expect(adicionar).toHaveBeenCalledTimes(1));
    expect(adicionar.mock.calls[0][0].valorDinheiro).toBe(300);
  });

  describe('edição recusada por diária já paga', () => {
    const existente = {
      id: 7, data: '2026-12-01', unidadeId: 1, turno: 'dia', fichaInicio: 1, fichaFim: 11, fichasCanceladas: 0, totalCarros: 10,
      valorDinheiro: 500, valorCartao: 0, valorPix: 0, taxaMaquininha: 2, manobristas: [{ manobristaId: 5, diaria: 900, modalidade: 'DIARIA_FIXA' }],
      despesasAdicionais: [], totalBruto: 500, totalLiquido: -400, situacao: 'EM_EDICAO',
    } as unknown as Ficha;
    const RECUSA = 'A diária de Zé já foi paga. Estorne o pagamento e depois corrija o valor aqui na ficha.';

    function editar() {
      entrar('Proprietário');
      useFichas.setState({ fichas: [existente] });
      vi.spyOn(fichasServico, 'atualizar').mockRejectedValue(new ErroHttp(409, { mensagem: RECUSA }));
      return render(
        <MemoryRouter initialEntries={['/app/fichas/7/editar']}>
          <Routes><Route path="/app/fichas/:id/editar" element={<NovaFicha />} /></Routes>
        </MemoryRouter>,
      );
    }

    it('mudou só o valor: mostra o motivo e não oferece "Corrigir data"', async () => {
      const erro = vi.spyOn(avisos, 'erro');
      editar();
      fireEvent.change(screen.getByLabelText('Custo informado (R$)'), { target: { value: '90' } });
      fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }));
      await waitFor(() => expect(erro).toHaveBeenCalledTimes(1));
      expect((erro.mock.calls[0][0] as ErroHttp).status).toBe(409);
      expect(screen.queryByRole('button', { name: 'Corrigir data' })).toBeNull();
    });

    it('mudou a data: continua oferecendo "Corrigir data"', async () => {
      editar();
      fireEvent.click(screen.getByRole('radio', { name: /Noite/i }));
      fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }));
      expect(await screen.findByRole('button', { name: 'Corrigir data' })).toBeTruthy();
    });

    it('só abrir a ficha não cria rascunho; mudar um valor cria, mesmo saindo na hora', () => {
      vi.useFakeTimers();
      try {
        const { unmount } = editar();
        act(() => { vi.advanceTimersByTime(1000); });
        expect(localStorage.getItem('parkflash.v3.rascunho.9.7')).toBeNull();
        fireEvent.change(screen.getByLabelText('Custo informado (R$)'), { target: { value: '90' } });
        unmount(); // antes dos 600 ms de espera
        expect(JSON.parse(localStorage.getItem('parkflash.v3.rascunho.9.7')!).dados.equipe[0].diaria).toBe(90);
      } finally {
        vi.useRealTimers();
      }
    });

    it('sair da conta não traz o rascunho de volta para o aparelho', () => {
      const { unmount } = editar();
      fireEvent.change(screen.getByLabelText('Custo informado (R$)'), { target: { value: '90' } });
      act(() => { useAuth.setState({ usuario: null, token: null }); });
      unmount();
      expect(localStorage.getItem('parkflash.v3.rascunho.9.7')).toBeNull();
    });
  });

  it('celular: "Continuar" da última etapa preenchida mostra o Resumo, sem salvar', () => {
    window.matchMedia = ((consulta: string) => ({
      matches: false, media: consulta, onchange: null, addEventListener: () => undefined, removeEventListener: () => undefined,
      addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false,
    })) as typeof window.matchMedia;
    const topo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    entrar('Gerente');
    const adicionar = vi.spyOn(fichasServico, 'adicionar').mockResolvedValue({ id: 1 } as Ficha);
    abrir();
    const continuar = () => screen.getByRole('button', { name: 'Continuar' });
    fireEvent.click(screen.getByRole('button', { name: /^Unidade / }));
    fireEvent.click(screen.getByRole('option', { name: 'Centro' }));
    fireEvent.click(continuar());
    fireEvent.change(screen.getByLabelText('Ticket inicial'), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText('Ticket final'), { target: { value: '11' } });
    fireEvent.click(continuar());
    fireEvent.click(continuar());
    fireEvent.click(screen.getByRole('button', { name: /^Manobrista / }));
    fireEvent.click(screen.getByRole('option', { name: 'Zé' }));
    fireEvent.click(within(document.querySelector<HTMLElement>('.linha__pagamento')!).getByRole('button'));
    fireEvent.click(screen.getByRole('option', { name: 'Deixar para conferência' }));
    const botao = continuar();
    fireEvent.click(botao);
    expect(botao.isConnected).toBe(false); // outro botão: o toque não vira "Lançar ficha"
    expect(screen.getByRole('button', { name: 'Lançar ficha' })).toBeTruthy();
    expect(adicionar).not.toHaveBeenCalled();
    expect(topo).toHaveBeenCalledTimes(4);
  });

  it('gerente com valores liberados continua vendo o resumo e o saldo', () => {
    entrar('Gerente');
    abrir();
    expect(screen.getByText('= Saldo final')).toBeTruthy();
  });

  it('gerente sem "pagar manobristas" não marca diária como paga na ficha (como o operador)', async () => {
    useAuth.setState({
      usuario: {
        id: 9, nome: 'Ana', email: 'a@x.com', nivel: 'Gerente',
        permissoes: { diasFichasPassadas: null, verValores: true, verPainelRelatorios: true, pagarManobristas: false, editarFichas: true },
      },
      token: 't',
    });
    const adicionar = vi.spyOn(fichasServico, 'adicionar').mockResolvedValue({ id: 1 } as Ficha);
    abrir();
    preencher();
    expect(screen.queryByText('Situação do pagamento')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Lançar Ficha' }));
    await waitFor(() => expect(adicionar).toHaveBeenCalledTimes(1));
    expect(adicionar.mock.calls[0][0].manobristas[0]).toEqual({ manobristaId: 5, diaria: 80, modalidade: 'DIARIA_FIXA' });
  });

  it('operador: a situação do pagamento já vem "para conferência" e o campo não aparece', async () => {
    entrar('Operador');
    const adicionar = vi.spyOn(fichasServico, 'adicionar').mockResolvedValue({ id: 1 } as Ficha);
    abrir();
    preencher();
    expect(screen.queryByText('Situação do pagamento')).toBeNull();
    expect(screen.getByText(/O pagamento fica para a conferência do gerente/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Lançar Ficha' }));
    await waitFor(() => expect(adicionar).toHaveBeenCalledTimes(1));
    const linha = adicionar.mock.calls[0][0].manobristas[0];
    expect(linha).toEqual({ manobristaId: 5, diaria: 80, modalidade: 'DIARIA_FIXA' });
  });

  it('gerente vê a situação do pagamento para escolher', () => {
    entrar('Gerente');
    abrir();
    expect(screen.getByText('Situação do pagamento')).toBeTruthy();
  });

  it('dinheiro: aceita "1.500,50" e envia o número de sempre; ficha nova não mostra aviso duplicado', async () => {
    entrar('Gerente');
    const sucesso = vi.spyOn(avisos, 'sucesso');
    const adicionar = vi.spyOn(fichasServico, 'adicionar').mockResolvedValue({ id: 1 } as Ficha);
    abrir();
    preencher();
    fireEvent.click(within(document.querySelector<HTMLElement>('.linha__pagamento')!).getByRole('button'));
    fireEvent.click(screen.getByRole('option', { name: 'Deixar para conferência' }));
    fireEvent.change(screen.getByLabelText('Valor em Dinheiro (R$)'), { target: { value: '1.500,50' } });
    fireEvent.change(screen.getByLabelText('Custo informado (R$)'), { target: { value: '120' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lançar Ficha' }));
    await waitFor(() => expect(adicionar).toHaveBeenCalledTimes(1));
    const dados = adicionar.mock.calls[0][0];
    expect(dados.valorDinheiro).toBe(1500.5);
    expect(dados.manobristas[0].diaria).toBe(120);
    await screen.findByText('Lista de fichas');
    expect(sucesso).not.toHaveBeenCalled(); // o retorno é o recado do Perdidinho em Fichas
  });

  it('trava enquanto salva: dois toques em "Lançar" salvam uma vez só e o botão diz "Salvando…"', async () => {
    entrar('Operador');
    let terminar: (f: Ficha) => void = () => undefined;
    const adicionar = vi.spyOn(fichasServico, 'adicionar').mockImplementation(() => new Promise((ok) => { terminar = ok; }));
    abrir();
    preencher();
    const botao = screen.getByRole('button', { name: 'Lançar Ficha' });
    fireEvent.click(botao);
    fireEvent.click(botao);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Salvando…' })).toHaveProperty('disabled', true));
    expect(adicionar).toHaveBeenCalledTimes(1);
    await act(async () => terminar({ id: 1 } as Ficha));
  });

  it('com campos faltando, a fala aparece DEPOIS do botão (não muda a posição dele)', async () => {
    entrar('Gerente');
    abrir();
    const botao = screen.getByRole('button', { name: 'Lançar Ficha' });
    fireEvent.click(botao);
    const resumo = botao.closest('.resumo__card')!;
    await waitFor(() => expect(resumo.querySelector('pf-perdidinho-diz')).toBeTruthy());
    const fala = resumo.querySelector('pf-perdidinho-diz')!;
    expect(botao.compareDocumentPosition(fala) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('sem unidade liberada, explica já na abertura', () => {
    entrar('Gerente');
    useUnidades.setState({ unidades: [] });
    abrir();
    expect(screen.getByRole('alert').textContent).toContain('Você ainda não tem unidade liberada. Peça ao dono para liberar em Usuários.');
    expect(screen.getByRole('button', { name: 'Lançar Ficha' })).toHaveProperty('disabled', true);
  });

  it('o aviso de rascunho salvo fica numa área reservada no cabeçalho (sempre presente)', () => {
    entrar('Gerente');
    abrir();
    const status = within(document.querySelector('pf-page-header')!).getByRole('status');
    expect(status.classList.contains('rascunho-salvo')).toBe(true);
  });

  it('data futura: sem "Pago no dia", explica que a diária vai para a conferência e barra pago já escolhido', async () => {
    entrar('Gerente');
    const adicionar = vi.spyOn(fichasServico, 'adicionar').mockResolvedValue({ id: 1 } as Ficha);
    abrir();
    preencher();
    const pagamento = () => within(document.querySelector<HTMLElement>('.linha__pagamento')!).getByRole('button');
    fireEvent.click(pagamento());
    fireEvent.click(screen.getByRole('option', { name: 'Pago no dia · Pix' }));
    fireEvent.change(screen.getByLabelText('Data'), { target: { value: '2099-01-10' } });
    expect(screen.getAllByText(TEXTO_PAGO_DATA_FUTURA).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: 'Lançar Ficha' }));
    expect(adicionar).not.toHaveBeenCalled();
    fireEvent.click(pagamento());
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toContain('Falta pagar');
    fireEvent.click(screen.getByRole('option', { name: 'Falta pagar' }));
    fireEvent.click(pagamento());
    expect(screen.queryByRole('option', { name: 'Pago no dia · Pix' })).toBeNull();
    fireEvent.click(screen.getByRole('option', { name: 'Falta pagar' }));
    fireEvent.change(screen.getByLabelText('Valor em Dinheiro (R$)'), { target: { value: '1000' } }); // sem outros avisos na frente
    expect(document.querySelector('.resumo__fala')?.textContent).toContain('a diária vai para a conferência quando a data chegar');
    fireEvent.click(screen.getByRole('button', { name: 'Lançar Ficha' }));
    await waitFor(() => expect(adicionar).toHaveBeenCalledTimes(1));
    expect(adicionar.mock.calls[0][0].manobristas[0]).toMatchObject({ pagaNaFicha: false });
  });

  it('ordem das seções: identificação, carros, recebimentos, manobristas e, por último, despesas', () => {
    entrar('Gerente');
    abrir();
    const titulos = [...document.querySelectorAll('.nova__principal .secao__titulo')].map((t) => t.textContent);
    expect(titulos).toEqual([
      '1. Identificação', '2. Controle de Carros', '3. Recebimentos', 'Conferência de caixa', '4. Manobristas', '5. Despesas Adicionais',
    ]);
  });

  it('celular: depois dos tickets vêm os recebimentos; a equipe e as despesas ficam na etapa seguinte', () => {
    window.matchMedia = ((consulta: string) => ({
      matches: false, media: consulta, onchange: null,
      addEventListener: () => undefined, removeEventListener: () => undefined,
      addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => false,
    })) as typeof window.matchMedia;
    entrar('Gerente');
    abrir();
    const titulo = () => document.querySelector('.stepper__titulo')?.textContent;
    const continuar = () => fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
    fireEvent.click(screen.getByRole('button', { name: /^Unidade / }));
    fireEvent.click(screen.getByRole('option', { name: 'Centro' }));
    continuar();
    expect(titulo()).toBe('Controle de Carros');
    fireEvent.change(screen.getByLabelText('Ticket inicial'), { target: { value: '1' } });
    fireEvent.change(screen.getByLabelText('Ticket final'), { target: { value: '11' } });
    continuar();
    expect(titulo()).toBe('Recebimentos');
    expect(screen.getByLabelText('Valor em Cartão (R$)')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Manobrista / })).toBeNull();
    continuar();
    expect(titulo()).toBe('Equipe e Despesas');
    expect(screen.getByRole('button', { name: /^Manobrista / })).toBeTruthy();
    expect(screen.getByRole('button', { name: '+ Adicionar Despesa' })).toBeTruthy();
    expect(screen.queryByLabelText('Valor em Cartão (R$)')).toBeNull();
    // Sem manobrista escolhido, a etapa da equipe segura o avanço.
    continuar();
    expect(titulo()).toBe('Equipe e Despesas');
  });
});
