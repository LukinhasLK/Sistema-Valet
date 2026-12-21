// Gera public/licencas.txt com os avisos de direitos autorais e as licenças de tudo o que vai para o navegador.
// Roda sozinho antes do build (script "prebuild"); o teste licencas.test.ts barra o arquivo desatualizado.
// Os textos são copiados sem alteração dos pacotes instalados (MIT/ISC/OFL exigem o aviso em todas as cópias).
import { execSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');

function caminhosDeProducao() {
  let saida;
  try {
    saida = execSync('npm ls --all --parseable --omit=dev', { cwd: raiz, maxBuffer: 1e8, stdio: ['ignore', 'pipe', 'ignore'] }).toString();
  } catch (erro) {
    saida = erro.stdout?.toString() ?? ''; // árvore com aviso de versão ainda lista os pacotes
  }
  return [...new Set(saida.trim().split('\n').slice(1).filter(Boolean))];
}

function textoDaLicenca(pasta, pacote) {
  const arquivos = readdirSync(pasta).filter((f) => /^(licen[cs]e|copying|notice)/i.test(f)).sort();
  if (arquivos.length) return arquivos.map((f) => readFileSync(join(pasta, f), 'utf8').trim()).join('\n\n');
  if (pacote.name === 'gsap') {
    // O pacote não traz arquivo de licença: o aviso oficial é o cabeçalho do próprio código.
    const cabecalho = readFileSync(join(pasta, 'dist/gsap.min.js'), 'utf8').split('*/')[0] + '*/';
    return `${cabecalho}\n\nStandard "No Charge" GSAP License: https://gsap.com/standard-license`;
  }
  throw new Error(`Pacote sem arquivo de licença: ${pacote.name}@${pacote.version}. Inclua o aviso à mão em scripts/gerar-licencas.mjs.`);
}

const pacotes = caminhosDeProducao()
  .map((pasta) => ({ pasta, pj: JSON.parse(readFileSync(join(pasta, 'package.json'), 'utf8')) }))
  // Tipos do TypeScript não entram no bundle.
  .filter(({ pj }) => !pj.name.startsWith('@types/') && pj.name !== 'csstype')
  .sort((a, b) => a.pj.name.localeCompare(b.pj.name));

const vistos = new Set();
const blocos = [];
for (const { pasta, pj } of pacotes) {
  const chave = `${pj.name}@${pj.version}`;
  if (vistos.has(chave) || !existsSync(pasta)) continue;
  vistos.add(chave);
  const licenca = typeof pj.license === 'string' && !pj.license.startsWith('SEE') ? pj.license : 'ver texto abaixo';
  blocos.push(`${'='.repeat(78)}\n${chave}  (${licenca})\n${'='.repeat(78)}\n\n${textoDaLicenca(pasta, pj)}\n`);
}

const cabecalho = `Park Flash — avisos de terceiros
================================

Este site usa os componentes de código aberto e de terceiros listados abaixo.
Os avisos de direitos autorais e as licenças estão reproduzidos sem alteração,
como exigem as respectivas licenças. Inventário completo (incluindo o servidor):
arquivo THIRD_PARTY_NOTICES.md do projeto.

Componentes: ${[...vistos].join(', ')}

`;

// BOM: o servidor entrega .txt sem charset; o BOM garante que o navegador leia em UTF-8.
writeFileSync(join(raiz, 'public/licencas.txt'), '﻿' + cabecalho + blocos.join('\n'));
console.log(`public/licencas.txt: ${vistos.size} componentes`);
