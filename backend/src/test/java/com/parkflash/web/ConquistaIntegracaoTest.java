package com.parkflash.web;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.parkflash.repositorio.UsuarioRepository;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@TestPropertySource(properties = "spring.datasource.url=jdbc:h2:mem:parkflash-conquistas;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DEFAULT_NULL_ORDERING=HIGH")
class ConquistaIntegracaoTest {

    private static final String PROPRIETARIO = "lucasrodrigues.10@icloud.com";
    private static final String GERENTE = "pedro@email.com";
    private static final String OPERADOR = "dario@email.com";

    @Autowired private MockMvc mvc;
    @Autowired private ObjectMapper json;
    @Autowired private JdbcClient jdbc;
    @Autowired private UsuarioRepository usuarios;

    private String login(String email) throws Exception {
        String corpo = mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"identificador\":\"" + email + "\",\"senha\":\"123456\"}"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return json.readTree(corpo).get("token").asText();
    }

    private JsonNode conquistas(String token) throws Exception {
        return json.readTree(mvc.perform(get("/api/conquistas").header("Authorization", "Bearer " + token))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString());
    }

    private static LocalDate mesAnterior() {
        return YearMonth.now(ZoneId.of("America/Sao_Paulo")).minusMonths(1).atDay(10);
    }

    /** Unidade nova só do gerente: isola o teste dos dados de demonstração. */
    private long unidadeDoGerente() {
        jdbc.sql("INSERT INTO unidade (nome, endereco) VALUES ('Unidade conquistas', 'Rua de teste')").update();
        long unidade = jdbc.sql("SELECT id FROM unidade WHERE nome = 'Unidade conquistas'").query(Long.class).single();
        usuarios.findById(2L).orElseThrow().definirUnidades(Set.of(unidade));
        usuarios.flush();
        return unidade;
    }

    private long ficha(long unidade, LocalDate data, String turno, String situacao) {
        jdbc.sql("""
                INSERT INTO ficha (data, unidade_id, turno, ficha_inicio, ficha_fim, fichas_canceladas, total_carros,
                    valor_dinheiro, valor_cartao, taxa_maquininha, total_bruto, total_liquido, situacao)
                VALUES (:data, :unidade, :turno, 1, 2, 0, 1, 10, 0, 0, 10, 10, :situacao)
                """).param("data", data).param("unidade", unidade).param("turno", turno).param("situacao", situacao).update();
        return jdbc.sql("SELECT MAX(id) FROM ficha").query(Long.class).single();
    }

    private void historico(long ficha, long unidade, String acao) {
        jdbc.sql("INSERT INTO ficha_historico (ficha_id, ator_id, unidade_id, acao) VALUES (:f, 1, :u, :a)")
                .param("f", ficha).param("u", unidade).param("a", acao).update();
    }

    private long manobrista() {
        jdbc.sql("INSERT INTO manobrista (nome) VALUES ('Teste conquistas')").update();
        return jdbc.sql("SELECT MAX(id) FROM manobrista").query(Long.class).single();
    }

    /** Diária do dia trabalhado, paga `diasDepois` dias depois (nulo = sem pagamento); `estornado` marca o pagamento como estornado. */
    private void diaria(long ficha, long unidade, long manobrista, LocalDate trabalho, Integer diasDepois, boolean estornado) {
        Long pagamento = null;
        if (diasDepois != null) {
            jdbc.sql("""
                    INSERT INTO pagamento_manobrista (operacao, manobrista_id, manobrista_nome, valor, data_pagamento, forma, confirmado_por,
                        confirmador, estornado_em)
                    VALUES (RANDOM_UUID(), :m, 'Teste', 50, :d, 'PIX', 1, 'Teste', :est)
                    """).param("m", manobrista).param("d", trabalho.plusDays(diasDepois))
                    .param("est", estornado ? java.time.OffsetDateTime.now() : null).update();
            pagamento = jdbc.sql("SELECT MAX(id) FROM pagamento_manobrista").query(Long.class).single();
        }
        jdbc.sql("""
                INSERT INTO diaria_a_pagar (ficha_id, manobrista_id, unidade_id, data_trabalho, custo, valor, reconhecido_por, reconhecedor,
                    pagamento_ativo_id)
                VALUES (:f, :m, :u, :d, 50, 50, 1, 'Teste', :p)
                """).param("f", ficha).param("m", manobrista).param("u", unidade).param("d", trabalho).param("p", pagamento).update();
    }

