import type { Ficha } from '../modelos';
import { gerarFalas, decidirBalao, type DadosFalas } from './falas';
import { memoriaServico } from './falas-estado';
import {
  falaComparacaoMes, falaDiarias, falaFechamentoMes, falaMelhorDia, falasConquistas, fichaForaDoPadrao, melhorEPiorDia, textoForaDoPadrao,
} from './falas-mes';
import { somarDias } from './falas-util';

const VALE = Date.UTC(2030, 0, 1);
let seq = 0;
const ficha = (p: Partial<Ficha>): Ficha => ({
  id: ++seq, data: '2026-11-03', unidadeId: 1, turno: 'dia', fichaInicio: 1, fichaFim: 11, fichasCanceladas: 0, totalCarros: 10,
  valorDinheiro: 100, valorCartao: 0, taxaMaquininha: 2, manobristas: [], despesasAdicionais: [], totalBruto: 100, totalLiquido: 100,
  situacao: 'FECHADA', ...p,
});
const SEM_ESQUISITICES = /undefined|null|NaN|\{|\}/;

describe('fala 2: comparação do mês', () => {
  // Outubro até o dia 6: 1000; novembro até o dia 6: 1200 (+20%).
  const fichas = [ficha({ data: '2026-10-03', totalLiquido: 600 }), ficha({ data: '2026-10-06', totalLiquido: 400 }), ficha({ data: '2026-10-20', totalLiquido: 9999 }),
    ficha({ data: '2026-11-02', totalLiquido: 700 }), ficha({ data: '2026-11-05', totalLiquido: 500 }), ficha({ data: '2026-11-06', totalLiquido: 9999, situacao: 'CANCELADA' })];
  it('dia 6 não fala; dia 7 compara os dias 1 a 6', () => {
    expect(falaComparacaoMes(fichas, '2026-11-06', VALE)).toBeNull();
    const f = falaComparacaoMes(fichas, '2026-11-07', VALE)!;
    expect(f.texto).toBe('Até dia 6, novembro está 20% acima de outubro.');
    expect(f.canais).toEqual(['painel']);
    expect(f.humor).toBe('orgulhoso');
    expect(f.gesto).toBe('espichar');
    expect(f.texto).not.toMatch(SEM_ESQUISITICES);
  });
  it('abaixo, com humor pensando; diferença menor que 5% não fala', () => {
    const abaixo = [ficha({ data: '2026-10-03', totalLiquido: 1000 }), ficha({ data: '2026-11-03', totalLiquido: 600 })];
    const f = falaComparacaoMes(abaixo, '2026-11-10', VALE)!;
    expect(f.texto).toBe('Até dia 9, novembro está 40% abaixo de outubro.');
    expect(f.humor).toBe('pensando');
    expect(f.gesto).toBe('encolher');
    const perto = [ficha({ data: '2026-10-03', totalLiquido: 1000 }), ficha({ data: '2026-11-03', totalLiquido: 1049 })];
    expect(falaComparacaoMes(perto, '2026-11-10', VALE)).toBeNull();
    const limite = [ficha({ data: '2026-10-03', totalLiquido: 1000 }), ficha({ data: '2026-11-03', totalLiquido: 1050 })];
    expect(falaComparacaoMes(limite, '2026-11-10', VALE)?.texto).toContain('5% acima');
  });
  it('sem dados de um dos meses, ou mês anterior sem líquido positivo, ou mês curto demais: sem fala', () => {
    expect(falaComparacaoMes([], '2026-11-10', VALE)).toBeNull();
    expect(falaComparacaoMes([ficha({ data: '2026-11-03' })], '2026-11-10', VALE)).toBeNull();
    expect(falaComparacaoMes([ficha({ data: '2026-10-03', totalLiquido: -50 }), ficha({ data: '2026-11-03' })], '2026-11-10', VALE)).toBeNull();
    // março até o dia 30 contra fevereiro (28 dias)
    expect(falaComparacaoMes([ficha({ data: '2026-02-03' }), ficha({ data: '2026-03-03', totalLiquido: 300 })], '2026-03-31', VALE)).toBeNull();
  });
});

