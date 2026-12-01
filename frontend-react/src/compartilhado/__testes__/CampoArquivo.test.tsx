import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { CampoArquivo } from '../CampoArquivo';

function Teste() {
  const [arquivo, setArquivo] = useState<File | null>(null);
  return <CampoArquivo id="c" rotulo="Comprovante" arquivo={arquivo} aoMudar={setArquivo}
    tipos={{ extensoes: ['pdf'], mimes: ['application/pdf'] }} tamanhoMaximoMb={2} descricaoTipos="PDF" />;
}
const entrada = () => document.getElementById('c') as HTMLInputElement;

describe('CampoArquivo', () => {
  it('mostra os limites reais', () => {
    render(<Teste />);
    expect(screen.getByText('PDF · até 2 MB')).toBeTruthy();
  });
  it('aceita PDF válido e permite remover', () => {
    render(<Teste />);
    fireEvent.change(entrada(), { target: { files: [new File(['x'], 'recibo.pdf', { type: 'application/pdf' })] } });
    expect(screen.getByText('recibo.pdf')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Remover' }));
    expect(screen.getByText('Arraste o comprovante aqui ou escolha um arquivo')).toBeTruthy();
  });
  it('rejeita tipo inválido', () => {
    render(<Teste />);
    fireEvent.change(entrada(), { target: { files: [new File(['x'], 'foto.png', { type: 'image/png' })] } });
    expect(screen.getByRole('alert').textContent).toContain('Tipo não aceito');
    expect(screen.queryByText('foto.png')).toBeNull();
  });
  it('rejeita arquivo grande demais e aceita soltar', () => {
    render(<Teste />);
    const grande = new File([new Uint8Array(3 * 1024 * 1024)], 'grande.pdf', { type: 'application/pdf' });
    fireEvent.change(entrada(), { target: { files: [grande] } });
    expect(screen.getByRole('alert').textContent).toContain('máximo é 2 MB');
    const area = screen.getByText('Arraste o comprovante aqui ou escolha um arquivo').parentElement!;
    fireEvent.drop(area, { dataTransfer: { files: [new File(['x'], 'ok.pdf', { type: 'application/pdf' })] } });
    expect(screen.getByText('ok.pdf')).toBeTruthy();
  });
});
