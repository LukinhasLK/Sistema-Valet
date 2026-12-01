export interface Unidade {
  id: number;
  nome: string;
  endereco: string;
  telefone?: string;
  ativa?: boolean;
  /** ID da agenda do Google desta unidade (opcional; só o proprietário recebe e edita). */
  googleCalendarId?: string | null;
}
