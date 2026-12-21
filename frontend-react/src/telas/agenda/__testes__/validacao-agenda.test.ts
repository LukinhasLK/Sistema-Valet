import { describe, expect, it } from 'vitest';
import type { Escala, Evento } from '../../../nucleo/servicos/agenda';
import { faltasEscala, faltasEvento } from '../validacao-agenda';

const evento: Evento = {
  unidadeId: 1, inicio: '2026-12-05T08:00', fim: '2026-12-05T12:00', nome: 'Casamento', contratante: 'Ana', local: 'Salão',
  responsavel: 'Bia', situacao: 'PLANEJADO', veiculosPrevistos: 0, capacidade: 0, equipePrevista: 0,
  valorContratado: null, despesasPrevistas: null, observacoes: '',
};
const escala: Escala = {
  unidadeId: 1, eventoId: null, inicio: '2026-12-05T08:00', fim: '2026-12-05T16:00', responsavel: 'Bia', situacao: 'PLANEJADA',
  observacoes: '', manobristaIds: [7],
};
const campos = (faltas: [string, string][]) => faltas.map(([campo]) => campo);

describe('faltasEvento', () => {
  it('evento completo não tem falta (zeros e valores vazios são aceitos)', () => {
    expect(faltasEvento(evento)).toEqual([]);
  });

  it('lista os obrigatórios vazios na ordem da tela, com mensagem', () => {
    const faltas = faltasEvento({ ...evento, nome: '  ', local: '', unidadeId: null, inicio: '', responsavel: '', capacidade: null as unknown as number });
    expect(campos(faltas)).toEqual(['nome', 'local', 'unidade', 'inicio', 'responsavel', 'capacidade']);
    expect(faltas[0][1]).toBe('Informe o nome do evento.');
  });

  it('acusa fim antes do início e valores negativos', () => {
    expect(faltasEvento({ ...evento, fim: '2026-12-05T07:00' })).toEqual([['fim', 'O fim precisa ser depois do início.']]);
    expect(campos(faltasEvento({ ...evento, valorContratado: -1, despesasPrevistas: -5 }))).toEqual(['valor', 'despesas']);
  });
});

describe('faltasEscala', () => {
  it('pede unidade, horário, responsável e pelo menos um manobrista', () => {
    expect(faltasEscala(escala)).toEqual([]);
    expect(campos(faltasEscala({ ...escala, unidadeId: null, inicio: '', fim: '', responsavel: '', manobristaIds: [] })))
      .toEqual(['unidade', 'inicio', 'fim', 'responsavel', 'manobristas']);
  });
});