    @Test
    void semLoginE401() throws Exception {
        mvc.perform(get("/api/conquistas")).andExpect(status().isUnauthorized());
    }

    @Test
    void semDadoNoMesAnteriorNadaEConquista() throws Exception {
        unidadeDoGerente();
        JsonNode c = conquistas(login(GERENTE));
        assertThat(c.get("mesAnteriorSemDevolucao").asBoolean()).isFalse();
        assertThat(c.get("diariasMesAnteriorEmDia").asBoolean()).isFalse();
    }

    @Test
    void mesSemDevolucaoConsideraSoFichasDoEscopoEIgnoraCanceladas() throws Exception {
        long unidade = unidadeDoGerente();
        long f = ficha(unidade, mesAnterior(), "zc1", "FECHADA");
        historico(f, unidade, "ENVIAR");
        historico(f, unidade, "FECHAR");
        assertThat(conquistas(login(GERENTE)).get("mesAnteriorSemDevolucao").asBoolean()).isTrue();

        // devolução em ficha de outra unidade não atrapalha o gerente
        long outra = ficha(1, mesAnterior(), "zc2", "FECHADA");
        historico(outra, 1, "DEVOLVER");
        assertThat(conquistas(login(GERENTE)).get("mesAnteriorSemDevolucao").asBoolean()).isTrue();

        // devolução na unidade dele tira a conquista
        long devolvida = ficha(unidade, mesAnterior(), "zc3", "FECHADA");
        historico(devolvida, unidade, "DEVOLVER");
        assertThat(conquistas(login(GERENTE)).get("mesAnteriorSemDevolucao").asBoolean()).isFalse();
    }

    @Test
    void diariasEmDiaExigemPagamentoAtivoAteSeteDias() throws Exception {
        long unidade = unidadeDoGerente();
        long m = manobrista();
        LocalDate dia = mesAnterior();
        diaria(ficha(unidade, dia, "zd1", "FECHADA"), unidade, m, dia, 7, false);
        assertThat(conquistas(login(GERENTE)).get("diariasMesAnteriorEmDia").asBoolean()).isTrue();

        long m2 = manobrista();
        diaria(ficha(unidade, dia, "zd2", "FECHADA"), unidade, m2, dia, 8, false); // 8 dias: atrasada
        assertThat(conquistas(login(GERENTE)).get("diariasMesAnteriorEmDia").asBoolean()).isFalse();
    }

    @Test
    void diariaSemPagamentoOuEstornadaNaoEEmDia() throws Exception {
        long unidade = unidadeDoGerente();
        LocalDate dia = mesAnterior();
        diaria(ficha(unidade, dia, "ze1", "FECHADA"), unidade, manobrista(), dia, null, false);
        assertThat(conquistas(login(GERENTE)).get("diariasMesAnteriorEmDia").asBoolean()).isFalse();
    }

    @Test
    void operadorENuncaRecebeConquistaComDinheiro() throws Exception {
        JsonNode c = conquistas(login(OPERADOR));
        assertThat(c.get("mesAnteriorSemDevolucao").asBoolean()).isFalse();
        assertThat(c.get("diariasMesAnteriorEmDia").asBoolean()).isFalse();
    }

    @Test
    void proprietarioConsultaSemErro() throws Exception {
        assertThat(conquistas(login(PROPRIETARIO)).has("mesAnteriorSemDevolucao")).isTrue();
    }
}
