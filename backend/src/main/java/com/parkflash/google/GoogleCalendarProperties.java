package com.parkflash.google;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * `parkflash.google-calendar.*`: ligar/desligar e caminho do arquivo JSON da service account.
 * Desligado ou sem arquivo: o sistema funciona normalmente e só não sincroniza.
 */
@ConfigurationProperties(prefix = "parkflash.google-calendar")
public record GoogleCalendarProperties(@DefaultValue("false") boolean ativo, @DefaultValue("") String credenciais) {
}
