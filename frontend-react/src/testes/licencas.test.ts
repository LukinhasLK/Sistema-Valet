import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** public/licencas.txt precisa acompanhar as dependências instaladas (gerado por `npm run licencas` e no prebuild). */
describe('avisos de licença publicados', () => {
  const raiz = join(__dirname, '..', '..');
  const avisos = readFileSync(join(raiz, 'public/licencas.txt'), 'utf8');
  const dependencias = Object.keys(JSON.parse(readFileSync(join(raiz, 'package.json'), 'utf8')).dependencies as Record<string, string>);

  it.each(dependencias.filter((nome) => !nome.startsWith('@types/')))('inclui %s na versão instalada', (nome) => {
    const { version } = JSON.parse(readFileSync(join(raiz, 'node_modules', nome, 'package.json'), 'utf8')) as { version: string };
    expect(avisos, `rode "npm run licencas" para atualizar public/licencas.txt`).toContain(`${nome}@${version}  (`);
  });

  it('preserva os avisos com restrição comercial', () => {
    expect(avisos).toContain('Commons Clause');
    expect(avisos).toContain('Copyright (c) 2025 Elliot Sutton');
    expect(avisos).toContain('https://gsap.com/standard-license');
  });
});
