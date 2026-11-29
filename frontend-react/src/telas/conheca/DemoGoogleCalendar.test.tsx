import { act, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, vi } from 'vitest';
import DemoGoogleCalendar from './DemoGoogleCalendar';

const montar = () => render(<StrictMode><MemoryRouter><DemoGoogleCalendar destino="/app/perfil" rotuloAcao="Gerar meu link agora" /></MemoryRouter></StrictMode>);
// Como no navegador: o toque (pointerdown) vem antes do clique, e é ele que para a reprodução automática.
const clicar = (nome: string | RegExp) => {
  const botao = screen.getByRole('button', { name: nome });
  fireEvent.pointerDown(botao);
  fireEvent.click(botao);
};
const titulo = (n: number, texto: string) => screen.getByRole('heading', { name: `Etapa ${n} de 4 · ${texto}` });
const andar = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
const semAnuncio = (c: HTMLElement) =>
  !c.querySelector('.pdiz__conteudo[aria-live]') && screen.queryAllByRole('status').every((s) => s.textContent === '');
const raiz = (c: HTMLElement) => c.querySelector('.dgc') as HTMLElement;

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('DemoGoogleCalendar', () => {
  it('começa no passo 1 sem roubar o foco, com selo, sem botão de avanço e tocando sozinha', () => {
    const { container } = montar();
    expect(document.activeElement).toBe(document.body);
    expect(titulo(1, 'Escolha um evento')).toBeTruthy();
    expect(container.querySelector('.palco__selo')?.textContent).toBe('Demonstração · dados fictícios');
    expect(screen.queryByRole('button', { name: /Próximo/ })).toBeNull();
    expect(screen.getAllByRole('button', { pressed: false }).length).toBe(3);
    expect(screen.getByRole('button', { name: 'Pausar' }).getAttribute('aria-pressed')).toBe('true');
    expect(raiz(container).hasAttribute('data-tocando')).toBe(true);
  });

  it('modo automático: simula as ações como um vídeo, sem foco movido nem anúncio, e volta ao início', () => {
    vi.useFakeTimers();
    const { container } = montar();
    const silva = () => screen.getByRole('button', { name: /Casamento Silva/ });
    expect(silva().hasAttribute('data-alvo')).toBe(true);
    andar(2400); expect(silva().getAttribute('aria-pressed')).toBe('false');
    andar(200); expect(silva().getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Próximo: gerar o link' }).hasAttribute('data-alvo')).toBe(true);
    andar(2500); expect(titulo(2, 'Gere o link')).toBeTruthy();
    expect(document.activeElement).toBe(document.body);

    andar(2200); expect((screen.getByLabelText('Link da agenda') as HTMLInputElement).value).toContain('.invalid/');
    expect(document.activeElement).toBe(document.body);
    andar(1800); expect(screen.getByRole('button', { name: 'Copiado' })).toBeTruthy();
    expect(semAnuncio(container)).toBe(true);
    andar(1800); expect(titulo(3, 'Assine no Google Calendar')).toBeTruthy();

    andar(2000); expect((screen.getByLabelText('URL da agenda') as HTMLInputElement).value).toContain('.invalid/');
    andar(1800); expect(screen.getByText('Assinado')).toBeTruthy();
    expect(semAnuncio(container)).toBe(true);
    expect(document.activeElement).toBe(document.body);
    andar(1800); expect(titulo(4, 'Pronto no celular')).toBeTruthy();

    andar(3000); expect(screen.getByRole('button', { name: /Evento: Casamento Silva/ }).getAttribute('aria-expanded')).toBe('true');
    andar(3000); expect(titulo(1, 'Escolha um evento')).toBeTruthy();
    expect(screen.getAllByRole('button', { pressed: false }).length).toBe(3);
    expect(screen.queryByRole('button', { name: 'Recomeçar' })).toBeNull();
    expect(document.activeElement).toBe(document.body);
    expect(semAnuncio(container)).toBe(true);
  });

  it('o visitante assume: o clique para o automático e a demo segue interativa de onde está', () => {
    vi.useFakeTimers();
    const { container } = montar();
    andar(2600);
    expect(screen.getByRole('button', { name: /Casamento Silva/ }).getAttribute('aria-pressed')).toBe('true');
    clicar(/Festa Lima/);
    expect(screen.getByRole('button', { name: 'Assistir' }).getAttribute('aria-pressed')).toBe('false');
    expect(raiz(container).hasAttribute('data-tocando')).toBe(false);
    expect(container.querySelector('[data-alvo]')).toBeNull();
    andar(20000);
    expect(titulo(1, 'Escolha um evento')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Festa Lima/ }).getAttribute('aria-pressed')).toBe('true');

    clicar('Assistir');
    andar(2600); expect(titulo(2, 'Gere o link')).toBeTruthy();
    expect(screen.getByText('Festa Lima')).toBeTruthy();
    clicar('Pausar');
    andar(20000);
    expect(screen.getByRole('button', { name: 'Gerar link da agenda' })).toBeTruthy();
  });

  it('pausa com o mouse em cima e retoma de onde parou', () => {
    vi.useFakeTimers();
    const { container } = montar();
    andar(1500);
    fireEvent.pointerEnter(raiz(container));
    expect(raiz(container).hasAttribute('data-pausado')).toBe(true);
    andar(10000);
    expect(screen.getByRole('button', { name: /Casamento Silva/ }).getAttribute('aria-pressed')).toBe('false');
    fireEvent.pointerLeave(raiz(container));
    andar(1100);
    expect(screen.getByRole('button', { name: /Casamento Silva/ }).getAttribute('aria-pressed')).toBe('true');
  });

  it('com movimento reduzido não toca sozinha', () => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q.includes('prefers-reduced-motion'), media: q, addEventListener: () => undefined, removeEventListener: () => undefined,
    }));
    const { container } = montar();
    expect(screen.getByRole('button', { name: 'Assistir' }).getAttribute('aria-pressed')).toBe('false');
    andar(20000);
    expect(container.querySelectorAll('.dgc__evento[aria-pressed="false"]').length).toBe(3);
    expect(raiz(container).hasAttribute('data-tocando')).toBe(false);
    vi.unstubAllGlobals();
  });

  it('fluxo completo e recomeço com foco no título, sem rede, clipboard nem storage', () => {
    const rede = vi.fn();
    vi.stubGlobal('fetch', rede);
    const escrever = vi.fn();
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: escrever }, configurable: true });
    const guardar = vi.spyOn(Storage.prototype, 'setItem');

    const { container } = montar();
    clicar(/Casamento Silva/);
    expect(screen.getByRole('button', { name: /Casamento Silva/ }).getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('.dgc__evento-salvo')?.textContent).toBe('Salvo');
    clicar('Próximo: gerar o link');
    expect(document.activeElement).toBe(titulo(2, 'Gere o link'));

    clicar('Gerar link da agenda');
    expect((screen.getByLabelText('Link da agenda') as HTMLInputElement).value).toBe('https://agenda.exemplo.invalid/demo/7KQ2…F9.ics');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Copiar' }));
    clicar('Copiar');
    expect(screen.getByRole('button', { name: 'Copiado' })).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe('Copiado');
    clicar('Próximo: assinar no Google Calendar');

    expect(document.activeElement).toBe(titulo(3, 'Assine no Google Calendar'));
    expect(screen.getByText('No Google Calendar')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Adicionar agenda' }) as HTMLButtonElement).disabled).toBe(true);
    clicar('Colar link');
    expect((screen.getByLabelText('URL da agenda') as HTMLInputElement).value).toContain('.invalid/');
    clicar('Adicionar agenda');
    expect(screen.getByRole('status').textContent).toBe('Assinado');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Ver no celular' }));
    clicar('Ver no celular');

    expect(document.activeElement).toBe(titulo(4, 'Pronto no celular'));
    expect(screen.getByText('Evento: Casamento Silva')).toBeTruthy();
    expect(screen.getByText('Escala: Casamento Silva')).toBeTruthy();
    expect(container.textContent).not.toMatch(/R\$/);
    const item = screen.getByRole('button', { name: /Evento: Casamento Silva/ });
    expect(item.getAttribute('aria-expanded')).toBe('false');
    fireEvent.pointerDown(item);
    fireEvent.click(item);
    expect(item.getAttribute('aria-expanded')).toBe('true');
    expect(container.querySelector('#dgc-detalhe-evento')?.textContent).toContain('Veículos previstos120');
    expect(screen.getByRole('link', { name: /Gerar meu link agora/ }).getAttribute('href')).toBe('/app/perfil');

    clicar('Recomeçar');
    expect(titulo(1, 'Escolha um evento')).toBeTruthy();
    expect(document.activeElement).toBe(titulo(1, 'Escolha um evento'));
    expect(container.querySelectorAll('.dgc__evento[aria-pressed="false"]').length).toBe(3);
    expect(screen.getByRole('button', { name: 'Assistir' }).getAttribute('aria-pressed')).toBe('false');

    expect(rede).not.toHaveBeenCalled();
    expect(escrever).not.toHaveBeenCalled();
    expect(guardar).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('evento planejado aparece como provisório "a confirmar" no celular', () => {
    montar();
    clicar(/Festa Lima/); clicar('Próximo: gerar o link');
    clicar('Gerar link da agenda'); clicar('Próximo: assinar no Google Calendar');
    clicar('Colar link'); clicar('Adicionar agenda'); clicar('Ver no celular');
    expect(screen.getByText('19:00–23:00 · a confirmar')).toBeTruthy();
    clicar(/Evento: Festa Lima/);
    expect(screen.getByText('Planejado')).toBeTruthy();
  });
});
