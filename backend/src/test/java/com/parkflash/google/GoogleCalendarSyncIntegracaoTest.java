package com.parkflash.google;

import com.google.api.services.calendar.model.Event;
import com.parkflash.seguranca.AcessoUnidades;
import com.parkflash.servico.AgendaService;
import com.parkflash.servico.UnidadeService;
import com.parkflash.web.dto.AgendaDto;
import com.parkflash.web.dto.UnidadeDto;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.context.event.ApplicationEvents;
import org.springframework.test.context.event.RecordApplicationEvents;
import org.springframework.transaction.annotation.Transactional;

import java.io.IOException;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.*;

/** O Google nunca é chamado: o cliente é um mock. Os métodos de sincronização rodam direto, sem @Async. */
@SpringBootTest
@Transactional
@RecordApplicationEvents
@TestPropertySource(properties = "spring.datasource.url=jdbc:h2:mem:parkflash-google;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DEFAULT_NULL_ORDERING=HIGH")
class GoogleCalendarSyncIntegracaoTest {

    private static final String AGENDA_A = "matriz@group.calendar.google.com";
    private static final String AGENDA_B = "filial@group.calendar.google.com";

    @MockitoBean ClienteGoogleCalendar google;
    @Autowired GoogleCalendarSync sync;
    @Autowired UnidadeService unidadesServico;
    @Autowired AgendaService agenda;
    @Autowired JdbcClient jdbc;
    @Autowired ApplicationEvents eventosRegistrados;

    @BeforeEach
    void ligar() {
        when(google.ativo()).thenReturn(true);
        jdbc.sql("UPDATE unidade SET google_calendar_id = :a WHERE id = 1").param("a", AGENDA_A).update();
        jdbc.sql("UPDATE unidade SET google_calendar_id = NULL WHERE id = 2").update();
    }

    private long novoEvento(long unidade) {
        jdbc.sql("""
                INSERT INTO evento (unidade_id, nome, contratante, local, inicio, fim, veiculos_previstos, capacidade,
                    equipe_prevista, responsavel, situacao)
                VALUES (:u, 'Festa', 'Ana', 'Salão', '2031-05-10 18:00:00', '2031-05-10 23:00:00', 10, 20, 2, 'Rui', 'CONFIRMADO')
                """).param("u", unidade).update();
        return jdbc.sql("SELECT MAX(id) FROM evento").query(Long.class).single();
    }

    private String coluna(String tabela, String coluna, long id) {
        return jdbc.sql("SELECT " + coluna + " FROM " + tabela + " WHERE id = :id").param("id", id).query(String.class).optional().orElse(null);
    }

    private boolean pendente(String tabela, long id) {
        return jdbc.sql("SELECT google_pendente FROM " + tabela + " WHERE id = :id").param("id", id).query(Boolean.class).single();
    }

    @Test
    void criaNoGoogleEGuardaIdEAgendaPublicada() throws Exception {
        long id = novoEvento(1);
        assertThat(sync.sincronizar(TipoItemAgenda.EVENTO, id)).isTrue();

        ArgumentCaptor<Event> evento = ArgumentCaptor.forClass(Event.class);
        verify(google).inserirOuAtualizar(eq(AGENDA_A), evento.capture());
        assertThat(evento.getValue().getId()).isEqualTo("parkflashevento" + id);
        assertThat(evento.getValue().getSummary()).isEqualTo("Evento: Festa");
        assertThat(coluna("evento", "google_event_id", id)).isEqualTo("parkflashevento" + id);
        assertThat(coluna("evento", "google_calendar_publicado", id)).isEqualTo(AGENDA_A);
        assertThat(pendente("evento", id)).isFalse();
    }

    @Test
    void cancelarApagaDoGoogle() throws Exception {
        long id = novoEvento(1);
        sync.sincronizar(TipoItemAgenda.EVENTO, id);
        jdbc.sql("UPDATE evento SET situacao = 'CANCELADO' WHERE id = :id").param("id", id).update();

        assertThat(sync.sincronizar(TipoItemAgenda.EVENTO, id)).isTrue();

        verify(google).apagar(AGENDA_A, "parkflashevento" + id);
        assertThat(coluna("evento", "google_event_id", id)).isNull();
        assertThat(coluna("evento", "google_calendar_publicado", id)).isNull();
    }

    @Test
    void trocarDeUnidadeApagaDaAntigaECriaNaNova() throws Exception {
        jdbc.sql("UPDATE unidade SET google_calendar_id = :b WHERE id = 2").param("b", AGENDA_B).update();
        long id = novoEvento(1);
        sync.sincronizar(TipoItemAgenda.EVENTO, id);
        jdbc.sql("UPDATE evento SET unidade_id = 2 WHERE id = :id").param("id", id).update();

        sync.sincronizar(TipoItemAgenda.EVENTO, id);

        verify(google).apagar(AGENDA_A, "parkflashevento" + id);
        verify(google).inserirOuAtualizar(eq(AGENDA_B), any(Event.class));
        assertThat(coluna("evento", "google_calendar_publicado", id)).isEqualTo(AGENDA_B);
    }

