package com.parkflash.google;

import com.google.api.client.googleapis.json.GoogleJsonResponseException;
import com.parkflash.servico.MontadorEventoAgenda;
import com.parkflash.servico.MontadorEventoAgenda.EscalaAgenda;
import com.parkflash.servico.MontadorEventoAgenda.EventoAgenda;
import com.parkflash.servico.MontadorEventoAgenda.Item;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Async;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;

/**
 * Publica no Google Calendar, em mão única, os eventos e escalas do Park Flash (uma agenda por unidade).
 * O AgendaService grava google_pendente = TRUE na mesma transação do salvamento; o envio roda depois do commit e fora
 * da thread do usuário e só limpa a marca quando consegue. Se o Google falhar, a integração estiver desligada ou o app
 * reiniciar antes do envio, o reenvio periódico tenta de novo. Nada disso pode quebrar o fluxo do usuário.
 */
@Component
public class GoogleCalendarSync {

    static final int LOTE = 50;
    private static final int MAX_LOTES_POR_UNIDADE = 20;
    private static final Logger LOG = LoggerFactory.getLogger(GoogleCalendarSync.class);

    private final JdbcClient jdbc;
    private final ClienteGoogleCalendar google;
    private final String urlPublica;
    /** Onde o reenvio periódico parou em cada tabela, para um item que falha sempre não travar os demais. */
    private final Map<TipoItemAgenda, Long> cursor = new EnumMap<>(TipoItemAgenda.class);

    public GoogleCalendarSync(JdbcClient jdbc, ClienteGoogleCalendar google,
                              @Value("${parkflash.url-publica:https://hitmanpark.com}") String urlPublica) {
        this.jdbc = jdbc;
        this.google = google;
        this.urlPublica = urlPublica;
    }

    @Async(ConfiguracaoGoogleCalendar.EXECUTOR)
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void aoAlterarItem(ItemAgendaAlterado alterado) {
        if (google.ativo()) sincronizar(alterado.tipo(), alterado.id());
    }

    @Async(ConfiguracaoGoogleCalendar.EXECUTOR)
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void aoAlterarAgendaDaUnidade(UnidadeAgendaAlterada alterada) {
        if (!google.ativo()) return;
        for (TipoItemAgenda tipo : TipoItemAgenda.values()) {
            long depois = 0;
            for (int i = 0; i < MAX_LOTES_POR_UNIDADE; i++) {
                var ids = pendentes(tipo, depois, LOTE);
                if (ids.isEmpty()) break;
                ids.forEach(id -> sincronizar(tipo, id));
                depois = ids.get(ids.size() - 1);
            }
        }
    }

    /** Reenvia o que falhou antes. Só age com a integração ativa. */
    @Scheduled(initialDelay = 2, fixedDelay = 10, timeUnit = TimeUnit.MINUTES)
    public void reenviarPendentes() {
        if (!google.ativo()) return;
        for (TipoItemAgenda tipo : TipoItemAgenda.values()) {
            var ids = pendentes(tipo, cursor.getOrDefault(tipo, 0L), LOTE);
            ids.forEach(id -> sincronizar(tipo, id));
            // Lote incompleto = chegou ao fim da tabela: a próxima rodada recomeça do início, sem pular ninguém.
            cursor.put(tipo, ids.size() < LOTE ? 0L : ids.get(ids.size() - 1));
        }
    }

    private List<Long> pendentes(TipoItemAgenda tipo, long depoisDe, int lote) {
        return jdbc.sql("SELECT id FROM " + tipo.tabela + " WHERE google_pendente = TRUE AND id > :depois ORDER BY id LIMIT :lote")
                .param("depois", depoisDe).param("lote", lote).query(Long.class).list();
    }

    private record Linha(Item item, String agenda, String publicado, boolean cancelado) {}

    /**
     * Leva o estado atual do item para o Google. Sempre lê o banco de novo, então rodar duas vezes é inofensivo.
     * Serializado (synchronized) porque o reenvio periódico e a fila assíncrona podem tocar no mesmo item.
     *
     * @return true se terminou sem erro
     */
    public synchronized boolean sincronizar(TipoItemAgenda tipo, long id) {
        try {
            Linha linha = carregar(tipo, id);
            if (linha == null) return true;
            String destino = linha.cancelado() || linha.agenda() == null || linha.agenda().isBlank() ? null : linha.agenda().strip();
            String eventoId = tipo.idGoogle(id);

            if (linha.publicado() != null && !linha.publicado().equals(destino)) {
                google.apagar(linha.publicado(), eventoId);
                jdbc.sql("UPDATE " + tipo.tabela + " SET google_event_id = NULL, google_calendar_publicado = NULL WHERE id = :id")
                        .param("id", id).update();
            }
            if (destino == null) {
                jdbc.sql("UPDATE " + tipo.tabela + " SET google_pendente = FALSE WHERE id = :id").param("id", id).update();
                return true;
            }
            google.inserirOuAtualizar(destino, MapeadorEventoGoogle.paraGoogle(tipo, id, linha.item(), urlPublica));
            jdbc.sql("UPDATE " + tipo.tabela + " SET google_event_id = :g, google_calendar_publicado = :agenda, google_pendente = FALSE WHERE id = :id")
                    .param("g", eventoId).param("agenda", destino).param("id", id).update();
            return true;
        } catch (Exception e) {
            marcarPendente(tipo, id, e);
            return false;
        }
    }

