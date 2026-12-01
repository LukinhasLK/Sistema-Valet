import { apiFalsa } from '../../testes/api-falsa';
import { notificacoesServico, type Notificacao } from './notificacoes';

const n = (x: Partial<Notificacao>): Notificacao => ({
  id: 1, categoria: 'FICHA_AGUARDANDO_FECHAMENTO', titulo: 'Ficha aguardando fechamento', destino: 'FICHA', destinoId: 7,
  criadoEm: '2026-11-30T10:00:00Z', lida: false, ...x,
});

describe('notificacoesServico.resolver', () => {
  it('marca como lidas só as não lidas da categoria e do destino resolvidos', async () => {
    const pedidos = apiFalsa({
      'GET /api/notificacoes': { corpo: [n({ id: 1 }), n({ id: 2, destinoId: 8 }), n({ id: 3, categoria: 'FICHA_CRIADA' }), n({ id: 4, categoria: 'PAGAMENTO_PENDENTE' })] },
      'PUT /api/notificacoes/1/leitura': { corpo: null },
      'PUT /api/notificacoes/4/leitura': { corpo: null },
    });
    await notificacoesServico.resolver('FICHA', 7, ['FICHA_AGUARDANDO_FECHAMENTO', 'PAGAMENTO_PENDENTE']);
    expect(pedidos.filter((p) => p.metodo === 'PUT').map((p) => p.url)).toEqual(['/api/notificacoes/1/leitura', '/api/notificacoes/4/leitura']);
  });

  it('sem conexão não quebra quem chamou', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('rede'); }));
    await expect(notificacoesServico.resolver('FICHA', 7, ['FICHA_AGUARDANDO_FECHAMENTO'])).resolves.toBeUndefined();
  });
});
