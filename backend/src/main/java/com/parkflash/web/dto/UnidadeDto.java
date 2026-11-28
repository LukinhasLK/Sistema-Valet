package com.parkflash.web.dto;

import com.parkflash.dominio.Unidade;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record UnidadeDto(Long id, @NotBlank @Size(max = 100) String nome, @NotBlank @Size(max = 200) String endereco,
                         @Size(max = 20) String telefone, Boolean ativa,
                         @Size(max = 255) String googleCalendarId) {

    public static UnidadeDto de(Unidade u) {
        return new UnidadeDto(u.getId(), u.getNome(), u.getEndereco(), u.getTelefone(), u.isAtiva(),
                u.getGoogleCalendarId());
    }

    /** Cópia sem o ID da agenda do Google, para quem só consulta (a configuração é do proprietário). */
    public UnidadeDto semAgendaGoogle() {
        return new UnidadeDto(id, nome, endereco, telefone, ativa, null);
    }
}