describe('fala 3: melhor e pior dia', () => {
  // Hoje: segunda 2026-11-30. Janela: 2026-10-05 a 2026-11-29. Domingos fortes, terças fracas, 8 semanas.
  const semanas = Array.from({ length: 8 }, (_, i) => somarDias('2026-10-05', i * 7));
  const fichas = semanas.flatMap((seg) => [
    ficha({ data: somarDias(seg, 1), totalCarros: 10 }), // terça
    ficha({ data: somarDias(seg, 6), totalCarros: 50 }), // domingo
    ficha({ data: somarDias(seg, 3), totalCarros: 30 }), // quinta
  ]);
  it('só na segunda-feira, com média de carros por dia', () => {
    const f = falaMelhorDia(fichas, '2026-11-30', VALE)!;
    expect(f.texto).toBe('Nas últimas 8 semanas, domingo foi o melhor dia (50 carros) e terça-feira o mais fraco.');
    expect(f.canais).toEqual(['painel']);
    expect(falaMelhorDia(fichas, '2026-12-01', VALE)).toBeNull();
  });
  it('menos de 4 semanas de dados ou menos de 3 dias medidos: sem fala; cancelada não conta', () => {
    expect(melhorEPiorDia(fichas.filter((f) => f.data < '2026-11-02'), '2026-11-30')).not.toBeNull(); // 5 semanas
    expect(melhorEPiorDia(fichas.filter((f) => f.data < '2026-10-26'), '2026-11-30')).toBeNull(); // só 3 semanas
    const poucas = semanas.slice(0, 4).flatMap((seg) => [ficha({ data: somarDias(seg, 1), totalCarros: 10 }), ficha({ data: somarDias(seg, 6), totalCarros: 50 })]);
    expect(melhorEPiorDia(poucas, '2026-11-30')).not.toBeNull();
    expect(melhorEPiorDia([ficha({ data: '2026-10-06' }), ficha({ data: '2026-10-13' }), ficha({ data: '2026-10-20' }), ficha({ data: '2026-10-27' })], '2026-11-30')).toBeNull(); // 1 dia da semana só
    const canceladas = fichas.map((f) => ({ ...f, situacao: 'CANCELADA' as const }));
    expect(melhorEPiorDia(canceladas, '2026-11-30')).toBeNull();
  });
  it('médias iguais: nada a dizer', () => {
    const iguais = semanas.flatMap((seg) => [ficha({ data: somarDias(seg, 1) }), ficha({ data: somarDias(seg, 2) })]);
    expect(melhorEPiorDia(iguais, '2026-11-30')).toBeNull();
  });
});

