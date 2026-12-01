import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { apiFalsa } from '../../testes/api-falsa';
import { useAuth } from '../../nucleo/estado/auth';
import type { Usuario } from '../../nucleo/modelos';
import { useOnboarding } from '../../nucleo/onboarding/estado';
import { limparAlertasDoPainel, pendenciasServico, publicarAlertasDoPainel, registrarPresenca, reiniciarChamadasParaTeste, silencioServico, usePresenca } from '../../nucleo/servicos/pendencias';
import { salvarRascunho } from '../../nucleo/servicos/rascunho-ficha';
import { ACENO_MS, AjudantePerdidinho, SONO_MS, SONOLENTO_MS, SURPRESA_MS } from './AjudantePerdidinho';
import { DURACAO_REACAO_MS, encerrarReacao, reagir } from '../../nucleo/servicos/reacoes';
import { useFalaAtiva, type Fala } from '../../nucleo/servicos/falas-estado';
import { TEXTO_EM_DIA } from './PainelAtencao';
import { notificacoesServico } from '../../nucleo/servicos/notificacoes';

const GERENTE: Usuario = { id: 2, nome: 'Pedro', email: 'p@x.com', nivel: 'Gerente' };
const OPERADOR: Usuario = { id: 3, nome: 'Dario', email: 'd@x.com', nivel: 'Operador' };

const pendencia = (p: object) => ({ id: 'prontas', tipo: 'prontas', nivel: 'ATENCAO', quantidade: 3, rota: '/app/fichas?situacao=PRONTA', ...p });

async function montar(usuario: Usuario = GERENTE, variante: 'barra' | 'topo' = 'barra', aoMudarGaveta?: (aberta: boolean) => void) {
  useAuth.setState({ usuario, token: 't' });
  let resultado!: ReturnType<typeof render>;
  // Deixa a primeira busca de pendências terminar dentro do act.
  await act(async () => {
    resultado = render(<MemoryRouter initialEntries={['/app/dashboard']}><AjudantePerdidinho variante={variante} aoMudarGaveta={aoMudarGaveta} /></MemoryRouter>);
  });
  return resultado;
}

