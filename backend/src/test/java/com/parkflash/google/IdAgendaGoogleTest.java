package com.parkflash.google;

import com.parkflash.erro.RegraInvalidaException;
import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class IdAgendaGoogleTest {

    @Test
    void vazioViraNulo() {
        assertThat(IdAgendaGoogle.normalizar(null)).isNull();
        assertThat(IdAgendaGoogle.normalizar("   ")).isNull();
    }

    @Test
    void aceitaIdDeAgendaEEmailGmail() {
        assertThat(IdAgendaGoogle.normalizar(" abc123def@group.calendar.google.com ")).isEqualTo("abc123def@group.calendar.google.com");
        assertThat(IdAgendaGoogle.normalizar("pessoa.teste@gmail.com")).isEqualTo("pessoa.teste@gmail.com");
    }

    @Test
    void recusaFormatoInvalidoELongoDemais() {
        for (String ruim : new String[] {"agenda", "https://calendar.google.com/x", "a@outro.com", "a b@gmail.com", "@gmail.com"}) {
            assertThatThrownBy(() -> IdAgendaGoogle.normalizar(ruim))
                    .isInstanceOf(RegraInvalidaException.class).hasMessageContaining("ID da agenda do Google");
        }
        assertThatThrownBy(() -> IdAgendaGoogle.normalizar("a".repeat(250) + "@gmail.com"))
                .isInstanceOf(RegraInvalidaException.class);
    }
}
