package com.parkflash.web;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.parkflash.servico.PagamentoManobristaService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * Correções da revisão de fichas. Sem @Transactional: cada requisição faz commit de verdade, para o flush
 * do Hibernate (e as restrições do banco) rodarem como em produção. Cada teste usa unidade e manobristas novos.
 * LOCK_TIMEOUT maior para o teste de criação simultânea esperar a outra transação.
 */
@SpringBootTest
@AutoConfigureMockMvc
@TestPropertySource(properties = "spring.datasource.url=jdbc:h2:mem:parkflash-revisao-fichas;LOCK_TIMEOUT=10000;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DEFAULT_NULL_ORDERING=HIGH")
class RevisaoFichasIntegracaoTest {

    private static final String DONO = "lucasrodrigues.10@icloud.com";

    private final LocalDate hoje = LocalDate.now(PagamentoManobristaService.FUSO_NEGOCIO);

    @Autowired private MockMvc mvc;
    @Autowired private ObjectMapper json;
    @Autowired private JdbcClient jdbc;
    @Autowired private javax.sql.DataSource dataSource;

    private String login(String email) throws Exception {
        String corpo = mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"identificador\":\"" + email + "\",\"senha\":\"123456\"}"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return json.readTree(corpo).get("token").asText();
    }

    private static MockHttpServletRequestBuilder com(MockHttpServletRequestBuilder req, String token) {
        return req.header("Authorization", "Bearer " + token).contentType(MediaType.APPLICATION_JSON);
    }

    private long criar(String rota, String corpo, String token) throws Exception {
        String r = mvc.perform(com(post(rota), token).content(corpo)).andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        return json.readTree(r).get("id").asLong();
    }

    private long unidade(String dono) throws Exception {
        return criar("/api/unidades", "{\"nome\":\"Unidade " + UUID.randomUUID() + "\",\"endereco\":\"Rua\"}", dono);
    }

    private long manobrista(String dono) throws Exception {
        return criar("/api/manobristas", "{\"nome\":\"Manobrista " + UUID.randomUUID() + "\"}", dono);
    }

    private void corte(LocalDate d) {
        jdbc.sql("UPDATE controle_diarias_inicio SET data_corte = :d WHERE id = 1").param("d", d).update();
    }

    private static String ficha(LocalDate data, long unidade, String... equipe) {
        return """
                {"data":"%s","unidadeId":%d,"turno":"noite","fichaInicio":0,"fichaFim":10,"taxaMaquininha":2,
                 "valorDinheiro":500,"manobristas":[%s]}
                """.formatted(data, unidade, String.join(",", equipe));
    }

    /** Linha da equipe; pagaNaFicha null = sem reconhecer, false = "Falta pagar", true = "pago" (PIX). */
    private static String linha(long manobrista, Boolean paga) {
        String extra = paga == null ? "" : paga ? ",\"pagaNaFicha\":true,\"formaPagamento\":\"PIX\"" : ",\"pagaNaFicha\":false";
        return "{\"manobristaId\":" + manobrista + ",\"diaria\":100" + extra + "}";
    }

    private List<Long> equipeGravada(long ficha) {
        return jdbc.sql("SELECT manobrista_id FROM ficha_manobrista WHERE ficha_id = :f ORDER BY ordem")
                .param("f", ficha).query(Long.class).list();
    }

    private long diariasReconhecidas(long ficha) {
        return jdbc.sql("SELECT COUNT(*) FROM diaria_a_pagar WHERE ficha_id = :f").param("f", ficha).query(Long.class).single();
    }

