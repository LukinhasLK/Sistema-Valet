import { act, waitFor } from '@testing-library/react';
import { apiFalsa } from '../../testes/api-falsa';
import { useAuth } from '../estado/auth';
import {
  decidirAceno, ehMadrugadaSP, ESPERA_RECARGA_MS, recarregarAposAlteracao, humorDasPendencias, humorDoAjudante, INTERVALO_ACENO_MS, limparAlertasDoPainel, publicarAlertasDoPainel, usePainelStore, type ItemPendencia, montarItens, pendenciasServico, proximaMeiaNoiteSP, registrarAceno, registrarPresenca,
  reiniciarChamadasParaTeste, resumir, rotaDoRascunho, silencioServico, textoDaPendencia, usePendenciasStore, usePresenca,
  type PendenciaServidor,
} from './pendencias';

const servidor = (...p: Partial<PendenciaServidor>[]): PendenciaServidor[] =>
  p.map((x, i) => ({ id: `t${i}`, tipo: 'prontas', nivel: 'ATENCAO', quantidade: 1, rota: '/app/fichas', ...x }));

describe('textos das pendências', () => {
  it('concordam no singular e no plural', () => {
    expect(textoDaPendencia('prontas', 1)).toBe('1 ficha esperando sua conferência.');
    expect(textoDaPendencia('prontas', 3)).toBe('3 fichas esperando sua conferência.');
    expect(textoDaPendencia('diariasAConferir', 2)).toBe('2 diárias para reconhecer.');
    expect(textoDaPendencia('manobristasAPagar', 4)).toBe('Diárias de 4 manobristas a pagar.');
    expect(textoDaPendencia('eventosHojeAmanha', 1)).toBe('Hoje e amanhã: 1 evento na agenda.');
    expect(textoDaPendencia('fichasAbertasMes', 5, 'ATENCAO')).toBe('5 fichas ainda não enviadas travam a divisão de lucro.');
    expect(textoDaPendencia('fichasAbertasMes', 2, 'INFO')).toBe('2 fichas do mês ainda abertas; o lucro pode mudar.');
    expect(textoDaPendencia('unidadesSemRateio', 2)).toBe('2 unidades sem divisão entre sócios.');
    expect(textoDaPendencia('rascunho', 1)).toBe('Você tem uma ficha começada neste aparelho.');
    expect(textoDaPendencia('semConexao', 1)).toBe('Sem conexão. Tento de novo sozinho.');
  });
});

describe('montar e resumir', () => {
  it('ordena por urgência e junta as pendências locais', () => {
    const itens = montarItens({
      servidor: servidor({ id: 'a', nivel: 'INFO', tipo: 'eventosHojeAmanha' }, { id: 'b', nivel: 'URGENTE', tipo: 'unidadesSemRateio', quantidade: 2 }),
      rascunhos: [{ fichaId: null, salvoEm: '2026-11-27T10:00:00Z' }],
      semConexao: true,
    });
    expect(itens.map((i) => i.id)).toEqual(['b', 'rascunho', 'a', 'semConexao']);
    expect(itens.find((i) => i.id === 'semConexao')?.rota).toBeNull();
    expect(itens.find((i) => i.id === 'rascunho')?.rota).toBe('/app/fichas/nova');
  });

  it('não lista o rascunho da própria tela aberta', () => {
    const r = { fichaId: 7, salvoEm: '2026-11-27T10:00:00Z' };
    expect(rotaDoRascunho(r)).toBe('/app/fichas/7/editar');
    expect(montarItens({ servidor: [], rascunhos: [r], semConexao: false, rotaAtual: '/app/fichas/7/editar' })).toEqual([]);
  });

  it('o número conta pendências (itens), não quantidades; "sem conexão" não conta', () => {
    const nada = resumir([]);
    expect(nada).toMatchObject({ nivel: 'nada', contador: 0, rotulo: 'Pendências: nenhuma' });
    const info = resumir(montarItens({ servidor: servidor({ nivel: 'INFO', quantidade: 9 }), rascunhos: [], semConexao: false }));
    expect(info).toMatchObject({ nivel: 'info', contador: 1, rotulo: 'Pendências: 1' });
    const offline = resumir(montarItens({ servidor: [], rascunhos: [], semConexao: true }));
    expect(offline).toMatchObject({ nivel: 'info', contador: 0, rotulo: 'Pendências: só avisos para saber' });
    const misto = resumir(montarItens({
      servidor: servidor({ id: 'x', nivel: 'ATENCAO', quantidade: 2 }, { id: 'y', nivel: 'URGENTE', quantidade: 1 }, { id: 'z', nivel: 'INFO', quantidade: 5 }), rascunhos: [], semConexao: true,
    }));
    expect(misto).toMatchObject({ nivel: 'urgente', contador: 3, urgentes: 1, rotulo: 'Pendências: 3, 1 urgente' });
  });
});

