import { describe, expect, it } from 'vitest';
import { apiFalsa } from '../../testes/api-falsa';
import { Diaria, FiltroPagamentos, pagamentosServico } from './pagamentos-manobristas';

const FILTRO: FiltroPagamentos = { inicio: '2026-10-01', fim: '', manobristaId: 0, unidadeId: 3, busca: '', situacao: 'PAGO' };

const diaria = (id: number, data: string, saldo = 50): Diaria => ({
  id, fichaId: id, manobristaId: 7, manobrista: 'Ana', unidade: 'Centro', data, custo: 50, devido: 50, pago: 50 - saldo,
  saldo, situacao: 'PENDENTE', pagamentoId: null, dataPagamento: null, revisao: 1,
});

describe('pagamentosServico.pendentesDoManobrista', () => {
  it('percorre todas as páginas de pendentes e estornadas, com o filtro do resumo e o manobrista', async () => {
    // 60 pendentes (2 páginas de 50) e 1 estornada: o "Pagar" precisa das 61, não só das 15 da tela.
    const pendentes = Array.from({ length: 60 }, (_, i) => diaria(i + 1, `2026-10-${String((i % 28) + 1).padStart(2, '0')}`));
    const estornada = diaria(500, '2026-09-30');
    const pedidos = apiFalsa({
      '/api/pagamentos-manobristas/diarias': (p) => {
        const busca = new URL(p.url, 'http://x').searchParams;
        const pagina = Number(busca.get('pagina'));
        const tamanho = Number(busca.get('tamanho'));
        const todas = busca.get('situacao') === 'ESTORNADO' ? [estornada] : pendentes;
        return { corpo: { itens: todas.slice(pagina * tamanho, (pagina + 1) * tamanho), total: todas.length, pagina, tamanho } };
      },
    });

    const lista = await pagamentosServico.pendentesDoManobrista(FILTRO, 7);

    expect(lista).toHaveLength(61);
    // Mais antigas primeiro: se passar de 100, paga-se o que está há mais tempo pendente.
    expect(lista[0].id).toBe(500);
    expect(lista.map((d) => d.data)).toEqual([...lista.map((d) => d.data)].sort());
    expect(pedidos).toHaveLength(3);
    for (const pedido of pedidos) {
      const busca = new URL(pedido.url, 'http://x').searchParams;
      expect(busca.get('manobristaId')).toBe('7');
      expect(busca.get('unidadeId')).toBe('3');
      expect(busca.get('inicio')).toBe('2026-10-01');
      expect(busca.get('tamanho')).toBe('50');
      expect(['PENDENTE', 'ESTORNADO']).toContain(busca.get('situacao'));
    }
  });

  it('ignora diárias sem saldo e de outra pessoa', async () => {
    apiFalsa({
      '/api/pagamentos-manobristas/diarias': (p) => {
        const estornadas = new URL(p.url, 'http://x').searchParams.get('situacao') === 'ESTORNADO';
        const itens = estornadas ? [] : [diaria(1, '2026-10-02'), diaria(2, '2026-10-03', 0), { ...diaria(3, '2026-10-04'), manobristaId: 9 }];
        return { corpo: { itens, total: itens.length, pagina: 0, tamanho: 50 } };
      },
    });
    expect((await pagamentosServico.pendentesDoManobrista(FILTRO, 7)).map((d) => d.id)).toEqual([1]);
  });
});

describe('pagamentosServico.fichasQuitadas', () => {
  it('devolve só as fichas sem nenhuma diária com saldo naquele dia (de qualquer manobrista)', async () => {
    const pedidos = apiFalsa({
      '/api/pagamentos-manobristas/diarias': (p) => {
        const busca = new URL(p.url, 'http://x').searchParams;
        // Ficha 11 ainda tem a diária de outro manobrista pendente; a 12 ficou quitada.
        const itens = busca.get('situacao') === 'PENDENTE' && busca.get('inicio') === '2026-10-05' ? [{ ...diaria(90, '2026-10-05'), fichaId: 11, manobristaId: 8 }] : [];
        return { corpo: { itens, total: itens.length, pagina: 0, tamanho: 50 } };
      },
    });
    const quitadas = await pagamentosServico.fichasQuitadas([
      { fichaId: 11, data: '2026-10-05' }, { fichaId: 12, data: '2026-10-05' }, { fichaId: 13, data: '2026-10-06' },
    ]);
    expect(quitadas.sort()).toEqual([12, 13]);
    // Um dia por vez, sem filtro de manobrista.
    expect(pedidos.every((p) => !p.url.includes('manobristaId'))).toBe(true);
  });

  it('na dúvida (erro do servidor) não declara nenhuma ficha quitada', async () => {
    apiFalsa({ '/api/pagamentos-manobristas/diarias': { status: 500 } });
    await expect(pagamentosServico.fichasQuitadas([{ fichaId: 12, data: '2026-10-05' }])).rejects.toBeTruthy();
  });
});
