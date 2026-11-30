import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { notificacoesServico } from '../../../nucleo/servicos/notificacoes';
import { apiFalsa } from '../../../testes/api-falsa';
import { Diaria, Pagamento, Resumo } from '../../../nucleo/servicos/pagamentos-manobristas';
import PagamentosManobristas, { contarFiltros } from '../PagamentosManobristas';

const diaria = (id: number, manobristaId: number, manobrista: string): Diaria => ({
  id, fichaId: id, manobristaId, manobrista, unidade: 'Centro', data: `2026-10-${String((id % 28) + 1).padStart(2, '0')}`,
  custo: 50, devido: 50, pago: 0, saldo: 50, situacao: 'PENDENTE', pagamentoId: null, dataPagamento: null, revisao: 1,
});

const resumo: Resumo = {
  aPagar: 1550, pago: 0, manobristasPendentes: 2, pagamentos: 0, unidades: [], meses: [],
  pendencias: [
    { manobristaId: 7, manobrista: 'Ana', unidadeId: 1, unidade: 'Centro', diarias: 16, saldo: 800 },
    { manobristaId: 8, manobrista: 'Bia', unidadeId: 1, unidade: 'Centro', diarias: 15, saldo: 750 },
  ],
};

/** A página na tela (15 por página) só tem diárias da Bia; as 16 da Ana estão em outras páginas. */
function servidor() {
  const daAna = Array.from({ length: 16 }, (_, i) => diaria(100 + i, 7, 'Ana'));
  const daBia = Array.from({ length: 15 }, (_, i) => diaria(200 + i, 8, 'Bia'));
  return apiFalsa({
    '/api/pagamentos-manobristas/resumo': { corpo: resumo },
    'POST /api/pagamentos-manobristas': { corpo: pagamentoDaAna },
    '/api/pagamentos-manobristas/pix/7': { status: 404 },
    '/api/pagamentos-manobristas/diarias': (p) => {
      const busca = new URL(p.url, 'http://x').searchParams;
      if (!busca.get('tamanho')) return { corpo: { itens: daBia, total: 31, pagina: 0, tamanho: 15 } };
      const itens = busca.get('manobristaId') === '7' && busca.get('situacao') === 'PENDENTE' ? daAna : [];
      return { corpo: { itens, total: itens.length, pagina: 0, tamanho: 50 } };
    },
  });
}

const pagamentoDaAna: Pagamento = {
  id: 50, manobrista: 'Ana', manobristaId: 7, data: '2026-11-30', valor: 800, forma: 'PIX', confirmador: 'Dono',
  confirmadoEm: '2026-11-30T10:00:00-03:00', estornadoEm: null, motivoEstorno: null, estornador: null, temComprovante: false,
  itens: [{ diariaId: 100, fichaId: 100, unidade: 'Centro', data: '2026-10-05', valor: 50 }],
};

afterEach(() => vi.restoreAllMocks());

const abrirTela = () => render(<MemoryRouter><PagamentosManobristas /></MemoryRouter>);

describe('PagamentosManobristas', () => {
  it('"Pagar" busca no servidor todas as diárias pendentes da pessoa, não só as da página', async () => {
    const pedidos = servidor();
    abrirTela();
    const pagarAna = await screen.findByRole('button', { name: /Pagar Ana/ });
    // O botão aparece mesmo sem nenhuma diária da Ana na página carregada.
    fireEvent.click(pagarAna);
    const dialogo = await screen.findByRole('dialog', { name: 'Registrar pagamento' });
    expect(within(dialogo).getAllByRole('listitem')).toHaveLength(16);
    expect(within(dialogo).getByText('Total a pagar').nextElementSibling?.textContent).toMatch(/800,00/);
    expect(pedidos.some((p) => p.url.includes('manobristaId=7') && p.url.includes('tamanho=50'))).toBe(true);
  });

  it('no celular, recolhe os filtros num botão e deixa "Quem falta pagar" à vista', async () => {
    servidor();
    abrirTela();
    expect(await screen.findByText('Quem falta pagar')).toBeTruthy();
    expect(screen.queryByRole('form', { name: 'Filtros de pagamentos' })).toBeNull();
    // Abas com rótulo curto para caberem numa linha.
    expect(screen.getByRole('button', { name: 'A pagar' })).toBeTruthy();
    const botao = screen.getByRole('button', { name: /^Filtros/ });
    expect(botao.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(botao);
    expect(screen.getByRole('form', { name: 'Filtros de pagamentos' })).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Buscar pelo nome'), { target: { value: 'Ana' } });
    fireEvent.click(screen.getByRole('button', { name: 'Aplicar filtros' }));
    await waitFor(() => expect(screen.queryByRole('form', { name: 'Filtros de pagamentos' })).toBeNull());
    expect(screen.getByRole('button', { name: /^Filtros/ }).textContent).toContain('1');
  });
});

describe('contarFiltros', () => {
  it('conta só os filtros preenchidos', () => {
    expect(contarFiltros({ inicio: '', fim: '', manobristaId: 0, unidadeId: 0, busca: '  ', situacao: '' })).toBe(0);
    expect(contarFiltros({ inicio: '2026-10-01', fim: '', manobristaId: 7, unidadeId: 0, busca: 'ana', situacao: 'PAGO' })).toBe(4);
  });
});

describe('PagamentosManobristas: avisos da ficha', () => {
  it('depois de confirmar, resolve "diária aguardando pagamento" das fichas sem saldo restante', async () => {
    const resolver = vi.spyOn(notificacoesServico, 'resolver').mockResolvedValue();
    servidor();
    abrirTela();
    fireEvent.click(await screen.findByRole('button', { name: /Pagar Ana/ }));
    const dialogo = await screen.findByRole('dialog', { name: 'Registrar pagamento' });
    fireEvent.click(within(dialogo).getByRole('button', { name: /Já paguei/ }));
    await waitFor(() => expect(resolver).toHaveBeenCalledWith('FICHA', 100, ['PAGAMENTO_PENDENTE']));
  });
});
