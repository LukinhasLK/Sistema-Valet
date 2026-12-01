package com.parkflash.web;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.annotation.Transactional;

import java.net.URI;
import java.time.LocalDate;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/** Permissões por perfil: só o proprietário edita, e o servidor aplica (limite de dias, valores, rotas, edição, pagamento). */
@SpringBootTest
@AutoConfigureMockMvc
@Transactional
@TestPropertySource(properties = "spring.datasource.url=jdbc:h2:mem:parkflash-permissoes;MODE=PostgreSQL;DATABASE_TO_LOWER=TRUE;DEFAULT_NULL_ORDERING=HIGH")
class PermissoesPerfilIntegracaoTest {

    private static final String PROPRIETARIO = "lucasrodrigues.10@icloud.com";
    private static final String GERENTE = "pedro@email.com";
    private static final String OPERADOR = "dario@email.com";

    private final LocalDate hoje = LocalDate.now(com.parkflash.servico.PagamentoManobristaService.FUSO_NEGOCIO);

    @Autowired private MockMvc mvc;
    @Autowired private ObjectMapper json;
    @Autowired private JdbcClient jdbc;

    private String dono, gerente, operador;
    private long unidade;

    @BeforeEach
    void preparar() throws Exception {
        dono = login(PROPRIETARIO);
        unidade = criar("/api/unidades", "{\"nome\":\"Unidade " + UUID.randomUUID() + "\",\"endereco\":\"Rua\"}", dono);
        for (long usuario : new long[]{2, 3}) {
            jdbc.sql("INSERT INTO usuario_unidade (usuario_id, unidade_id) VALUES (:u, :n)").param("u", usuario).param("n", unidade).update();
        }
        // depois do vínculo: o teste roda numa transação só, e o usuário carregado antes não enxergaria a unidade nova
        gerente = login(GERENTE);
        operador = login(OPERADOR);
    }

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

    private JsonNode ler(ResultActions r) throws Exception {
        return json.readTree(r.andReturn().getResponse().getContentAsString());
    }

    private static String ficha(LocalDate data, long unidade) {
        return ficha(data, unidade, "noite");
    }

    private static String ficha(LocalDate data, long unidade, String turno) {
        return """
                {"data":"%s","unidadeId":%d,"turno":"%s","fichaInicio":0,"fichaFim":10,"taxaMaquininha":2,
                 "valorDinheiro":500,"valorCartao":100}
                """.formatted(data, unidade, turno);
    }

    private long fichaDoDono(LocalDate data) throws Exception {
        return criar("/api/fichas", ficha(data, unidade), dono);
    }

    private static String permissoes(String dias, boolean valores, boolean painel, boolean pagar, boolean editar) {
        return "{\"diasFichasPassadas\":%s,\"verValores\":%s,\"verPainelRelatorios\":%s,\"pagarManobristas\":%s,\"editarFichas\":%s}"
                .formatted(dias, valores, painel, pagar, editar);
    }

    private void definir(String perfil, String corpo) throws Exception {
        mvc.perform(com(put("/api/permissoes-perfil/" + perfil), dono).content(corpo)).andExpect(status().isOk());
    }

    private void recusado(ResultActions r, String mensagem) throws Exception {
        r.andExpect(status().isForbidden()).andExpect(jsonPath("$.mensagem").value(mensagem));
    }

    // ---------- GET / PUT ----------

