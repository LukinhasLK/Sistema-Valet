import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { useAuth } from '../../nucleo/estado/auth';
import { useInterface } from '../../nucleo/estado/interface';
import { Sidebar } from '../Sidebar';

// jsdom não tem WAAPI: o Animate UI usa element.animate para o fade dos rótulos.
beforeAll(() => {
  Element.prototype.animate = (() => ({ finished: Promise.resolve(), cancel: () => undefined, effect: null })) as unknown as typeof Element.prototype.animate;
});

afterEach(() => { cleanup(); useAuth.setState({ usuario: null, token: null }); useInterface.setState({ menuRecolhido: false }); });

function abrir() {
  useAuth.setState({ usuario: { id: 1, nome: 'Ana', email: 'a@x.com', nivel: 'Proprietário' }, token: 't' });
  useInterface.setState({ menuRecolhido: false });
  return render(<MemoryRouter initialEntries={['/app/fichas']}><Sidebar /></MemoryRouter>);
}

describe('sidebar animada', () => {
  it('mantém os pontos de apoio de testes e do tour', () => {
    const { container } = abrir();
    expect(screen.getByLabelText('Menu lateral')).toBeTruthy();
    expect(screen.getByRole('navigation', { name: 'Navegação principal' }).getAttribute('data-tour')).toBe('menu');
    expect(container.querySelector('.nav-item--active')).toBeTruthy();
    expect(container.querySelector('pf-sidebar[data-recolhido]')).toBeNull();
  });

  it('recolhe pelo botão e pelo atalho "[", mantendo aria-expanded e aria-label', () => {
    const { container } = abrir();
    const botao = screen.getByRole('button', { name: 'Recolher menu' });
    expect(botao.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(botao);
    expect(container.querySelector('pf-sidebar[data-recolhido]')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Expandir menu' }).getAttribute('aria-expanded')).toBe('false');
    act(() => { fireEvent.keyDown(document.body, { key: '[' }); });
    expect(container.querySelector('pf-sidebar[data-recolhido]')).toBeNull();
  });

  it('Ctrl+B também alterna e todos os itens seguem acessíveis pelo nome quando recolhido', () => {
    const { container } = abrir();
    fireEvent.keyDown(window, { key: 'b', ctrlKey: true });
    expect(container.querySelector('pf-sidebar[data-recolhido]')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Fichas' }).getAttribute('aria-current')).toBe('page');
  });
});
