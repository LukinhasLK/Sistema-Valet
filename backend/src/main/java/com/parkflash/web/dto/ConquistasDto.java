package com.parkflash.web.dto;

/**
 * Fatos do mês anterior para as conquistas do Perdidinho (sempre falsos quando não há dado suficiente).
 *
 * @param mesAnteriorSemDevolucao   houve fichas (não canceladas) no mês anterior e nenhuma foi devolvida para correção
 * @param diariasMesAnteriorEmDia   há diárias do mês anterior e todas foram pagas (pagamento não estornado) em até 7 dias do trabalho
 */
public record ConquistasDto(boolean mesAnteriorSemDevolucao, boolean diariasMesAnteriorEmDia) { }