    @Test
    void padraoMantemOComportamentoDeHojeESoOProprietarioLe() throws Exception {
        mvc.perform(com(get("/api/permissoes-perfil"), dono)).andExpect(status().isOk())
                .andExpect(jsonPath("$[0].perfil").value("Gerente"))
                .andExpect(jsonPath("$[0].diasFichasPassadas").value((Object) null))
                .andExpect(jsonPath("$[0].verValores").value(true))
                .andExpect(jsonPath("$[0].verPainelRelatorios").value(true))
                .andExpect(jsonPath("$[0].pagarManobristas").value(true))
                .andExpect(jsonPath("$[0].editarFichas").value(true))
                .andExpect(jsonPath("$[1].perfil").value("Operador"))
                .andExpect(jsonPath("$[1].verValores").value(true))
                .andExpect(jsonPath("$[1].verPainelRelatorios").value(false))
                .andExpect(jsonPath("$[1].pagarManobristas").value(false))
                .andExpect(jsonPath("$[1].editarFichas").value(false));
        mvc.perform(com(get("/api/permissoes-perfil"), gerente)).andExpect(status().isForbidden());
        mvc.perform(com(get("/api/permissoes-perfil"), operador)).andExpect(status().isForbidden());
        mvc.perform(com(put("/api/permissoes-perfil/Gerente"), gerente).content(permissoes("null", true, true, true, true)))
                .andExpect(status().isForbidden());

        // Sem mudança de comportamento: o antigo continua valendo (antiga, hoje e futura aparecem; valores visíveis)
        fichaDoDono(hoje.minusDays(60));
        var lista = ler(mvc.perform(com(get("/api/fichas"), operador)).andExpect(status().isOk()));
        assertThat(lista).hasSize(1);
        assertThat(lista.get(0).get("valoresOcultos").asBoolean()).isFalse();
        assertThat(lista.get(0).get("valorDinheiro").decimalValue()).isEqualByComparingTo("500");
        mvc.perform(com(get("/api/relatorios/resumo?ano=" + hoje.getYear()), gerente)).andExpect(status().isOk());
    }