    private static String br(LocalDate d) { return d.format(java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy")); }

    // ------------------------------------------------------------------ 1. equipe da ficha

    @Test
    void tirarOPrimeiroManobristaEReordenarAEquipeSalvamEPreservamDiariasEModalidade() throws Exception {
        String dono = login(DONO);
        corte(hoje.minusYears(1));
        long un = unidade(dono);
        long a = manobrista(dono);
        long b = manobrista(dono);
        long c = manobrista(dono);
        String bPorManobra = "{\"manobristaId\":" + b + ",\"diaria\":100,\"pagaNaFicha\":false,\"modalidade\":\"VALOR_FIXO_POR_MANOBRA\"}";
        long f = criar("/api/fichas", ficha(hoje, un, linha(a, null), bPorManobra, linha(c, false)), dono);
        assertThat(diariasReconhecidas(f)).isEqualTo(2);

        // [A,B,C] -> [B,C]: antes dava 409 por uk_ficha_manobrista
        mvc.perform(com(put("/api/fichas/" + f), dono).content(ficha(hoje, un, linha(b, null), linha(c, null))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.manobristas.length()").value(2))
                .andExpect(jsonPath("$.manobristas[0].manobristaId").value(b))
                .andExpect(jsonPath("$.manobristas[0].modalidade").value("VALOR_FIXO_POR_MANOBRA"));
        assertThat(equipeGravada(f)).containsExactly(b, c);

        // inverter e depois devolver A na frente
        mvc.perform(com(put("/api/fichas/" + f), dono).content(ficha(hoje, un, linha(c, null), linha(b, null))))
                .andExpect(status().isOk());
        assertThat(equipeGravada(f)).containsExactly(c, b);
        mvc.perform(com(put("/api/fichas/" + f), dono).content(ficha(hoje, un, linha(a, null), linha(c, null), linha(b, null))))
                .andExpect(status().isOk());
        assertThat(equipeGravada(f)).containsExactly(a, c, b);

        // as diárias reconhecidas de B e C continuam, e a modalidade de B também
        assertThat(jdbc.sql("SELECT manobrista_id FROM diaria_a_pagar WHERE ficha_id = :f ORDER BY manobrista_id")
                .param("f", f).query(Long.class).list()).containsExactlyInAnyOrder(b, c);
        assertThat(jdbc.sql("SELECT modalidade_custo FROM ficha_manobrista WHERE ficha_id = :f AND manobrista_id = :m")
                .param("f", f).param("m", b).query(String.class).single()).isEqualTo("VALOR_FIXO_POR_MANOBRA");
    }

    // ------------------------------------------------------------------ 2. corte do controle de diárias na edição

    @Test
    void editarADataNaoCruzaOInicioDoControleComDiariaNaoReconhecida() throws Exception {
        String dono = login(DONO);
        LocalDate inicio = hoje.minusDays(3);
        corte(inicio);
        long un = unidade(dono);
        long a = manobrista(dono);

        // depois do corte, com diária ainda não reconhecida: não pode ir para antes
        long depois = criar("/api/fichas", ficha(hoje, un, linha(a, null)), dono);
        mvc.perform(com(put("/api/fichas/" + depois), dono).content(ficha(hoje.minusDays(5), un, linha(a, null))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.mensagem").value(org.hamcrest.Matchers.allOf(
                        org.hamcrest.Matchers.containsString("diária ainda não reconhecida"),
                        org.hamcrest.Matchers.containsString(br(inicio)))));
        assertThat(jdbc.sql("SELECT data FROM ficha WHERE id = :f").param("f", depois).query(LocalDate.class).single())
                .isEqualTo(hoje);
        // do mesmo lado do corte continua livre
        mvc.perform(com(put("/api/fichas/" + depois), dono).content(ficha(hoje.minusDays(1), un, linha(a, null))))
                .andExpect(status().isOk());

        // antes do corte, com diária: não pode vir para depois
        long antes = criar("/api/fichas", ficha(hoje.minusDays(10), un, linha(a, null)), dono);
        mvc.perform(com(put("/api/fichas/" + antes), dono).content(ficha(hoje.minusDays(2), un, linha(a, null))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.mensagem").value(org.hamcrest.Matchers.containsString("criaria pendências de pagamento")));
        // sem diária na nova equipe, pode
        String semDiaria = "{\"manobristaId\":" + a + ",\"diaria\":0}";
        mvc.perform(com(put("/api/fichas/" + antes), dono).content(ficha(hoje.minusDays(2), un, semDiaria)))
                .andExpect(status().isOk());
    }

    @Test
    void corrigirDataContinuaProtegendoOInicioDoControle() throws Exception {
        String dono = login(DONO);
        corte(hoje.minusDays(3));
        long un = unidade(dono);
        long f = criar("/api/fichas", ficha(hoje, un, linha(manobrista(dono), null)), dono);
        mvc.perform(com(post("/api/fichas/" + f + "/correcao-data"), dono)
                        .content("{\"data\":\"" + hoje.minusDays(5) + "\",\"motivo\":\"Lançada no dia errado\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.mensagem").value(org.hamcrest.Matchers.containsString("diária ainda não reconhecida")));
    }

    // ------------------------------------------------------------------ 3. ficha com data futura

    @Test
    void fichaFuturaComFaltaPagarSalvaSemReconhecerAgora() throws Exception {
        String dono = login(DONO);
        corte(hoje.minusYears(1));
        long un = unidade(dono);
        long a = manobrista(dono);
        long f = criar("/api/fichas", ficha(hoje.plusDays(2), un, linha(a, false)), dono);
        assertThat(equipeGravada(f)).containsExactly(a);
        assertThat(diariasReconhecidas(f)).isZero();
        // nem pendência nem pagamento agora: aparece na conferência quando a data chegar
        assertThat(jdbc.sql("SELECT COUNT(*) FROM pagamento_manobrista WHERE manobrista_id = :m").param("m", a)
                .query(Long.class).single()).isZero();
        jdbc.sql("UPDATE ficha SET data = :d WHERE id = :f").param("d", hoje).param("f", f).update();
        String candidatos = mvc.perform(com(get("/api/pagamentos-manobristas/conferencia?unidadeId=" + un), dono))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        assertThat(json.readTree(candidatos).get("itens").findValuesAsText("fichaId")).containsExactly(String.valueOf(f));
    }

    @Test
    void fichaFuturaMarcadaComoPagaERecusadaSemSalvarNada() throws Exception {
        String dono = login(DONO);
        corte(hoje.minusYears(1));
        long un = unidade(dono);
        mvc.perform(com(post("/api/fichas"), dono).content(ficha(hoje.plusDays(1), un, linha(manobrista(dono), true))))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.mensagem").value(
                        "Não dá para registrar pagamento de ficha com data futura; salve como 'Falta pagar'."));
        assertThat(jdbc.sql("SELECT COUNT(*) FROM ficha WHERE unidade_id = :u").param("u", un).query(Long.class).single()).isZero();
    }

    // ------------------------------------------------------------------ 4. teto da diária na conferência

    @Test
    void reconhecerDiariaAcimaDeDezMilERecusado() throws Exception {
        String dono = login(DONO);
        corte(hoje.minusYears(1));
        long un = unidade(dono);
        long a = manobrista(dono);
        long f = criar("/api/fichas", ficha(hoje, un, linha(a, null)), dono);
        String pedido = """
                {"manobristaId":%d,"valor":%s,"custoConferido":100,"dataConferida":"%s","turnoConferido":"NOITE","unidadeConferida":%d}
                """;
        mvc.perform(com(post("/api/pagamentos-manobristas/conferencia/" + f), dono)
                        .content(pedido.formatted(a, "10000.01", hoje, un)))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.campos.valor").value("não pode passar de R$ 10.000 por turno"));
        assertThat(diariasReconhecidas(f)).isZero();
        mvc.perform(com(post("/api/pagamentos-manobristas/conferencia/" + f), dono)
                        .content(pedido.formatted(a, "10000.00", hoje, un)))
                .andExpect(status().isOk());
        assertThat(diariasReconhecidas(f)).isEqualTo(1);
    }

    // ------------------------------------------------------------------ 5. vínculo com evento

    private long evento(String dono, long unidade, String nome, LocalDate dia) throws Exception {
        return criar("/api/eventos", """
                {"unidadeId":%d,"nome":"%s","contratante":"Teste","local":"Local de teste",
                 "inicio":"%sT08:00:00","fim":"%sT22:00:00","veiculosPrevistos":20,
                 "capacidade":50,"equipePrevista":2,"responsavel":"Teste","situacao":"REALIZADO"}
                """.formatted(unidade, nome, dia, dia), dono);
    }

    private static String despesa(long unidade, LocalDate data) {
        return "{\"unidadeId\":" + unidade + ",\"data\":\"" + data
                + "\",\"categoria\":\"Outros\",\"descricao\":\"Despesa do evento\",\"valor\":20}";
    }

    @Test
    void fichaEDespesaVinculadasNaoSaemDaDataNemDaUnidadeDoEvento() throws Exception {
        String dono = login(DONO);
        corte(hoje.minusYears(1));
        long un = unidade(dono);
        long outra = unidade(dono);
        LocalDate dia = hoje.minusDays(1);
        long ev = evento(dono, un, "Casamento", dia);
        String esperado = "Esta ficha está vinculada ao evento \"Casamento\" de " + br(dia)
                + ". Desvincule no financeiro do evento antes de mudar a data/unidade.";

        long f = criar("/api/fichas", ficha(dia, un, linha(manobrista(dono), null)), dono);
        for (String acao : List.of("ENVIAR", "FECHAR")) {
            mvc.perform(com(post("/api/fichas/" + f + "/transicao"), dono).content("{\"acao\":\"" + acao + "\"}"))
                    .andExpect(status().isOk());
        }
        mvc.perform(com(put("/api/eventos/" + ev + "/financeiro/FICHA/" + f), dono)).andExpect(status().isNoContent());

        String correcao = "{\"data\":\"" + dia.minusDays(1) + "\",\"motivo\":\"Lançada no dia errado\"}";
        mvc.perform(com(post("/api/fichas/" + f + "/correcao-data"), dono).content(correcao))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.mensagem").value(esperado));
        // só trocar o turno, sem mudar a data, continua permitido
        mvc.perform(com(post("/api/fichas/" + f + "/correcao-data"), dono)
                        .content("{\"data\":\"" + dia + "\",\"turno\":\"dia\",\"motivo\":\"Turno lançado errado\"}"))
                .andExpect(status().isOk());

        mvc.perform(com(post("/api/fichas/" + f + "/transicao"), dono)
                        .content("{\"acao\":\"REABRIR\",\"justificativa\":\"Revisão de teste\"}"))
                .andExpect(status().isOk());
        String corpo = ficha(dia, un, linha(manobrista(dono), null)).replace("\"noite\"", "\"dia\"");
        mvc.perform(com(put("/api/fichas/" + f), dono).content(corpo.replace(dia.toString(), dia.plusDays(1).toString())))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.mensagem").value(esperado));
        mvc.perform(com(put("/api/fichas/" + f), dono).content(corpo.replace("\"unidadeId\":" + un, "\"unidadeId\":" + outra)))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.mensagem").value(esperado));
        mvc.perform(com(put("/api/fichas/" + f), dono).content(corpo)).andExpect(status().isOk());

        long d = criar("/api/despesas", despesa(un, dia), dono);
        mvc.perform(com(put("/api/eventos/" + ev + "/financeiro/DESPESA/" + d), dono)).andExpect(status().isNoContent());
        String esperadoDespesa = esperado.replace("Esta ficha está vinculada", "Esta despesa está vinculada");
        mvc.perform(com(put("/api/despesas/" + d), dono).content(despesa(un, dia.plusDays(1))))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.mensagem").value(esperadoDespesa));
        mvc.perform(com(put("/api/despesas/" + d), dono).content(despesa(outra, dia)))
                .andExpect(status().isConflict()).andExpect(jsonPath("$.mensagem").value(esperadoDespesa));
        mvc.perform(com(put("/api/despesas/" + d), dono).content(despesa(un, dia).replace("\"valor\":20", "\"valor\":30")))
                .andExpect(status().isOk());
        assertThat(jdbc.sql("SELECT data FROM despesa WHERE id = :d").param("d", d).query(LocalDate.class).single()).isEqualTo(dia);

        // desvinculado, pode mudar
        mvc.perform(com(delete("/api/eventos/" + ev + "/financeiro/FICHA/" + f), dono)).andExpect(status().isNoContent());
        mvc.perform(com(post("/api/fichas/" + f + "/correcao-data"), dono).content(correcao)).andExpect(status().isOk());
        mvc.perform(com(delete("/api/eventos/" + ev + "/financeiro/DESPESA/" + d), dono)).andExpect(status().isNoContent());
        mvc.perform(com(put("/api/despesas/" + d), dono).content(despesa(outra, dia))).andExpect(status().isOk());
    }

    // ------------------------------------------------------------------ 6. criações simultâneas do mesmo turno

    /**
     * Simula a corrida: outra transação já inseriu (sem commit) a ficha do mesmo turno. A verificação prévia não a vê,
     * o INSERT da requisição espera a trava da restrição única e, com o commit da outra, recebe a violação.
     */
    @Test
    void criacaoSimultaneaDoMesmoTurnoDevolveAMensagemDeFichaDuplicada() throws Exception {
        String dono = login(DONO);
        corte(hoje.minusYears(1));
        long un = unidade(dono);
        String corpo = ficha(hoje, un);
        try (var outra = dataSource.getConnection()) {
            outra.setAutoCommit(false);
            try (var ins = outra.prepareStatement("""
                    INSERT INTO ficha (data, unidade_id, turno, ficha_inicio, ficha_fim, fichas_canceladas, total_carros,
                        valor_dinheiro, valor_cartao, taxa_maquininha, total_bruto, total_liquido)
                    VALUES (?, ?, 'NOITE', 0, 10, 0, 10, 0, 0, 0, 0, 0)""")) {
                ins.setObject(1, hoje);
                ins.setLong(2, un);
                ins.executeUpdate();
            }
            var resposta = java.util.concurrent.CompletableFuture.supplyAsync(() -> {
                try {
                    return mvc.perform(com(post("/api/fichas"), dono).content(corpo)).andReturn().getResponse();
                } catch (Exception e) {
                    throw new IllegalStateException(e);
                }
            });
            // espera a requisição chegar ao INSERT (preso na trava da outra transação) antes do commit
            long limite = System.currentTimeMillis() + 10_000;
            while (!resposta.isDone() && System.currentTimeMillis() < limite && !insertEsperando()) {
                Thread.sleep(20);
            }
            Thread.sleep(200);
            assertThat(resposta.isDone()).as("a requisição deveria esperar a outra transação").isFalse();
            outra.commit();
            var r = resposta.get(10, java.util.concurrent.TimeUnit.SECONDS);
            assertThat(r.getStatus()).isEqualTo(409);
            assertThat(json.readTree(r.getContentAsString()).get("mensagem").asText())
                    .isEqualTo("Já existe uma ficha para esta unidade, data e turno.");
        }
        assertThat(jdbc.sql("SELECT COUNT(*) FROM ficha WHERE unidade_id = :u").param("u", un).query(Long.class).single()).isEqualTo(1);
    }

    private boolean insertEsperando() {
        return jdbc.sql("SELECT COUNT(*) FROM information_schema.sessions WHERE executing_statement LIKE 'insert into ficha (%'")
                .query(Long.class).single() > 0;
    }
}