describe('AjudantePerdidinho', () => {
  beforeEach(() => {
    localStorage.clear();
    pendenciasServico.reiniciar();
    reiniciarChamadasParaTeste();
    encerrarReacao(); // um "reconectou" do teste anterior (ainda montado) não vaza para este
    useOnboarding.setState({ conviteAdiado: true }); // sem o convite do tour na barra (há um teste só dele)
  });
  afterEach(() => {
    useAuth.setState({ usuario: null, token: null, semConexao: false });
    encerrarReacao();
    useFalaAtiva.setState({ ativa: null });
    useOnboarding.setState({ ativo: null, conviteAdiado: false, conviteRecolhido: false });
    usePresenca.setState({ total: 0 });
  });

  it('sem pendência: rótulo "nenhuma", sem selo e feliz; o painel diz que está tudo em dia', async () => {
    apiFalsa({ '/api/pendencias': { corpo: [] } });
    const { container } = await montar();
    const botao = screen.getByRole('button', { name: /Pendências: nenhuma$/ });
    expect(container.querySelector('.ajud__selo')).toBeNull();
    expect(container.querySelector('pf-ajudante-perdidinho')?.getAttribute('data-nivel')).toBe('nada');
    fireEvent.click(botao);
    expect(await screen.findByText(TEXTO_EM_DIA)).toBeTruthy();
  });

  const humorAtual = (c: HTMLElement) => c.querySelector('pf-perdidinho[data-humor]')?.getAttribute('data-humor');

  it('humor por situação: atenção aponta, só aviso explica, urgente surpreende, falha de rede entristece', async () => {
    apiFalsa({ '/api/pendencias': { corpo: [pendencia({})] } });
    const a = await montar();
    await waitFor(() => expect(humorAtual(a.container)).toBe('apontando'));
    a.unmount();
    pendenciasServico.reiniciar();
    apiFalsa({ '/api/pendencias': { corpo: [pendencia({ id: 'e', tipo: 'eventosHojeAmanha', nivel: 'INFO' })] } });
    const b = await montar();
    await waitFor(() => expect(humorAtual(b.container)).toBe('explicando'));
    b.unmount();
    pendenciasServico.reiniciar();
    apiFalsa({ '/api/pendencias': { corpo: [pendencia({ nivel: 'URGENTE' })] } });
    const c = await montar();
    await waitFor(() => expect(['surpreso', 'acenando']).toContain(humorAtual(c.container)));
    c.unmount();
    pendenciasServico.reiniciar();
    // Erro do servidor (não de rede): nem triste (só sem conexão) nem "tudo em dia" (feliz) sem confirmar.
    apiFalsa({ '/api/pendencias': { status: 500, corpo: { erro: 'x' } } });
    const d = await montar();
    await waitFor(() => expect(humorAtual(d.container)).toBe('explicando'));
    d.unmount();
    pendenciasServico.reiniciar();
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('rede'); }));
    const e = await montar();
    await waitFor(() => expect(humorAtual(e.container)).toBe('triste'));
    vi.unstubAllGlobals();
  });

  it('alerta de prejuízo do painel: preocupado, com subtítulo do período; some ao limpar', async () => {
    apiFalsa({ '/api/pendencias': { corpo: [pendencia({})] } });
    const { container } = await montar();
    act(() => publicarAlertasDoPainel([{ id: 'painel:resultadoNegativo:2026-11', tipo: 'resultadoNegativo', nivel: 'ATENCAO', quantidade: 1,
      rota: '/app/despesas', texto: 'Resultado de novembro negativo após despesas fixas', grupo: 'Do painel (Nov/2026)' }]));
    const botao = await screen.findByRole('button', { name: /Pendências: 2, com prejuízo no período$/ });
    await waitFor(() => expect(['pensando', 'acenando']).toContain(humorAtual(container)));
    fireEvent.click(botao);
    expect(screen.getByText('Do painel (Nov/2026)')).toBeTruthy();
    act(() => limparAlertasDoPainel());
    await screen.findByRole('button', { name: /Pendências: 1$/ });
    await waitFor(() => expect(humorAtual(container)).toBe('apontando'));
  });

  it('mostra o número de atenção+urgente, rótulo com urgentes e links por grupo', async () => {
    apiFalsa({ '/api/pendencias': { corpo: [
      pendencia({}),
      pendencia({ id: 'unidadesSemRateio', tipo: 'unidadesSemRateio', nivel: 'URGENTE', quantidade: 1, rota: '/app/socios' }),
      pendencia({ id: 'eventosHojeAmanha', tipo: 'eventosHojeAmanha', nivel: 'INFO', quantidade: 2, rota: '/app/eventos' }),
    ] } });
    const { container } = await montar();
    const botao = await screen.findByRole('button', { name: /Pendências: 3, 1 urgente$/ });
    expect(container.querySelector('.ajud__selo')?.textContent).toContain('3');
    expect(container.querySelector('pf-ajudante-perdidinho')?.getAttribute('data-nivel')).toBe('urgente');
    expect(botao.getAttribute('aria-expanded')).toBe('false');
    expect(botao.getAttribute('aria-haspopup')).toBe('dialog');

    fireEvent.click(botao);
    expect(botao.getAttribute('aria-expanded')).toBe('true');
    const painel = screen.getByRole('dialog', { name: 'Precisa da sua atenção' });
    expect(botao.getAttribute('aria-controls')).toBe(painel.id);
    expect(painel.getAttribute('aria-modal')).toBeNull();
    const links = screen.getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')]);
    expect(links.map(([, h]) => h)).toEqual(['/app/socios', '/app/fichas?situacao=PRONTA', '/app/eventos', '/app/notificacoes']); // + "Ver todas" (avisos)
    expect(screen.getByText('Urgente')).toBeTruthy();
    expect(screen.getByText('Atenção')).toBeTruthy();
    expect(screen.getByText('Para saber')).toBeTruthy();
    expect(screen.getByText('3 fichas esperando sua conferência.')).toBeTruthy();
  });

  it('abrir leva o foco ao título; Esc fecha e devolve o foco ao botão', async () => {
    apiFalsa({ '/api/pendencias': { corpo: [pendencia({})] } });
    await montar();
    const botao = await screen.findByRole('button', { name: /Pendências: 1$/ });
    botao.focus();
    fireEvent.click(botao);
    const titulo = screen.getByRole('heading', { name: 'Precisa da sua atenção' });
    expect(document.activeElement).toBe(titulo);
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(botao));
  });

  it('"Silenciar até amanhã" grava por usuário e o painel passa a oferecer "Voltar a avisar"', async () => {
    apiFalsa({ '/api/pendencias': { corpo: [pendencia({})] } });
    await montar();
    fireEvent.click(await screen.findByRole('button', { name: /Pendências: 1$/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Silenciar até amanhã' }));
    expect(silencioServico.ativo(GERENTE.id)).toBe(true);
    expect(silencioServico.ativo(OPERADOR.id)).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: /Pendências: 1$/ }));
    expect(await screen.findByRole('button', { name: 'Voltar a avisar' })).toBeTruthy();
  });

  it('"Rever tour" inicia o tour do nível', async () => {
    apiFalsa({ '/api/pendencias': { corpo: [] } });
    await montar();
    fireEvent.click(await screen.findByRole('button', { name: /Pendências: nenhuma$/ }));
    expect(screen.queryByRole('button', { name: 'Silenciar até amanhã' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Rever tour' }));
    expect(useOnboarding.getState().ativo?.usuario).toBe(GERENTE.id);
  });

  it('operador vê só o rascunho do aparelho, com link para a ficha', async () => {
    apiFalsa({ '/api/pendencias': { corpo: [] } });
    salvarRascunho(OPERADOR.id, null, { campos: { fichaInicio: '1' } });
    await montar(OPERADOR);
    const botao = await screen.findByRole('button', { name: /Pendências: 1$/ });
    fireEvent.click(botao);
    const link = screen.getByRole('link', { name: /Você tem uma ficha começada neste aparelho/ });
    expect(link.getAttribute('href')).toBe('/app/fichas/nova');
  });

  it('com outro Perdidinho à vista (presença) ou tour, o do menu vira silhueta sem olhos; o contador continua', async () => {
    apiFalsa({ '/api/pendencias': { corpo: [pendencia({})] } });
    const { container } = await montar();
    await screen.findByRole('button', { name: /Pendências: 1$/ });
    await waitFor(() => expect(container.querySelector('pf-perdidinho[data-humor]')).not.toBeNull());
    let desfazer = () => {};
    act(() => { desfazer = registrarPresenca(); });
    expect(container.querySelector('pf-perdidinho[data-silhueta]')).not.toBeNull();
    expect(container.querySelector('pf-perdidinho[data-humor]')).toBeNull();
    expect(container.querySelector('.ajud__selo')?.textContent).toContain('1');
    act(() => desfazer());
    await waitFor(() => expect(container.querySelector('pf-perdidinho[data-silhueta]')).toBeNull());
  });

  it('anuncia só quando urgentes aumentam, na região educada', async () => {
    const urgente = pendencia({ id: 'unidadesSemRateio', tipo: 'unidadesSemRateio', nivel: 'URGENTE', quantidade: 1, rota: '/app/socios' });
    let corpo: object[] = [pendencia({})];
    apiFalsa({ '/api/pendencias': () => ({ corpo }) });
    const { container } = await montar();
    await screen.findByRole('button', { name: /Pendências: 1$/ });
    const regiao = container.querySelector('.ajud__anuncio')!;
    expect(regiao.getAttribute('aria-live')).toBe('polite');
    expect(regiao.textContent).toBe('');
    corpo = [pendencia({}), urgente];
    await act(async () => { await pendenciasServico.atualizar(true); });
    await waitFor(() => expect(regiao.textContent).toContain('1 unidade sem divisão entre sócios.'));
  });

  it('desktop: não há mais companheiro flutuante (nada fixo no canto) e o botão é um alvo de 44 px na barra', async () => {
    apiFalsa({ '/api/pendencias': { corpo: [] } });
    const { container } = await montar();
    const raiz = container.querySelector('pf-ajudante-perdidinho')!;
    expect(raiz.getAttribute('data-variante')).toBe('barra');
    expect(raiz.hasAttribute('data-entrada')).toBe(false);
    expect(container.querySelector('pf-balao-companheiro')).toBeNull();
  });

  it('gaveta: avisa o layout ao abrir/fechar (para reservar os 380 px em telas largas), não é modal e devolve ao desmontar', async () => {
    apiFalsa({ '/api/pendencias': { corpo: [pendencia({})] } });
    const aoMudar = vi.fn();
    const { unmount } = await montar(GERENTE, 'barra', aoMudar);
    expect(aoMudar).toHaveBeenLastCalledWith(false);
    fireEvent.click(await screen.findByRole('button', { name: /Pendências: 1$/ }));
    expect(aoMudar).toHaveBeenLastCalledWith(true);
    expect(screen.getByRole('dialog', { name: 'Precisa da sua atenção' }).getAttribute('aria-modal')).toBeNull();
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(aoMudar).toHaveBeenLastCalledWith(false));
    fireEvent.click(screen.getByRole('button', { name: /Pendências: 1$/ }));
    expect(aoMudar).toHaveBeenLastCalledWith(true);
    unmount();
    expect(aoMudar).toHaveBeenLastCalledWith(false);
  });

  it('gaveta: Tab saindo do último elemento fecha; Tab no meio não fecha', async () => {
    apiFalsa({ '/api/pendencias': { corpo: [pendencia({})] } });
    await montar();
    fireEvent.click(await screen.findByRole('button', { name: /Pendências: 1$/ }));
    const dialogo = screen.getByRole('dialog', { name: 'Precisa da sua atenção' });
    const focaveis = [...dialogo.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')];
    act(() => focaveis[0].focus());
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(screen.queryByRole('dialog')).not.toBeNull();
    act(() => focaveis[focaveis.length - 1].focus());
    fireEvent.keyDown(document, { key: 'Tab' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  const falaDeTeste: Fala = {
    id: 'resumoOntem', numero: 1, canais: ['balao', 'painel'], prioridade: 3, humor: 'explicando', noPainel: true,
    texto: 'Ontem: 42 carros, R$ 750,00 líquido das fichas.', acao: { rotulo: 'Ver ontem', rota: '/app/fichas?mes=11' },
    chave: 'resumoOntem:2026-11-27', validaAte: Date.now() + 60_000,
  };

  it('fala na barra: renderiza DENTRO da barra (antes do botão), sem região própria; a região viva única a anuncia', async () => {
    apiFalsa({ '/api/pendencias': { corpo: [] } });
    const { container } = await montar();
    await screen.findByRole('button', { name: /Pendências: nenhuma$/ });
    act(() => useFalaAtiva.setState({ ativa: falaDeTeste }));
    const fala = container.querySelector('pf-balao-companheiro[data-variante=barra]')!;
    expect(fala).not.toBeNull();
    const botao = container.querySelector('.ajud__botao')!;
    expect(fala.compareDocumentPosition(botao) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(container.querySelectorAll('[aria-live]').length).toBe(1);
    await waitFor(() => expect(container.querySelector('.ajud__anuncio')?.textContent).toBe(falaDeTeste.texto));
    fireEvent.click(screen.getByRole('button', { name: 'Fechar mensagem' }));
    await waitFor(() => expect(container.querySelector('pf-balao-companheiro')).toBeNull());
    await waitFor(() => expect(container.querySelector('.ajud__anuncio')?.textContent).toBe(''));
  });

  it('convite do tour (primeiro acesso) vira fala na barra, com as 3 ações, e não é um balão no canto', async () => {
    apiFalsa({ '/api/pendencias': { corpo: [] } });
    useOnboarding.setState({ conviteAdiado: false, conviteRecolhido: false, progresso: {} });
    const { container } = await montar();
    const convite = await screen.findByRole('group', { name: 'Convite para o tour' });
    expect(container.contains(convite)).toBe(true);
    expect(screen.getByRole('button', { name: 'Fazer o tour' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Lembrar depois' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Não mostrar mais' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Lembrar depois' }));
    await waitFor(() => expect(screen.queryByRole('group', { name: 'Convite para o tour' })).toBeNull());
  });

  it('no topo do celular só mostra o cubo (sem o texto), com alvo próprio', async () => {
    apiFalsa({ '/api/pendencias': { corpo: [pendencia({})] } });
    const { container } = await montar(GERENTE, 'topo');
    await screen.findByRole('button', { name: 'Pendências: 1' });
    expect(container.querySelector('.ajud__texto')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Pendências: 1' }));
    expect(screen.getByRole('dialog', { name: 'Precisa da sua atenção' }).getAttribute('aria-modal')).toBe('true');
  });

  it('celular: enquanto a faixa mostra o Perdidinho falando, o do topo vira silhueta; ao fechar, volta a ter olhos', async () => {
    apiFalsa({ '/api/pendencias': { corpo: [] } });
    const { container } = await montar(GERENTE, 'topo');
    await waitFor(() => expect(container.querySelector('pf-perdidinho[data-humor]')).not.toBeNull());
    expect(container.querySelector('pf-perdidinho[data-silhueta]')).toBeNull();
    act(() => useFalaAtiva.setState({ ativa: falaDeTeste }));
    expect(container.querySelector('pf-perdidinho[data-silhueta]')).not.toBeNull();
    act(() => useFalaAtiva.setState({ ativa: null }));
    await waitFor(() => expect(container.querySelector('pf-perdidinho[data-silhueta]')).toBeNull());
  });

  it('desktop: o olhar acompanha o foco (rAF) e solta depois de 3 s; campo de senha fecha os olhos', async () => {
    apiFalsa({ '/api/pendencias': { corpo: [] } });
    const { container } = await montar();
    await waitFor(() => expect(container.querySelector('pf-perdidinho[data-humor]')).not.toBeNull());
    const campo = document.createElement('input');
    campo.type = 'password';
    document.body.appendChild(campo);
    await act(async () => { campo.focus(); await new Promise((r) => requestAnimationFrame(() => r(null))); });
    expect(container.querySelector('pf-perdidinho')?.getAttribute('data-olhos')).toBe('fechados');
    await act(async () => { campo.blur(); });
    await waitFor(() => expect(container.querySelector('pf-perdidinho')?.getAttribute('data-olhos')).not.toBe('fechados'));
    campo.remove();
  });
});

describe('AjudantePerdidinho: avisos (notificações)', () => {
  const nota = (id: number, titulo: string) => ({ id, categoria: 'FICHA_CRIADA', titulo, destino: 'FICHA', destinoId: id, criadoEm: new Date().toISOString(), lida: false });
  beforeEach(() => {
    localStorage.clear();
    pendenciasServico.reiniciar();
    reiniciarChamadasParaTeste();
    useOnboarding.setState({ conviteAdiado: true });
  });
  afterEach(() => {
    useAuth.setState({ usuario: null, token: null });
    useFalaAtiva.setState({ ativa: null });
    useOnboarding.setState({ ativo: null, conviteAdiado: false, conviteRecolhido: false });
  });

  it('o número continua sendo o de pendências; os avisos viram um pontinho e entram no nome do botão', async () => {
    apiFalsa({
      '/api/pendencias': { corpo: [pendencia({})] },
      '/api/notificacoes/pendentes': { corpo: { total: 2 } },
      '/api/notificacoes': { corpo: [nota(2, 'Ficha 2 registrada'), nota(1, 'Ficha 1 registrada')] },
    });
    const { container } = await montar();
    expect(await screen.findByRole('button', { name: 'Pendências: 1, 2 avisos novos' })).toBeTruthy();
    expect(container.querySelector('.ajud__selo')?.textContent).toBe('1');
    expect(container.querySelector('.ajud__aviso')?.getAttribute('data-canto')).toBe('oposto');
    fireEvent.click(screen.getByRole('button', { name: /Pendências: 1/ }));
    const secao = await screen.findByRole('region', { name: 'Avisos' });
    await waitFor(() => expect(secao.textContent).toContain('Ficha 2 registrada'));
  });

  it('sem pendências o pontinho ocupa o lugar do selo; sem avisos não há ponto; sem permissão nem seção', async () => {
    apiFalsa({ '/api/pendencias': { corpo: [] }, '/api/notificacoes/pendentes': { corpo: { total: 1 } }, '/api/notificacoes': { corpo: [nota(1, 'Ficha 1 registrada')] } });
    const a = await montar();
    await waitFor(() => expect(a.container.querySelector('.ajud__aviso')?.getAttribute('data-canto')).toBe('selo'));
    expect(screen.getByRole('button', { name: 'Pendências: nenhuma, 1 aviso novo' })).toBeTruthy();
    a.unmount();
    pendenciasServico.reiniciar();
    apiFalsa({ '/api/pendencias': { corpo: [] }, '/api/notificacoes/pendentes': { corpo: { total: 0 } }, '/api/notificacoes': { corpo: [] } });
    const b = await montar();
    await screen.findByRole('button', { name: /Pendências: nenhuma$/ });
    expect(b.container.querySelector('.ajud__aviso')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Pendências: nenhuma$/ }));
    expect(await screen.findByText('Nenhum aviso novo.')).toBeTruthy();
  });

  it('notificação nova: anuncia "Novo aviso: ..." uma vez, sem anunciar o que já existia; silenciar corta o anúncio mas não o ponto', async () => {
    let total = 1; let lista = [nota(1, 'Ficha 1 registrada')];
    apiFalsa({ '/api/pendencias': { corpo: [] }, '/api/notificacoes/pendentes': () => ({ corpo: { total } }), '/api/notificacoes': () => ({ corpo: lista }) });
    const { container } = await montar();
    const regiao = container.querySelector('.ajud__anuncio')!;
    await waitFor(() => expect(container.querySelector('.ajud__aviso')).not.toBeNull());
    expect(regiao.textContent).toBe('');
    total = 2; lista = [nota(2, 'Pagamento pendente de Ana'), nota(1, 'Ficha 1 registrada')];
    await act(async () => { notificacoesServico.atualizarContador(); });
    await waitFor(() => expect(regiao.textContent).toBe('Novo aviso: Pagamento pendente de Ana'));
    act(() => silencioServico.silenciar(GERENTE.id));
    total = 3; lista = [nota(3, 'Escala alterada'), ...lista];
    await act(async () => { notificacoesServico.atualizarContador(); });
    await waitFor(() => expect(screen.getByRole('button', { name: /3 avisos novos$/ })).toBeTruthy());
    expect(regiao.textContent).toBe('Novo aviso: Pagamento pendente de Ana');
    expect(container.querySelector('.ajud__aviso')).not.toBeNull();
  });
});

describe('AjudantePerdidinho: momentos, ócio e madrugada (catálogo de emoções)', () => {
  const humorDe = (c: HTMLElement) => c.querySelector('pf-perdidinho[data-humor]')?.getAttribute('data-humor');
  const gestoDe = (c: HTMLElement) => c.querySelector('.ajud__mascote')?.getAttribute('data-gesto');
  beforeEach(() => {
    localStorage.clear();
    pendenciasServico.reiniciar();
    reiniciarChamadasParaTeste();
    encerrarReacao();
    useOnboarding.setState({ conviteAdiado: true });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-11-28T15:00:00Z')); // 12h em São Paulo
  });
  afterEach(() => {
    encerrarReacao();
    vi.useRealTimers();
    useAuth.setState({ usuario: null, token: null, semConexao: false });
    useFalaAtiva.setState({ ativa: null });
    useOnboarding.setState({ ativo: null, conviteAdiado: false, conviteRecolhido: false });
  });

  it('ócio (nada pendente): sonolento aos 90 s, dormindo aos 2 min; um toque acorda', async () => {
    apiFalsa({ '/api/pendencias': { corpo: [] } });
    const { container } = await montar(OPERADOR);
    await waitFor(() => expect(humorDe(container)).toBe('feliz'));
    act(() => { vi.advanceTimersByTime(SONOLENTO_MS - 1000); });
    expect(humorDe(container)).toBe('feliz');
    act(() => { vi.advanceTimersByTime(1000); });
    expect(humorDe(container)).toBe('sonolento');
    act(() => { vi.advanceTimersByTime(SONO_MS - SONOLENTO_MS); });
    expect(humorDe(container)).toBe('dormindo');
    fireEvent.pointerDown(document);
    expect(humorDe(container)).toBe('feliz');
  });

  it('ócio nunca esconde pendência', async () => {
    apiFalsa({ '/api/pendencias': { corpo: [pendencia({})] } });
    const { container } = await montar(OPERADOR);
    await waitFor(() => expect(humorDe(container)).toBe('apontando'));
    act(() => { vi.advanceTimersByTime(SONO_MS + 1000); });
    expect(humorDe(container)).toBe('apontando');
  });

  it('reação de momento: humor e gesto da situação, sem anúncio próprio, e volta ao humor de base em até 1,5 s', async () => {
    apiFalsa({ '/api/pendencias': { corpo: [pendencia({})] } });
    const { container } = await montar(OPERADOR);
    await waitFor(() => expect(humorDe(container)).toBe('apontando'));
    act(() => reagir('pagamentoConfirmado'));
    expect(humorDe(container)).toBe('aliviado');
    expect(gestoDe(container)).toBe('suspiro');
    expect(container.querySelector('.ajud__anuncio')?.textContent).toBe('');
    act(() => reagir('erroAoSalvar')); // uma emoção por vez: a nova substitui
    expect(humorDe(container)).toBe('envergonhado');
    expect(gestoDe(container)).toBe('encolher');
    act(() => { vi.advanceTimersByTime(DURACAO_REACAO_MS); });
    expect(humorDe(container)).toBe('apontando');
  });

  it('urgência nova: surpreso, depois acena, depois aponta (tudo em menos de 1,5 s)', async () => {
    expect(SURPRESA_MS + ACENO_MS).toBeLessThanOrEqual(1500);
    apiFalsa({ '/api/pendencias': { corpo: [pendencia({ nivel: 'URGENTE' })] } });
    const { container } = await montar(OPERADOR);
    await waitFor(() => expect(humorDe(container)).toBe('surpreso'));
    act(() => { vi.advanceTimersByTime(SURPRESA_MS); });
    expect(humorDe(container)).toBe('acenando');
    act(() => { vi.advanceTimersByTime(ACENO_MS); });
    expect(humorDe(container)).toBe('apontando');
  });

  it('sem conexão fica triste; ao reconectar, aliviado com suspiro e volta', async () => {
    apiFalsa({ '/api/pendencias': { corpo: [] } });
    const { container } = await montar(OPERADOR);
    await waitFor(() => expect(humorDe(container)).toBe('feliz'));
    act(() => useAuth.setState({ semConexao: true }));
    expect(humorDe(container)).toBe('triste');
    act(() => useAuth.setState({ semConexao: false }));
    expect(humorDe(container)).toBe('aliviado');
    expect(gestoDe(container)).toBe('suspiro');
    act(() => { vi.advanceTimersByTime(DURACAO_REACAO_MS); });
    expect(humorDe(container)).toBe('feliz');
  });

  it('fala na barra com gesto: o humor da fala e o gesto dela (no lugar do pulinho do botão)', async () => {
    apiFalsa({ '/api/pendencias': { corpo: [] } });
    const { container } = await montar(OPERADOR);
    await waitFor(() => expect(humorDe(container)).toBe('feliz'));
    act(() => useFalaAtiva.setState({ ativa: {
      id: 'fechamentoMes', numero: 4, canais: ['balao', 'painel'], prioridade: 2, noPainel: true, humor: 'orgulhoso', gesto: 'espichar',
      texto: 'Outubro fechou com R$ 100,00 de lucro.', chave: 'fechamentoMes:2026-10', validaAte: Date.now() + 60_000,
    } }));
    expect(humorDe(container)).toBe('orgulhoso');
    await waitFor(() => expect(gestoDe(container)).toBe('espichar'));
  });

  it('madrugada (São Paulo): sonolento só com nada pendente; urgente continua à vista', async () => {
    vi.setSystemTime(new Date('2026-11-28T05:30:00Z')); // 02h30 em São Paulo
    apiFalsa({ '/api/pendencias': { corpo: [] } });
    const a = await montar(OPERADOR);
    await waitFor(() => expect(humorDe(a.container)).toBe('sonolento'));
    a.unmount();
    pendenciasServico.reiniciar();
    apiFalsa({ '/api/pendencias': { corpo: [pendencia({ nivel: 'URGENTE' })] } });
    const b = await montar(OPERADOR);
    act(() => { vi.advanceTimersByTime(SURPRESA_MS + ACENO_MS); });
    await waitFor(() => expect(humorDe(b.container)).toBe('apontando'));
  });
});
