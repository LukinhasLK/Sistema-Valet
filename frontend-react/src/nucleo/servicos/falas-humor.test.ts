import type { Ficha } from '../modelos';
import { gerarFalas, limitarComemoracao, type DadosFalas } from './falas';
import type { Fala } from './falas-estado';
import { falaAniversario, falaEventoAmanha, falaNovidade } from './falas-extras';
import { falaFechamentoMes, falasConquistas, falasForaDoPadrao } from './falas-mes';

/** Catálogo de emoções: cada fala com o humor (e o gesto) da tabela. */

const VALE = Date.now() + 1e7;
const FESTA = ['feliz', 'comemorando', 'orgulhoso'];

let seq = 0;
const ficha = (p: Partial<Ficha>): Ficha => ({
  id: ++seq, data: '2026-11-27', unidadeId: 1, turno: 'dia', fichaInicio: 1, fichaFim: 11, fichasCanceladas: 0, totalCarros: 10,
  valorDinheiro: 100, valorCartao: 0, taxaMaquininha: 2, manobristas: [], despesasAdicionais: [], totalBruto: 100, totalLiquido: 80,
  situacao: 'FECHADA', ...p,
});

describe('humor e gesto de cada fala', () => {
  it('evento amanhã sem escala: pensando e encolhe (texto atual)', () => {
    const f = falaEventoAmanha([{
      id: 'e', tipo: 'eventoAmanhaSemEscala', nivel: 'ATENCAO', quantidade: 1, rota: '/app/escalas',
      proximoNome: 'Casamento', proximaUnidade: 'Shopping', proximaHora: '18:30', proximoId: 9,
    }], true, VALE)!;
    expect(f).toMatchObject({ humor: 'pensando', gesto: 'encolher', texto: 'Amanhã: Casamento em Shopping, 18:30. Já combinou a equipe?' });
  });

  it('aniversário de uso: feliz com pulinho (não comemorando)', () => {
    expect(falaAniversario('2025-11-28', '2026-11-28', VALE)).toMatchObject({ humor: 'feliz', gesto: 'pulinho' });
  });

  it('novidade: curioso com pulinho ("Novo: …"); surpreso fica só para urgência', () => {
    const f = falaNovidade([{ id: 'n1', data: '2026-11-28', texto: 'Novo: Corrigir data.', niveis: 'todos' }], 'Gerente', VALE)!;
    expect(f).toMatchObject({ humor: 'curioso', gesto: 'pulinho', texto: 'Novo: Corrigir data.' });
  });

  it('ficha fora do padrão: curioso (texto atual)', () => {
    // Quatro sextas com 40 carros e uma sexta PRONTA com 10.
    const sextas = ['2026-10-30', '2026-11-06', '2026-11-13', '2026-11-20'].map((data) => ficha({ data, totalCarros: 40 }));
    const fora = ficha({ data: '2026-11-27', totalCarros: 10, situacao: 'PRONTA' });
    const [f] = falasForaDoPadrao([...sextas, fora], VALE);
    expect(f).toMatchObject({ humor: 'curioso', texto: '10 carros nesta sexta-feira, bem abaixo da média de 40. Vale conferir.' });
  });

  it('fechamento com fichas abertas: aponta (texto atual)', () => {
    const f = falaFechamentoMes({ fichas: [ficha({ data: '2026-10-10', situacao: 'PRONTA' })], nivel: 'Gerente', lucro: null }, '2026-11-01', VALE)!;
    expect(f).toMatchObject({ humor: 'apontando', texto: 'Outubro acabou, mas 1 ficha segue aberta.' });
  });

  it('conquistas: 100ª ficha e mês sem devolução comemoram; diárias em dia é orgulhoso com espichada', () => {
    const fichas = Array.from({ length: 100 }, () => ficha({ responsavelId: 7 }));
    const falas = falasConquistas({
      fichas, usuarioId: 7, nivel: 'Proprietário', ditasEm: {},
      conquistas: { mesAnteriorSemDevolucao: true, diariasMesAnteriorEmDia: true },
    }, '2026-11-28', VALE);
    const porId = Object.fromEntries(falas.map((f) => [f.id, f]));
    expect(porId['conquista:fichas:100'].humor).toBe('comemorando');
    expect(porId['conquista:semDevolucao:2026-10'].humor).toBe('comemorando');
    expect(porId['conquista:diariasEmDia:2026-10']).toMatchObject({ humor: 'orgulhoso', gesto: 'espichar', texto: 'Diárias de outubro pagas em dia.' });
  });
});