describe('fala 4: fechamento do mês', () => {
  const fechadas = [ficha({ data: '2026-10-10' }), ficha({ data: '2026-10-11' })];
  it('lucro positivo: orgulhoso (espicha, sem pulo) e ação de dividir (só proprietário)', () => {
    const f = falaFechamentoMes({ fichas: fechadas, nivel: 'Proprietário', lucro: 12500.5 }, '2026-11-01', VALE)!;
    expect(f.texto).toMatch(/^Outubro fechou com R\$\s12\.500,50 de lucro\.$/);
    expect(f.humor).toBe('orgulhoso');
    expect(f.gesto).toBe('espichar');
    expect(f.acao?.rotulo).toBe('Dividir lucro');
    expect(f.chave).toBe('fechamentoMes:2026-10');
    expect(falaFechamentoMes({ fichas: fechadas, nivel: 'Proprietário', lucro: 10 }, '2026-11-03', VALE)).not.toBeNull();
    expect(falaFechamentoMes({ fichas: fechadas, nivel: 'Proprietário', lucro: 10 }, '2026-11-04', VALE)).toBeNull();
  });
  it('prejuízo: pensando e encolhe, nunca festa; zero só explica; sem lucro disponível ou gerente: sem fala', () => {
    const f = falaFechamentoMes({ fichas: fechadas, nivel: 'Proprietário', lucro: -300 }, '2026-11-02', VALE)!;
    expect(f.texto).toMatch(/^Outubro fechou em -?R\$\s?-?300,00\. Veja o que pesou\.$/);
    expect(f.humor).toBe('pensando');
    expect(f.gesto).toBe('encolher');
    expect(['feliz', 'comemorando', 'orgulhoso']).not.toContain(f.humor);
    const zero = falaFechamentoMes({ fichas: fechadas, nivel: 'Proprietário', lucro: 0 }, '2026-11-02', VALE)!;
    expect(zero).toMatchObject({ humor: 'explicando', texto: 'Outubro fechou sem lucro nem prejuízo.' });
    expect(f.acao?.rotulo).toBe('Ver divisão');
    expect(falaFechamentoMes({ fichas: fechadas, nivel: 'Proprietário', lucro: null }, '2026-11-02', VALE)).toBeNull();
    expect(falaFechamentoMes({ fichas: fechadas, nivel: 'Gerente', lucro: 500 }, '2026-11-02', VALE)).toBeNull();
  });
  it('fichas abertas no mês anterior: variante com ação Ver fichas, também para o gerente e sem precisar de lucro', () => {
    const fs = [...fechadas, ficha({ data: '2026-10-30', situacao: 'PRONTA' }), ficha({ data: '2026-10-31', situacao: 'EM_EDICAO' }), ficha({ data: '2026-10-29', situacao: 'CANCELADA' })];
    const f = falaFechamentoMes({ fichas: fs, nivel: 'Gerente', lucro: null }, '2026-11-01', VALE)!;
    expect(f.texto).toBe('Outubro acabou, mas 2 fichas seguem abertas.');
    expect(f.acao).toEqual({ rotulo: 'Ver fichas', rota: '/app/fichas?mes=10&ano=2026' });
    const uma = falaFechamentoMes({ fichas: [...fechadas, ficha({ data: '2026-10-30', situacao: 'PRONTA' })], nivel: 'Gerente', lucro: null }, '2026-11-01', VALE)!;
    expect(uma.texto).toBe('Outubro acabou, mas 1 ficha segue aberta.');
  });
  it('sem fichas no mês anterior, ou virada de ano', () => {
    expect(falaFechamentoMes({ fichas: [], nivel: 'Proprietário', lucro: 100 }, '2026-11-01', VALE)).toBeNull();
    expect(falaFechamentoMes({ fichas: [ficha({ data: '2026-12-05' })], nivel: 'Proprietário', lucro: 100 }, '2027-01-02', VALE)?.texto).toContain('Dezembro fechou');
  });
});