    @Test
    void unidadeSemAgendaNaoChamaOGoogleEApagaDaAntigaSeJaEstavaPublicado() throws Exception {
        long semAgenda = novoEvento(2);
        sync.sincronizar(TipoItemAgenda.EVENTO, semAgenda);
        verify(google, never()).inserirOuAtualizar(any(), any());
        verify(google, never()).apagar(any(), any());

        long id = novoEvento(1);
        sync.sincronizar(TipoItemAgenda.EVENTO, id);
        jdbc.sql("UPDATE evento SET unidade_id = 2 WHERE id = :id").param("id", id).update();
        sync.sincronizar(TipoItemAgenda.EVENTO, id);
        verify(google).apagar(AGENDA_A, "parkflashevento" + id);
        assertThat(coluna("evento", "google_calendar_publicado", id)).isNull();
    }

    @Test
    void falhaDoGoogleMarcaPendenteENaoPropagaEOReenvioLimpa() throws Exception {
        long id = novoEvento(1);
        doThrow(new IOException("sem rede")).when(google).inserirOuAtualizar(any(), any());

        assertThat(sync.sincronizar(TipoItemAgenda.EVENTO, id)).isFalse();
        assertThat(pendente("evento", id)).isTrue();
        assertThat(coluna("evento", "google_event_id", id)).isNull();

        doNothing().when(google).inserirOuAtualizar(any(), any());
        sync.reenviarPendentes();

        assertThat(pendente("evento", id)).isFalse();
        assertThat(coluna("evento", "google_event_id", id)).isEqualTo("parkflashevento" + id);
    }

    @Test
    void reenvioNaoFazNadaComIntegracaoDesligada() throws Exception {
        long id = novoEvento(1);
        jdbc.sql("UPDATE evento SET google_pendente = TRUE WHERE id = :id").param("id", id).update();
        when(google.ativo()).thenReturn(false);

        sync.reenviarPendentes();

        verify(google, never()).inserirOuAtualizar(any(), any());
        assertThat(pendente("evento", id)).isTrue();
    }

    @Test
    void escalaTambemEPublicadaComEquipe() throws Exception {
        jdbc.sql("""
                INSERT INTO escala (unidade_id, inicio, fim, responsavel, situacao)
                VALUES (1, '2031-05-10 17:00:00', '2031-05-11 00:00:00', 'Rui', 'CONFIRMADA')""").update();
        long id = jdbc.sql("SELECT MAX(id) FROM escala").query(Long.class).single();

        sync.sincronizar(TipoItemAgenda.ESCALA, id);

        ArgumentCaptor<Event> evento = ArgumentCaptor.forClass(Event.class);
        verify(google).inserirOuAtualizar(eq(AGENDA_A), evento.capture());
        assertThat(evento.getValue().getId()).isEqualTo("parkflashescala" + id);
        assertThat(evento.getValue().getDescription()).contains("/app/escalas?detalhe=" + id);
        assertThat(coluna("escala", "google_calendar_publicado", id)).isEqualTo(AGENDA_A);
    }

    @Test
    void salvarECancelarEventoPublicamEventoDeAplicacao() {
        var acesso = new AcessoUnidades(true, Set.of());
        var pedido = new AgendaDto.Evento(null, 1L, "Gala", "Ana", "Salão", LocalDateTime.of(2031, 6, 1, 18, 0),
                LocalDateTime.of(2031, 6, 1, 23, 0), 10, 20, 2, "Rui", null, null, AgendaDto.SituacaoEvento.CONFIRMADO, null);
        var criado = agenda.salvarEvento(null, pedido, acesso);
        agenda.salvarEvento(criado.id(), new AgendaDto.Evento(criado.id(), 1L, "Gala", "Ana", "Salão", pedido.inicio(),
                pedido.fim(), 10, 20, 2, "Rui", null, null, AgendaDto.SituacaoEvento.CANCELADO, null), acesso);

        assertThat(eventosRegistrados.stream(ItemAgendaAlterado.class).toList())
                .containsExactly(new ItemAgendaAlterado(TipoItemAgenda.EVENTO, criado.id()),
                        new ItemAgendaAlterado(TipoItemAgenda.EVENTO, criado.id()));
    }

