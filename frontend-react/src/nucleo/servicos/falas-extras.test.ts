import type { Ficha } from '../modelos';
import type { Novidade } from '../onboarding/novidades';
import { falaAniversario, falaEventoAmanha, falaNovidade, falaPico, picoDeHoje, primeiraFicha } from './falas-extras';
import { gerarFalas, decidirBalao, type DadosFalas } from './falas';
import { diaSP } from './falas-estado';
import type { PendenciaServidor } from './pendencias';
import { montarItens } from './pendencias';
import { novidadesNaoVistas, novidadesServico, textoDaNovidade, useNovidadesVistas } from './novidades-vistas';

const VALIDA = Date.now() + 1e7;
// 2026-12-04 é sexta-feira; 09h em São Paulo.
const SEXTA_MANHA = new Date('2026-12-04T12:00:00Z');
const SEXTA_TARDE = new Date('2026-12-04T18:00:00Z');

let seq = 0;
const ficha = (p: Partial<Ficha>): Ficha => ({
  id: ++seq, data: '2026-11-27', unidadeId: 1, turno: 'dia', fichaInicio: 1, fichaFim: 11, fichasCanceladas: 0, totalCarros: 10,
  valorDinheiro: 100, valorCartao: 0, taxaMaquininha: 2, manobristas: [], despesasAdicionais: [], totalBruto: 100, totalLiquido: 80,
  situacao: 'FECHADA', ...p,
});

describe('fala 9: evento de amanhã sem escala', () => {
  const evento: PendenciaServidor = {
    id: 'eventoAmanhaSemEscala', tipo: 'eventoAmanhaSemEscala', nivel: 'INFO', quantidade: 2, rota: '/app/escalas',
    proximoNome: 'Casamento', proximaUnidade: 'Shopping', proximaHora: '18:30', proximoId: 7,
  };
  it('monta o texto com evento, unidade e hora, 1x por evento, com "Ver agenda"', () => {
    const f = falaEventoAmanha([evento], true, VALIDA)!;
    expect(f.texto).toBe('Amanhã: Casamento em Shopping, 18:30. Já combinou a equipe?');
    expect(f.acao).toEqual({ rotulo: 'Ver agenda', rota: '/app/escalas' });
    expect(f.id).toBe('eventoAmanha:7');
    expect(f.chave).toBe('evento:7');
    expect(f.prioridade).toBe(2);
  });
  it('sem dado completo (ou antes das pendências chegarem) não fala, e não vira item da lista', () => {
    expect(falaEventoAmanha([evento], false, VALIDA)).toBeNull();
    expect(falaEventoAmanha([{ ...evento, proximoNome: undefined }], true, VALIDA)).toBeNull();
    expect(falaEventoAmanha([], true, VALIDA)).toBeNull();
    expect(montarItens({ servidor: [evento], rascunhos: [], semConexao: false })).toEqual([]);
  });
  it('só para proprietário e gerente; depois de dita, o balão não repete', () => {
    const d: DadosFalas = { fichas: [], unidades: [], pendencias: [evento], pendenciasCarregadas: true, rascunhos: [] };
    expect(gerarFalas(d, 'Gerente', SEXTA_MANHA).some((f) => f.numero === 9)).toBe(true);
    expect(gerarFalas(d, 'Operador', SEXTA_MANHA).some((f) => f.numero === 9)).toBe(false);
    const f = falaEventoAmanha([evento], true, VALIDA)!;
    const memoria = { ditas: { [f.id]: f.chave }, dia: diaSP(SEXTA_MANHA), baloes: 0, faixas: 0, ultimoEm: 0 };
    expect(decidirBalao({ falas: [f], memoria, agora: SEXTA_MANHA.getTime(), silenciado: false, canal: 'balao' })).toBeNull();
  });
});

