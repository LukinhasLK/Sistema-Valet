package com.parkflash.web.dto;

import com.parkflash.servico.PermissoesEfetivas;
import jakarta.validation.constraints.NotNull;

/** Corpo do PUT: diasFichasPassadas null = sem limite; as demais permissões são obrigatórias. */
public record PermissaoPerfilRequest(Integer diasFichasPassadas, @NotNull Boolean verValores,
                                     @NotNull Boolean verPainelRelatorios, @NotNull Boolean pagarManobristas,
                                     @NotNull Boolean editarFichas) {

    public PermissoesEfetivas paraPermissoes() {
        return new PermissoesEfetivas(diasFichasPassadas, verValores, verPainelRelatorios, pagarManobristas, editarFichas);
    }
}