    @Test
    void putAceitaRotulosENomesEAtualizaOObjeto() throws Exception {
        mvc.perform(com(put("/api/permissoes-perfil/Gerente"), dono).content(permissoes("7", true, false, false, true)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.perfil").value("Gerente"))
                .andExpect(jsonPath("$.diasFichasPassadas").value(7)).andExpect(jsonPath("$.pagarManobristas").value(false));
        mvc.perform(com(put("/api/permissoes-perfil/OPERADOR"), dono).content(permissoes("0", false, false, false, false)))
                .andExpect(status().isOk()).andExpect(jsonPath("$.perfil").value("Operador"))
                .andExpect(jsonPath("$.diasFichasPassadas").value(0)).andExpect(jsonPath("$.verValores").value(false));
        mvc.perform(com(get("/api/permissoes-perfil"), dono)).andExpect(jsonPath("$[0].diasFichasPassadas").value(7))
                .andExpect(jsonPath("$[1].diasFichasPassadas").value(0));
    }

    @Test
    void validacoesDeCombinacaoDevolvem400() throws Exception {
        String base = "/api/permissoes-perfil/";
        mvc.perform(com(put(base + "Operador"), dono).content(permissoes("null", true, true, false, false)))
                .andExpect(status().isBadRequest());
        mvc.perform(com(put(base + "Operador"), dono).content(permissoes("null", true, false, true, false)))
                .andExpect(status().isBadRequest());
        mvc.perform(com(put(base + "Operador"), dono).content(permissoes("null", true, false, false, true)))
                .andExpect(status().isBadRequest());
        mvc.perform(com(put(base + "Gerente"), dono).content(permissoes("null", false, true, true, false)))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.mensagem").value("Para ver Dashboard e relatórios, ligue Ver valores."));
        mvc.perform(com(put(base + "Gerente"), dono).content(permissoes("null", false, false, true, true)))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.mensagem").value("Para editar fichas, ligue Ver valores."));
        mvc.perform(com(put(base + "Gerente"), dono).content(permissoes("366", true, true, true, true))).andExpect(status().isBadRequest());
        mvc.perform(com(put(base + "Gerente"), dono).content(permissoes("-1", true, true, true, true))).andExpect(status().isBadRequest());
        mvc.perform(com(put(base + "Proprietario"), dono).content(permissoes("null", true, true, true, true))).andExpect(status().isBadRequest());
        mvc.perform(com(put(base + "Sócio"), dono).content(permissoes("null", true, true, true, true))).andExpect(status().isBadRequest());
        mvc.perform(com(put(base + "Outro"), dono).content(permissoes("null", true, true, true, true))).andExpect(status().isBadRequest());
        mvc.perform(com(put(base + "Gerente"), dono).content(permissoes("7", true, true, true, true)))
                .andExpect(status().isBadRequest()).andExpect(jsonPath("$.mensagem").value(
                        "Para limitar os caixas passados, desligue Dashboard e relatórios: eles mostram o ano inteiro."));
        // limites válidos
        mvc.perform(com(put(base + "Gerente"), dono).content(permissoes("365", true, false, true, true))).andExpect(status().isOk());
        mvc.perform(com(put(base + "Gerente"), dono).content(permissoes("0", false, false, true, false))).andExpect(status().isOk());
    }

    @Test
    void mudancaFicaNaAuditoria() throws Exception {
        definir("Gerente", permissoes("7", true, false, false, true));
        var linhas = jdbc.sql("SELECT campo, anterior, atual FROM auditoria_administrativa WHERE ator_id = 1 AND campo LIKE 'gerente.%' ORDER BY id")
                .query((rs, n) -> rs.getString("campo") + ":" + rs.getString("anterior") + ">" + rs.getString("atual")).list();
        assertThat(linhas).containsExactlyInAnyOrder("gerente.diasFichasPassadas:sem limite>7",
                "gerente.verPainelRelatorios:sim>não", "gerente.pagarManobristas:sim>não");
        // repetir o mesmo valor não registra de novo
        definir("Gerente", permissoes("7", true, false, false, true));
        assertThat(jdbc.sql("SELECT COUNT(*) FROM auditoria_administrativa WHERE ator_id = 1 AND campo LIKE 'gerente.%'").query(Long.class).single()).isEqualTo(3);
    }

    @Test
    void authMeTrazAsPermissoesEfetivas() throws Exception {
        definir("Operador", permissoes("3", false, false, false, false));
        mvc.perform(com(get("/api/auth/me"), operador)).andExpect(status().isOk())
                .andExpect(jsonPath("$.permissoes.diasFichasPassadas").value(3))
                .andExpect(jsonPath("$.permissoes.verValores").value(false))
                .andExpect(jsonPath("$.permissoes.verPainelRelatorios").value(false));
        mvc.perform(com(get("/api/auth/me"), dono)).andExpect(status().isOk())
                .andExpect(jsonPath("$.permissoes.diasFichasPassadas").value((Object) null))
                .andExpect(jsonPath("$.permissoes.verValores").value(true))
                .andExpect(jsonPath("$.permissoes.verPainelRelatorios").value(true))
                .andExpect(jsonPath("$.permissoes.pagarManobristas").value(true))
                .andExpect(jsonPath("$.permissoes.editarFichas").value(true));
        mvc.perform(com(get("/api/auth/me"), gerente)).andExpect(jsonPath("$.permissoes.editarFichas").value(true));
    }

    // ---------- limite de dias ----------

    @Test
    void limiteDeDiasFiltraListaBuscaHistoricoECriacao() throws Exception {
        long antiga = fichaDoDono(hoje.minusDays(10));
        long recente = fichaDoDono(hoje.minusDays(3));
        long futura = fichaDoDono(hoje.plusDays(2));
        definir("Operador", permissoes("7", true, false, false, false));

        var lista = ler(mvc.perform(com(get("/api/fichas"), operador)).andExpect(status().isOk()));
        assertThat(lista).extracting(f -> f.get("id").asLong()).containsExactlyInAnyOrder(recente, futura);

        recusado(mvc.perform(com(get("/api/fichas/" + antiga), operador)), "Seu perfil vê só os caixas dos últimos 7 dias.");
        recusado(mvc.perform(com(get("/api/fichas/" + antiga + "/historico"), operador)), "Seu perfil vê só os caixas dos últimos 7 dias.");
        mvc.perform(com(get("/api/fichas/" + recente), operador)).andExpect(status().isOk());
        mvc.perform(com(get("/api/fichas/" + antiga), dono)).andExpect(status().isOk());

        recusado(mvc.perform(com(post("/api/fichas"), operador).content(ficha(hoje.minusDays(8), unidade, "dia"))),
                "Seu perfil vê só os caixas dos últimos 7 dias.");
        mvc.perform(com(post("/api/fichas"), operador).content(ficha(hoje.minusDays(7), unidade))).andExpect(status().isCreated());

        // transição de ficha antiga também é recusada
        recusado(mvc.perform(com(post("/api/fichas/" + antiga + "/transicao"), operador).content("{\"acao\":\"ENVIAR\"}")),
                "Seu perfil vê só os caixas dos últimos 7 dias.");

        // a mudança vale na hora: só hoje
        definir("Operador", permissoes("0", true, false, false, false));
        lista = ler(mvc.perform(com(get("/api/fichas"), operador)).andExpect(status().isOk()));
        assertThat(lista).extracting(f -> f.get("id").asLong()).containsExactly(futura);
        recusado(mvc.perform(com(get("/api/fichas/" + recente), operador)), "Seu perfil vê só os caixas de hoje.");
    }

    @Test
    void limiteTambemValeParaOGerenteEditar() throws Exception {
        long antiga = fichaDoDono(hoje.minusDays(10));
        long recente = fichaDoDono(hoje.minusDays(1));
        definir("Gerente", permissoes("2", true, false, true, true));
        recusado(mvc.perform(com(put("/api/fichas/" + antiga), gerente).content(ficha(hoje.minusDays(10), unidade))),
                "Seu perfil vê só os caixas dos últimos 2 dias.");
        recusado(mvc.perform(com(delete("/api/fichas/" + antiga), gerente)), "Seu perfil vê só os caixas dos últimos 2 dias.");
        // mover uma ficha recente para antes do limite também é recusado
        recusado(mvc.perform(com(put("/api/fichas/" + recente), gerente).content(ficha(hoje.minusDays(5), unidade))),
                "Seu perfil vê só os caixas dos últimos 2 dias.");
        mvc.perform(com(put("/api/fichas/" + recente), gerente).content(ficha(hoje.minusDays(1), unidade))).andExpect(status().isOk());
    }

    // ---------- valores ocultos ----------

    @Test
    void semVerValoresOcultaODinheiroEMantemDiariasECarros() throws Exception {
        long manobrista = criar("/api/manobristas", "{\"nome\":\"Manobrista " + UUID.randomUUID() + "\"}", dono);
        String corpo = """
                {"data":"%s","unidadeId":%d,"turno":"dia","fichaInicio":0,"fichaFim":10,"taxaMaquininha":2,
                 "valorDinheiro":500,"valorCartao":100,"manobristas":[{"manobristaId":%d,"diaria":120}],
                 "despesasAdicionais":[{"descricao":"Gelo","valor":10}]}
                """.formatted(hoje, unidade, manobrista);
        long id = criar("/api/fichas", corpo, dono);
        definir("Operador", permissoes("null", false, false, false, false));

        var criada = ler(mvc.perform(com(post("/api/fichas"), operador).content(ficha(hoje.plusDays(1), unidade))).andExpect(status().isCreated()));
        verificarOculto(criada);
        var lista = ler(mvc.perform(com(get("/api/fichas"), operador)).andExpect(status().isOk()));
        assertThat(lista).hasSize(2);
        var doDono = lista.get(0).get("id").asLong() == id ? lista.get(0) : lista.get(1);
        verificarOculto(doDono);
        assertThat(doDono.get("totalCarros").asInt()).isEqualTo(10);
        assertThat(doDono.get("manobristas").get(0).get("diaria").decimalValue()).isEqualByComparingTo("120");
        verificarOculto(ler(mvc.perform(com(get("/api/fichas/" + id), operador)).andExpect(status().isOk())));
        verificarOculto(ler(mvc.perform(com(post("/api/fichas/" + id + "/transicao"), operador).content("{\"acao\":\"ENVIAR\"}")).andExpect(status().isOk())));

        // o proprietário continua vendo tudo
        var visto = ler(mvc.perform(com(get("/api/fichas/" + id), dono)).andExpect(status().isOk()));
        assertThat(visto.get("valoresOcultos").asBoolean()).isFalse();
        assertThat(visto.get("valorDinheiro").decimalValue()).isEqualByComparingTo("500");
        assertThat(visto.get("despesasAdicionais")).hasSize(1);
    }

    private static void verificarOculto(JsonNode f) {
        assertThat(f.get("valoresOcultos").asBoolean()).isTrue();
        for (String campo : new String[]{"valorDinheiro", "valorCartao", "valorPix", "taxaMaquininha", "totalBruto",
                "totalLiquido", "valorInicialCaixa", "valorFinalCaixa", "despesasAdicionais"}) {
            if (campo.equals("despesasAdicionais")) assertThat(f.get(campo)).isEmpty();
            else assertThat(f.get(campo).isNull()).as(campo).isTrue();
        }
        assertThat(f.get("totalCarros").isNull()).isFalse();
    }

    // ---------- rotas e edição ----------

    @Test
    void gerenteSemPainelNaoAcessaRelatoriosMasDivisaoContinuaDoProprietario() throws Exception {
        definir("Gerente", permissoes("null", true, false, true, true));
        String ano = "ano=" + hoje.getYear();
        for (String rota : new String[]{"/resumo?" + ano, "/painel?mes=1&" + ano, "/financeiro?" + ano, "/financeiro/excel?" + ano,
                "/carros/excel?" + ano, "/financeiro/pdf?" + ano, "/carros/pdf?" + ano}) {
            recusado(mvc.perform(com(get("/api/relatorios" + rota), gerente)), "Seu perfil não tem acesso a relatórios.");
        }
        mvc.perform(com(get("/api/relatorios/resumo?" + ano), dono)).andExpect(status().isOk());
        mvc.perform(com(get("/api/relatorios/divisao-lucro?mes=6&ano=2026&unidadeId=1"), gerente)).andExpect(status().isForbidden());
        mvc.perform(com(get("/api/relatorios/divisao-lucro?mes=6&ano=2026&unidadeId=1"), dono)).andExpect(status().isOk());
    }

    @Test
    void gerenteSemPagarNaoAcessaPagamentosNemMarcaPagaNaFicha() throws Exception {
        long manobrista = criar("/api/manobristas", "{\"nome\":\"Manobrista " + UUID.randomUUID() + "\"}", dono);
        mvc.perform(com(get("/api/pagamentos-manobristas/resumo"), gerente)).andExpect(status().isOk());
        definir("Gerente", permissoes("null", true, true, false, true));
        recusado(mvc.perform(com(get("/api/pagamentos-manobristas/resumo"), gerente)), "Seu perfil não tem acesso a pagamentos de manobristas.");
        recusado(mvc.perform(com(get("/api/pagamentos-manobristas/historico"), gerente)), "Seu perfil não tem acesso a pagamentos de manobristas.");
        mvc.perform(com(get("/api/pagamentos-manobristas/resumo"), dono)).andExpect(status().isOk());

        String paga = """
                {"data":"%s","unidadeId":%d,"turno":"noite","fichaInicio":0,"fichaFim":10,"taxaMaquininha":2,"valorDinheiro":500,
                 "manobristas":[{"manobristaId":%d,"pagaNaFicha":true,"formaPagamento":"PIX","diaria":120}]}
                """.formatted(hoje, unidade, manobrista);
        recusado(mvc.perform(com(post("/api/fichas"), gerente).content(paga)), "Seu perfil não pode registrar pagamentos.");
        mvc.perform(com(post("/api/fichas"), gerente).content(paga.replace("\"pagaNaFicha\":true", "\"pagaNaFicha\":false")))
                .andExpect(status().isCreated());
    }

    @Test
    void gerenteSemEditarNaoAlteraNemApagaNemDecideMasEnvia() throws Exception {
        long id = criar("/api/fichas", ficha(hoje, unidade), gerente);
        definir("Gerente", permissoes("null", true, true, true, false));
        recusado(mvc.perform(com(put("/api/fichas/" + id), gerente).content(ficha(hoje, unidade))), "Seu perfil não pode editar fichas.");
        recusado(mvc.perform(com(delete("/api/fichas/" + id), gerente)), "Seu perfil não pode editar fichas.");
        mvc.perform(com(post("/api/fichas/" + id + "/transicao"), gerente).content("{\"acao\":\"ENVIAR\"}")).andExpect(status().isOk());
        recusado(mvc.perform(com(post("/api/fichas/" + id + "/transicao"), gerente).content("{\"acao\":\"FECHAR\"}")), "Seu perfil não pode editar fichas.");
        recusado(mvc.perform(com(post("/api/fichas/" + id + "/transicao"), gerente)
                .content("{\"acao\":\"DEVOLVER\",\"justificativa\":\"conferir\"}")), "Seu perfil não pode editar fichas.");
        // o proprietário não é afetado
        mvc.perform(com(post("/api/fichas/" + id + "/transicao"), dono).content("{\"acao\":\"FECHAR\"}")).andExpect(status().isOk());
        recusado(mvc.perform(com(post("/api/fichas/" + id + "/transicao"), gerente)
                .content("{\"acao\":\"REABRIR\",\"justificativa\":\"conferir\"}")), "Seu perfil não pode editar fichas.");
    }

    @Test
    void gerenteSemVerValoresNaoVeFinanceiroDeEventos() throws Exception {
        definir("Gerente", permissoes("null", false, false, true, false));
        recusado(mvc.perform(com(get("/api/eventos/1/financeiro"), gerente)), "Seu perfil não pode ver valores.");
    }

    // ---------- revisão: encoding, turno da noite, despesas/eventos, pendências, notificações ----------

    @Test
    void urlCodificadaNaoFuraAsRotasDesligadas() throws Exception {
        definir("Gerente", permissoes("null", false, false, false, false));
        recusado(mvc.perform(com(get(URI.create("/api/relat%6Frios/resumo?ano=" + hoje.getYear())), gerente)),
                "Seu perfil não tem acesso a relatórios.");
        recusado(mvc.perform(com(get(URI.create("/api/relatorios/financeiro?ano=" + hoje.getYear())), gerente)),
                "Seu perfil não tem acesso a relatórios.");
        recusado(mvc.perform(com(get(URI.create("/api/pagamentos-manobristas/resumo")), gerente)),
                "Seu perfil não tem acesso a pagamentos de manobristas.");
        recusado(mvc.perform(com(get(URI.create("/api/pagamentos%2Dmanobristas/resumo")), gerente)),
                "Seu perfil não tem acesso a pagamentos de manobristas.");
        recusado(mvc.perform(com(get(URI.create("/api/eventos/1/financ%65iro")), gerente)), "Seu perfil não pode ver valores.");
        recusado(mvc.perform(com(put(URI.create("/api/eventos/1/financ%65iro/FICHA/1")), gerente)), "Seu perfil não pode ver valores.");
        recusado(mvc.perform(com(delete(URI.create("/api/eventos/1/financeiro/FICHA/1")), gerente)), "Seu perfil não pode ver valores.");
        recusado(mvc.perform(com(get(URI.create("/api/desp%65sas")), gerente)), "Seu perfil não pode ver valores.");
    }

    @Test
    void gerenteLimitadoVeSoOsCaixasDoPeriodo() throws Exception {
        long antiga = fichaDoDono(hoje.minusDays(10));
        long recente = fichaDoDono(hoje.minusDays(1));
        definir("Gerente", permissoes("3", true, false, true, true));
        var lista = ler(mvc.perform(com(get("/api/fichas"), gerente)).andExpect(status().isOk()));
        assertThat(lista).extracting(f -> f.get("id").asLong()).containsExactly(recente);
        recusado(mvc.perform(com(get("/api/fichas/" + antiga), gerente)), "Seu perfil vê só os caixas dos últimos 3 dias.");
    }

    @Test
    void turnoDaNoiteNaBordaDoLimiteContaComoDentro() throws Exception {
        long noiteOntem = criar("/api/fichas", ficha(hoje.minusDays(1), unidade, "noite"), dono);
        long diaOntem = criar("/api/fichas", ficha(hoje.minusDays(1), unidade, "dia"), dono);
        long noiteAnteontem = criar("/api/fichas", ficha(hoje.minusDays(2), unidade, "noite"), dono);
        definir("Operador", permissoes("0", true, false, false, false));

        var lista = ler(mvc.perform(com(get("/api/fichas"), operador)).andExpect(status().isOk()));
        assertThat(lista).extracting(f -> f.get("id").asLong()).containsExactly(noiteOntem);
        mvc.perform(com(get("/api/fichas/" + noiteOntem), operador)).andExpect(status().isOk());
        mvc.perform(com(get("/api/fichas/" + noiteOntem + "/historico"), operador)).andExpect(status().isOk());
        recusado(mvc.perform(com(get("/api/fichas/" + diaOntem), operador)), "Seu perfil vê só os caixas de hoje.");
        recusado(mvc.perform(com(get("/api/fichas/" + noiteAnteontem), operador)), "Seu perfil vê só os caixas de hoje.");
        mvc.perform(com(post("/api/fichas/" + noiteOntem + "/transicao"), operador).content("{\"acao\":\"ENVIAR\"}")).andExpect(status().isOk());
        recusado(mvc.perform(com(post("/api/fichas/" + diaOntem + "/transicao"), operador).content("{\"acao\":\"ENVIAR\"}")),
                "Seu perfil vê só os caixas de hoje.");
        // gerente: edição e exclusão seguem a mesma borda
        definir("Gerente", permissoes("0", true, false, true, true));
        mvc.perform(com(put("/api/fichas/" + noiteAnteontem), gerente).content(ficha(hoje.minusDays(2), unidade, "noite")))
                .andExpect(status().isForbidden());
        recusado(mvc.perform(com(delete("/api/fichas/" + diaOntem), gerente)), "Seu perfil vê só os caixas de hoje.");
    }

    @Test
    void criarNaBordaDaNoite() throws Exception {
        definir("Operador", permissoes("0", true, false, false, false));
        recusado(mvc.perform(com(post("/api/fichas"), operador).content(ficha(hoje.minusDays(1), unidade, "dia"))),
                "Seu perfil vê só os caixas de hoje.");
        recusado(mvc.perform(com(post("/api/fichas"), operador).content(ficha(hoje.minusDays(2), unidade, "noite"))),
                "Seu perfil vê só os caixas de hoje.");
        mvc.perform(com(post("/api/fichas"), operador).content(ficha(hoje.minusDays(1), unidade, "noite"))).andExpect(status().isCreated());
    }

    @Test
    void divergenciaTambemRespeitaOLimite() throws Exception {
        long antiga = fichaDoDono(hoje.minusDays(10));
        definir("Gerente", permissoes("2", true, false, true, true));
        mvc.perform(com(post("/api/notificacoes/divergencias/" + antiga), gerente).content("{\"motivo\":\"Valor confere errado\"}"))
                .andExpect(status().isForbidden());
    }

    @Test
    void proprietarioESocioContinuamLiberadosComPerfisTotalmenteRestritos() throws Exception {
        long antiga = fichaDoDono(hoje.minusDays(30));
        definir("Gerente", permissoes("0", false, false, false, false));
        definir("Operador", permissoes("0", false, false, false, false));
        mvc.perform(com(get("/api/fichas/" + antiga), dono)).andExpect(status().isOk()).andExpect(jsonPath("$.valoresOcultos").value(false));
        mvc.perform(com(get("/api/relatorios/resumo?ano=" + hoje.getYear()), dono)).andExpect(status().isOk());
        mvc.perform(com(get("/api/pagamentos-manobristas/resumo"), dono)).andExpect(status().isOk());
        mvc.perform(com(get("/api/despesas"), dono)).andExpect(status().isOk());
        mvc.perform(com(get("/api/eventos"), dono)).andExpect(status().isOk());
        mvc.perform(com(put("/api/fichas/" + antiga), dono).content(ficha(hoje.minusDays(30), unidade))).andExpect(status().isOk());

        String socio = login("francisco@email.com");
        mvc.perform(com(get("/api/sociedade?mes=6&ano=2026"), socio)).andExpect(status().isOk());
        mvc.perform(com(get("/api/auth/me"), socio)).andExpect(jsonPath("$.permissoes.verValores").value(true))
                .andExpect(jsonPath("$.permissoes.diasFichasPassadas").value((Object) null));
    }

    @Test
    void despesasEEventosOcultamValoresSemVerValores() throws Exception {
        String evento = """
                {"unidadeId":%d,"nome":"Casamento","contratante":"Ana","local":"Salão","inicio":"%sT10:00:00","fim":"%sT18:00:00",
                 "veiculosPrevistos":10,"capacidade":20,"equipePrevista":3,"responsavel":"Lucas",
                 "valorContratado":5000,"despesasPrevistas":800,"situacao":"PLANEJADO"}
                """.formatted(unidade, hoje.plusDays(10), hoje.plusDays(10));
        long id = criar("/api/eventos", evento, dono);
        definir("Gerente", permissoes("null", false, false, true, false));

        recusado(mvc.perform(com(get("/api/despesas"), gerente)), "Seu perfil não pode ver valores.");
        recusado(mvc.perform(com(post("/api/despesas"), gerente).content("{}")), "Seu perfil não pode ver valores.");

        var lista = ler(mvc.perform(com(get("/api/eventos"), gerente)).andExpect(status().isOk()));
        var item = java.util.stream.StreamSupport.stream(lista.spliterator(), false).filter(e -> e.get("id").asLong() == id).findFirst().orElseThrow();
        assertThat(item.get("valorContratado").isNull()).isTrue();
        assertThat(item.get("despesasPrevistas").isNull()).isTrue();
        assertThat(item.get("valoresOcultos").asBoolean()).isTrue();
        mvc.perform(com(get("/api/eventos/" + id), gerente)).andExpect(jsonPath("$.valorContratado").value((Object) null))
                .andExpect(jsonPath("$.valoresOcultos").value(true));

        // editar sem ver valores preserva o que está no banco
        mvc.perform(com(put("/api/eventos/" + id), gerente).content(evento.replace("Casamento", "Casamento 2").replace("5000", "1").replace("800", "2")))
                .andExpect(status().isOk()).andExpect(jsonPath("$.nome").value("Casamento 2"))
                .andExpect(jsonPath("$.valorContratado").value((Object) null)).andExpect(jsonPath("$.valoresOcultos").value(true));
        mvc.perform(com(get("/api/eventos/" + id), dono)).andExpect(jsonPath("$.valorContratado").value(5000))
                .andExpect(jsonPath("$.despesasPrevistas").value(800)).andExpect(jsonPath("$.valoresOcultos").value(false));
        // evento novo criado por quem não vê valores nasce sem valores
        String novo = evento.replace("5000", "99");
        var criado = ler(mvc.perform(com(post("/api/eventos"), gerente).content(novo)).andExpect(status().isCreated()));
        assertThat(criado.get("valoresOcultos").asBoolean()).isTrue();
        mvc.perform(com(get("/api/eventos/" + criado.get("id").asLong()), dono)).andExpect(jsonPath("$.valorContratado").value((Object) null));
    }

    @Test
    void pendenciasSeguemAsPermissoesEfetivas() throws Exception {
        long id = fichaDoDono(hoje.minusDays(10));
        // direto no banco: o teste roda numa transação só e o JPA ainda não gravou a transição
        jdbc.sql("UPDATE ficha SET situacao = 'PRONTA' WHERE id = :id").param("id", id).update();
        jdbc.sql("INSERT INTO ficha_historico (ficha_id, ator_id, unidade_id, acao, registrado_em) VALUES (:id, 1, :u, 'ENVIAR', :em)")
                .param("id", id).param("u", unidade).param("em", java.time.OffsetDateTime.now().minusDays(3)).update();
        var ids = (java.util.function.Function<String, java.util.List<String>>) token -> {
            try {
                var l = new java.util.ArrayList<String>();
                ler(mvc.perform(com(get("/api/pendencias"), token)).andExpect(status().isOk())).forEach(n -> l.add(n.get("id").asText()));
                return l;
            } catch (Exception e) { throw new RuntimeException(e); }
        };
        assertThat(ids.apply(gerente)).contains("prontas", "prontasAtrasadas");

        definir("Gerente", permissoes("2", true, false, true, true));
        assertThat(ids.apply(gerente)).doesNotContain("prontas", "prontasAtrasadas");
        assertThat(ids.apply(dono)).contains("prontas", "prontasAtrasadas");

        definir("Gerente", permissoes("null", true, true, false, false));
        assertThat(ids.apply(gerente)).doesNotContain("prontas", "prontasAtrasadas", "diariasAConferir", "manobristasAPagar");
        assertThat(ids.apply(dono)).contains("prontas");
    }

    @Test
    void notificacoesDePagamentoNaoVaoParaGerenteSemPagar() throws Exception {
        jdbc.sql("INSERT INTO notificacao_evento (id, chave, categoria, destino_id) VALUES (9001, 'k-pag', 'PAGAMENTO_CONFIRMADO', 1)").update();
        jdbc.sql("INSERT INTO notificacao_evento (id, chave, categoria, destino_id) VALUES (9002, 'k-fic', 'FICHA_CRIADA', 1)").update();
        jdbc.sql("INSERT INTO notificacao (evento_id, usuario_id) VALUES (9001, 2), (9002, 2)").update();
        mvc.perform(com(get("/api/notificacoes/pendentes"), gerente)).andExpect(jsonPath("$.total").value(2));
        definir("Gerente", permissoes("null", true, true, false, true));
        mvc.perform(com(get("/api/notificacoes/pendentes"), gerente)).andExpect(jsonPath("$.total").value(1));
        mvc.perform(com(get("/api/notificacoes"), gerente)).andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].categoria").value("FICHA_CRIADA"));
    }
}
