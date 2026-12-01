package com.parkflash.web.dto;

import com.parkflash.dominio.NivelAcesso;
import com.parkflash.servico.PermissoesEfetivas;

/** Permissões de um perfil configurável; o JSON usa o rótulo do perfil ("Gerente", "Operador"). */
public record PermissaoPerfilDto(String perfil, Integer diasFichasPassadas, boolean verValores,
                                 boolean verPainelRelatorios, boolean pagarManobristas, boolean editarFichas) {

    public static PermissaoPerfilDto de(NivelAcesso nivel, PermissoesEfetivas p) {
        return new PermissaoPerfilDto(nivel.getRotulo(), p.diasFichasPassadas(), p.verValores(),
                p.verPainelRelatorios(), p.pagarManobristas(), p.editarFichas());
    }
}
