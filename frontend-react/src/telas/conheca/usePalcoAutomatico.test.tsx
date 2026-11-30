import { act, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode, useRef, useState } from 'react';
import { afterEach, vi } from 'vitest';
import { LEITURA_MINIMA_MS, tempoDeLeitura, usePalcoAutomatico } from './usePalcoAutomatico';

function Peca() {
  const raiz = useRef<HTMLDivElement>(null);
  const [n, setN] = useState(0);
  const { tocando, pausado, alternar } = usePalcoAutomatico({
    raiz, atraso: 1000, chave: n, aoPassar: () => setN((x) => (x >= 2 ? 0 : x + 1)),
  });
  return (
    <div ref={raiz} data-testid="palco" data-n={n} data-pausado={pausado} data-tocando={tocando}>
      <p tabIndex={-1}>texto</p>
      <button type="button" onClick={alternar}>Alternar</button>
    </div>
  );
}

const montar = () => render(<StrictMode><Peca /></StrictMode>);
const palco = () => screen.getByTestId('palco');
const n = () => palco().getAttribute('data-n');
const andar = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

beforeEach(() => vi.useFakeTimers());
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); Object.defineProperty(document, 'hidden', { value: false, configurable: true }); });

describe('usePalcoAutomatico', () => {
  it('começa sozinho, avança e faz loop', () => {
    montar();
    expect(n()).toBe('0');
    andar(999); expect(n()).toBe('0');
    andar(2); expect(n()).toBe('1');
    andar(1000); expect(n()).toBe('2');
    andar(1000); expect(n()).toBe('0');
  });

  it('mouse, toque, foco e teclas no palco não pausam nem param', () => {
    montar();
    const texto = screen.getByText('texto');
    fireEvent.pointerEnter(palco());
    fireEvent.pointerDown(texto);
    fireEvent.click(texto);
    fireEvent.focusIn(texto);
    fireEvent.keyDown(texto, { key: 'ArrowRight' });
    fireEvent.keyDown(texto, { key: 'Enter' });
    andar(1001); expect(n()).toBe('1');
    expect(palco().getAttribute('data-tocando')).toBe('true');
    andar(1000); expect(n()).toBe('2');
  });

  it('só o botão pausa; Assistir retoma de onde parou', () => {
    montar();
    andar(600);
    fireEvent.click(screen.getByRole('button', { name: 'Alternar' }));
    expect(palco().getAttribute('data-tocando')).toBe('false');
    andar(5000); expect(n()).toBe('0');
    fireEvent.click(screen.getByRole('button', { name: 'Alternar' }));
    andar(399); expect(n()).toBe('0');
    andar(2); expect(n()).toBe('1');
  });

  it('congela com a aba oculta e retoma ao voltar', () => {
    montar();
    andar(700);
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(palco().getAttribute('data-pausado')).toBe('true');
    andar(5000); expect(n()).toBe('0');
    Object.defineProperty(document, 'hidden', { value: false, configurable: true });
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    andar(301); expect(n()).toBe('1');
  });

  it('só corre com o palco visível (IntersectionObserver)', () => {
    let aviso: (e: unknown[]) => void = () => undefined;
    vi.stubGlobal('IntersectionObserver', class { constructor(f: (e: unknown[]) => void) { aviso = f; } observe() {} disconnect() {} });
    montar();
    andar(5000); expect(n()).toBe('0');
    act(() => aviso([{ isIntersecting: true, intersectionRatio: 0.6, intersectionRect: { height: 300 }, rootBounds: { height: 800 } }]));
    andar(1100); expect(n()).toBe('1');
    act(() => aviso([{ isIntersecting: false, intersectionRatio: 0, intersectionRect: { height: 0 }, rootBounds: { height: 800 } }]));
    andar(5000); expect(n()).toBe('1');
    // Palco mais alto que a tela (celular): ocupar metade da tela basta.
    act(() => aviso([{ isIntersecting: true, intersectionRatio: 0.4, intersectionRect: { height: 420 }, rootBounds: { height: 800 } }]));
    andar(1100); expect(n()).toBe('2');
  });

  it('desmontar limpa o temporizador e os ouvintes', () => {
    const tirar = vi.spyOn(document, 'removeEventListener');
    const { unmount } = montar();
    unmount();
    expect(tirar).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('tempoDeLeitura', () => {
  it('tem piso de 4 s e cresce com o número de palavras', () => {
    expect(tempoDeLeitura('Oi.')).toBe(LEITURA_MINIMA_MS);
    const curto = tempoDeLeitura('uma frase com seis palavras aqui');
    const longo = tempoDeLeitura(Array.from({ length: 30 }, () => 'palavra').join(' '));
    expect(curto).toBe(LEITURA_MINIMA_MS);
    expect(longo).toBe(1200 + 30 * 260);
  });
});
