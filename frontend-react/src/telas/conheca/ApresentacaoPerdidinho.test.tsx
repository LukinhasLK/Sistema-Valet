import { act, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, vi } from 'vitest';
import ApresentacaoPerdidinho from './ApresentacaoPerdidinho';
import { LEITURA_MINIMA_MS } from './usePalcoAutomatico';

const montar = () => render(<StrictMode><MemoryRouter><ApresentacaoPerdidinho /></MemoryRouter></StrictMode>);
const raiz = (c: HTMLElement) => c.querySelector('[data-apresentacao]') as HTMLElement;
const cenaDe = (c: HTMLElement) => raiz(c).getAttribute('data-cena');
const andar = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
/** Avança o relógio até a cena mudar e devolve quanto tempo ela durou (ms). */
const duracaoDaCena = (c: HTMLElement) => {
  const antes = cenaDe(c);
  let ms = 0;
  while (cenaDe(c) === antes && ms < 30000) { andar(100); ms += 100; }
  return ms;
};

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('ApresentacaoPerdidinho', () => {
  it('é só para assistir: palco animado oculto do leitor de tela, roteiro completo e um único botão', () => {
    const { container } = montar();
    expect(cenaDe(container)).toBe('1');
    expect(container.querySelector('.palco__selo')?.textContent).toBe('Demonstração · dados fictícios');
    expect(container.querySelectorAll('input, textarea, select, [tabindex]').length).toBe(0);
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Pausar']);
    expect(raiz(container).hasAttribute('tabindex')).toBe(false);
    // O que se move não é lido nem anunciado.
    expect(container.querySelector('.palco__guia')?.getAttribute('aria-hidden')).toBe('true');
    expect(container.querySelector('.palco__quadro')?.getAttribute('aria-hidden')).toBe('true');
    expect(container.querySelector('.palco__pontos')?.getAttribute('aria-hidden')).toBe('true');
    expect(container.querySelectorAll('[aria-live], [role="status"]').length).toBe(0);
    // Roteiro textual com as 7 cenas.
    const roteiro = screen.getByRole('list', { name: /Roteiro da apresentação/ });
    const itens = roteiro.querySelectorAll('li');
    expect(itens.length).toBe(7);
    expect(itens[0].textContent).toMatch(/^Cena 1 de 7: Lance o turno\. O Perdidinho diz: Oi, eu sou o Perdidinho/);
    expect(itens[6].textContent).toContain('Bora ver no seu estacionamento?');
    // A chamada fica fixa no rodapé.
    expect(screen.getByRole('link', { name: /Ver os planos/ }).getAttribute('href')).toBe('/planos');
  });

  it('rola sozinha: cada cena dura o tempo de ler (mínimo 4 s), sem anunciar, e volta ao início', () => {
    vi.useFakeTimers();
    const { container } = montar();
    expect(raiz(container).hasAttribute('data-tocando')).toBe(true);
    const duracoes: number[] = [];
    for (let i = 0; i < 7; i++) duracoes.push(duracaoDaCena(container));
    expect(cenaDe(container)).toBe('1');
    expect(duracoes.every((d) => d >= LEITURA_MINIMA_MS)).toBe(true);
    // A cena 6 (título e fala com 25 palavras) dura mais que a 3 (18); a última tem tempo extra para o resumo.
    expect(duracoes[5]).toBeGreaterThan(duracoes[2]);
    expect(duracoes[6]).toBeGreaterThan(duracoes[2]);
    expect(container.querySelectorAll('[aria-live]').length).toBe(0);
  });

  it('clicar ou passar o mouse no palco não para nada; só Pausar para e Assistir retoma', () => {
    vi.useFakeTimers();
    const { container } = montar();
    fireEvent.pointerEnter(raiz(container));
    fireEvent.pointerDown(container.querySelector('.palco__quadro') as HTMLElement);
    fireEvent.click(container.querySelector('.palco__quadro') as HTMLElement);
    fireEvent.keyDown(raiz(container), { key: 'ArrowRight' });
    expect(cenaDe(container)).toBe('1');
    duracaoDaCena(container);
    expect(cenaDe(container)).toBe('2');

    fireEvent.click(screen.getByRole('button', { name: 'Pausar' }));
    expect(raiz(container).hasAttribute('data-tocando')).toBe(false);
    andar(60000);
    expect(cenaDe(container)).toBe('2');
    fireEvent.click(screen.getByRole('button', { name: 'Assistir' }));
    expect(raiz(container).hasAttribute('data-tocando')).toBe(true);
    duracaoDaCena(container);
    expect(cenaDe(container)).toBe('3');
  });

  it('congela com a aba oculta e retoma ao voltar', () => {
    vi.useFakeTimers();
    const { container } = montar();
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(raiz(container).hasAttribute('data-pausado')).toBe(true);
    andar(60000);
    expect(cenaDe(container)).toBe('1');
    Object.defineProperty(document, 'hidden', { value: false, configurable: true });
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    duracaoDaCena(container);
    expect(cenaDe(container)).toBe('2');
  });

  it('com movimento reduzido também rola sozinha, com a ficha já carimbada', () => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q.includes('prefers-reduced-motion'), media: q, addEventListener: () => undefined, removeEventListener: () => undefined,
    }));
    const { container } = montar();
    expect(screen.getByRole('button', { name: 'Pausar' })).toBeTruthy();
    duracaoDaCena(container);
    duracaoDaCena(container);
    expect(cenaDe(container)).toBe('3');
    andar(0);
    expect(container.querySelector('.papel--fechada')).not.toBeNull();
  });

  it('sem rede nem storage', () => {
    vi.useFakeTimers();
    const rede = vi.fn();
    vi.stubGlobal('fetch', rede);
    const guardar = vi.spyOn(Storage.prototype, 'setItem');
    montar();
    andar(60000);
    expect(rede).not.toHaveBeenCalled();
    expect(guardar).not.toHaveBeenCalled();
  });
});
