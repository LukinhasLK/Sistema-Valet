import { act, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, vi } from 'vitest';
import DemoGoogleCalendar from './DemoGoogleCalendar';
import { LEITURA_MINIMA_MS } from './usePalcoAutomatico';

const montar = () => render(<StrictMode><MemoryRouter><DemoGoogleCalendar destino="/app/perfil" rotuloAcao="Gerar meu link agora" /></MemoryRouter></StrictMode>);
const raiz = (c: HTMLElement) => c.querySelector('.dgc') as HTMLElement;
const passoDe = (c: HTMLElement) => raiz(c).getAttribute('data-passo');
const titulo = (c: HTMLElement) => c.querySelector('.dgc__titulo')?.textContent;
const andar = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });
/** Avança até a condição valer e devolve o tempo gasto (ms). */
const ate = (cond: () => boolean) => {
  let ms = 0;
  while (!cond() && ms < 60000) { andar(100); ms += 100; }
  return ms;
};

afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('DemoGoogleCalendar', () => {
  it('é só para assistir: nenhum botão nem campo, e o roteiro completo fica para o leitor de tela', () => {
    const { container } = montar();
    expect(document.activeElement).toBe(document.body);
    expect(titulo(container)).toBe('Escolha um evento');
    expect(container.querySelector('.palco__selo')?.textContent).toBe('Demonstração · dados fictícios');
    expect(screen.queryAllByRole('button')).toEqual([]);
    expect(container.querySelectorAll('input, textarea, select, [tabindex], [aria-pressed], [aria-expanded]').length).toBe(0);
    expect(container.querySelector('.palco__quadro')?.getAttribute('aria-hidden')).toBe('true');
    expect(container.querySelector('.palco__guia')?.getAttribute('aria-hidden')).toBe('true');
    expect(container.querySelectorAll('[aria-live], [role="status"]').length).toBe(0);
    const itens = screen.getByRole('list', { name: /Roteiro da demonstração/ }).querySelectorAll('li');
    expect(itens.length).toBe(4);
    expect(itens[0].textContent).toMatch(/^Etapa 1 de 4: Escolha um evento\. Na semana do Park Flash há 3 eventos: Casamento Silva/);
    expect(itens[3].textContent).toContain('Veículos previstos: 120');
    expect(container.textContent).not.toMatch(/R\$/);
    expect(screen.getByRole('link', { name: /Gerar meu link agora/ }).getAttribute('href')).toBe('/app/perfil');
  });

  it('rola sozinha do passo 1 ao 4, cada passo com pelo menos 4 s, e volta ao início', () => {
    vi.useFakeTimers();
    const { container } = montar();
    const silva = () => [...container.querySelectorAll('.dgc__evento')].find((e) => e.textContent?.includes('Casamento Silva'));
    expect(silva()?.hasAttribute('data-alvo')).toBe(true);
    expect(ate(() => silva()?.hasAttribute('data-marcado') ?? false)).toBeGreaterThanOrEqual(LEITURA_MINIMA_MS);

    const duracoes: number[] = [];
    for (const proximo of ['2', '3', '4', '1']) {
      duracoes.push(ate(() => passoDe(container) === proximo));
      expect(passoDe(container)).toBe(proximo);
    }
    // Passo 2 ao 4 inteiros (o 1 já tinha andado).
    expect(duracoes.slice(1, 3).every((d) => d >= LEITURA_MINIMA_MS)).toBe(true);
    expect(titulo(container)).toBe('Escolha um evento');
    expect(container.querySelector('[data-marcado]')).toBeNull();
    expect(document.activeElement).toBe(document.body);
  });

  it('mostra as ações acontecendo: link gerado e copiado, colado, assinado e o detalhe aberto no celular', () => {
    vi.useFakeTimers();
    const { container } = montar();
    ate(() => passoDe(container) === '2');
    ate(() => !!container.querySelector('.dgc__link-campo'));
    expect(container.querySelector('.dgc__link-campo')?.textContent).toContain('.invalid/');
    ate(() => !!container.querySelector('.dgc__copiar[data-copiado]'));
    expect(container.querySelector('.dgc__copiar')?.textContent).toBe('Copiado');
    ate(() => passoDe(container) === '3');
    expect(container.querySelector('.dgc__link-campo')?.textContent).toBe('Cole o link aqui');
    ate(() => container.querySelector('.dgc__link-campo')?.textContent?.includes('.invalid/') ?? false);
    ate(() => !!container.querySelector('.dgc__assinado'));
    ate(() => passoDe(container) === '4');
    expect(container.textContent).toContain('Evento: Casamento Silva');
    expect(container.textContent).toContain('Escala: Casamento Silva');
    ate(() => !!container.querySelector('.dgc__detalhe'));
    expect(container.querySelector('.dgc__detalhe')?.textContent).toContain('Veículos previstos120');
  });

  it('clicar ou passar o mouse no palco não para nada', () => {
    vi.useFakeTimers();
    const { container } = montar();
    fireEvent.pointerEnter(raiz(container));
    fireEvent.pointerDown(container.querySelector('.palco__quadro') as HTMLElement);
    fireEvent.click(container.querySelector('.dgc__evento') as HTMLElement);
    ate(() => passoDe(container) === '2');
    expect(passoDe(container)).toBe('2');
    ate(() => passoDe(container) === '3');
    expect(passoDe(container)).toBe('3');
  });

  it('congela com a aba oculta e retoma ao voltar', () => {
    vi.useFakeTimers();
    const { container } = montar();
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    expect(raiz(container).hasAttribute('data-congelado')).toBe(true);
    andar(60000);
    expect(container.querySelector('[data-marcado]')).toBeNull();
    Object.defineProperty(document, 'hidden', { value: false, configurable: true });
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    ate(() => !!container.querySelector('[data-marcado]'));
    expect(container.querySelector('[data-marcado]')).not.toBeNull();
  });

  it('com movimento reduzido também rola sozinha', () => {
    vi.useFakeTimers();
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q.includes('prefers-reduced-motion'), media: q, addEventListener: () => undefined, removeEventListener: () => undefined,
    }));
    const { container } = montar();
    expect(raiz(container).hasAttribute('data-congelado')).toBe(false);
    ate(() => passoDe(container) === '2');
    expect(passoDe(container)).toBe('2');
  });

  it('sem rede, clipboard nem storage', () => {
    vi.useFakeTimers();
    const rede = vi.fn();
    vi.stubGlobal('fetch', rede);
    const escrever = vi.fn();
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: escrever }, configurable: true });
    const guardar = vi.spyOn(Storage.prototype, 'setItem');
    montar();
    andar(120000);
    expect(rede).not.toHaveBeenCalled();
    expect(escrever).not.toHaveBeenCalled();
    expect(guardar).not.toHaveBeenCalled();
  });
});
