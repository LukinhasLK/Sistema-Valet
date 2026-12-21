import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { CampoDinheiro, decimalParaTexto, limparTextoDinheiro, textoParaDecimal } from '../CampoDinheiro';

describe('textoParaDecimal', () => {
  it.each([
    ['1500', '1500.00'],
    ['1.500', '1500.00'],
    ['1.500,50', '1500.50'],
    ['1500,5', '1500.50'],
    ['R$ 1.500,00', '1500.00'],
    ['1.234.567,89', '1234567.89'],
    ['0,5', '0.50'],
    [',5', '0.50'],
    ['007', '7.00'],
    ['1500.5', '1500.50'], // colado de planilha: ponto com 1-2 dígitos no fim é decimal
    ['1500.50', '1500.50'],
    ['', ''],
    ['R$ ', ''],
    ['abc', ''],
  ])('"%s" → "%s"', (entrada, saida) => {
    expect(textoParaDecimal(entrada)).toBe(saida);
  });

  it('limita a 2 casas depois da vírgula ao digitar', () => {
    expect(limparTextoDinheiro('1.500,509')).toBe('1.500,50');
    expect(limparTextoDinheiro('R$ 12,3')).toBe('12,3');
  });

  it('formata o decimal com ponto para reais', () => {
    expect(decimalParaTexto('1500.00')).toBe('1.500,00');
    expect(decimalParaTexto(1500.5)).toBe('1.500,50');
    expect(decimalParaTexto('')).toBe('');
    expect(decimalParaTexto(null)).toBe('');
  });
});

function Formulario({ inicial = '', aoMudar = () => undefined, max }: { inicial?: string; aoMudar?: (v: string) => void; max?: number }) {
  const [valor, setValor] = useState(inicial);
  return (
    <>
      <CampoDinheiro id="valor" rotulo="Valor" valor={valor} max={max} aoMudar={(v) => { setValor(v); aoMudar(v); }} />
      <output data-testid="enviado">{valor}</output>
    </>
  );
}

describe('CampoDinheiro', () => {
  it('tem rótulo, teclado decimal e mostra o valor inicial em reais', () => {
    render(<Formulario inicial="1500.00" />);
    const campo = screen.getByLabelText('Valor') as HTMLInputElement;
    expect(campo.inputMode).toBe('decimal');
    expect(campo.value).toBe('1.500,00');
    expect(campo.closest('.pf-dinheiro')?.textContent).toContain('R$');
  });

  it('entrega o decimal com ponto enquanto digita e formata ao sair', () => {
    const aoMudar = vi.fn();
    render(<Formulario aoMudar={aoMudar} />);
    const campo = screen.getByLabelText('Valor') as HTMLInputElement;
    fireEvent.change(campo, { target: { value: '1500,5' } });
    expect(aoMudar).toHaveBeenLastCalledWith('1500.50');
    expect(campo.value).toBe('1500,5'); // não reescreve enquanto digita
    fireEvent.blur(campo);
    expect(campo.value).toBe('1.500,50');
    expect(screen.getByTestId('enviado').textContent).toBe('1500.50');
  });

  it('apagar tudo entrega vazio', () => {
    const aoMudar = vi.fn();
    render(<Formulario inicial="10.00" aoMudar={aoMudar} />);
    fireEvent.change(screen.getByLabelText('Valor'), { target: { value: '' } });
    expect(aoMudar).toHaveBeenLastCalledWith('');
  });

  it('não aceita valor acima do máximo', () => {
    const aoMudar = vi.fn();
    render(<Formulario max={100} aoMudar={aoMudar} />);
    const campo = screen.getByLabelText('Valor') as HTMLInputElement;
    fireEvent.change(campo, { target: { value: '100' } });
    fireEvent.change(campo, { target: { value: '1000' } });
    expect(aoMudar).toHaveBeenCalledTimes(1);
    expect(campo.value).toBe('100');
  });

  it('colar com o campo vazio interpreta o valor', () => {
    render(<Formulario />);
    const campo = screen.getByLabelText('Valor') as HTMLInputElement;
    fireEvent.paste(campo, { clipboardData: { getData: () => 'R$ 2.345,6' } });
    expect(campo.value).toBe('2.345,60');
    expect(screen.getByTestId('enviado').textContent).toBe('2345.60');
  });

  it('liga a mensagem de erro ao campo', () => {
    render(<CampoDinheiro id="x" rotulo="Valor" valor="" aoMudar={() => undefined} erro="Informe o valor." aria-describedby="dica" />);
    const campo = screen.getByLabelText('Valor');
    expect(campo.getAttribute('aria-invalid')).toBe('true');
    const ids = campo.getAttribute('aria-describedby')!.split(' ');
    expect(ids[0]).toBe('dica');
    expect(document.getElementById(ids[1])?.textContent).toBe('Informe o valor.');
  });

  it('atualiza quando o valor muda por fora (rascunho)', () => {
    const { rerender } = render(<CampoDinheiro id="x" rotulo="Valor" valor="" aoMudar={() => undefined} />);
    rerender(<CampoDinheiro id="x" rotulo="Valor" valor="80.00" aoMudar={() => undefined} />);
    expect((screen.getByLabelText('Valor') as HTMLInputElement).value).toBe('80,00');
  });
});
