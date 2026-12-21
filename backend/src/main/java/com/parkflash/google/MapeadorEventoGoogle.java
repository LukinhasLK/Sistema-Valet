package com.parkflash.google;

import com.google.api.client.util.DateTime;
import com.google.api.services.calendar.model.Event;
import com.google.api.services.calendar.model.EventDateTime;
import com.parkflash.servico.MontadorEventoAgenda.Item;
import com.parkflash.servico.PagamentoManobristaService;

import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;

/** Converte o texto montado do evento/escala em um Event do Google. Sem acesso a banco nem à rede. */
public final class MapeadorEventoGoogle {

    private MapeadorEventoGoogle() {}

    public static Event paraGoogle(TipoItemAgenda tipo, long id, Item item, String urlPublica) {
        String base = urlPublica == null ? "" : urlPublica.replaceAll("/+$", "");
        String descricao = item.descricao() + "\n\nAbrir no Park Flash: " + base + tipo.rota + "?detalhe=" + id;
        return new Event()
                .setId(tipo.idGoogle(id))
                .setSummary(item.titulo())
                .setLocation(item.local())
                .setDescription(descricao)
                .setStatus(item.firme() ? "confirmed" : "tentative")
                .setStart(horario(item.inicio()))
                .setEnd(horario(item.fim()));
    }

    private static EventDateTime horario(LocalDateTime local) {
        ZoneId fuso = PagamentoManobristaService.FUSO_NEGOCIO;
        ZonedDateTime zonado = local.atZone(fuso);
        int deslocamentoMin = zonado.getOffset().getTotalSeconds() / 60;
        return new EventDateTime()
                .setDateTime(new DateTime(false, zonado.toInstant().toEpochMilli(), deslocamentoMin))
                .setTimeZone(fuso.getId());
    }
}
