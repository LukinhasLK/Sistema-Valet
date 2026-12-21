package com.parkflash.google;

import com.google.api.services.calendar.model.Event;

import java.util.Optional;

/** Não faz nada: usado quando a integração está desligada ou sem arquivo de credencial. */
public class ClienteGoogleCalendarDesligado implements ClienteGoogleCalendar {

    @Override public boolean ativo() { return false; }
    @Override public void inserirOuAtualizar(String calendarioId, Event evento) { }
    @Override public void apagar(String calendarioId, String eventoId) { }
    @Override public Optional<Event> buscar(String calendarioId, String eventoId) { return Optional.empty(); }
}
