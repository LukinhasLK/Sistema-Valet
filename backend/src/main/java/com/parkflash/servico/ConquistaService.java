package com.parkflash.servico;

import com.parkflash.dominio.NivelAcesso;
import com.parkflash.seguranca.AcessoUnidades;
import com.parkflash.seguranca.UsuarioLogado;
import com.parkflash.web.dto.ConquistasDto;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.HashMap;
import java.util.Map;

/**
 * Conquistas do Perdidinho que dependem de dados do servidor: mês anterior sem fichas devolvidas e diárias pagas em dia
 * ("em dia" = pagamento até 7 dias depois do dia trabalhado). Só proprietário e gerente, nas unidades deles; os demais
 * recebem tudo falso (o operador nunca vê assunto de dinheiro).
 */
@Service
public class ConquistaService {
    public static final int DIAS_EM_DIA = 7;

    private final JdbcClient jdbc;
    private final Clock relogio = Clock.systemUTC();

    public ConquistaService(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    @Transactional(readOnly = true)
    public ConquistasDto consultar(UsuarioLogado ator) {
        if (ator.nivel() != NivelAcesso.PROPRIETARIO && ator.nivel() != NivelAcesso.GERENTE) return new ConquistasDto(false, false);
        var acesso = AcessoUnidades.de(ator);
        YearMonth anterior = YearMonth.from(LocalDate.now(relogio.withZone(PagamentoManobristaService.FUSO_NEGOCIO))).minusMonths(1);
        return new ConquistasDto(semDevolucao(acesso, anterior), diariasEmDia(acesso, anterior));
    }

    private static String escopo(AcessoUnidades acesso, String coluna, Map<String, Object> params) {
        if (acesso.todas()) return "";
        if (acesso.unidades().isEmpty()) return " AND 1 = 0";
        params.put("escopo", acesso.unidades());
        return " AND " + coluna + " IN (:escopo)";
    }

    private boolean semDevolucao(AcessoUnidades acesso, YearMonth mes) {
        var p = new HashMap<String, Object>();
        p.put("ini", mes.atDay(1));
        p.put("fim", mes.atEndOfMonth());
        String escopo = escopo(acesso, "f.unidade_id", p);
        long fichas = jdbc.sql("SELECT COUNT(*) FROM ficha f WHERE f.data BETWEEN :ini AND :fim AND f.situacao <> 'CANCELADA'" + escopo)
                .params(p).query(Long.class).single();
        if (fichas == 0) return false;
        long devolvidas = jdbc.sql("""
                SELECT COUNT(*) FROM ficha_historico h JOIN ficha f ON f.id = h.ficha_id
                WHERE h.acao = 'DEVOLVER' AND f.data BETWEEN :ini AND :fim AND f.situacao <> 'CANCELADA'
                """ + escopo).params(p).query(Long.class).single();
        return devolvidas == 0;
    }

    private boolean diariasEmDia(AcessoUnidades acesso, YearMonth mes) {
        var p = new HashMap<String, Object>();
        p.put("ini", mes.atDay(1));
        p.put("fim", mes.atEndOfMonth());
        String escopo = escopo(acesso, "d.unidade_id", p);
        // Pagamento ativo (não estornado) até 7 dias depois do dia trabalhado; a conta é em Java (portável entre H2 e PostgreSQL).
        var linhas = jdbc.sql("""
                SELECT d.data_trabalho, pg.data_pagamento FROM diaria_a_pagar d
                LEFT JOIN pagamento_manobrista pg ON pg.id = d.pagamento_ativo_id AND pg.estornado_em IS NULL
                WHERE d.data_trabalho BETWEEN :ini AND :fim
                """ + escopo).params(p)
                .query((rs, i) -> new Prazo(rs.getObject("data_trabalho", LocalDate.class), rs.getObject("data_pagamento", LocalDate.class))).list();
        if (linhas.isEmpty()) return false;
        return linhas.stream().allMatch(l -> l.pago() != null && !l.pago().isAfter(l.trabalho().plusDays(DIAS_EM_DIA)));
    }

    private record Prazo(LocalDate trabalho, LocalDate pago) { }
}
