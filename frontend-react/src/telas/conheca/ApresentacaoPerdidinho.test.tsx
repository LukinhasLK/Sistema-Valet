import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, vi } from 'vitest';
import ApresentacaoPerdidinho from './ApresentacaoPerdidinho';

const montar = () => render(<StrictMode><MemoryRouter><ApresentacaoPerdidinho /></MemoryRouter></StrictMode>);
const raiz = (c: HTMLElement) => c.querySelector('[data-apresentacao]') as HTMLElement;
const cenaDe = (c: HTMLElement) => raiz(c).getAttribute('data-cena');
const clicar = (nome: string | RegExp) => fireEvent.click(screen.getByRole('button', { name: nome }));

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe('ApresentacaoPerdidinho', () => {
  it('começa na cena 1, sem campos, tocando sozinha e sem anunciar nada', () => {
    const { container } = montar();
    expect(cenaDe(container)).toBe('1');
    expect(container.querySelectorAll('input, textarea, select').length).toBe(0);
    expect(container.querySelector('.palco__selo')?.textContent).toBe('Demonstração · dados fictícios');
    expect(raiz(container).hasAttribute('data-tocando')).toBe(true);
    expect(screen.getByRole('status').textContent).toBe('');
    expect(screen.getByRole('button', { name: 'Pausar' }).getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('[aria-current="step"]')?.getAttribute('aria-label')).toBe('Cena 1 de 7: Lance o turno');
  });

  it('Próximo, setas, Home/End e Anterior navegam e anunciam a cena uma vez', async () => {
    const { container } = montar();
    clicar('Próximo');
    expect(cenaDe(container)).toBe('2');
    expect(screen.getByRole('status').textContent).toContain('Cena 2 de 7: Confira.');
    fireEvent.keyDown(raiz(container), { key: 'ArrowRight' });
    expect(cenaDe(container)).toBe('3');
    await waitFor(() => expect(container.querySelector('.papel')).not.toBeNull());
    clicar('Anterior');
    expect(cenaDe(container)).toBe('2');
    fireEvent.keyDown(raiz(container), { key: 'End' });
    expect(cenaDe(container)).toBe('7');
    fireEvent.keyDown(raiz(container), { key: 'Home' });
    expect(cenaDe(container)).toBe('1');
    expect(screen.getAllByRole('status').length).toBe(1);
  });

  it('toca sozinha, avança a cada 6,5 s sem anunciar, faz loop e o visitante a para', () => {
    vi.useFakeTimers();
    const { container } = montar();
    expect(raiz(container).hasAttribute('data-tocando')).toBe(true);
    expect(screen.getByRole('button', { name: 'Pausar' }).getAttribute('aria-pressed')).toBe('true');
    act(() => { vi.advanceTimersByTime(6400); });
    expect(cenaDe(container)).toBe('1');
    act(() => { vi.advanceTimersByTime(200); });
    expect(cenaDe(container)).toBe('2');
    expect(screen.getByRole('status').textContent).toBe('');
    for (let i = 0; i < 5; i++) act(() => { vi.advanceTimersByTime(6600); });
    expect(cenaDe(container)).toBe('7');
    act(() => { vi.advanceTimersByTime(6600); });
    expect(cenaDe(container)).toBe('1');

    act(() => { vi.advanceTimersByTime(6600); });
    expect(cenaDe(container)).toBe('2');
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Próximo' }));
    clicar('Próximo');
    expect(cenaDe(container)).toBe('3');
    expect(screen.getByRole('status').textContent).toContain('Cena 3 de 7');
    expect(raiz(container).hasAttribute('data-tocando')).toBe(false);
    expect(screen.getByRole('button', { name: 'Assistir' }).getAttribute('aria-pressed')).toBe('false');
    act(() => { vi.advanceTimersByTime(20000); });
    expect(cenaDe(container)).toBe('3');

    clicar('Assistir');
    act(() => { vi.advanceTimersByTime(6600); });
    expect(cenaDe(container)).toBe('4');
    clicar('Pausar');
    act(() => { vi.advanceTimersByTime(20000); });
    expect(cenaDe(container)).toBe('4');
  });

  it('pausa com o mouse em cima e quando a aba fica oculta', () => {
    vi.useFakeTimers();
    const { container } = montar();
    fireEvent.pointerEnter(raiz(container));
    act(() => { vi.advanceTimersByTime(10000); });
    expect(cenaDe(container)).toBe('1');
    fireEvent.pointerLeave(raiz(container));
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    act(() => { vi.advanceTimersByTime(10000); });
    expect(cenaDe(container)).toBe('1');
    Object.defineProperty(document, 'hidden', { value: false, configurable: true });
  });

  it('com movimento reduzido não toca sozinha: mostra "Assistir"', () => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q.includes('prefers-reduced-motion'), media: q, addEventListener: () => undefined, removeEventListener: () => undefined,
    }));
    const { container } = montar();
    expect(screen.getByRole('button', { name: 'Assistir' }).getAttribute('aria-pressed')).toBe('false');
    act(() => { vi.advanceTimersByTime(20000); });
    expect(cenaDe(container)).toBe('1');
    clicar('Assistir');
    act(() => { vi.advanceTimersByTime(6600); });
    expect(cenaDe(container)).toBe('2');
    expect(screen.getByRole('status').textContent).toBe('');
    vi.unstubAllGlobals();
  });

  it('cena 7 tem a chamada para /planos e "Assistir de novo" leva o foco ao título da cena 1', async () => {
    const { container } = montar();
    fireEvent.keyDown(raiz(container), { key: 'End' });
    const chamada = await screen.findByRole('link', { name: /Quero usar no meu estacionamento/ });
    expect(chamada.getAttribute('href')).toBe('/planos');
    clicar('Assistir de novo');
    await waitFor(() => expect(document.activeElement?.textContent).toMatch(/^Cena 1 de 7/));
    expect(cenaDe(container)).toBe('1');
  });

  it('sem rede nem storage', () => {
    const rede = vi.fn();
    vi.stubGlobal('fetch', rede);
    const guardar = vi.spyOn(Storage.prototype, 'setItem');
    montar();
    clicar('Próximo'); clicar('Próximo'); clicar('Próximo');
    expect(rede).not.toHaveBeenCalled();
    expect(guardar).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
