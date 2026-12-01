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

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** Reativar login desativado: só o proprietário, nunca login de sócio, com auditoria. */
@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@TestPropertySource(properties = "spring.datasource.url=jdbc:h2:mem:parkflash-reativacao;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DEFAULT_NULL_ORDERING=HIGH")
class UsuarioReativacaoIntegracaoTest {

    @Autowired private MockMvc mvc;
    @Autowired private ObjectMapper json;
    @Autowired private JdbcClient jdbc;

    private String login(String email, String senha) throws Exception {
        String corpo = mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content("{\"identificador\":\"" + email + "\",\"senha\":\"" + senha + "\"}"))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return json.readTree(corpo).get("token").asText();
    }

    private static MockHttpServletRequestBuilder com(MockHttpServletRequestBuilder req, String token) {
        return req.header("Authorization", "Bearer " + token).contentType(MediaType.APPLICATION_JSON);
    }

    private long gerenteDesativado(String dono, String email) throws Exception {
        String r = mvc.perform(com(post("/api/usuarios"), dono).content("""
                        {"nome":"Gerente temporário","email":"%s","nivel":"GERENTE","senha":"senha-forte-123","unidadeIds":[1]}
                        """.formatted(email)))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        long id = json.readTree(r).get("id").asLong();
        mvc.perform(com(delete("/api/usuarios/" + id), dono)).andExpect(status().isNoContent());
        return id;
    }

    @Test
    void reativaLoginDesativadoComAuditoriaESemReviverTokensAntigos() throws Exception {
        String dono = login("lucasrodrigues.10@icloud.com", "123456");
        String email = "temp-" + UUID.randomUUID() + "@email.com";
        String r = mvc.perform(com(post("/api/usuarios"), dono).content("""
                        {"nome":"Gerente temporário","email":"%s","nivel":"GERENTE","senha":"senha-forte-123","unidadeIds":[1]}
                        """.formatted(email)))
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString();
        long id = json.readTree(r).get("id").asLong();
        String tokenAntigo = login(email, "senha-forte-123");
        mvc.perform(com(delete("/api/usuarios/" + id), dono)).andExpect(status().isNoContent());

        mvc.perform(com(post("/api/usuarios/" + id + "/reativacao"), dono))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(id))
                .andExpect(jsonPath("$.ativo").value(true))
                .andExpect(jsonPath("$.nivel").value("Gerente"));

        mvc.perform(com(get("/api/usuarios/" + id + "/auditoria"), dono)).andExpect(status().isOk())
                .andExpect(jsonPath("$.itens[0].campo").value("Situação"))
                .andExpect(jsonPath("$.itens[0].anterior").value("Desativado"))
                .andExpect(jsonPath("$.itens[0].atual").value("Ativo"));
        assertThat(jdbc.sql("SELECT acao FROM auditoria_usuario WHERE usuario_id = :id ORDER BY id DESC LIMIT 1")
                .param("id", id).query(String.class).single()).isEqualTo("REATIVAR");

        // o token emitido antes da desativação não volta a valer; um login novo funciona
        mvc.perform(com(get("/api/fichas"), tokenAntigo)).andExpect(status().isUnauthorized());
        mvc.perform(com(get("/api/fichas"), login(email, "senha-forte-123"))).andExpect(status().isOk());
    }

    @Test
    void usuarioJaAtivoDevolve409() throws Exception {
        String dono = login("lucasrodrigues.10@icloud.com", "123456");
        mvc.perform(com(post("/api/usuarios/2/reativacao"), dono))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.mensagem").value("Este usuário já está ativo."));
    }

    @Test
    void loginDeSocioDesativadoERecusado() throws Exception {
        String dono = login("lucasrodrigues.10@icloud.com", "123456");
        mvc.perform(com(delete("/api/usuarios/4"), dono)).andExpect(status().isNoContent());
        mvc.perform(com(post("/api/usuarios/4/reativacao"), dono))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.mensagem").value("Este login era de um sócio e perdeu o vínculo ao ser desativado. "
                        + "Crie um novo login para o sócio."));
        assertThat(jdbc.sql("SELECT ativo FROM usuario WHERE id = 4").query(Boolean.class).single()).isFalse();
    }

    @Test
    void semPermissaoDeDesativarNaoReativa() throws Exception {
        String dono = login("lucasrodrigues.10@icloud.com", "123456");
        long id = gerenteDesativado(dono, "temp-" + UUID.randomUUID() + "@email.com");
        mvc.perform(com(post("/api/usuarios/" + id + "/reativacao"), login("pedro@email.com", "123456")))
                .andExpect(status().isForbidden());
        mvc.perform(com(post("/api/usuarios/" + id + "/reativacao"), login("dario@email.com", "123456")))
                .andExpect(status().isForbidden());
        assertThat(jdbc.sql("SELECT ativo FROM usuario WHERE id = :id").param("id", id).query(Boolean.class).single()).isFalse();
        mvc.perform(com(post("/api/usuarios/999999/reativacao"), dono)).andExpect(status().isNotFound());
    }
}