const doPainel = (tipo: string, extra: Partial<ItemPendencia> = {}): ItemPendencia => ({
  id: `painel:${tipo}`, tipo, nivel: 'ATENCAO', quantidade: 1, rota: '/app/fichas', texto: tipo, grupo: 'Do painel (Nov/2026)', ...extra,
});

describe('alertas do painel e humor', () => {
  it('entram na lista com o grupo; rateio do painel some quando o servidor já traz unidadesSemRateio', () => {
    const base = { rascunhos: [], semConexao: false };
    const painel = [doPainel('fichasNegativas'), doPainel('rateioInvalido', { rota: '/app/socios' })];
    const sem = montarItens({ ...base, servidor: [], doPainel: painel });
    expect(sem.map((i) => i.tipo)).toEqual(['fichasNegativas', 'rateioInvalido']);
    expect(sem[0].grupo).toBe('Do painel (Nov/2026)');
    const com = montarItens({ ...base, servidor: servidor({ id: 'u', tipo: 'unidadesSemRateio', nivel: 'URGENTE' }), doPainel: painel });
    expect(com.map((i) => i.tipo)).toEqual(['unidadesSemRateio', 'fichasNegativas']);
  });

  it('publicar e limpar (unmount) o store do painel', () => {
    publicarAlertasDoPainel([doPainel('resultadoNegativo')]);
    expect(usePainelStore.getState().itens).toHaveLength(1);
    limparAlertasDoPainel();
    expect(usePainelStore.getState().itens).toEqual([]);
  });

  it('humor: triste (sem conexão) > apontando (urgente) > preocupado (pensando) > apontando > explicando > feliz', () => {
    const r = (itens: ItemPendencia[]) => resumir(itens);
    const item = (nivel: ItemPendencia['nivel'], tipo = 'prontas'): ItemPendencia => ({ id: `${tipo}${nivel}`, tipo, nivel, quantidade: 1, rota: '/x', texto: '' });
    const prejuizo = doPainel('resultadoNegativo');
    expect(humorDasPendencias(r([item('URGENTE')]), true)).toBe('triste');
    // `surpreso` é só o instante da urgência NOVA (no ajudante); a base de quem tem urgência é apontar.
    expect(humorDasPendencias(r([item('URGENTE'), prejuizo]), false)).toBe('apontando');
    expect(humorDasPendencias(r([item('ATENCAO'), prejuizo]), false)).toBe('pensando');
    expect(r([prejuizo]).preocupado).toBe(true);
    expect(r([prejuizo]).rotulo).toBe('Pendências: 1, com prejuízo no período');
    expect(humorDasPendencias(r([item('ATENCAO')]), false)).toBe('apontando');
    expect(humorDasPendencias(r([item('INFO')]), false)).toBe('explicando');
    expect(humorDasPendencias(r([]), false)).toBe('feliz');
  });
});

