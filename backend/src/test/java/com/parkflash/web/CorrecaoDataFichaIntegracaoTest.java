package com.parkflash.web;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** Corrigir data da ficha: só o proprietário, mesmo com diárias pagas, sem mexer em valores e pagamentos. */
@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@TestPropertySource(properties = "spring.datasource.url=jdbc:h2:mem:parkflash-correcao-data;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DEFAULT_NULL_ORDERING=HIGH")
class CorrecaoDataFichaIntegracaoTest {

    private final LocalDate errada = LocalDate.now(com.parkflash.servico.PagamentoManobristaService.FUSO_NEGOCIO);
    private final LocalDate certa = errada.minusDays(3);

    @Autowired private MockMvc mvc;
    @Autowired private ObjectMapper json;
    @Autowired private JdbcClient jdbc;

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

    private long fichaPaga(String dono, long unidade, long pessoa, LocalDate data) throws Exception {
        return criar("/api/fichas", """
                {"data":"%s","unidadeId":%d,"turno":"noite","fichaInicio":0,"fichaFim":10,"taxaMaquininha":2,
                 "valorDinheiro":500,"manobristas":[{"manobristaId":%d,"pagaNaFicha":true,"formaPagamento":"PIX","diaria":120}]}
                """.formatted(data, unidade, pessoa), dono);
    }

    private static String corpo(LocalDate data, String motivo) {
        return "{\"data\":\"" + data + "\",\"motivo\":" + (motivo == null ? "null" : "\"" + motivo + "\"") + "}";
    }

    private void corte(LocalDate d) {
        jdbc.sql("UPDATE controle_diarias_inicio SET data_corte = :d WHERE id = 1").param("d", d).update();
    }

    private long unidade(String dono) throws Exception {
        return criar("/api/unidades", "{\"nome\":\"Unidade " + UUID.randomUUID() + "\",\"endereco\":\"Rua\"}", dono);
    }

    private long manobrista(String dono) throws Exception {
        return criar("/api/manobristas", "{\"nome\":\"Manobrista " + UUID.randomUUID() + "\"}", dono);
    }

