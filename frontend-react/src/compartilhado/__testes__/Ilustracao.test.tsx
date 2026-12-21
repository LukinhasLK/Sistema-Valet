import { render } from '@testing-library/react';
import { Ilustracao, type NomeIlustracao } from '../Ilustracao';

const TODAS: NomeIlustracao[] = ['fichas', 'busca', 'tudo-certo', 'vaga', 'calendario', 'equipe'];

describe('Ilustracao', () => {
  it.each(TODAS)('"%s" monta e desmonta com animação ligada, mesmo sem .brilho', (nome) => {
    const { container, unmount } = render(<Ilustracao nome={nome} />);
    expect(container.querySelector('svg.pf-ilustracao')).toBeTruthy();
    expect(() => unmount()).not.toThrow();
  });
});
