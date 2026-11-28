import { describe, expect, it } from 'vitest';
import { idAgendaGoogleValido } from './agendaGoogle';

describe('idAgendaGoogleValido', () => {
  it('aceita vazio, ID de agenda e gmail', () => {
    expect(idAgendaGoogleValido('')).toBe(true);
    expect(idAgendaGoogleValido('  ')).toBe(true);
    expect(idAgendaGoogleValido('abc123@group.calendar.google.com')).toBe(true);
    expect(idAgendaGoogleValido('pessoa.teste@gmail.com')).toBe(true);
  });

  it('recusa link, outro domínio e texto solto', () => {
    expect(idAgendaGoogleValido('agenda')).toBe(false);
    expect(idAgendaGoogleValido('https://calendar.google.com/x')).toBe(false);
    expect(idAgendaGoogleValido('a@outro.com')).toBe(false);
    expect(idAgendaGoogleValido(`${'a'.repeat(250)}@gmail.com`)).toBe(false);
  });
});
