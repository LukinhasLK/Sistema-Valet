package com.parkflash.web.dto;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.parkflash.dominio.NivelAcesso;
import com.parkflash.dominio.Usuario;
import com.parkflash.servico.PermissoesEfetivas;

import java.util.Set;

/** Usuário sem a senha — o hash nunca sai do servidor. */
public record UsuarioResponse(Long id, String nome, String email, NivelAcesso nivel, Set<Long> unidadeIds, boolean ativo, Long socioId,
                              @JsonInclude(JsonInclude.Include.NON_NULL) PermissoesEfetivas permissoes) {

    public static UsuarioResponse de(Usuario u) {
        return new UsuarioResponse(u.getId(), u.getNome(), u.getEmail(), u.getNivel(), u.getUnidadeIds(), u.isAtivo(), u.getSocioId(), null);
    }

    /** Com as permissões efetivas (login e /auth/me). */
    public static UsuarioResponse de(Usuario u, PermissoesEfetivas permissoes) {
        return new UsuarioResponse(u.getId(), u.getNome(), u.getEmail(), u.getNivel(), u.getUnidadeIds(), u.isAtivo(), u.getSocioId(), permissoes);
    }
}
