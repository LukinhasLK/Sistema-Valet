package com.parkflash.google;

import com.google.api.client.googleapis.json.GoogleJsonResponseException;
import com.google.api.client.http.HttpRequestInitializer;
import com.google.api.client.http.javanet.NetHttpTransport;
import com.google.api.client.json.gson.GsonFactory;
import com.google.api.services.calendar.Calendar;
import com.google.api.services.calendar.CalendarScopes;
import com.google.api.services.calendar.model.Event;
import com.google.auth.http.HttpCredentialsAdapter;
import com.google.auth.oauth2.GoogleCredentials;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Optional;

/** Implementação real: service account lida de um arquivo JSON, escopo só de eventos. */
public class ClienteGoogleCalendarReal implements ClienteGoogleCalendar {

    private final Calendar calendar;

    ClienteGoogleCalendarReal(Calendar calendar) {
        this.calendar = calendar;
    }

    static ClienteGoogleCalendarReal criar(Path arquivo) throws Exception {
        GoogleCredentials credenciais;
        try (InputStream in = Files.newInputStream(arquivo)) {
            credenciais = GoogleCredentials.fromStream(in).createScoped(List.of(CalendarScopes.CALENDAR_EVENTS));
        }
        HttpRequestInitializer http = new HttpCredentialsAdapter(credenciais);
        var calendar = new Calendar.Builder(new NetHttpTransport(), GsonFactory.getDefaultInstance(), http)
                .setApplicationName("Park Flash").build();
        return new ClienteGoogleCalendarReal(calendar);
    }

    @Override public boolean ativo() { return true; }

    @Override
    public void inserirOuAtualizar(String calendarioId, Event evento) throws IOException {
        try {
            calendar.events().update(calendarioId, evento.getId(), evento).execute();
        } catch (GoogleJsonResponseException e) {
            if (e.getStatusCode() != 404) throw e;
            try {
                calendar.events().insert(calendarioId, evento).execute();
            } catch (GoogleJsonResponseException conflito) {
                // Outra execução criou entre o update e o insert: atualiza.
                if (conflito.getStatusCode() != 409) throw conflito;
                calendar.events().update(calendarioId, evento.getId(), evento).execute();
            }
        }
    }

    @Override
    public void apagar(String calendarioId, String eventoId) throws IOException {
        try {
            calendar.events().delete(calendarioId, eventoId).execute();
        } catch (GoogleJsonResponseException e) {
            if (e.getStatusCode() != 404 && e.getStatusCode() != 410) throw e; // já não existe
        }
    }

    @Override
    public Optional<Event> buscar(String calendarioId, String eventoId) throws IOException {
        try {
            Event evento = calendar.events().get(calendarioId, eventoId).execute();
            return "cancelled".equals(evento.getStatus()) ? Optional.empty() : Optional.of(evento);
        } catch (GoogleJsonResponseException e) {
            if (e.getStatusCode() == 404 || e.getStatusCode() == 410) return Optional.empty();
            throw e;
        }
    }
}