describe('fala 7: ficha fora do padrão', () => {
  // 2026-11-24 é terça. Amostras: terças anteriores, mesma unidade e turno.
  const terca = (data: string, carros: number, p: Partial<Ficha> = {}) => ficha({ data, totalCarros: carros, ...p });
  const amostras = (n: number, carros = 40) => Array.from({ length: n }, (_, i) => terca(somarDias('2026-11-17', -7 * i), carros));
  const alvo = terca('2026-11-24', 10, { situacao: 'PRONTA' });
  it('menos da metade da média das últimas 8 do mesmo dia da semana: fala', () => {
    const r = fichaForaDoPadrao(alvo, [alvo, ...amostras(8)])!;
    expect(r).toEqual({ carros: 10, media: 40, quando: 'nesta terça-feira' });
    expect(textoForaDoPadrao(r)).toBe('10 carros nesta terça-feira, bem abaixo da média de 40. Vale conferir.');
  });
  it('nunca com menos de 4 amostras (3 não, 4 sim)', () => {
    expect(fichaForaDoPadrao(alvo, [alvo, ...amostras(3)])).toBeNull();
    expect(fichaForaDoPadrao(alvo, [alvo, ...amostras(4)])).not.toBeNull();
  });
  it('exatamente 50% da média não é fora do padrão; só entram as 8 mais recentes', () => {
    expect(fichaForaDoPadrao(terca('2026-11-24', 20), amostras(8))).toBeNull();
    expect(fichaForaDoPadrao(terca('2026-11-24', 19), amostras(8))).not.toBeNull();
    const antigas = [...amostras(8, 40), ...Array.from({ length: 10 }, (_, i) => terca(somarDias('2026-09-01', -7 * i), 1000))];
    expect(fichaForaDoPadrao(alvo, antigas)?.media).toBe(40);
  });
  it('ignora cancelada, outra unidade, outro turno, outro dia da semana e fichas posteriores', () => {
    const ruins = [
      ...amostras(3), terca('2026-11-10', 40, { situacao: 'CANCELADA' }), terca('2026-11-03', 40, { unidadeId: 2 }), terca('2026-10-27', 40, { turno: 'noite' }),
      ficha({ data: '2026-10-21', totalCarros: 40 }), terca('2026-12-01', 40),
    ];
    expect(fichaForaDoPadrao(alvo, ruins)).toBeNull();
    expect(fichaForaDoPadrao({ ...alvo, situacao: 'CANCELADA' }, amostras(8))).toBeNull();
  });
  it('fim de semana usa "neste"; média zero não fala', () => {
    const sab = (data: string, c: number) => ficha({ data, totalCarros: c });
    const dom = ficha({ data: '2026-11-22', totalCarros: 5, situacao: 'PRONTA' });
    const hist = Array.from({ length: 5 }, (_, i) => sab(somarDias('2026-11-15', -7 * i), 30));
    expect(fichaForaDoPadrao(dom, hist)?.quando).toBe('neste domingo');
    expect(fichaForaDoPadrao(dom, Array.from({ length: 5 }, (_, i) => sab(somarDias('2026-11-15', -7 * i), 0)))).toBeNull();
  });
  it('entra no histórico do painel só para PRONTA e só para proprietário e gerente', () => {
    const d: DadosFalas = { fichas: [alvo, ...amostras(8)], unidades: [{ id: 1, nome: 'Shopping' }], pendencias: [], pendenciasCarregadas: true, rascunhos: [] };
    const agora = new Date('2026-11-25T15:00:00Z');
    const falas = gerarFalas(d, 'Gerente', agora).filter((f) => f.numero === 7);
    expect(falas).toHaveLength(1);
    expect(falas[0]).toMatchObject({ canais: ['painel'], prioridade: 1, noPainel: true, acao: { rotulo: 'Ver ficha', rota: `/app/fichas?detalhe=${alvo.id}` } });
    expect(gerarFalas({ ...d, fichas: [{ ...alvo, situacao: 'FECHADA' }, ...amostras(8)] }, 'Gerente', agora).filter((f) => f.numero === 7)).toEqual([]);
    expect(gerarFalas(d, 'Operador', agora).filter((f) => f.numero === 7)).toEqual([]);
  });
});

