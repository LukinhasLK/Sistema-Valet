package com.parkflash.web;

import com.parkflash.seguranca.UsuarioLogado;
import com.parkflash.servico.PermissoesPerfilService;
import com.parkflash.web.dto.PermissaoPerfilDto;
import com.parkflash.web.dto.PermissaoPerfilRequest;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/permissoes-perfil")
@Tag(name = "Permissões por perfil")
public class PermissoesPerfilController {

    private final PermissoesPerfilService servico;

    public PermissoesPerfilController(PermissoesPerfilService servico) {
        this.servico = servico;
    }

    @GetMapping
    @Operation(summary = "Permissões do Gerente e do Operador; só o proprietário")
    public List<PermissaoPerfilDto> listar() {
        return servico.listar();
    }

    @PutMapping("/{perfil}")
    @Operation(summary = "Altera as permissões de um perfil (Gerente ou Operador); só o proprietário")
    public PermissaoPerfilDto atualizar(@PathVariable String perfil, @Valid @RequestBody PermissaoPerfilRequest pedido,
                                        @AuthenticationPrincipal UsuarioLogado ator) {
        return servico.atualizar(perfil, pedido.paraPermissoes(), ator);
    }
}
