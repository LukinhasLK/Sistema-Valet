import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ajustarFim, lerHora, mascararHora, somarHoras } from '../dataHoraUtil';
import { SeletorDataHora } from '../SeletorDataHora';

describe('utilitários de hora', () => {
  it('máscara e leitura: 1830, 9, 930', () => {
    expect(mascararHora('1830')).toBe('18:30');
    expect(lerHora('1830')).toEqual({ ok: true, hora: '18:30' });
    expect(lerHora('9')).toEqual({ ok: true, hora: '09:00' });
    expect(lerHora('930')).toEqual({ ok: true, hora: '09:30' });
    expect(lerHora('2460').ok).toBe(false);
    expect(lerHora('').ok).toBe(false);
  });
  it('soma horas e passa do dia', () => {
    expect(somarHoras('2026-11-28T22:00', 8)).toBe('2026-11-29T06:00');
    expect(ajustarFim('2026-11-28T22:00', '2026-11-28T06:00')).toBe('2026-11-29T06:00');
    expect(ajustarFim('2026-11-28T08:00', '2026-11-27T10:00')).toBe('2026-11-27T10:00');
  });
});

function Par({ horas = 4, inicial = '2026-11-28T08:00' }: { horas?: number; inicial?: string }) {
  const [inicio, setInicio] = useState(inicial);
  const [fim, setFim] = useState(somarHoras(inicial, horas));
  const [manual, setManual] = useState(false);
  return (
    <>
      <SeletorDataHora rotulo="Início" name="inicio" valor={inicio}
        aoMudar={(v) => { setInicio(v); if (!manual && v.length === 16) setFim(somarHoras(v, horas)); }} />
      <SeletorDataHora rotulo="Fim" name="fim" valor={fim} referenciaInicio={inicio} sugerido={!manual} horasSugeridas={horas}
        aoMudar={(v) => { setManual(true); setFim(v); }} />
    </>
  );
}
const campo = (nome: string) => screen.getByRole('combobox', { name: nome });
const valorOculto = (nome: string) => (document.querySelector(`input[name="${nome}"]`) as HTMLInputElement).value;

const midia = (desktop: boolean) => vi.stubGlobal('matchMedia', (q: string) => ({
  matches: desktop && q.includes('min-width: 768px'), media: q, addEventListener: () => undefined, removeEventListener: () => undefined,
}));

describe('SeletorDataHora', () => {
  beforeEach(() => midia(true));
  it('máscara: 1830 vira 18:30; 9 vira 09:00 no blur; 930 vira 09:30', () => {
    render(<Par />);
    const ini = campo('Hora de início');
    fireEvent.change(ini, { target: { value: '1830' } });
    expect((ini as HTMLInputElement).value).toBe('18:30');
    expect(valorOculto('inicio')).toBe('2026-11-28T18:30');
    fireEvent.change(ini, { target: { value: '9' } });
    fireEvent.blur(ini);
    expect((ini as HTMLInputElement).value).toBe('09:00');
    fireEvent.change(ini, { target: { value: '930' } });
    fireEvent.blur(ini);
    expect((ini as HTMLInputElement).value).toBe('09:30');
    expect(valorOculto('inicio')).toBe('2026-11-28T09:30');
  });

  it('hora inválida mostra o erro e não apaga o texto', () => {
    render(<Par />);
    const ini = campo('Hora de início') as HTMLInputElement;
    fireEvent.change(ini, { target: { value: '2575' } });
    fireEvent.blur(ini);
    expect(screen.getByText('Hora inválida: use de 00:00 a 23:59')).toBeTruthy();
    expect(ini.value).toBe('25:75');
    expect(ini.getAttribute('aria-invalid')).toBe('true');
  });

  it('lista: setas, Enter escolhe, Esc fecha sem perder o texto', () => {
    render(<Par />);
    const ini = campo('Hora de início') as HTMLInputElement;
    fireEvent.focus(ini);
    expect(ini.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getAllByRole('option')).toHaveLength(48);
    expect(screen.getAllByRole('option').find((o) => o.getAttribute('aria-selected') === 'true')?.textContent).toBe('08:00');
    fireEvent.keyDown(ini, { key: 'ArrowDown' });
    fireEvent.keyDown(ini, { key: 'ArrowDown' });
    expect(ini.getAttribute('aria-activedescendant')).toBe(screen.getAllByRole('option')[18].id);
    fireEvent.keyDown(ini, { key: 'Enter' });
    expect(ini.value).toBe('09:00');
    expect(ini.getAttribute('aria-expanded')).toBe('false');
    fireEvent.change(ini, { target: { value: '1' } });
    expect(ini.getAttribute('aria-expanded')).toBe('true');
    fireEvent.keyDown(ini, { key: 'Escape' });
    expect(ini.getAttribute('aria-expanded')).toBe('false');
    expect(ini.value).toBe('1');
  });

  it('o fim sugerido acompanha o início até ser editado', () => {
    render(<Par />);
    const ini = campo('Hora de início');
    const fim = campo('Hora de fim') as HTMLInputElement;
    expect(fim.value).toBe('12:00');
    fireEvent.change(ini, { target: { value: '1000' } });
    expect(fim.value).toBe('14:00');
    fireEvent.change(fim, { target: { value: '1500' } });
    fireEvent.change(ini, { target: { value: '1100' } });
    expect(fim.value).toBe('15:00');
  });

  it('fim <= início no mesmo dia vira o dia seguinte, com chip e legenda', () => {
    render(<Par horas={8} inicial="2026-11-28T22:00" />);
    expect(screen.getByText('+1 dia')).toBeTruthy();
    expect(screen.getByText(/Termina domingo, 29 de novembro, às 06:00/)).toBeTruthy();
    const fim = campo('Hora de fim') as HTMLInputElement;
    fireEvent.change(fim, { target: { value: '2130' } });
    expect(valorOculto('fim')).toBe('2026-11-29T21:30');
    fireEvent.change(fim, { target: { value: '2300' } });
    expect(valorOculto('fim')).toBe('2026-11-29T23:00');
    fireEvent.change(screen.getByLabelText('Fim, data'), { target: { value: '2026-11-28' } });
    expect(screen.queryByText('+1 dia')).toBeNull();
  });

  it('erro quando o fim é anterior ao início e aviso acima de 24h', () => {
    render(<Par />);
    fireEvent.change(screen.getByLabelText('Fim, data'), { target: { value: '2026-11-27' } });
    expect(screen.getByText('O fim precisa ser depois do início')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Fim, data'), { target: { value: '2026-11-29' } });
    fireEvent.change(campo('Hora de fim'), { target: { value: '1400' } });
    expect(screen.getByText('Este evento dura 30h. Está certo?')).toBeTruthy();
  });

  it('celular: abre a folha com título e campo digitável', () => {
    midia(false);
    render(<Par />);
    fireEvent.click(campo('Hora de início'));
    expect(screen.getByRole('dialog', { name: 'Hora de início' })).toBeTruthy();
    expect(screen.getByText('Hora de início', { selector: 'p' })).toBeTruthy();
    expect(screen.getAllByRole('combobox', { name: 'Hora de início' })).toHaveLength(2);
    fireEvent.click(screen.getAllByRole('option')[20]);
    expect(valorOculto('inicio')).toBe('2026-11-28T10:00');
  });
});
