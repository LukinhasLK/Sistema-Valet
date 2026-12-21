package com.parkflash.google;

/** Publicado pelo AgendaService ao salvar/cancelar; o Google é atualizado só depois do commit. */
public record ItemAgendaAlterado(TipoItemAgenda tipo, long id) {
}
