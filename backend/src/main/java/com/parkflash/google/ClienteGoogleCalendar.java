package com.parkflash.google;

import com.google.api.services.calendar.model.Event;

import java.io.IOException;
import java.util.Optional;

/** Camada fina sobre a API do Google Calendar. Nos testes é substituída por mock; a API real nunca é chamada. */
public interface ClienteGoogleCalendar {

    /** Falso quando a integração está desligada ou sem credencial. */
    boolean ativo();

    /** Cria o evento com o ID dado em {@link Event#getId()} ou, se já existir (mesmo apagado), atualiza. */
    void inserirOuAtualizar(String calendarioId, Event evento) throws IOException;

    /** Apaga o evento. Evento inexistente ou já apagado não é erro. */
    void apagar(String calendarioId, String eventoId) throws IOException;

    /** Busca o evento; vazio se não existir ou estiver apagado. */
    Optional<Event> buscar(String calendarioId, String eventoId) throws IOException;
}
