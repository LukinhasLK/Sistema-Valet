import { fireEvent, render, screen, within } from '@testing-library/react';
import { createRef } from 'react';
import { MemoryRouter } from 'react-router-dom';
import type { Novidade } from '../../nucleo/onboarding/novidades';
import { PainelAtencao, textoSemResposta } from './PainelAtencao';

function montar(extra: { nivel?: 'Gerente' | 'Operador'; novidades?: Novidade[]; consultaInicial?: string } = {}) {
  return render(
    <MemoryRouter>
      <PainelAtencao id="p" variante="gaveta" itens={[]} falas={[]} nivel={extra.nivel ?? 'Gerente'} novidades={extra.novidades} consultaInicial={extra.consultaInicial}
        botao={createRef<HTMLElement>() as never} silenciado={false} temTour={false} comPendencia={false}
        aoFechar={() => undefined} aoSilenciar={() => undefined} aoVoltarAvisar={() => undefined} aoReverTour={() => undefined} />
    </MemoryRouter>,
  );
}

describe('PainelAtencao: "Como faço…?"', () => {
  it('campo com label; ao digitar "pix" mostra respostas com atalho e avisa a quantidade em região viva', async () => {
    montar();
    const secao = screen.getByRole('region', { name: 'Como faço…?' });
    const campo = within(secao).getByLabelText('Pergunte ao Perdidinho');
    fireEvent.change(campo, { target: { value: 'pix' } });
    const itens = await within(secao).findAllByRole('listitem');
    expect(itens.length).toBeGreaterThan(0);
    expect(itens.length).toBeLessThanOrEqual(5);
    expect(within(secao).getAllByRole('link').length).toBeGreaterThan(0);
    const aviso = within(secao).getByRole('status');
    expect(aviso.getAttribute('aria-live')).toBe('polite');
    expect(aviso.textContent).toMatch(/^\d+ respostas?$/);
  });
  it('sem resultado: "Não achei nada para "termo". Tente outra palavra." (sem tela de ajuda)', async () => {
    montar();
    const secao = screen.getByRole('region', { name: 'Como faço…?' });
    fireEvent.change(within(secao).getByLabelText('Pergunte ao Perdidinho'), { target: { value: 'xyzqwerty' } });
    expect(await within(secao).findByText('Não achei nada para "xyzqwerty". Tente outra palavra.')).toBeTruthy();
    expect(textoSemResposta('  muito   espaço ')).toBe('Não achei nada para "muito espaço". Tente outra palavra.');
    expect(textoSemResposta('a'.repeat(60))).toMatch(/^Não achei nada para "a{39}…"\. Tente outra palavra\.$/);
    expect(within(secao).queryAllByRole('listitem')).toHaveLength(0);
  });
  it('vindo da paleta, já traz a pergunta preenchida com as respostas', () => {
    montar({ consultaInicial: 'pix' });
    const secao = screen.getByRole('region', { name: 'Como faço…?' });
    expect((within(secao).getByLabelText('Pergunte ao Perdidinho') as HTMLInputElement).value).toBe('pix');
    expect(within(secao).getAllByRole('listitem').length).toBeGreaterThan(0);
  });
});

describe('PainelAtencao: Novidades', () => {
  const novidades: Novidade[] = [
    { id: 'a', data: '2026-11-28', texto: 'Novo: primeira coisa.', rota: '/app/fichas', niveis: 'todos' },
    { id: 'b', data: '2026-11-27', texto: 'Novo: segunda coisa.', niveis: 'todos' },
  ];
  it('mostra a mais nova com link, "e mais N" para as demais; sem novidades, sem seção', () => {
    montar({ novidades });
    const secao = screen.getByRole('region', { name: 'Novidades' });
    expect(within(secao).getByText('Novo: primeira coisa.')).toBeTruthy();
    expect(within(secao).getByRole('link', { name: /Novo: primeira coisa/ }).getAttribute('href')).toBe('/app/fichas');
    expect(within(secao).getByText('e mais 1 novidade')).toBeTruthy();
  });
  it('sem novidades, nada de seção', () => {
    montar({ novidades: [] });
    expect(screen.queryByRole('region', { name: 'Novidades' })).toBeNull();
  });
});