describe('fala 8: diárias a pagar', () => {
  it('traz quantos manobristas e o valor; só painel; sem dado ou sem valor, nada', () => {
    const f = falaDiarias({ manobristas: 3, valor: 750 }, '2026-11-28', VALE)!;
    expect(f.texto).toMatch(/^Diárias de 3 manobristas a pagar: R\$\s750,00\.$/);
    expect(f).toMatchObject({ canais: ['painel'], prioridade: 2, acao: { rotulo: 'Pagar diárias' }, chave: 'diariasAPagar:2026-11-28' });
    expect(falaDiarias({ manobristas: 1, valor: 80 }, '2026-11-28', VALE)?.texto).toContain('1 manobrista a pagar');
    expect(falaDiarias(null, '2026-11-28', VALE)).toBeNull();
    expect(falaDiarias({ manobristas: 0, valor: 0 }, '2026-11-28', VALE)).toBeNull();
    expect(falaDiarias({ manobristas: 2, valor: 0 }, '2026-11-28', VALE)).toBeNull();
  });
  it('operador nunca recebe (dinheiro)', () => {
    const d: DadosFalas = { fichas: [], unidades: [], pendencias: [], pendenciasCarregadas: true, rascunhos: [], servidor: { conquistas: null, lucroMesAnterior: null, diarias: { manobristas: 2, valor: 100 } } };
    expect(gerarFalas(d, 'Operador', new Date('2026-11-28T15:00:00Z'))).toEqual([]);
    expect(gerarFalas(d, 'Gerente', new Date('2026-11-28T15:00:00Z')).map((f) => f.numero)).toEqual([8]);
  });
});

