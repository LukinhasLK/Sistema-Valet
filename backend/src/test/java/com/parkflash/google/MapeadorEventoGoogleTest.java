package com.parkflash.google;

import com.google.api.services.calendar.model.Event;
import com.parkflash.servico.MontadorEventoAgenda;
import com.parkflash.servico.MontadorEventoAgenda.EscalaAgenda;
import com.parkflash.servico.MontadorEventoAgenda.EventoAgenda;
import org.junit.jupiter.api.Test;

import java.time.LocalDateTime;
import java.util.List;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;

class MapeadorEventoGoogleTest {

    private static final Pattern ID_VALIDO_NO_GOOGLE = Pattern.compile("[a-v0-9]{5,1024}");

    private final EventoAgenda evento = new EventoAgenda(42, "Casamento", "Maria", "Salão Azul",
            LocalDateTime.of(2030, 7, 20, 18, 0), LocalDateTime.of(2030, 7, 21, 2, 0), "João", "CONFIRMADO",
            "Entrada pelos fundos", 80, 4, "Matriz");

    @Test
    void eventoViraEventDoGoogleComTituloLocalFusoEDescricaoComLink() {
        Event e = MapeadorEventoGoogle.paraGoogle(TipoItemAgenda.EVENTO, 42, MontadorEventoAgenda.evento(evento),
                "https://hitmanpark.com/");

        assertThat(e.getId()).isEqualTo("parkflashevento42");
        assertThat(e.getSummary()).isEqualTo("Evento: Casamento");
        assertThat(e.getLocation()).isEqualTo("Salão Azul");
        assertThat(e.getStatus()).isEqualTo("confirmed");
        assertThat(e.getDescription())
                .contains("Contratante: Maria", "Unidade: Matriz", "Entrada pelos fundos")
                .endsWith("Abrir no Park Flash: https://hitmanpark.com/app/eventos?detalhe=42");
        // 18h em São Paulo (UTC-3) = 21h UTC; o fuso do negócio acompanha o horário.
        assertThat(e.getStart().getTimeZone()).isEqualTo("America/Sao_Paulo");
        assertThat(e.getStart().getDateTime().getValue()).isEqualTo(java.time.Instant.parse("2030-07-20T21:00:00Z").toEpochMilli());
        assertThat(e.getStart().getDateTime().getTimeZoneShift()).isEqualTo(-180);
        assertThat(e.getEnd().getDateTime().getValue()).isEqualTo(java.time.Instant.parse("2030-07-21T05:00:00Z").toEpochMilli());
    }

    @Test
    void escalaUsaEquipeLocalDoEventoELinkDeEscalas() {
        var escala = new EscalaAgenda(7, LocalDateTime.of(2030, 7, 20, 17, 0), LocalDateTime.of(2030, 7, 21, 1, 0),
                "João", "PLANEJADA", null, "Matriz", "Casamento", "Salão Azul", List.of("Ana", "Bruno"));
        Event e = MapeadorEventoGoogle.paraGoogle(TipoItemAgenda.ESCALA, 7, MontadorEventoAgenda.escala(escala),
                "https://hitmanpark.com");

        assertThat(e.getId()).isEqualTo("parkflashescala7");
        assertThat(e.getSummary()).isEqualTo("Escala: Casamento");
        assertThat(e.getLocation()).isEqualTo("Salão Azul");
        assertThat(e.getStatus()).isEqualTo("tentative");
        assertThat(e.getDescription()).contains("Equipe: Ana, Bruno")
                .endsWith("Abrir no Park Flash: https://hitmanpark.com/app/escalas?detalhe=7");
    }

    @Test
    void escalaSemEventoUsaNomeDaUnidadeComoTituloELocal() {
        var escala = new EscalaAgenda(8, LocalDateTime.of(2030, 1, 5, 9, 0), LocalDateTime.of(2030, 1, 5, 17, 0),
                "João", "CONFIRMADA", null, "Matriz", null, null, List.of());
        Event e = MapeadorEventoGoogle.paraGoogle(TipoItemAgenda.ESCALA, 8, MontadorEventoAgenda.escala(escala), "https://x.com");
        assertThat(e.getSummary()).isEqualTo("Escala: Matriz");
        assertThat(e.getLocation()).isEqualTo("Matriz");
    }

    @Test
    void idEstavelRespeitaOFormatoBase32hexDoGoogle() {
        assertThat(TipoItemAgenda.EVENTO.idGoogle(1)).matches(ID_VALIDO_NO_GOOGLE).isEqualTo(TipoItemAgenda.EVENTO.idGoogle(1));
        assertThat(TipoItemAgenda.ESCALA.idGoogle(123456789L)).matches(ID_VALIDO_NO_GOOGLE);
        assertThat(TipoItemAgenda.EVENTO.idGoogle(1)).isNotEqualTo(TipoItemAgenda.ESCALA.idGoogle(1));
    }
}
