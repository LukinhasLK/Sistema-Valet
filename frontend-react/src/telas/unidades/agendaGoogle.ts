/** Espelha a validação do backend: vazio, ou ID de agenda (…@group.calendar.google.com) / e-mail @gmail.com, até 255 caracteres. */
const FORMATO = /^[A-Za-z0-9._%+-]+@(group\.calendar\.google\.com|gmail\.com)$/;

export function idAgendaGoogleValido(valor: string): boolean {
  const id = valor.trim();
  return id === '' || (id.length <= 255 && FORMATO.test(id));
}