    private void marcarPendente(TipoItemAgenda tipo, long id, Exception e) {
        String motivo = e instanceof GoogleJsonResponseException g ? "HTTP " + g.getStatusCode() : e.getClass().getSimpleName();
        LOG.warn("Google Calendar: não foi possível sincronizar {} {} ({}). Será tentado de novo.", tipo.tabela, id, motivo);
        try {
            jdbc.sql("UPDATE " + tipo.tabela + " SET google_pendente = TRUE WHERE id = :id").param("id", id).update();
        } catch (Exception falha) {
            LOG.warn("Google Calendar: também não foi possível marcar {} {} como pendente ({}).", tipo.tabela, id,
                    falha.getClass().getSimpleName());
        }
    }

    // ---------------------------------------------------------------- leitura

    private Linha carregar(TipoItemAgenda tipo, long id) {
        return tipo == TipoItemAgenda.EVENTO ? carregarEvento(id) : carregarEscala(id);
    }

    private record LinhaEvento(long id, String nome, String contratante, String local, LocalDateTime inicio,
                               LocalDateTime fim, String responsavel, String situacao, String observacoes,
                               int veiculosPrevistos, int equipePrevista, String unidade, String agenda,
                               String publicado) {}

    private Linha carregarEvento(long id) {
        return jdbc.sql("""
                SELECT x.id, x.nome, x.contratante, x.local, x.inicio, x.fim, x.responsavel, x.situacao, x.observacoes,
                       x.veiculos_previstos, x.equipe_prevista, u.nome AS unidade, u.google_calendar_id AS agenda,
                       x.google_calendar_publicado AS publicado
                FROM evento x JOIN unidade u ON u.id = x.unidade_id WHERE x.id = :id""")
                .param("id", id).query(LinhaEvento.class).optional().map(l -> {
                    var e = new EventoAgenda(l.id(), l.nome(), l.contratante(), l.local(), l.inicio(), l.fim(),
                            l.responsavel(), l.situacao(), l.observacoes(), l.veiculosPrevistos(), l.equipePrevista(),
                            l.unidade());
                    return new Linha(MontadorEventoAgenda.evento(e), l.agenda(), l.publicado(),
                            "CANCELADO".equals(l.situacao()));
                }).orElse(null);
    }

    private Linha carregarEscala(long id) {
        record Base(EscalaAgenda escala, String agenda, String publicado) {}
        var base = jdbc.sql("""
                SELECT x.id, x.inicio, x.fim, x.responsavel, x.situacao, x.observacoes, u.nome AS unidade,
                       ev.nome AS evento, ev.local AS local, u.google_calendar_id AS agenda,
                       x.google_calendar_publicado AS publicado
                FROM escala x JOIN unidade u ON u.id = x.unidade_id LEFT JOIN evento ev ON ev.id = x.evento_id
                WHERE x.id = :id""").param("id", id).query((rs, i) -> new Base(
                new EscalaAgenda(rs.getLong("id"), rs.getObject("inicio", LocalDateTime.class),
                        rs.getObject("fim", LocalDateTime.class), rs.getString("responsavel"), rs.getString("situacao"),
                        rs.getString("observacoes"), rs.getString("unidade"), rs.getString("evento"),
                        rs.getString("local"), List.of()),
                rs.getString("agenda"), rs.getString("publicado"))).optional().orElse(null);
        if (base == null) return null;
        List<String> equipe = new ArrayList<>(jdbc.sql("""
                SELECT m.nome FROM escala_manobrista em JOIN manobrista m ON m.id = em.manobrista_id
                WHERE em.escala_id = :id ORDER BY m.nome""").param("id", id).query(String.class).list());
        var escala = base.escala().comEquipe(equipe);
        return new Linha(MontadorEventoAgenda.escala(escala), base.agenda(), base.publicado(),
                "CANCELADA".equals(escala.situacao()));
    }
}