describe('comemorando no máximo uma vez por dia', () => {
  const fala = (id: string, humor: Fala['humor'] = 'comemorando'): Fala => ({
    id, numero: 14, canais: ['balao', 'painel'], prioridade: 4, noPainel: true, humor, texto: id, chave: 'sempre', validaAte: VALE,
  });

  it('fica só a primeira; as outras do dia viram feliz (sem o pulo)', () => {
    const saida = limitarComemoracao([fala('a'), fala('b'), fala('c', 'explicando')], {}, '2026-11-28');
    expect(saida.map((f) => f.humor)).toEqual(['comemorando', 'feliz', 'explicando']);
  });

  it('a que já comemorou hoje continua sendo a única (a nova do dia não comemora de novo)', () => {
    const saida = limitarComemoracao([fala('nova'), fala('jaDita')], { jaDita: '2026-11-28' }, '2026-11-28');
    expect(saida.find((f) => f.id === 'jaDita')?.humor).toBe('comemorando');
    expect(saida.find((f) => f.id === 'nova')?.humor).toBe('feliz');
  });

  it('em gerarFalas: 100ª ficha + mês sem devolução no mesmo dia = um comemorando só', () => {
    const fichas = Array.from({ length: 100 }, () => ficha({ responsavelId: 7, data: '2026-11-20' }));
    const d: DadosFalas = {
      fichas, unidades: [{ id: 1, nome: 'Shopping' }], pendencias: [], pendenciasCarregadas: true, rascunhos: [], usuarioId: 7,
      servidor: { conquistas: { mesAnteriorSemDevolucao: true, diariasMesAnteriorEmDia: false }, lucroMesAnterior: null, diarias: null },
    };
    const falas = gerarFalas(d, 'Gerente', new Date('2026-11-28T15:00:00Z'));
    expect(falas.filter((f) => f.numero === 14)).toHaveLength(2);
    expect(falas.filter((f) => f.humor === 'comemorando')).toHaveLength(1);
  });
});

describe('prejuízo nunca é festa', () => {
  it('dia ruim, unidade no negativo e fechamento com prejuízo: pensando e encolhe', () => {
    // Shopping no negativo de 24 a 27/11 (sábado 28 é hoje) e outubro fechado com prejuízo.
    const fichas = [
      ...['2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27'].map((data) => ficha({ data, totalLiquido: -50 })),
      ficha({ data: '2026-10-10' }),
    ];
    const d: DadosFalas = {
      fichas, unidades: [{ id: 1, nome: 'Shopping' }], pendencias: [], pendenciasCarregadas: true, rascunhos: [], usuarioId: 1,
      servidor: { conquistas: null, lucroMesAnterior: -300, diarias: null },
    };
    const falas = gerarFalas(d, 'Proprietário', new Date('2026-11-28T15:00:00Z'));
    const resumo = falas.find((f) => f.numero === 1)!;
    const negativa = falas.find((f) => f.numero === 5)!;
    expect(resumo).toMatchObject({ humor: 'pensando', gesto: 'encolher' });
    expect(negativa).toMatchObject({ humor: 'pensando', gesto: 'encolher' });
    const prejuizo = falaFechamentoMes({ fichas, nivel: 'Proprietário', lucro: -300 }, '2026-11-02', VALE)!;
    for (const f of [resumo, negativa, prejuizo]) {
      expect(FESTA).not.toContain(f.humor);
      expect(f.gesto).not.toBe('pulinho');
      expect(f.gesto).not.toBe('espichar');
    }
  });
});