describe('humor do ajudante (catálogo de emoções)', () => {
  const item = (nivel: ItemPendencia['nivel'], tipo = 'prontas'): ItemPendencia => ({ id: `${tipo}${nivel}`, tipo, nivel, quantidade: 1, rota: '/x', texto: '' });
  const FESTA = ['feliz', 'comemorando', 'orgulhoso'];

  it('pendência por situação: conferir/pagar/rascunho apontam, rateio pensa, aviso explica, unidade no negativo preocupa', () => {
    expect(humorDasPendencias(resumir([item('ATENCAO', 'prontas')]), false)).toBe('apontando');
    expect(humorDasPendencias(resumir([item('ATENCAO', 'manobristasAPagar')]), false)).toBe('apontando');
    expect(humorDasPendencias(resumir([item('ATENCAO', 'rascunho')]), false)).toBe('apontando');
    expect(humorDasPendencias(resumir([item('ATENCAO', 'fichasAbertasMes')]), false)).toBe('apontando');
    expect(humorDasPendencias(resumir([item('ATENCAO', 'unidadesSemRateio')]), false)).toBe('pensando');
    expect(humorDasPendencias(resumir([doPainel('rateioInvalido')]), false)).toBe('pensando');
    // Rateio junto com algo a fazer: aponta para o que dá para fazer.
    expect(humorDasPendencias(resumir([item('ATENCAO', 'unidadesSemRateio'), item('ATENCAO', 'prontas')]), false)).toBe('apontando');
    expect(humorDasPendencias(resumir([item('INFO', 'eventosHojeAmanha')]), false)).toBe('explicando');
    expect(humorDasPendencias(resumir([item('ATENCAO', 'unidadeNegativa')]), false)).toBe('pensando');
    expect(humorDasPendencias(resumir([]), false)).toBe('feliz');
    // Erro do servidor (não de rede): não afirma "tudo em dia".
    expect(humorDasPendencias(resumir([]), false, { erro: true })).toBe('explicando');
  });

  it('prejuízo nunca fica feliz, comemorando nem orgulhoso (em nenhuma camada)', () => {
    const r = resumir([doPainel('resultadoNegativo')]);
    expect(humorDasPendencias(r, false)).toBe('pensando');
    expect(humorDasPendencias(r, false, { madrugada: true })).toBe('pensando');
    for (const h of FESTA) {
      expect(humorDoAjudante({ fala: h as 'feliz', base: 'pensando', preocupado: true })).toBe('explicando');
      expect(humorDoAjudante({ momento: h as 'feliz', base: 'pensando', preocupado: true })).toBe('explicando');
    }
    expect(humorDoAjudante({ momento: 'aliviado', base: 'pensando', preocupado: true })).toBe('aliviado');
  });

  it('ordem: reação > fala ativa > pendências > ócio; uma emoção só', () => {
    expect(humorDoAjudante({ momento: 'envergonhado', fala: 'orgulhoso', base: 'apontando', ocio: 'dormindo' })).toBe('envergonhado');
    expect(humorDoAjudante({ momento: null, fala: 'orgulhoso', base: 'apontando', ocio: 'dormindo' })).toBe('orgulhoso');
    expect(humorDoAjudante({ base: 'feliz', ocio: 'sonolento' })).toBe('sonolento');
    expect(humorDoAjudante({ base: 'feliz', ocio: 'dormindo' })).toBe('dormindo');
    expect(humorDoAjudante({ base: 'sonolento', ocio: 'dormindo' })).toBe('dormindo');
    // O ócio nunca esconde pendência.
    expect(humorDoAjudante({ base: 'apontando', ocio: 'dormindo' })).toBe('apontando');
    expect(humorDoAjudante({ base: 'pensando', ocio: 'sonolento' })).toBe('pensando');
    expect(humorDoAjudante({ base: 'triste', ocio: 'dormindo' })).toBe('triste');
  });

  it('madrugada (00h–05h em São Paulo): sonolento só com nada pendente; nunca esconde urgente nem prejuízo', () => {
    expect(humorDasPendencias(resumir([]), false, { madrugada: true })).toBe('sonolento');
    expect(humorDasPendencias(resumir([item('URGENTE')]), false, { madrugada: true })).toBe('apontando');
    expect(humorDasPendencias(resumir([doPainel('fichasNegativas')]), false, { madrugada: true })).toBe('pensando');
    expect(humorDasPendencias(resumir([item('ATENCAO')]), false, { madrugada: true })).toBe('apontando');
    expect(humorDasPendencias(resumir([item('INFO')]), false, { madrugada: true })).toBe('explicando');
    expect(humorDasPendencias(resumir([]), true, { madrugada: true })).toBe('triste');
  });

  it('a madrugada é pelo relógio de São Paulo (UTC−3)', () => {
    expect(ehMadrugadaSP(new Date('2026-11-29T03:00:00Z'))).toBe(true); // 00:00 SP
    expect(ehMadrugadaSP(new Date('2026-11-29T07:59:00Z'))).toBe(true); // 04:59 SP
    expect(ehMadrugadaSP(new Date('2026-11-29T08:00:00Z'))).toBe(false); // 05:00 SP
    expect(ehMadrugadaSP(new Date('2026-11-29T02:59:00Z'))).toBe(false); // 23:59 SP
  });
});

