package com.parkflash.servico;

import java.time.LocalDateTime;
import java.util.List;

/**
 * Texto de um evento ou de uma escala na agenda externa (título, local, descrição).
 * Compartilhado pelo link .ics ({@link CalendarioService}) e pelo Google Calendar em tempo real,
 * para os dois mostrarem exatamente a mesma coisa.
 */
public final class MontadorEventoAgenda {

    private MontadorEventoAgenda() {}

    public record EventoAgenda(long id, String nome, String contratante, String local, LocalDateTime inicio,
                               LocalDateTime fim, String responsavel, String situacao, String observacoes,
                               int veiculosPrevistos, int equipePrevista, String unidade) {}

    public record EscalaAgenda(long id, LocalDateTime inicio, LocalDateTime fim, String responsavel, String situacao,
                               String observacoes, String unidade, String evento, String local, List<String> equipe) {
        public EscalaAgenda comEquipe(List<String> nomes) {
            return new EscalaAgenda(id, inicio, fim, responsavel, situacao, observacoes, unidade, evento, local, nomes);
        }
    }

    /** Pronto para virar VEVENT (.ics) ou Event do Google. Horários no fuso do negócio. */
    public record Item(String titulo, LocalDateTime inicio, LocalDateTime fim, String local, String descricao,
                       String situacao) {
        /** Planejado/planejada aparece como "tentativo"; o resto como confirmado. */
        public boolean firme() {
            return !situacao.startsWith("PLANEJAD");
        }
    }

    public static Item evento(EventoAgenda e) {
        var descricao = new StringBuilder()
                .append("Contratante: ").append(e.contratante())
                .append("\nResponsável: ").append(e.responsavel())
                .append("\nUnidade: ").append(e.unidade())
                .append("\nVeículos previstos: ").append(e.veiculosPrevistos())
                .append("\nEquipe prevista: ").append(e.equipePrevista())
                .append("\nSituação: ").append(rotulo(e.situacao()));
        if (temTexto(e.observacoes())) descricao.append("\n\n").append(e.observacoes());
        return new Item("Evento: " + e.nome(), e.inicio(), e.fim(), e.local(), descricao.toString(), e.situacao());
    }

    public static Item escala(EscalaAgenda e) {
        String titulo = "Escala: " + (temTexto(e.evento()) ? e.evento() : e.unidade());
        var descricao = new StringBuilder()
                .append("Responsável: ").append(e.responsavel())
                .append("\nUnidade: ").append(e.unidade())
                .append("\nEquipe: ").append(e.equipe().isEmpty() ? "—" : String.join(", ", e.equipe()))
                .append("\nSituação: ").append(rotulo(e.situacao()));
        if (temTexto(e.observacoes())) descricao.append("\n\n").append(e.observacoes());
        return new Item(titulo, e.inicio(), e.fim(), temTexto(e.local()) ? e.local() : e.unidade(),
                descricao.toString(), e.situacao());
    }

    static String rotulo(String situacao) {
        return switch (situacao) {
            case "PLANEJADO" -> "Planejado";
            case "CONFIRMADO" -> "Confirmado";
            case "REALIZADO" -> "Realizado";
            case "PLANEJADA" -> "Planejada";
            case "CONFIRMADA" -> "Confirmada";
            case "REALIZADA" -> "Realizada";
            default -> situacao;
        };
    }

    static boolean temTexto(String valor) {
        return valor != null && !valor.isBlank();
    }
}
