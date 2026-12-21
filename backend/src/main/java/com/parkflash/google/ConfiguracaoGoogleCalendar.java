package com.parkflash.google;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableAsync;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;

import java.nio.file.Files;
import java.nio.file.Path;

/**
 * Liga o @Async, cria o executor da sincronização e escolhe entre o cliente real e o "desligado".
 * (@EnableScheduling já está em ConfiguracaoNotificacoes.)
 */
@Configuration
@EnableAsync
@EnableConfigurationProperties(GoogleCalendarProperties.class)
public class ConfiguracaoGoogleCalendar {

    public static final String EXECUTOR = "googleCalendarExecutor";
    private static final Logger LOG = LoggerFactory.getLogger(ConfiguracaoGoogleCalendar.class);

    /** Uma única thread: as sincronizações entram numa fila e nunca correm umas sobre as outras. */
    @Bean(EXECUTOR)
    ThreadPoolTaskExecutor googleCalendarExecutor() {
        var executor = new ThreadPoolTaskExecutor();
        executor.setCorePoolSize(1);
        executor.setMaxPoolSize(1);
        executor.setQueueCapacity(500);
        executor.setThreadNamePrefix("google-calendar-");
        executor.setWaitForTasksToCompleteOnShutdown(true);
        executor.setAwaitTerminationSeconds(10);
        return executor;
    }

    @Bean
    ClienteGoogleCalendar clienteGoogleCalendar(GoogleCalendarProperties props) {
        if (!props.ativo()) {
            LOG.info("Google Calendar desligado (GOOGLE_CALENDAR_ATIVO=false): a agenda não será sincronizada.");
            return new ClienteGoogleCalendarDesligado();
        }
        if (props.credenciais() == null || props.credenciais().isBlank()
                || !Files.isRegularFile(Path.of(props.credenciais()))) {
            LOG.info("Google Calendar ativo, mas o arquivo de credenciais não foi encontrado: a agenda não será sincronizada.");
            return new ClienteGoogleCalendarDesligado();
        }
        try {
            var cliente = ClienteGoogleCalendarReal.criar(Path.of(props.credenciais()));
            LOG.info("Google Calendar ligado: eventos e escalas serão publicados em tempo real.");
            return cliente;
        } catch (Exception e) {
            LOG.warn("Google Calendar: credencial inválida ({}). A agenda não será sincronizada.", e.getClass().getSimpleName());
            return new ClienteGoogleCalendarDesligado();
        }
    }
}
