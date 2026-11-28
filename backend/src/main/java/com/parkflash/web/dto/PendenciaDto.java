package com.parkflash.web.dto;

import com.fasterxml.jackson.annotation.JsonInclude;

import java.time.LocalDate;

/**
 * Uma pendência do usuário (algo que pede ação agora; some sozinha quando resolvida).
 *
 * @param id         identificador estável do tipo (ex.: "prontas"); o front o usa para lembrar o que já avisou
 * @param tipo       mesmo valor de {@code id} (um item por tipo); o texto é montado no front a partir de tipo + quantidade
 * @param nivel      URGENTE, ATENCAO ou INFO
 * @param quantidade quantas ocorrências (sempre maior que zero: tipo sem ocorrência não é devolvido)
 * @param rota       tela do sistema onde se resolve
 * @param maisAntigaData    só em "prontasAtrasadas": data da ficha PRONTA que espera há mais tempo (ausente nos demais tipos)
 * @param maisAntigaUnidade só em "prontasAtrasadas": nome da unidade dessa ficha
 * @param maisAntigaId      só em "prontasAtrasadas": id dessa ficha
 * @param proximoNome    só em "eventoAmanhaSemEscala": nome do evento de amanhã sem escala que começa mais cedo
 * @param proximaUnidade só em "eventoAmanhaSemEscala": unidade desse evento
 * @param proximaHora    só em "eventoAmanhaSemEscala": hora de início (HH:mm)
 * @param proximoId      só em "eventoAmanhaSemEscala": id desse evento
 */
@JsonInclude(JsonInclude.Include.NON_NULL)
public record PendenciaDto(String id, String tipo, Nivel nivel, long quantidade, String rota,
                           LocalDate maisAntigaData, String maisAntigaUnidade, Long maisAntigaId,
                           String proximoNome, String proximaUnidade, String proximaHora, Long proximoId) {

    public enum Nivel { URGENTE, ATENCAO, INFO }

    public static PendenciaDto de(String tipo, Nivel nivel, long quantidade, String rota) {
        return new PendenciaDto(tipo, tipo, nivel, quantidade, rota, null, null, null, null, null, null, null);
    }

    /** Fichas PRONTA esperando conferência há mais de 24 h, com a mais antiga identificada. */
    public static PendenciaDto prontasAtrasadas(long quantidade, String rota, LocalDate data, String unidade, long fichaId) {
        return new PendenciaDto("prontasAtrasadas", "prontasAtrasadas", Nivel.ATENCAO, quantidade, rota, data, unidade, fichaId, null, null, null, null);
    }

    /** Eventos de amanhã ainda sem escala, com o que começa mais cedo identificado. */
    public static PendenciaDto eventoAmanhaSemEscala(long quantidade, String rota, String nome, String unidade, String hora, long eventoId) {
        return new PendenciaDto("eventoAmanhaSemEscala", "eventoAmanhaSemEscala", Nivel.INFO, quantidade, rota, null, null, null, nome, unidade, hora, eventoId);
    }
}