    @Test
    void mudarAAgendaDaUnidadeMarcaItensFuturosComoPendentesEPublicaEvento() {
        long futuro = novoEvento(1);
        long passado = novoEvento(1);
        jdbc.sql("UPDATE evento SET inicio = '2020-01-01 10:00:00', fim = '2020-01-01 12:00:00' WHERE id = :id").param("id", passado).update();
        long cancelado = novoEvento(1);
        jdbc.sql("UPDATE evento SET situacao = 'CANCELADO' WHERE id = :id").param("id", cancelado).update();
        long ator = jdbc.sql("SELECT id FROM usuario ORDER BY id LIMIT 1").query(Long.class).single();

        unidadesServico.atualizar(1L, new UnidadeDto(1L, "Matriz", "Rua A", null, true, AGENDA_B), ator);

        assertThat(pendente("evento", futuro)).isTrue();
        assertThat(pendente("evento", passado)).isFalse();
        assertThat(pendente("evento", cancelado)).isFalse();
        assertThat(eventosRegistrados.stream(UnidadeAgendaAlterada.class)).hasSize(1);
    }

    private AgendaDto.Evento pedidoEvento(long unidade) {
        return new AgendaDto.Evento(null, unidade, "Gala", "Ana", "Salão", LocalDateTime.of(2031, 7, 1, 18, 0),
                LocalDateTime.of(2031, 7, 1, 23, 0), 10, 20, 2, "Rui", null, null, AgendaDto.SituacaoEvento.CONFIRMADO, null);
    }

    @Test
    void salvarMarcaPendenteNaMesmaTransacaoMesmoComIntegracaoDesligadaEOReenvioEnvia() throws Exception {
        when(google.ativo()).thenReturn(false);
        var acesso = new AcessoUnidades(true, Set.of());
        long comAgenda = agenda.salvarEvento(null, pedidoEvento(1), acesso).id();
        long semAgenda = agenda.salvarEvento(null, pedidoEvento(2), acesso).id();
        var ator = new com.parkflash.seguranca.UsuarioLogado(1L, "dono", com.parkflash.dominio.NivelAcesso.PROPRIETARIO, Set.of());
        long manobrista = jdbc.sql("SELECT MIN(id) FROM manobrista WHERE ativo = TRUE").query(Long.class).single();
        long escala = agenda.salvarEscala(null, new AgendaDto.EscalaPedido(1L, null, LocalDateTime.of(2031, 7, 2, 17, 0),
                LocalDateTime.of(2031, 7, 2, 23, 0), "Rui", AgendaDto.SituacaoEscala.CONFIRMADA, null, List.of(manobrista)), ator).id();

        assertThat(pendente("evento", comAgenda)).isTrue();
        assertThat(pendente("escala", escala)).isTrue();
        assertThat(pendente("evento", semAgenda)).isFalse();
        verify(google, never()).inserirOuAtualizar(any(), any());

        // ligada (ou depois de reiniciar), o reenvio leva o item e limpa a marca
        when(google.ativo()).thenReturn(true);
        sync.reenviarPendentes();
        verify(google).inserirOuAtualizar(eq(AGENDA_A), argThat(e -> e.getId().equals("parkflashevento" + comAgenda)));
        verify(google).inserirOuAtualizar(eq(AGENDA_A), argThat(e -> e.getId().equals("parkflashescala" + escala)));
        assertThat(pendente("evento", comAgenda)).isFalse();
        assertThat(pendente("escala", escala)).isFalse();
    }

    @Test
    void itemPublicadoQueMudaParaUnidadeSemAgendaTambemFicaPendenteParaSairDoGoogle() {
        var acesso = new AcessoUnidades(true, Set.of());
        var criado = agenda.salvarEvento(null, pedidoEvento(1), acesso);
        sync.sincronizar(TipoItemAgenda.EVENTO, criado.id());
        assertThat(pendente("evento", criado.id())).isFalse();
        var pedido = pedidoEvento(2);
        agenda.salvarEvento(criado.id(), new AgendaDto.Evento(criado.id(), 2L, pedido.nome(), pedido.contratante(),
                pedido.local(), pedido.inicio(), pedido.fim(), 10, 20, 2, "Rui", null, null, pedido.situacao(), null), acesso);
        assertThat(pendente("evento", criado.id())).isTrue();
    }

    @Test
    void reenvioComLoteIncompletoRecomecaDoInicioNaRodadaSeguinte() throws Exception {
        long primeiro = novoEvento(1);
        long segundo = novoEvento(1);
        jdbc.sql("UPDATE evento SET google_pendente = TRUE WHERE id IN (:ids)").param("ids", List.of(primeiro, segundo)).update();
        doThrow(new IOException("sem rede")).when(google)
                .inserirOuAtualizar(eq(AGENDA_A), argThat(e -> e != null && e.getId().equals("parkflashevento" + primeiro)));

        sync.reenviarPendentes();
        assertThat(pendente("evento", primeiro)).isTrue();
        assertThat(pendente("evento", segundo)).isFalse();

        // antes o cursor parava no último id do lote e a rodada seguinte não via nada; agora tenta o primeiro de novo
        doNothing().when(google).inserirOuAtualizar(any(), any());
        sync.reenviarPendentes();
        assertThat(pendente("evento", primeiro)).isFalse();
    }
}
