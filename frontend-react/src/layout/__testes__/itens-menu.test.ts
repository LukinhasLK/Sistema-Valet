import { GRUPOS_MENU, gruposPermitidos, grupoDaRota, NAV_ITEMS } from '../itens-menu';

describe('menu agrupado', () => {
  it('mantém os 16 itens, sem repetição', () => {
    expect(NAV_ITEMS).toHaveLength(16);
    expect(new Set(NAV_ITEMS.map((i) => i.rota)).size).toBe(16);
    expect(GRUPOS_MENU.map((g) => g.titulo)).toEqual(['Início', 'Operação', 'Equipe', 'Financeiro', 'Cadastros']);
  });

  it('cada nível vê só o que a regra de permissões libera', () => {
    const rotas = (nivel: Parameters<typeof gruposPermitidos>[0]) => gruposPermitidos(nivel).flatMap((g) => g.itens.map((i) => i.rota));
    expect(rotas('Proprietário')).toHaveLength(16);
    expect(rotas('Gerente')).not.toEqual(expect.arrayContaining(['/app/usuarios']));
    expect(rotas('Gerente')).toHaveLength(10);
    expect(rotas('Operador')).toEqual(['/app/fichas', '/app/manobristas']);
    expect(gruposPermitidos('Operador').map((g) => g.id)).toEqual(['operacao', 'equipe']);
    expect(rotas('Sócio')).toEqual(['/app/sociedade']);
    expect(gruposPermitidos('Sócio').map((g) => g.id)).toEqual(['financeiro']);
    expect(rotas(null)).toEqual([]);
  });

  it('esconde do menu o que as permissões do perfil desligam', () => {
    const rotas = (permissoes: Parameters<typeof gruposPermitidos>[1]) => gruposPermitidos('Gerente', permissoes).flatMap((g) => g.itens.map((i) => i.rota));
    const tudo = { diasFichasPassadas: null, verValores: true, verPainelRelatorios: true, pagarManobristas: true, editarFichas: true };
    expect(rotas(tudo)).toHaveLength(10);
    const semPainel = rotas({ ...tudo, verPainelRelatorios: false, verValores: false });
    expect(semPainel).not.toEqual(expect.arrayContaining(['/app/dashboard']));
    expect(semPainel).not.toEqual(expect.arrayContaining(['/app/relatorios']));
    expect(semPainel).not.toEqual(expect.arrayContaining(['/app/carros-por-mes']));
    expect(semPainel).toContain('/app/pagamentos-manobristas');
    const semPagar = rotas({ ...tudo, pagarManobristas: false });
    expect(semPagar).not.toContain('/app/pagamentos-manobristas');
    expect(semPagar).toContain('/app/dashboard');
    expect(rotas({ ...tudo, verValores: false })).not.toContain('/app/despesas');
    expect(gruposPermitidos('Proprietário').flatMap((g) => g.itens.map((i) => i.rota))).toContain('/app/permissoes');
    expect(rotas(tudo)).not.toContain('/app/permissoes');
  });

  it('usa rótulos curtos que cabem no menu lateral', () => {
    const pagamentos = NAV_ITEMS.find((i) => i.rota === '/app/pagamentos-manobristas');
    expect(pagamentos?.label).toBe('Pagamentos');
    // A busca da paleta continua achando pelo nome completo.
    expect(pagamentos?.termos).toContain('manobristas');
    for (const item of NAV_ITEMS) expect(item.label.length).toBeLessThanOrEqual(18);
  });

  it('encontra o grupo de uma rota, inclusive subrotas', () => {
    expect(grupoDaRota('/app/fichas/nova')?.id).toBe('operacao');
    expect(grupoDaRota('/app/perfil')).toBeUndefined();
  });
});