describe('fala 15: aniversário de uso', () => {
  it('no dia, com 1 ano ou mais: "Hoje faz {n} ano(s)"', () => {
    expect(falaAniversario('2025-12-04', '2026-12-04', VALIDA)!.texto).toBe('Hoje faz 1 ano de Park Flash.');
    expect(falaAniversario('2023-12-04', '2026-12-04', VALIDA)!.texto).toBe('Hoje faz 3 anos de Park Flash.');
  });
  it('primeira ficha com menos de 1 ano, outro dia ou sem ficha: nada', () => {
    expect(falaAniversario('2026-12-04', '2026-12-04', VALIDA)).toBeNull();
    expect(falaAniversario('2026-06-04', '2026-12-04', VALIDA)).toBeNull();
    expect(falaAniversario('2025-12-05', '2026-12-04', VALIDA)).toBeNull();
    expect(falaAniversario(null, '2026-12-04', VALIDA)).toBeNull();
  });
  it('29/02 comemora em 28/02 nos anos comuns', () => {
    expect(falaAniversario('2024-02-29', '2027-02-28', VALIDA)).not.toBeNull();
    expect(falaAniversario('2024-02-29', '2028-02-28', VALIDA)).toBeNull();
    expect(falaAniversario('2024-02-29', '2028-02-29', VALIDA)).not.toBeNull();
  });
  it('primeira ficha ignora canceladas e, para o operador, só conta as dele', () => {
    const fs = [ficha({ data: '2024-01-01', situacao: 'CANCELADA' }), ficha({ data: '2025-12-04', responsavelId: 9 }), ficha({ data: '2024-05-05', responsavelId: 3 })];
    expect(primeiraFicha(fs, 'Proprietário', 1)).toBe('2024-05-05');
    expect(primeiraFicha(fs, 'Operador', 9)).toBe('2025-12-04');
    expect(primeiraFicha(fs, 'Operador', 77)).toBeNull();
  });
});

describe('fala 15: dia cheio da unidade', () => {
  // Sextas (cheias) e quintas das 8 semanas antes de 2026-12-04.
  const dia = (data: string, carros: number, unidadeId = 1) => ficha({ data, totalCarros: carros, unidadeId });
  const sextas = ['2026-11-27', '2026-11-20', '2026-11-13', '2026-11-06'];
  const quintas = ['2026-11-26', '2026-11-19', '2026-11-12', '2026-11-05'];
  const cheio = [...sextas.map((d) => dia(d, 60)), ...quintas.map((d) => dia(d, 20))];
  it('sexta com a maior média e 4 amostras: fala só de manhã', () => {
    expect(picoDeHoje(cheio, '2026-12-04')).toEqual({ unidadeId: 1, dia: 5, media: 60 });
    const unid = [{ id: 1, nome: 'Shopping' }];
    expect(falaPico(cheio, unid, '2026-12-04', SEXTA_MANHA, VALIDA)!.texto).toBe('Sexta-feira costuma ser cheio em Shopping: 60 carros.');
    expect(falaPico(cheio, unid, '2026-12-04', SEXTA_MANHA, VALIDA)!.canais).toEqual(['painel']);
    expect(falaPico(cheio, unid, '2026-12-04', SEXTA_TARDE, VALIDA)).toBeNull();
  });
  it('com menos de 4 amostras no dia de hoje, nada', () => {
    expect(picoDeHoje([...sextas.slice(0, 3).map((d) => dia(d, 60)), ...quintas.map((d) => dia(d, 20))], '2026-12-04')).toBeNull();
  });
  it('sem outro dia da semana para comparar, ou sem ser o maior, nada', () => {
    expect(picoDeHoje(sextas.map((d) => dia(d, 60)), '2026-12-04')).toBeNull();
    expect(picoDeHoje([...sextas.map((d) => dia(d, 10)), ...quintas.map((d) => dia(d, 20))], '2026-12-04')).toBeNull();
    expect(picoDeHoje([...sextas.map((d) => dia(d, 20)), ...quintas.map((d) => dia(d, 20))], '2026-12-04')).toBeNull();
  });
  it('canceladas não contam e o operador não recebe a fala', () => {
    const canc = cheio.map((f) => ({ ...f, situacao: 'CANCELADA' as const }));
    expect(picoDeHoje(canc, '2026-12-04')).toBeNull();
    const d: DadosFalas = { fichas: cheio, unidades: [{ id: 1, nome: 'Shopping' }], pendencias: [], pendenciasCarregadas: true, rascunhos: [] };
    expect(gerarFalas(d, 'Gerente', SEXTA_MANHA).some((f) => f.id === 'pico:1')).toBe(true);
    expect(gerarFalas(d, 'Operador', SEXTA_MANHA).some((f) => f.id === 'pico:1')).toBe(false);
  });
});

