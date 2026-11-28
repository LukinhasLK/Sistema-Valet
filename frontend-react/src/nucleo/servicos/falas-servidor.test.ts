import { act, renderHook, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import { apiFalsa } from '../../testes/api-falsa';
import { useAuth } from '../estado/auth';
import { reiniciarDadosServidorFalas, useBuscarDadosDasFalas } from './falas-servidor';

const resumo = { aPagar: 750, pago: 0, pendencias: [], manobristasPendentes: 3, pagamentos: 0, unidades: [], meses: [] };
const regras = () => ({
  'GET /api/conquistas': { corpo: { mesAnteriorSemDevolucao: true, diariasMesAnteriorEmDia: false } },
  'GET /api/pagamentos-manobristas/resumo': { corpo: resumo },
  'GET /api/relatorios/divisao-lucro': { corpo: { resultado: 1234.5, partes: [] } },
});

describe('dados do servidor das falas', () => {
  beforeEach(() => {
    reiniciarDadosServidorFalas();
    useAuth.setState({ usuario: { id: 1, nome: 'Lucas', email: 'l@x.com', nivel: 'Proprietário' }, token: 't' });
  });
  afterEach(() => { useAuth.setState({ usuario: null, token: null }); vi.unstubAllGlobals(); vi.useRealTimers(); });

  it('só busca quando ativo e traz conquistas e diárias (uma vez por dia)', async () => {
    const pedidos = apiFalsa(regras());
    const { result, rerender } = renderHook(({ ativo }) => useBuscarDadosDasFalas(1, 'Gerente', ativo), { initialProps: { ativo: false } });
    expect(pedidos).toHaveLength(0);
    rerender({ ativo: true });
    await waitFor(() => expect(result.current.diarias).toEqual({ manobristas: 3, valor: 750 }));
    expect(result.current.conquistas).toEqual({ mesAnteriorSemDevolucao: true, diariasMesAnteriorEmDia: false });
    expect(result.current.lucroMesAnterior).toBeNull(); // gerente nunca vê a divisão de lucro
    expect(pedidos.map((p) => p.url.split('?')[0])).not.toContain('/api/relatorios/divisao-lucro');
    const antes = pedidos.length;
    rerender({ ativo: false });
    rerender({ ativo: true });
    expect(pedidos).toHaveLength(antes);
  });

  it('operador e sócio não buscam nada', () => {
    const pedidos = apiFalsa(regras());
    renderHook(() => useBuscarDadosDasFalas(3, 'Operador', true));
    renderHook(() => useBuscarDadosDasFalas(4, 'Sócio', true));
    expect(pedidos).toHaveLength(0);
  });

  it('o proprietário traz o resultado do mês anterior nos 3 primeiros dias do mês', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-11-02T15:00:00Z'));
    const pedidos = apiFalsa(regras());
    const { result } = renderHook(() => useBuscarDadosDasFalas(1, 'Proprietário', true));
    await waitFor(() => expect(result.current.lucroMesAnterior).toBe(1234.5));
    expect(pedidos.find((p) => p.url.includes('divisao-lucro'))?.url).toContain('mes=10');
  });

  it('falha de rede deixa tudo nulo (a fala simplesmente não acontece)', async () => {
    apiFalsa({});
    const { result } = renderHook(() => useBuscarDadosDasFalas(1, 'Gerente', true));
    await act(async () => { await Promise.resolve(); });
    expect(result.current).toEqual({ conquistas: null, lucroMesAnterior: null, diarias: null });
  });
});
