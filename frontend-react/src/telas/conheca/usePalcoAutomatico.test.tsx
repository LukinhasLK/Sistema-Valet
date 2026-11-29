import { act, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode, useRef, useState } from 'react';
import { afterEach, vi } from 'vitest';
import { usePalcoAutomatico } from './usePalcoAutomatico';

function Peca({ reduzir = false }: { reduzir?: boolean }) {
  const raiz = useRef<HTMLDivElement>(null);
  const [n, setN] = useState(0);
  const { tocando, correndo, iniciar, parar } = usePalcoAutomatico({
    raiz, reduzirMovimento: reduzir, atraso: 1000, chave: n, aoPassar: () => setN((x) => (x >= 2 ? 0 : x + 1)),
  });
  return (
    <div ref={raiz} data-testid="palco" data-n={n} data-correndo={correndo} data-tocando={tocando}>
      <button type="button">Controle</button>
      <button type="button" className="palco__assistir" onClick={() => (tocando ? parar() : iniciar())}>Alternar</button>
      <p>texto</p>
    </div>
  );
}

const montar = (reduzir = false) => render(<StrictMode><Peca reduzir={reduzir} /></StrictMode>);
const n = () => screen.getByTestId('palco').getAttribute('data-n');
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

  it('pausa com o mouse em cima e retoma de onde parou', () => {
    montar();
    andar(600);
    fireEvent.pointerEnter(screen.getByTestId('palco'));
    andar(5000); expect(n()).toBe('0');
    expect(screen.getByTestId('palco').getAttribute('data-correndo')).toBe('false');
    fireEvent.pointerLeave(screen.getByTestId('palco'));
    andar(300); expect(n()).toBe('0');
    andar(200); expect(n()).toBe('1');
  });

  it('pausa com foco de teclado em um controle, mas não no botão Pausar/Assistir', () => {
    montar();
    fireEvent.focusIn(screen.getByRole('button', { name: 'Controle' }));
    andar(3000); expect(n()).toBe('0');
    fireEvent.focusIn(screen.getByRole('button', { name: 'Alternar' }));
    andar(1100); expect(n()).toBe('1');
    fireEvent.focusIn(screen.getByRole('button', { name: 'Controle' }));
    fireEvent.focusOut(screen.getByRole('button', { name: 'Controle' }), { relatedTarget: document.body });
    andar(1100); expect(n()).toBe('2');
  });

  it('foco que vem de clique não pausa (só o de teclado)', () => {
    montar();
    const texto = screen.getByText('texto');
    fireEvent.pointerDown(texto);
    fireEvent.focusIn(screen.getByTestId('palco'));
    andar(1100); expect(n()).toBe('1');
    fireEvent.keyDown(document.body, { key: 'Tab' });
    fireEvent.focusIn(screen.getByTestId('palco'));
    andar(3000); expect(n()).toBe('1');
  });

  it('pausa com a aba oculta e retoma ao voltar', () => {
    montar();
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    andar(5000); expect(n()).toBe('0');
    Object.defineProperty(document, 'hidden', { value: false, configurable: true });
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    andar(1100); expect(n()).toBe('1');
  });

  it('só corre com a peça visível (IntersectionObserver)', () => {
    let aviso: (e: unknown[]) => void = () => undefined;
    vi.stubGlobal('IntersectionObserver', class { constructor(f: (e: unknown[]) => void) { aviso = f; } observe() {} disconnect() {} });
    montar();
    andar(5000); expect(n()).toBe('0');
    act(() => aviso([{ isIntersecting: true, intersectionRatio: 0.6, intersectionRect: { height: 300 }, rootBounds: { height: 800 } }]));
    andar(1100); expect(n()).toBe('1');
    act(() => aviso([{ isIntersecting: false, intersectionRatio: 0, intersectionRect: { height: 0 }, rootBounds: { height: 800 } }]));
    andar(5000); expect(n()).toBe('1');
  });

  it('para ao interagir com um controle e só volta com Assistir', () => {
    montar();
    fireEvent.pointerDown(screen.getByRole('button', { name: 'Controle' }));
    expect(screen.getByTestId('palco').getAttribute('data-tocando')).toBe('false');
    andar(5000); expect(n()).toBe('0');
    fireEvent.click(screen.getByRole('button', { name: 'Alternar' }));
    andar(1100); expect(n()).toBe('1');
    fireEvent.keyDown(screen.getByRole('button', { name: 'Controle' }), { key: 'Tab' });
    andar(1000); expect(n()).toBe('2');
    fireEvent.keyDown(screen.getByRole('button', { name: 'Controle' }), { key: 'Enter' });
    andar(5000); expect(n()).toBe('2');
  });

  it('ligar "reduzir movimento" em tempo real para a reprodução', () => {
    const { rerender } = montar();
    andar(1100); expect(n()).toBe('1');
    rerender(<StrictMode><Peca reduzir /></StrictMode>);
    expect(screen.getByTestId('palco').getAttribute('data-tocando')).toBe('false');
    andar(5000); expect(n()).toBe('1');
  });

  it('desmontar limpa o temporizador e os ouvintes', () => {
    const tirar = vi.spyOn(document, 'removeEventListener');
    const { unmount } = montar();
    unmount();
    expect(tirar).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
    expect(vi.getTimerCount()).toBe(0);
  });

  it('não toca sozinho com movimento reduzido, mas "Assistir" liga', () => {
    montar(true);
    andar(5000); expect(n()).toBe('0');
    expect(screen.getByTestId('palco').getAttribute('data-tocando')).toBe('false');
    fireEvent.click(screen.getByRole('button', { name: 'Alternar' }));
    andar(1100); expect(n()).toBe('1');
  });
});
