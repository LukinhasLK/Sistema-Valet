import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useAuth } from '../../../nucleo/estado/auth';
import { fichasServico, useFichas } from '../../../nucleo/estado/fichas';
import { Ficha } from '../../../nucleo/modelos';
import { ErroHttp } from '../../../nucleo/servicos/api';
import ListaFichas from '../ListaFichas';
import { avisoDeMeses, CorrigirDataDialogo } from '../CorrigirDataDialogo';

const ficha = {
  id: 7, data: '2026-10-31', unidadeId: 1, turno: 'dia', fichaInicio: 1, fichaFim: 10, fichasCanceladas: 0,
  totalCarros: 10, valorDinheiro: 100, valorCartao: 0, taxaMaquininha: 0, manobristas: [], despesasAdicionais: [],
  totalBruto: 100, totalLiquido: 100, situacao: 'FECHADA',
} as Ficha;

afterEach(() => { vi.restoreAllMocks(); useAuth.setState({ usuario: null }); useFichas.setState({ fichas: [] }); });

describe('avisoDeMeses', () => {
  it('só avisa quando o mês muda', () => {
    expect(avisoDeMeses('2026-10-31', '2026-10-05')).toBeNull();
    expect(avisoDeMeses('2026-10-31', '2026-11-01')).toBe('O resultado e a divisão de lucro de Outubro e Novembro vão mudar.');
    expect(avisoDeMeses('2026-01-02', '2025-12-30')).toContain('Janeiro de 2026 e Dezembro de 2025');
  });
});

describe('CorrigirDataDialogo', () => {
  const abrir = () => render(<CorrigirDataDialogo ficha={ficha} aoFechar={() => undefined} />);
  const preencherData = (valor: string) => fireEvent.change(screen.getByLabelText('Nova data'), { target: { value: valor } });

  it('exige motivo de 10 a 300 caracteres e mostra o contador', async () => {
    const espiao = vi.spyOn(fichasServico, 'corrigirData').mockResolvedValue({ ficha, mesesAfetados: [] });
    abrir();
    preencherData('2026-10-30');
    fireEvent.change(screen.getByLabelText('Motivo da correção'), { target: { value: 'curto' } });
    expect(screen.getByText('5/300')).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Corrigir data' }).at(-1)!);
    expect(await screen.findByText(/pelo menos 10 caracteres/)).toBeTruthy();
    expect(espiao).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Motivo da correção'), { target: { value: 'Data digitada errada na ficha' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Corrigir data' }).at(-1)!);
    await waitFor(() => expect(espiao).toHaveBeenCalledWith(7, { data: '2026-10-30', turno: 'dia', motivo: 'Data digitada errada na ficha' }));
  });

  it('avisa quando a nova data cai em outro mês e liga o aviso ao campo', () => {
    abrir();
    expect(screen.queryByTestId('aviso-meses')).toBeNull();
    preencherData('2026-09-30');
    const aviso = screen.getByTestId('aviso-meses');
    expect(aviso.textContent).toBe('O resultado e a divisão de lucro de Outubro e Setembro vão mudar.');
    expect(screen.getByLabelText('Nova data').getAttribute('aria-describedby')).toBe(aviso.id);
  });

  it('mostra o erro do servidor no próprio diálogo', async () => {
    vi.spyOn(fichasServico, 'corrigirData').mockRejectedValue(new ErroHttp(409, { mensagem: 'Já existe uma ficha para esta unidade, data e turno.' }));
    abrir();
    preencherData('2026-10-30');
    fireEvent.change(screen.getByLabelText('Motivo da correção'), { target: { value: 'Data digitada errada na ficha' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Corrigir data' }).at(-1)!);
    expect((await screen.findByRole('alert')).textContent).toContain('Já existe uma ficha');
  });
});

describe('ação "Corrigir data" no detalhe', () => {
  const abrirDetalhe = async (nivel: string, situacao = 'FECHADA') => {
    useAuth.setState({ usuario: { nome: 'Teste', nivel } as never });
    useFichas.setState({ fichas: [{ ...ficha, situacao } as Ficha] });
    vi.spyOn(fichasServico, 'detalhe').mockResolvedValue({ ...ficha, situacao } as Ficha);
    render(<MemoryRouter initialEntries={['/app/fichas?detalhe=7&mes=10&ano=2026']}><ListaFichas /></MemoryRouter>);
    await screen.findByRole('dialog');
  };

  it('proprietário vê a ação', async () => {
    await abrirDetalhe('Proprietário');
    expect(screen.getByRole('button', { name: 'Corrigir data' })).toBeTruthy();
  });

  it.each(['Gerente', 'Operador'])('%s não vê a ação', async (nivel) => {
    await abrirDetalhe(nivel);
    expect(screen.queryByRole('button', { name: 'Corrigir data' })).toBeNull();
  });

  it('ficha cancelada não tem a ação', async () => {
    await abrirDetalhe('Proprietário', 'CANCELADA');
    expect(screen.queryByRole('button', { name: 'Corrigir data' })).toBeNull();
  });
});