describe('silenciar até amanhã', () => {
  beforeEach(() => localStorage.clear());

  it('expira à meia-noite de São Paulo', () => {
    // 27/11 23:30 em SP = 28/11 02:30 UTC; meia-noite seguinte = 28/11 03:00 UTC.
    expect(new Date(proximaMeiaNoiteSP(new Date('2026-11-28T02:30:00Z'))).toISOString()).toBe('2026-11-28T03:00:00.000Z');
    // 27/11 00:10 em SP = 27/11 03:10 UTC.
    expect(new Date(proximaMeiaNoiteSP(new Date('2026-11-27T03:10:00Z'))).toISOString()).toBe('2026-11-28T03:00:00.000Z');
  });

  it('é por usuário, sobrevive a recarregar (localStorage) e vence sozinho', () => {
    const agora = new Date('2026-11-27T15:00:00Z');
    silencioServico.silenciar(7, agora);
    expect(silencioServico.ativo(7, agora)).toBe(true);
    expect(silencioServico.ativo(8, agora)).toBe(false);
    expect(silencioServico.ativo(7, new Date('2026-11-28T03:00:01Z'))).toBe(false);
    silencioServico.voltar(7, agora);
    expect(silencioServico.ativo(7, agora)).toBe(false);
  });
});

describe('chamada (aceno)', () => {
  beforeEach(() => reiniciarChamadasParaTeste());

  it('acena para urgência nova, uma vez por pendência e com 10 min de intervalo', () => {
    const t0 = 1_000_000_000_000;
    const ids = decidirAceno({ urgentes: ['a'], silenciado: false, quieto: false, agora: t0 });
    expect(ids).toEqual(['a']);
    registrarAceno(ids, t0);
    expect(decidirAceno({ urgentes: ['a', 'b'], silenciado: false, quieto: false, agora: t0 + 60_000 })).toEqual([]);
    expect(decidirAceno({ urgentes: ['a', 'b'], silenciado: false, quieto: false, agora: t0 + INTERVALO_ACENO_MS })).toEqual(['b']);
  });

  it('não acena em silêncio nem em momento quieto (e tenta de novo depois)', () => {
    expect(decidirAceno({ urgentes: ['a'], silenciado: true, quieto: false })).toEqual([]);
    expect(decidirAceno({ urgentes: ['a'], silenciado: false, quieto: true })).toEqual([]);
    expect(decidirAceno({ urgentes: ['a'], silenciado: false, quieto: false })).toEqual(['a']);
  });
});

