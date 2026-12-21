package com.parkflash.web;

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

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@TestPropertySource(properties = "spring.datasource.url=jdbc:h2:mem:parkflash-manobrista-exclusao;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DEFAULT_NULL_ORDERING=HIGH")
class ManobristaExclusaoIntegracaoTest {

    private static final String PROPRIETARIO = "lucasrodrigues.10@icloud.com";
    private static final String GERENTE = "pedro@email.com";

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

    private long criar(String dono, String nome) throws Exception {
        String corpo = mvc.perform(com(post("/api/manobristas"), dono).content("{\"nome\":\"" + nome + "\"}"))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        return json.readTree(corpo).get("id").asLong();
    }

    private long contar(long id) {
        return jdbc.sql("SELECT COUNT(*) FROM manobrista WHERE id = :id").param("id", id).query(Long.class).single();
    }

    @Test
    void excluiManobristaSemVinculo() throws Exception {
        String dono = login(PROPRIETARIO);
        long id = criar(dono, "Sem Vinculo");
        mvc.perform(com(delete("/api/manobristas/" + id + "/definitivo"), dono)).andExpect(status().isNoContent());
        assertThat(contar(id)).isZero();
        mvc.perform(com(delete("/api/manobristas/" + id + "/definitivo"), dono)).andExpect(status().isNotFound());
    }

    @Test
    void recusaComFichaEComEscala() throws Exception {
        String dono = login(PROPRIETARIO);
        long comFicha = criar(dono, "Com Ficha");
        long fichaId = jdbc.sql("SELECT ficha_id FROM ficha_manobrista LIMIT 1").query(Long.class).single();
        jdbc.sql("INSERT INTO ficha_manobrista (ficha_id, ordem, manobrista_id, diaria) VALUES (:f, 99, :m, 100)")
                .param("f", fichaId).param("m", comFicha).update();
        mvc.perform(com(delete("/api/manobristas/" + comFicha + "/definitivo"), dono))
                .andExpect(status().isConflict())
                .andExpect(content().string(containsString("Com Ficha tem 1 ficha.")))
                .andExpect(content().string(containsString("desative o manobrista")));
        assertThat(contar(comFicha)).isEqualTo(1);

        long comEscala = criar(dono, "Com Escala");
        jdbc.sql("INSERT INTO escala (unidade_id, inicio, fim, responsavel, situacao) VALUES (1, TIMESTAMP '2030-01-01 08:00:00', TIMESTAMP '2030-01-01 18:00:00', 'Teste', 'PLANEJADA')").update();
        long escalaId = jdbc.sql("SELECT MAX(id) FROM escala").query(Long.class).single();
        jdbc.sql("INSERT INTO escala_manobrista (escala_id, manobrista_id) VALUES (:e, :m)")
                .param("e", escalaId).param("m", comEscala).update();
        mvc.perform(com(delete("/api/manobristas/" + comEscala + "/definitivo"), dono))
                .andExpect(status().isConflict())
                .andExpect(content().string(containsString("1 escala.")));
        assertThat(contar(comEscala)).isEqualTo(1);
    }

    @Test
    void somenteProprietarioExclui() throws Exception {
        String dono = login(PROPRIETARIO);
        long id = criar(dono, "Protegido");
        mvc.perform(com(delete("/api/manobristas/" + id + "/definitivo"), login(GERENTE))).andExpect(status().isForbidden());
        assertThat(contar(id)).isEqualTo(1);
    }
}
