package com.parkflash.google;

import com.parkflash.erro.RegraInvalidaException;

import java.util.regex.Pattern;

/** Validação do ID da agenda do Google guardado na unidade (e-mail da agenda, não o link). */
public final class IdAgendaGoogle {

    public static final int MAXIMO = 255;
    private static final Pattern FORMATO = Pattern.compile(
            "^[A-Za-z0-9._%+\\-]+@(group\\.calendar\\.google\\.com|gmail\\.com)$");

    private IdAgendaGoogle() {}

    /** Vazio vira null (sem agenda). Fora do formato: erro com mensagem clara. */
    public static String normalizar(String valor) {
        if (valor == null || valor.isBlank()) return null;
        String id = valor.strip();
        if (id.length() > MAXIMO || !FORMATO.matcher(id).matches()) {
            throw new RegraInvalidaException("ID da agenda do Google inválido. Use o ID de Configurações da agenda → "
                    + "Integrar agenda, parecido com abc123@group.calendar.google.com (ou seu e-mail @gmail.com).");
        }
        return id;
    }
}