describe('presença', () => {
  it('soma e desfaz sem passar de zero (seguro sob StrictMode)', () => {
    const a = registrarPresenca();
    const b = registrarPresenca();
    expect(usePresenca.getState().total).toBe(2);
    a(); a();
    expect(usePresenca.getState().total).toBe(1);
    b();
    expect(usePresenca.getState().total).toBe(0);
  });
});

describe('carregar do servidor', () => {
  beforeEach(() => {
    localStorage.clear();
    pendenciasServico.reiniciar();
    useAuth.setState({ usuario: { id: 2, nome: 'Pedro', email: 'p@x.com', nivel: 'Gerente' }, token: 't' });
  });
  afterEach(() => useAuth.setState({ usuario: null, token: null }));

  it('forçar com uma busca no ar faz outra depois dela (a resposta em voo pode ser de antes da ação)', async () => {
    let quantidade = 2;
    const pedidos = apiFalsa({ '/api/pendencias': () => ({ corpo: servidor({ id: 'prontas', tipo: 'prontas', quantidade }) }) });
    const primeira = pendenciasServico.atualizar(true);
    quantidade = 0; // a ficha foi fechada enquanto a primeira busca estava no ar
    const segunda = pendenciasServico.atualizar(true);
    const terceira = pendenciasServico.atualizar(true); // várias chamadas forçadas no ar viram uma só
    await Promise.all([primeira, segunda, terceira]);
    expect(pedidos).toHaveLength(2);
    expect(usePendenciasStore.getState().itens[0].quantidade).toBe(0);
  });

  it('depois de uma alteração na API, recarrega sozinho (uma vez, mesmo com várias seguidas)', async () => {
    vi.useFakeTimers();
    try {
      const pedidos = apiFalsa({ '/api/pendencias': { corpo: [] }, '/api/fichas/1/transicao': { corpo: {} }, '/api/notificacoes/1/leitura': { corpo: null } });
      recarregarAposAlteracao('/fichas/1/transicao');
      recarregarAposAlteracao('/fichas/1/transicao');
      recarregarAposAlteracao('/notificacoes/1/leitura'); // ler aviso não mexe em pendência
      await vi.advanceTimersByTimeAsync(ESPERA_RECARGA_MS + 10);
      expect(pedidos.filter((p) => p.url.startsWith('/api/pendencias'))).toHaveLength(1);
      recarregarAposAlteracao('/notificacoes/1/leitura');
      await vi.advanceTimersByTimeAsync(ESPERA_RECARGA_MS + 10);
      expect(pedidos.filter((p) => p.url.startsWith('/api/pendencias'))).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('busca, respeita o limite de 20 s e deixa forçar', async () => {
    const pedidos = apiFalsa({ '/api/pendencias': { corpo: servidor({ id: 'prontas', tipo: 'prontas', quantidade: 2 }) } });
    await pendenciasServico.atualizar();
    expect(usePendenciasStore.getState().itens).toHaveLength(1);
    await pendenciasServico.atualizar();
    expect(pedidos).toHaveLength(1);
    await pendenciasServico.atualizar(true);
    expect(pedidos).toHaveLength(2);
  });

  it('sem rede marca offline; erro do servidor é ignorado; troca de usuário limpa', async () => {
    apiFalsa({ '/api/pendencias': { status: 500 } });
    await pendenciasServico.atualizar(true);
    expect(usePendenciasStore.getState().offline).toBe(false);
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('rede'); }));
    await pendenciasServico.atualizar(true);
    expect(usePendenciasStore.getState().offline).toBe(true);
    act(() => useAuth.setState({ usuario: { id: 3, nome: 'Dario', email: 'd@x.com', nivel: 'Operador' } }));
    await waitFor(() => expect(usePendenciasStore.getState().offline).toBe(false));
    expect(usePendenciasStore.getState().itens).toEqual([]);
  });
});