describe('fala 16: novidades', () => {
  const base: Novidade[] = [
    { id: 'a', data: '2026-11-20', texto: 'Novo: antiga.', niveis: 'todos' },
    { id: 'b', data: '2026-11-28', texto: 'Novo: nova da gestão.', rota: '/app/eventos', niveis: ['Proprietário', 'Gerente'] },
    { id: 'c', data: '2026-11-27', texto: 'Sem prefixo.', rota: '/app/divisao-lucro', niveis: ['Proprietário'] },
  ];
  beforeEach(() => { localStorage.clear(); useNovidadesVistas.setState({ mapa: {} }); });
  it('filtra por nível e pelas já vistas, da mais nova para a mais antiga', () => {
    expect(novidadesNaoVistas('Gerente', [], base).map((n) => n.id)).toEqual(['b', 'a']);
    expect(novidadesNaoVistas('Proprietário', [], base).map((n) => n.id)).toEqual(['b', 'c', 'a']);
    expect(novidadesNaoVistas('Operador', [], base).map((n) => n.id)).toEqual(['a']);
    expect(novidadesNaoVistas('Gerente', ['b'], base).map((n) => n.id)).toEqual(['a']);
    expect(novidadesNaoVistas(null, [], base)).toEqual([]);
  });
  it('texto: "Novo: …" sem duplicar o prefixo e "E mais N." quando há outras', () => {
    expect(textoDaNovidade(novidadesNaoVistas('Gerente', [], base))).toBe('Novo: nova da gestão. E mais 1.');
    expect(textoDaNovidade([base[2]])).toBe('Novo: Sem prefixo.');
    expect(textoDaNovidade([])).toBeNull();
  });
  it('a fala é P4, com link só se o nível pode abrir a tela', () => {
    const f = falaNovidade(novidadesNaoVistas('Gerente', [], base), 'Gerente', VALIDA)!;
    expect(f.prioridade).toBe(4);
    expect(f.acao).toEqual({ rotulo: 'Ver como funciona', rota: '/app/eventos' });
    expect(f.chave).toBe('novidade:b');
    expect(falaNovidade([base[2]], 'Gerente', VALIDA)!.acao).toBeUndefined();
    expect(falaNovidade([], 'Gerente', VALIDA)).toBeNull();
  });
  it('marcar como vistas persiste por usuário e some da lista', () => {
    novidadesServico.marcarVistas(5, ['b', 'a']);
    expect(novidadesNaoVistas('Gerente', useNovidadesVistas.getState().mapa[5], base)).toEqual([]);
    expect(novidadesNaoVistas('Gerente', useNovidadesVistas.getState().mapa[6], base)).toHaveLength(2);
    expect(JSON.parse(localStorage.getItem('parkflash.v3.novidadesVistas')!)).toEqual({ 5: ['b', 'a'] });
  });
  it('P4 não vira balão se o dia já tem fala P1/P2; sem elas, vira', () => {
    const nova = falaNovidade(novidadesNaoVistas('Gerente', [], base), 'Gerente', VALIDA)!;
    const urgente = falaEventoAmanha([{ id: 'e', tipo: 'eventoAmanhaSemEscala', nivel: 'INFO', quantidade: 1, rota: '/app/escalas', proximoNome: 'X', proximaUnidade: 'Y', proximaHora: '10:00', proximoId: 1 }], true, VALIDA)!;
    const memoria = { ditas: { [urgente.id]: urgente.chave }, dia: diaSP(), baloes: 0, faixas: 0, ultimoEm: 0 };
    const agora = Date.now();
    expect(decidirBalao({ falas: [nova, urgente], memoria, agora, silenciado: false, canal: 'balao' })).toBeNull();
    expect(decidirBalao({ falas: [nova], memoria, agora, silenciado: false, canal: 'balao' })?.id).toBe('novidade');
  });
});
