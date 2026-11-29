package com.parkflash.web;

import com.parkflash.seguranca.UsuarioLogado;
import com.parkflash.servico.ConquistaService;
import com.parkflash.web.dto.ConquistasDto;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Conquistas do Perdidinho que dependem do servidor. Liberado a qualquer autenticado: o serviço filtra por nível e unidades. */
@RestController
@RequestMapping("/api/conquistas")
public class ConquistaController {

    private final ConquistaService conquistas;

    public ConquistaController(ConquistaService conquistas) {
        this.conquistas = conquistas;
    }

    @GetMapping
    public ConquistasDto consultar(@AuthenticationPrincipal UsuarioLogado ator) {
        return conquistas.consultar(ator);
    }
}
