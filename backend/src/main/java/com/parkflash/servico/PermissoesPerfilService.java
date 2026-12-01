package com.parkflash.servico;

import com.parkflash.dominio.NivelAcesso;
import com.parkflash.erro.RegraInvalidaException;
import com.parkflash.seguranca.UsuarioLogado;
import com.parkflash.web.dto.PermissaoPerfilDto;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.sql.Types;
import java.util.List;
import java.util.Optional;

/** Lê (a cada requisição, sem cache) e edita as permissões por perfil. Só o Proprietário edita. */
@Service
public class PermissoesPerfilService {

    private static final List<NivelAcesso> CONFIGURAVEIS = List.of(NivelAcesso.GERENTE, NivelAcesso.OPERADOR);

    private final JdbcClient jdbc;
    private final AuditoriaAdministrativa auditoria;

    public PermissoesPerfilService(JdbcClient jdbc, AuditoriaAdministrativa auditoria) {
        this.jdbc = jdbc;
        this.auditoria = auditoria;
    }

    /** 403 com mensagem clara (o AccessDeniedException genérico perderia o motivo). */
    public static ResponseStatusException negado(String mensagem) {
        return new ResponseStatusException(HttpStatus.FORBIDDEN, mensagem);
    }

    @Transactional(readOnly = true)
    public PermissoesEfetivas efetivas(UsuarioLogado ator) {
        return efetivas(ator.nivel());
    }

    @Transactional(readOnly = true)
    public PermissoesEfetivas efetivas(NivelAcesso nivel) {
        if (!CONFIGURAVEIS.contains(nivel)) return PermissoesEfetivas.TUDO;
        return jdbc.sql("""
                SELECT dias_fichas_passadas, ver_valores, ver_painel_relatorios, pagar_manobristas, editar_fichas
                FROM permissao_perfil WHERE perfil = :perfil
                """).param("perfil", nivel.name())
                .query((rs, n) -> new PermissoesEfetivas((Integer) rs.getObject("dias_fichas_passadas"),
                        rs.getBoolean("ver_valores"), rs.getBoolean("ver_painel_relatorios"),
                        rs.getBoolean("pagar_manobristas"), rs.getBoolean("editar_fichas")))
                .optional().orElseGet(() -> padrao(nivel));
    }

    /** Comportamento de antes das permissões configuráveis (usado se a linha não existir). */
    private static PermissoesEfetivas padrao(NivelAcesso nivel) {
        return nivel == NivelAcesso.GERENTE ? PermissoesEfetivas.TUDO
                : new PermissoesEfetivas(null, true, false, false, false);
    }

    @Transactional(readOnly = true)
    public List<PermissaoPerfilDto> listar() {
        return CONFIGURAVEIS.stream().map(n -> PermissaoPerfilDto.de(n, efetivas(n))).toList();
    }

    @Transactional
    public PermissaoPerfilDto atualizar(String perfil, PermissoesEfetivas novas, UsuarioLogado ator) {
        NivelAcesso nivel = interpretar(perfil);
        novas.validar(nivel);
        var antes = efetivas(nivel);
        int linhas = jdbc.sql("""
                UPDATE permissao_perfil SET dias_fichas_passadas = :dias, ver_valores = :valores,
                    ver_painel_relatorios = :painel, pagar_manobristas = :pagar, editar_fichas = :editar
                WHERE perfil = :perfil
                """).param("dias", novas.diasFichasPassadas(), Types.INTEGER).param("valores", novas.verValores())
                .param("painel", novas.verPainelRelatorios()).param("pagar", novas.pagarManobristas())
                .param("editar", novas.editarFichas()).param("perfil", nivel.name()).update();
        if (linhas == 0) {
            jdbc.sql("""
                    INSERT INTO permissao_perfil (perfil, dias_fichas_passadas, ver_valores, ver_painel_relatorios,
                                                  pagar_manobristas, editar_fichas)
                    VALUES (:perfil, :dias, :valores, :painel, :pagar, :editar)
                    """).param("perfil", nivel.name()).param("dias", novas.diasFichasPassadas(), Types.INTEGER)
                    .param("valores", novas.verValores()).param("painel", novas.verPainelRelatorios())
                    .param("pagar", novas.pagarManobristas()).param("editar", novas.editarFichas()).update();
        }
        // A auditoria só aceita os tipos UNIDADE e USUARIO; a mudança fica no histórico de quem a fez,
        // com o campo no formato "perfil.permissão".
        String prefixo = nivel.name().toLowerCase(java.util.Locale.ROOT) + ".";
        registrar(ator, prefixo + "diasFichasPassadas", dias(antes.diasFichasPassadas()), dias(novas.diasFichasPassadas()));
        registrar(ator, prefixo + "verValores", sn(antes.verValores()), sn(novas.verValores()));
        registrar(ator, prefixo + "verPainelRelatorios", sn(antes.verPainelRelatorios()), sn(novas.verPainelRelatorios()));
        registrar(ator, prefixo + "pagarManobristas", sn(antes.pagarManobristas()), sn(novas.pagarManobristas()));
        registrar(ator, prefixo + "editarFichas", sn(antes.editarFichas()), sn(novas.editarFichas()));
        return PermissaoPerfilDto.de(nivel, novas);
    }

    private void registrar(UsuarioLogado ator, String campo, String anterior, String atual) {
        auditoria.registrar(AuditoriaAdministrativa.Tipo.USUARIO, ator.id(), ator.id(), campo, anterior, atual);
    }

    private static String dias(Integer d) { return d == null ? "sem limite" : d.toString(); }

    private static String sn(boolean b) { return b ? "sim" : "não"; }

    private static NivelAcesso interpretar(String perfil) {
        Optional<NivelAcesso> nivel = CONFIGURAVEIS.stream()
                .filter(n -> n.getRotulo().equalsIgnoreCase(perfil) || n.name().equalsIgnoreCase(perfil)).findFirst();
        return nivel.orElseThrow(() -> new RegraInvalidaException("Só os perfis Gerente e Operador têm permissões configuráveis."));
    }
}