describe('fala 14: conquistas', () => {
  const minhas = (n: number, responsavelId = 7) => Array.from({ length: n }, () => ficha({ responsavelId }));
  const base = { usuarioId: 7, nivel: 'Gerente' as const, conquistas: null, ditasEm: {} };
  it('100ª ficha lançada pelo próprio usuário (não canceladas); 99 não; de outro usuário não conta', () => {
    expect(falasConquistas({ ...base, fichas: minhas(99) }, '2026-11-28', VALE)).toEqual([]);
    const f = falasConquistas({ ...base, fichas: minhas(100) }, '2026-11-28', VALE);
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ id: 'conquista:fichas:100', texto: 'Sua 100ª ficha lançada.', humor: 'comemorando', chave: 'sempre', prioridade: 4, numero: 14 });
    expect(f[0].acao).toBeUndefined();
    expect(falasConquistas({ ...base, fichas: [...minhas(99), ...minhas(5, 8), ficha({ responsavelId: 7, situacao: 'CANCELADA' })] }, '2026-11-28', VALE)).toEqual([]);
  });
  it('o maior marco alcançado, dentro de 25% de folga', () => {
    expect(falasConquistas({ ...base, fichas: minhas(520) }, '2026-11-28', VALE)[0].texto).toBe('Sua 500ª ficha lançada.');
    expect(falasConquistas({ ...base, fichas: minhas(1001) }, '2026-11-28', VALE)[0].texto).toBe('Sua 1000ª ficha lançada.');
    expect(falasConquistas({ ...base, fichas: minhas(130) }, '2026-11-28', VALE)).toEqual([]);
  });
  it('1x para sempre: já dita some, menos no próprio dia (histórico)', () => {
    const fichas = minhas(100);
    expect(falasConquistas({ ...base, fichas, ditasEm: { 'conquista:fichas:100': '2026-11-20' } }, '2026-11-28', VALE)).toEqual([]);
    expect(falasConquistas({ ...base, fichas, ditasEm: { 'conquista:fichas:100': '2026-11-28' } }, '2026-11-28', VALE)).toHaveLength(1);
  });
  it('conquistas do servidor: só proprietário/gerente e só com o dado verdadeiro', () => {
    const conquistas = { mesAnteriorSemDevolucao: true, diariasMesAnteriorEmDia: true };
    const f = falasConquistas({ ...base, fichas: [], conquistas }, '2026-11-28', VALE);
    expect(f.map((x) => x.texto)).toEqual(['Outubro sem nenhuma ficha devolvida.', 'Diárias de outubro pagas em dia.']);
    expect(f.map((x) => x.id)).toEqual(['conquista:semDevolucao:2026-10', 'conquista:diariasEmDia:2026-10']);
    expect(falasConquistas({ ...base, nivel: 'Operador', fichas: [], conquistas }, '2026-11-28', VALE)).toEqual([]);
    expect(falasConquistas({ ...base, fichas: [], conquistas: { mesAnteriorSemDevolucao: false, diariasMesAnteriorEmDia: true } }, '2026-11-28', VALE)).toHaveLength(1);
    expect(falasConquistas({ ...base, fichas: [], conquistas: null }, '2026-11-28', VALE)).toEqual([]);
  });
  it('operador com 100 fichas recebe a conquista (sem dinheiro)', () => {
    const d: DadosFalas = { fichas: minhas(100), unidades: [], pendencias: [], pendenciasCarregadas: true, rascunhos: [], usuarioId: 7, conquistasDitasEm: {} };
    const falas = gerarFalas(d, 'Operador', new Date('2026-11-28T15:00:00Z'));
    expect(falas.map((f) => f.numero)).toEqual([14]);
    expect(falas[0].texto).not.toMatch(/R\$/);
  });
  it('só vira balão sem P1/P2 no dia; com P1/P2 fica no histórico', () => {
    const agora = new Date('2026-11-28T15:00:00Z');
    const memoria = { ditas: {}, dia: '2026-11-28', baloes: 0, faixas: 0, ultimoEm: 0 };
    const dados = (extra: Partial<DadosFalas> = {}): DadosFalas =>
      ({ fichas: minhas(100), unidades: [{ id: 1, nome: 'Shopping' }], pendencias: [], pendenciasCarregadas: true, rascunhos: [], usuarioId: 7, ...extra });
    const livre = gerarFalas(dados(), 'Gerente', agora);
    expect(decidirBalao({ falas: livre, memoria, agora: agora.getTime(), silenciado: false, canal: 'balao' })?.numero).toBe(14);
    const comRascunho = gerarFalas(dados({ rascunhos: [{ fichaId: null, salvoEm: '2026-11-28T14:05:00Z', unidadeId: 1 }] }), 'Gerente', agora);
    expect(comRascunho.some((f) => f.numero === 14)).toBe(true);
    const escolhida = decidirBalao({ falas: comRascunho, memoria, agora: agora.getTime(), silenciado: false, canal: 'balao' });
    expect(escolhida?.numero).toBe(11);
    // depois de dita a 11, a conquista continua barrada (o dia tem P2)
    const depois = decidirBalao({ falas: comRascunho, memoria: { ...memoria, ditas: { [escolhida!.id]: escolhida!.chave } }, agora: agora.getTime(), silenciado: false, canal: 'balao' });
    expect(depois).toBeNull();
  });
  it('a memória guarda o dia da conquista dita (1x para sempre)', () => {
    localStorage.clear();
    const t = new Date('2026-11-28T15:00:00Z').getTime();
    memoriaServico.registrar(9, { id: 'conquista:fichas:100', chave: 'sempre' }, 'balao', t);
    memoriaServico.registrar(9, { id: 'x', chave: 'dia' }, 'balao', t + 1);
    expect(memoriaServico.ler(9, t + 2).ditasEm).toEqual({ 'conquista:fichas:100': '2026-11-28' });
  });
});

describe('nenhuma fala sai com placeholder vazio', () => {
  it('textos dos builders não têm undefined, null, NaN ou chaves', () => {
    const fs = [ficha({ data: '2026-10-03', totalLiquido: 1000 }), ficha({ data: '2026-11-03', totalLiquido: 1300, responsavelId: 1 })];
    const textos = [
      falaComparacaoMes(fs, '2026-11-10', VALE)?.texto,
      falaFechamentoMes({ fichas: fs, nivel: 'Proprietário', lucro: 90 }, '2026-11-01', VALE)?.texto,
      falaDiarias({ manobristas: 2, valor: 160 }, '2026-11-10', VALE)?.texto,
    ].filter(Boolean) as string[];
    expect(textos.length).toBeGreaterThan(0);
    textos.forEach((t) => expect(t).not.toMatch(SEM_ESQUISITICES));
  });
});
