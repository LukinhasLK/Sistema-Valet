import { fireEvent, render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, vi } from 'vitest';
import DemoGoogleCalendar from './DemoGoogleCalendar';

const montar = () => render(<StrictMode><MemoryRouter><DemoGoogleCalendar destino="/app/perfil" rotuloAcao="Gerar meu link agora" /></MemoryRouter></StrictMode>);
const clicar = (nome: string | RegExp) => fireEvent.click(screen.getByRole('button', { name: nome }));
const titulo = (n: number, texto: string) => screen.getByRole('heading', { name: `Etapa ${n} de 4 · ${texto}` });

afterEach(() => vi.restoreAllMocks());

describe('DemoGoogleCalendar', () => {
  it('começa no passo 1 sem roubar o foco, com selo e sem botão de avanço', () => {
    const { container } = montar();
    expect(document.activeElement).toBe(document.body);
    expect(titulo(1, 'Escolha um evento')).toBeTruthy();
    expect(container.querySelector('.palco__selo')?.textContent).toBe('Demonstração · dados fictícios');
    expect(screen.queryByRole('button', { name: /Próximo/ })).toBeNull();
    expect(screen.getAllByRole('button', { pressed: false }).length).toBe(3);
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
    fireEvent.click(item);
    expect(item.getAttribute('aria-expanded')).toBe('true');
    expect(container.querySelector('#dgc-detalhe-evento')?.textContent).toContain('Veículos previstos120');
    expect(screen.getByRole('link', { name: /Gerar meu link agora/ }).getAttribute('href')).toBe('/app/perfil');

    clicar('Recomeçar');
    expect(titulo(1, 'Escolha um evento')).toBeTruthy();
    expect(document.activeElement).toBe(titulo(1, 'Escolha um evento'));
    expect(screen.getAllByRole('button', { pressed: false }).length).toBe(3);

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
    fireEvent.click(screen.getByRole('button', { name: /Evento: Festa Lima/ }));
    expect(screen.getByText('Planejado')).toBeTruthy();
  });
});