    private static String br(LocalDate d) { return d.format(java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy")); }

    @Test
    void fichaAntesDoCorteSalvaSemDiariaNemPagamentoEDepoisDoCorteContinuaCriando() throws Exception {
        String dono = login("lucasrodrigues.10@icloud.com");
        long un = unidade(dono);
        long pessoa = manobrista(dono);
        corte(errada.minusDays(10));
        mvc.perform(com(get("/api/fichas/controle-diarias"), dono)).andExpect(status().isOk())
                .andExpect(jsonPath("$.inicio").value(errada.minusDays(10).toString()));

        long antes = fichaPaga(dono, un, pessoa, errada.minusDays(20));
        assertThat(jdbc.sql("SELECT COUNT(*) FROM ficha_manobrista WHERE ficha_id = :f").param("f", antes).query(Long.class).single()).isEqualTo(1);
        assertThat(jdbc.sql("SELECT COUNT(*) FROM diaria_a_pagar WHERE ficha_id = :f").param("f", antes).query(Long.class).single()).isZero();
        assertThat(jdbc.sql("SELECT COUNT(*) FROM pagamento_manobrista p WHERE p.manobrista_id = :m").param("m", pessoa).query(Long.class).single()).isZero();

        long depois = fichaPaga(dono, un, pessoa, errada);
        assertThat(jdbc.sql("SELECT COUNT(*) FROM diaria_a_pagar WHERE ficha_id = :f").param("f", depois).query(Long.class).single()).isEqualTo(1);
    }

    @Test
    void corrigeDataComDiariaPagaMantendoPagamentoEValores() throws Exception {
        String dono = login("lucasrodrigues.10@icloud.com");
        corte(errada.minusYears(1));
        long unidade = unidade(dono);
        long pessoa = manobrista(dono);
        long ficha = fichaPaga(dono, unidade, pessoa, errada);
        var antes = jdbc.sql("SELECT p.id, p.valor, p.data_pagamento FROM pagamento_manobrista p WHERE p.manobrista_id = :m")
                .param("m", pessoa).query().singleRow();
        var diariaAntes = jdbc.sql("SELECT valor, custo, pagamento_ativo_id FROM diaria_a_pagar WHERE ficha_id = :f")
                .param("f", ficha).query().singleRow();

        mvc.perform(com(post("/api/fichas/" + ficha + "/correcao-data"), dono)
                        .content(corpo(certa, "Lançada com a data do dia errado")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data").value(certa.toString()))
                .andExpect(jsonPath("$.totalBruto").value(500.0));

        assertThat(jdbc.sql("SELECT data_trabalho FROM diaria_a_pagar WHERE ficha_id = :f").param("f", ficha)
                .query(LocalDate.class).single()).isEqualTo(certa);
        var depoisPag = jdbc.sql("SELECT p.id, p.valor, p.data_pagamento FROM pagamento_manobrista p WHERE p.manobrista_id = :m")
                .param("m", pessoa).query().singleRow();
        assertThat(depoisPag.get("id")).isEqualTo(antes.get("id"));
        assertThat(depoisPag.get("valor")).isEqualTo(antes.get("valor"));
        assertThat(((java.sql.Date) depoisPag.get("data_pagamento")).toLocalDate()).isEqualTo(certa);
        assertThat(jdbc.sql("SELECT valor, custo, pagamento_ativo_id FROM diaria_a_pagar WHERE ficha_id = :f")
                .param("f", ficha).query().singleRow()).isEqualTo(diariaAntes);

        String historico = mvc.perform(com(get("/api/fichas/" + ficha + "/historico"), dono))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        JsonNode primeiro = json.readTree(historico).get(0);
        assertThat(primeiro.get("acao").asText()).isEqualTo("CORRIGIR_DATA");
        assertThat(primeiro.get("justificativa").asText()).contains("Lançada com a data do dia errado")
                .contains("De " + br(errada)).contains("para " + br(certa))
                .contains("1 pagamento na ficha movido para " + br(certa));
    }

    private LocalDate dataPagamento(long pessoa) {
        return jdbc.sql("SELECT data_pagamento FROM pagamento_manobrista WHERE manobrista_id = :m ORDER BY id")
                .param("m", pessoa).query(LocalDate.class).list().get(0);
    }

    private void corrigir(String dono, long ficha) throws Exception {
        mvc.perform(com(post("/api/fichas/" + ficha + "/correcao-data"), dono).content(corpo(certa, "Lançada com a data errada")))
                .andExpect(status().isOk());
    }

    @Test
    void pagamentoFeitoEmOutraDataNaoMuda() throws Exception {
        String dono = login("lucasrodrigues.10@icloud.com");
        corte(errada.minusYears(1));
        long pessoa = manobrista(dono);
        long ficha = fichaPaga(dono, unidade(dono), pessoa, errada);
        jdbc.sql("UPDATE pagamento_manobrista SET data_pagamento = :d WHERE manobrista_id = :m")
                .param("d", errada.minusDays(1)).param("m", pessoa).update();
        corrigir(dono, ficha);
        assertThat(dataPagamento(pessoa)).isEqualTo(errada.minusDays(1));
    }

    @Test
    void recusaNovaDataDepoisDePagamentoFeitoEmOutroDia() throws Exception {
        String dono = login("lucasrodrigues.10@icloud.com");
        corte(errada.minusYears(1));
        long pessoa = manobrista(dono);
        // trabalhou em "certa" (3 dias atrás) e recebeu num outro dia, 2 dias atrás
        long ficha = fichaPaga(dono, unidade(dono), pessoa, certa);
        LocalDate pagoEm = certa.plusDays(1);
        jdbc.sql("UPDATE pagamento_manobrista SET data_pagamento = :d WHERE manobrista_id = :m")
                .param("d", pagoEm).param("m", pessoa).update();

        // mover a ficha para depois do pagamento deixaria o pagamento antes do dia trabalhado
        mvc.perform(com(post("/api/fichas/" + ficha + "/correcao-data"), dono).content(corpo(errada, "Lançada com a data errada")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.mensagem").value(org.hamcrest.Matchers.allOf(
                        org.hamcrest.Matchers.containsString("paga em " + br(pagoEm)),
                        org.hamcrest.Matchers.containsString("até " + br(pagoEm)),
                        org.hamcrest.Matchers.containsString("estorne o pagamento"))));
        assertThat(jdbc.sql("SELECT data FROM ficha WHERE id = :f").param("f", ficha).query(LocalDate.class).single()).isEqualTo(certa);
        assertThat(jdbc.sql("SELECT data_trabalho FROM diaria_a_pagar WHERE ficha_id = :f").param("f", ficha)
                .query(LocalDate.class).single()).isEqualTo(certa);
        assertThat(dataPagamento(pessoa)).isEqualTo(pagoEm);

        // até o dia do pagamento pode
        mvc.perform(com(post("/api/fichas/" + ficha + "/correcao-data"), dono).content(corpo(pagoEm, "Lançada com a data errada")))
                .andExpect(status().isOk());
        assertThat(dataPagamento(pessoa)).isEqualTo(pagoEm);
    }

    @Test
    void pagamentoEstornadoNaoBloqueiaNovaData() throws Exception {
        String dono = login("lucasrodrigues.10@icloud.com");
        corte(errada.minusYears(1));
        long pessoa = manobrista(dono);
        long ficha = fichaPaga(dono, unidade(dono), pessoa, certa);
        jdbc.sql("UPDATE pagamento_manobrista SET data_pagamento = :d, estornado_em = CURRENT_TIMESTAMP, estornado_por = 1, estornador = 'T', motivo_estorno = 'teste' WHERE manobrista_id = :m")
                .param("d", certa.plusDays(1)).param("m", pessoa).update();
        mvc.perform(com(post("/api/fichas/" + ficha + "/correcao-data"), dono).content(corpo(errada, "Lançada com a data errada")))
                .andExpect(status().isOk());
    }

    @Test
    void pagamentoNaFichaQueJuntaOutraFichaBloqueiaDataPosterior() throws Exception {
        String dono = login("lucasrodrigues.10@icloud.com");
        corte(errada.minusYears(1));
        long unidade = unidade(dono);
        long pessoa = manobrista(dono);
        long f1 = fichaPaga(dono, unidade, pessoa, certa);
        long f2 = fichaPaga(dono, unidade, pessoa, certa.minusDays(10));
        long pag1 = jdbc.sql("SELECT pagamento_ativo_id FROM diaria_a_pagar WHERE ficha_id = :f").param("f", f1)
                .query(Long.class).single();
        long diaria2 = jdbc.sql("SELECT id FROM diaria_a_pagar WHERE ficha_id = :f").param("f", f2).query(Long.class).single();
        jdbc.sql("INSERT INTO pagamento_manobrista_item (pagamento_id, diaria_id, revisao, unidade_nome) VALUES (:p, :d, 0, 'X')")
                .param("p", pag1).param("d", diaria2).update();
        // o pagamento junta duas fichas, então não acompanha a correção e ficaria antes do novo dia
        mvc.perform(com(post("/api/fichas/" + f1 + "/correcao-data"), dono).content(corpo(errada, "Lançada com a data errada")))
                .andExpect(status().isBadRequest());
    }

    @Test
    void pagamentoQueJuntaDiariasDeDuasFichasNaoMuda() throws Exception {
        String dono = login("lucasrodrigues.10@icloud.com");
        corte(errada.minusYears(1));
        long unidade = unidade(dono);
        long pessoa = manobrista(dono);
        long f1 = fichaPaga(dono, unidade, pessoa, errada);
        long f2 = fichaPaga(dono, unidade, pessoa, errada.minusDays(10));
        long pag1 = jdbc.sql("SELECT pagamento_ativo_id FROM diaria_a_pagar WHERE ficha_id = :f").param("f", f1)
                .query(Long.class).single();
        long diaria2 = jdbc.sql("SELECT id FROM diaria_a_pagar WHERE ficha_id = :f").param("f", f2).query(Long.class).single();
        jdbc.sql("INSERT INTO pagamento_manobrista_item (pagamento_id, diaria_id, revisao, unidade_nome) VALUES (:p, :d, 0, 'X')")
                .param("p", pag1).param("d", diaria2).update();
        corrigir(dono, f1);
        assertThat(jdbc.sql("SELECT data_pagamento FROM pagamento_manobrista WHERE id = :p").param("p", pag1)
                .query(LocalDate.class).single()).isEqualTo(errada);
    }

    @Test
    void pagamentoEstornadoNaoMuda() throws Exception {
        String dono = login("lucasrodrigues.10@icloud.com");
        corte(errada.minusYears(1));
        long pessoa = manobrista(dono);
        long ficha = fichaPaga(dono, unidade(dono), pessoa, errada);
        jdbc.sql("UPDATE pagamento_manobrista SET estornado_em = CURRENT_TIMESTAMP, estornado_por = 1, estornador = 'T', motivo_estorno = 'teste' WHERE manobrista_id = :m")
                .param("m", pessoa).update();
        corrigir(dono, ficha);
        assertThat(dataPagamento(pessoa)).isEqualTo(errada);
    }

    @Test
    void respostaInformaMesesAfetadosQuandoTrocaDeMes() throws Exception {
        String dono = login("lucasrodrigues.10@icloud.com");
        long ficha = fichaPaga(dono, unidade(dono), manobrista(dono), errada);
        corte(errada.minusYears(1));
        LocalDate outroMes = errada.minusMonths(2);
        mvc.perform(com(post("/api/fichas/" + ficha + "/correcao-data"), dono).content(corpo(outroMes, "Mês lançado errado")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.mesesAfetados.length()").value(2))
                .andExpect(jsonPath("$.mesesAfetados[1]").value(java.time.YearMonth.from(outroMes).toString()));
    }

    @Test
    void gerenteERecusado() throws Exception {
        String dono = login("lucasrodrigues.10@icloud.com");
        corte(errada.minusYears(1));
        long ficha = fichaPaga(dono, unidade(dono), manobrista(dono), errada);
        mvc.perform(com(post("/api/fichas/" + ficha + "/correcao-data"), login("pedro@email.com"))
                        .content(corpo(certa, "Data lançada errada")))
                .andExpect(status().isForbidden());
    }

    @Test
    void recusaConflitoDataFuturaMotivoCurtoEIgual() throws Exception {
        String dono = login("lucasrodrigues.10@icloud.com");
        corte(errada.minusYears(1));
        long unidade = unidade(dono);
        long pessoa = manobrista(dono);
        long ficha = fichaPaga(dono, unidade, pessoa, errada);
        // ficha vigente já ocupando o turno de destino (criada hoje e movida direto no banco)
        long outra = criar("/api/fichas", """
                {"data":"%s","unidadeId":%d,"turno":"dia","fichaInicio":0,"fichaFim":10,"taxaMaquininha":2,"valorDinheiro":50}
                """.formatted(errada, unidade), dono);
        jdbc.sql("UPDATE ficha SET data = :d, turno = 'NOITE' WHERE id = :id").param("d", certa).param("id", outra).update();

        mvc.perform(com(post("/api/fichas/" + ficha + "/correcao-data"), dono).content(corpo(certa, "Data lançada errada")))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.mensagem").value("Já existe uma ficha para esta unidade, data e turno."));
        mvc.perform(com(post("/api/fichas/" + ficha + "/correcao-data"), dono)
                        .content(corpo(errada.plusDays(1), "Data lançada errada")))
                .andExpect(status().is4xxClientError());
        mvc.perform(com(post("/api/fichas/" + ficha + "/correcao-data"), dono).content(corpo(errada.minusDays(9), null)))
                .andExpect(status().isBadRequest());
        mvc.perform(com(post("/api/fichas/" + ficha + "/correcao-data"), dono).content(corpo(errada.minusDays(9), "curto")))
                .andExpect(status().isBadRequest());
        mvc.perform(com(post("/api/fichas/" + ficha + "/correcao-data"), dono).content(corpo(errada, "Mesma data de antes")))
                .andExpect(status().isBadRequest());
        assertThat(jdbc.sql("SELECT data FROM ficha WHERE id = :f").param("f", ficha).query(LocalDate.class).single())
                .isEqualTo(errada);
    }

    @Test
    void fichaCanceladaOuInexistenteDa404() throws Exception {
        String dono = login("lucasrodrigues.10@icloud.com");
        long ficha = criar("/api/fichas", """
                {"data":"%s","unidadeId":%d,"turno":"dia","fichaInicio":0,"fichaFim":10,"taxaMaquininha":2,"valorDinheiro":50}
                """.formatted(errada, unidade(dono)), dono);
        mvc.perform(com(delete("/api/fichas/" + ficha), dono)).andExpect(status().isNoContent());
        mvc.perform(com(post("/api/fichas/" + ficha + "/correcao-data"), dono).content(corpo(certa, "Data lançada errada")))
                .andExpect(status().isNotFound());
        mvc.perform(com(post("/api/fichas/99999999/correcao-data"), dono).content(corpo(certa, "Data lançada errada")))
                .andExpect(status().isNotFound());
    }

    @Test
    void corteSoBloqueiaQuemTemDiariaNaoReconhecida() throws Exception {
        String dono = login("lucasrodrigues.10@icloud.com");
        long unidade = unidade(dono);
        long ficha = fichaPaga(dono, unidade, manobrista(dono), errada);
        // corte = data da ficha: com todas as diárias reconhecidas (e pagas), pode ir para antes do corte
        corte(errada);
        mvc.perform(com(post("/api/fichas/" + ficha + "/correcao-data"), dono).content(corpo(certa, "Data lançada errada")))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data").value(certa.toString()));
        assertThat(jdbc.sql("SELECT data_trabalho FROM diaria_a_pagar WHERE ficha_id = :f").param("f", ficha)
                .query(LocalDate.class).single()).isEqualTo(certa);

        // ficha com diária NÃO reconhecida, hoje depois do corte: não pode ir para antes do corte (a diária sumiria)
        long semReconhecer = criar("/api/fichas", """
                {"data":"%s","unidadeId":%d,"turno":"noite","fichaInicio":0,"fichaFim":10,"taxaMaquininha":2,"valorDinheiro":50,
                 "manobristas":[{"manobristaId":%d,"diaria":80}]}
                """.formatted(certa.minusDays(1), unidade, manobrista(dono)), dono);
        corte(certa.minusDays(2));
        mvc.perform(com(post("/api/fichas/" + semReconhecer + "/correcao-data"), dono)
                        .content(corpo(certa.minusDays(3), "Data lançada errada")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.mensagem").value(org.hamcrest.Matchers.containsString("ainda não reconhecida")));

        // ficha antiga (antes do corte) com manobrista sem diária: não pode passar para depois do corte
        corte(errada.plusDays(0));
        long antiga = criar("/api/fichas", """
                {"data":"%s","unidadeId":%d,"turno":"dia","fichaInicio":0,"fichaFim":10,"taxaMaquininha":2,"valorDinheiro":50,
                 "manobristas":[{"manobristaId":%d,"diaria":80}]}
                """.formatted(certa, unidade, manobrista(dono)), dono);
        mvc.perform(com(post("/api/fichas/" + antiga + "/correcao-data"), dono)
                        .content(corpo(errada, "Voltando para a data certa")))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.mensagem").value(org.hamcrest.Matchers.containsString("pendências")));
    }

    @Test
    void fichaCanceladaNaoBloqueiaNovaFichaNoMesmoTurno() throws Exception {
        String dono = login("lucasrodrigues.10@icloud.com");
        long unidade = unidade(dono);
        String corpo = """
                {"data":"%s","unidadeId":%d,"turno":"dia","fichaInicio":0,"fichaFim":10,"taxaMaquininha":2,"valorDinheiro":50}
                """.formatted(errada, unidade);
        long primeira = criar("/api/fichas", corpo, dono);
        mvc.perform(com(delete("/api/fichas/" + primeira), dono)).andExpect(status().isNoContent());
        criar("/api/fichas", corpo, dono);
        mvc.perform(com(post("/api/fichas"), dono).content(corpo)).andExpect(status().isConflict());
    }
}
