import { act, fireEvent, render, screen } from '@testing-library/react';
import { Dica } from '../Dica';

/** O jsdom não tem PointerEvent: sem ele o pointerType ("mouse") se perde no evento. */
class PointerEventFalso extends MouseEvent {
  pointerType: string;
  constructor(tipo: string, init: PointerEventInit = {}) {
    super(tipo, init);
    this.pointerType = init.pointerType ?? '';
  }
}

describe('Dica', () => {
  beforeAll(() => { if (!('PointerEvent' in window)) vi.stubGlobal('PointerEvent', PointerEventFalso); });
  afterAll(() => vi.unstubAllGlobals());
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('mostra só uma dica por vez: a nova fecha a anterior', async () => {
    render(
      <>
        <Dica texto="Fichas" lado="right"><button type="button">A</button></Dica>
        <Dica texto="Eventos" lado="right"><button type="button">B</button></Dica>
      </>,
    );
    fireEvent.pointerEnter(screen.getByText('A'), { pointerType: 'mouse' });
    await act(async () => { await vi.advanceTimersByTimeAsync(400); });
    expect(screen.getByRole('tooltip').textContent).toContain('Fichas');

    // Sem sair do primeiro (ex.: ele está com foco do teclado), o mouse entra no segundo.
    fireEvent.pointerEnter(screen.getByText('B'), { pointerType: 'mouse' });
    await act(async () => { await vi.advanceTimersByTimeAsync(400); });
    // A dica que fecha ainda pode estar no DOM animando a saída; o estado real é quem descreve cada botão.
    const descrita = (texto: string) => screen.getByText(texto).getAttribute('aria-describedby');
    expect(descrita('A')).toBeNull();
    expect(document.getElementById(descrita('B') ?? '')?.textContent).toContain('Eventos');
  });
});
