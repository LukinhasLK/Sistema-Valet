import { describe, expect, it } from 'vitest';
import { destinoInterno } from './destino-interno';

const ORIGEM = 'https://parkflash.test';

describe('destinoInterno (redirectTo do login)', () => {
  it('aceita caminhos do sistema, com filtros e âncora', () => {
    expect(destinoInterno('/app/fichas', ORIGEM)).toBe('/app/fichas');
    expect(destinoInterno('/app', ORIGEM)).toBe('/app');
    expect(destinoInterno('/app/fichas?mes=12&ano=2026#topo', ORIGEM)).toBe('/app/fichas?mes=12&ano=2026#topo');
  });

  it('recusa outro site, em todas as formas de escrever', () => {
    for (const forjado of [
      'https://golpe.example/app',
      '//golpe.example/app',
      '/\\golpe.example/app',
      '/\t/golpe.example/app',
      '/\n/golpe.example/app',
      '\\\\golpe.example',
      'javascript:alert(1)',
      'golpe.example',
    ]) {
      expect(destinoInterno(forjado, ORIGEM), forjado).toBeNull();
    }
  });

  it('recusa caminho interno fora do sistema e valores vazios', () => {
    expect(destinoInterno('/login', ORIGEM)).toBeNull();
    expect(destinoInterno('/aplicativo', ORIGEM)).toBeNull();
    expect(destinoInterno('/app/../login', ORIGEM)).toBeNull();
    expect(destinoInterno('', ORIGEM)).toBeNull();
    expect(destinoInterno(null, ORIGEM)).toBeNull();
  });
});
