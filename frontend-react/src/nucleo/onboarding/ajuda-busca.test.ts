import { AJUDA } from './ajuda';
import { buscarAjuda, palavrasDaBusca, rotaPermitida, respostasVisiveis } from './ajuda-busca';
import { PERMISSOES } from '../servicos/permissoes';

describe('busca do "Como faço…?"', () => {
  it('acha por termo, sem acento e sem diferenciar maiúsculas', () => {
    const r = buscarAjuda('PIX', 'Gerente');
    expect(r.length).toBeGreaterThan(0);
    expect(buscarAjuda('lançar ficha', 'Gerente')[0].id).toBe(buscarAjuda('LANCAR FICHA', 'Gerente')[0].id);
  });
  it('entende pergunta inteira e variação da palavra (lanço ~ lançar), ignorando palavras de ligação', () => {
    expect(palavrasDaBusca('Como faço para lançar a ficha?')).toEqual(['lancar', 'ficha']);
    expect(buscarAjuda('como eu lanco uma ficha', 'Operador').map((x) => x.id)).toContain('lancar-ficha');
  });
  it('sinônimo cadastrado nos termos (caixa, turno) leva à mesma resposta', () => {
    expect(buscarAjuda('fechar o caixa', 'Gerente').map((x) => x.id)).toContain('lancar-ficha');
  });
  it('devolve no máximo 5 e nada para busca vazia ou só palavras de ligação', () => {
    expect(buscarAjuda('ficha', 'Proprietário').length).toBeLessThanOrEqual(5);
    expect(buscarAjuda('', 'Proprietário')).toEqual([]);
    expect(buscarAjuda('como faço', 'Proprietário')).toEqual([]);
    expect(buscarAjuda('xyzqwerty', 'Proprietário')).toEqual([]);
  });
  it('filtra pelo nível: o operador não recebe respostas de gestão; o sócio só as dele', () => {
    const gestao = AJUDA.find((r) => !r.niveis.includes('Operador'))!;
    expect(respostasVisiveis('Operador').map((r) => r.id)).not.toContain(gestao.id);
    for (const r of respostasVisiveis('Sócio')) expect(r.niveis).toContain('Sócio');
    expect(buscarAjuda('ficha', null)).toEqual([]);
  });
  it('filtra pela permissão real da rota de destino', () => {
    for (const nivel of ['Proprietário', 'Gerente', 'Operador', 'Sócio'] as const) {
      for (const r of respostasVisiveis(nivel)) expect(rotaPermitida(nivel, r.rota)).toBe(true);
    }
    // resposta cujo nível permite, mas a tela não: some
    const base = [{ id: 'x', pergunta: 'Dividir lucro?', resposta: 'ok', termos: ['lucro'], rota: '/app/divisao-lucro', rotulo: 'Divisão', niveis: ['Gerente' as const] }];
    expect(buscarAjuda('lucro', 'Gerente', 5, base)).toEqual([]);
    expect(buscarAjuda('lucro', 'Gerente', 5, [{ ...base[0], rota: '/app/fichas' }]).length).toBe(1);
  });
  it('toda rota da ajuda existe no mapa de permissões', () => {
    for (const r of AJUDA.filter((x) => x.rota)) {
      const chave = r.rota!.split(/[?#]/)[0].replace(/^\/app\//, '');
      expect(PERMISSOES[chave], `${r.id}: ${r.rota}`).toBeDefined();
    }
  });
});
