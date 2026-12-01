import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { Confirmar } from '../Confirmar';
import { Modal } from '../Modal';

// Sem animação nos testes: o fechamento é imediato.
vi.mock('motion/react', async (original) => ({ ...(await original<typeof import('motion/react')>()), useReducedMotion: () => true }));

const quadro = () => act(async () => { await new Promise((r) => requestAnimationFrame(() => r(undefined))); });

function Tela({ sujo }: { sujo?: boolean }) {
  const [aberto, setAberto] = useState(false);
  const [texto, setTexto] = useState('');
  return (
    <main>
      <button type="button" onClick={() => setAberto(true)}>Abrir</button>
      {aberto && (
        <Modal titulo="Novo manobrista" sujo={sujo ?? !!texto} aoFechar={() => setAberto(false)}>
          <label htmlFor="nome">Nome</label>
          <input id="nome" value={texto} onChange={(e) => setTexto(e.target.value)} />
        </Modal>
      )}
    </main>
  );
}

describe('Modal', () => {
  it('sem nada digitado, Esc fecha direto e o foco volta para quem abriu', () => {
    render(<Tela />);
    const abrir = screen.getByRole('button', { name: 'Abrir' });
    abrir.focus();
    fireEvent.click(abrir);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(abrir);
  });

  it('com algo digitado, Esc pergunta antes; "Continuar editando" mantém o texto', async () => {
    render(<Tela />);
    fireEvent.click(screen.getByRole('button', { name: 'Abrir' }));
    const campo = screen.getByLabelText('Nome');
    fireEvent.change(campo, { target: { value: 'Zé' } });
    campo.focus();
    fireEvent.keyDown(campo, { key: 'Escape' });
    const pergunta = screen.getByRole('alertdialog', { name: 'Descartar o que você digitou?' });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Continuar editando' }));
    fireEvent.click(screen.getByRole('button', { name: 'Continuar editando' }));
    await quadro();
    expect(pergunta.isConnected).toBe(false);
    expect((screen.getByLabelText('Nome') as HTMLInputElement).value).toBe('Zé');
    expect(document.activeElement).toBe(screen.getByLabelText('Nome'));
  });

  it('com algo digitado, toque fora pergunta; "Descartar" fecha', () => {
    render(<Tela />);
    fireEvent.click(screen.getByRole('button', { name: 'Abrir' }));
    fireEvent.change(screen.getByLabelText('Nome'), { target: { value: 'Zé' } });
    fireEvent.click(document.querySelector('pf-modal .backdrop')!);
    expect(screen.getByRole('dialog', { name: 'Novo manobrista' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Descartar' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('o resto do diálogo fica inerte enquanto pergunta', () => {
    render(<Tela sujo />);
    fireEvent.click(screen.getByRole('button', { name: 'Abrir' }));
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(document.querySelector('.sheet__conteudo')!.hasAttribute('inert')).toBe(true);
    fireEvent.keyDown(screen.getByRole('alertdialog'), { key: 'Escape' }); // Esc na pergunta = continuar editando
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(document.querySelector('.sheet__conteudo')!.hasAttribute('inert')).toBe(false);
  });

  it('quem abriu sumiu: o foco vai para o container principal', () => {
    function Lista() {
      const [itens, setItens] = useState([1]);
      const [aberto, setAberto] = useState<number | null>(null);
      return (
        <div data-foco-retorno>
          {itens.map((i) => <button key={i} type="button" onClick={() => setAberto(i)}>Item {i}</button>)}
          {aberto !== null && (
            <Modal titulo="Excluir" aoFechar={() => setAberto(null)}>
              <button type="button" onClick={() => { setItens([]); setAberto(null); }}>Confirmar</button>
            </Modal>
          )}
        </div>
      );
    }
    const { container } = render(<Lista />);
    const item = screen.getByRole('button', { name: 'Item 1' });
    item.focus();
    fireEvent.click(item);
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(document.activeElement).toBe(container.querySelector('[data-foco-retorno]'));
  });
});

describe('Confirmar', () => {
  it('usa título, rótulo de confirmar e de cancelar personalizados', () => {
    const aoCancelar = vi.fn();
    const aoConfirmar = vi.fn();
    render(<Confirmar titulo="Cancelar ficha" mensagem="A ficha fica no histórico." rotuloConfirmar="Sim, cancelar ficha"
      rotuloCancelar="Voltar" aoConfirmar={aoConfirmar} aoCancelar={aoCancelar} />);
    expect(screen.getByRole('dialog', { name: 'Cancelar ficha' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Voltar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Sim, cancelar ficha' }));
    expect(aoCancelar).toHaveBeenCalledTimes(1);
    expect(aoConfirmar).toHaveBeenCalledTimes(1);
  });

  it('mantém os rótulos padrão', () => {
    render(<Confirmar mensagem="Tem certeza?" aoConfirmar={() => undefined} aoCancelar={() => undefined} />);
    expect(screen.getByRole('dialog', { name: 'Confirmar exclusão' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Excluir' })).toBeTruthy();
  });
});
