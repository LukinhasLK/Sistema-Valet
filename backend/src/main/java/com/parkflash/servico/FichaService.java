package com.parkflash.servico;

import com.parkflash.dominio.DespesaAdicional;
import com.parkflash.dominio.Ficha;
import com.parkflash.dominio.NivelAcesso;
import com.parkflash.dominio.ModalidadeCusto;
import com.parkflash.dominio.SituacaoFicha;
import com.parkflash.dominio.Turno;
import com.parkflash.web.dto.CorrecaoDataRequest;
import com.parkflash.web.dto.TransicaoFicha;
import com.parkflash.seguranca.UsuarioLogado;
import com.parkflash.seguranca.AcessoUnidades;
import com.parkflash.web.dto.PagamentoManobristaDto.*;
import org.springframework.security.access.AccessDeniedException;
import java.util.UUID;
import com.parkflash.notificacao.EventosNotificacao;
import com.parkflash.notificacao.CategoriaNotificacao;
import com.parkflash.dominio.FichaManobrista;
import com.parkflash.erro.ConflitoException;
import com.parkflash.erro.NaoEncontradoException;
import com.parkflash.erro.RegraInvalidaException;
import com.parkflash.repositorio.FichaRepository;
import com.parkflash.repositorio.ManobristaRepository;
import com.parkflash.repositorio.UnidadeRepository;
import com.parkflash.web.dto.DespesaAdicionalDto;
import com.parkflash.web.dto.FichaRequest;
import com.parkflash.web.dto.FichaResponse;
import com.parkflash.web.dto.ManobristaFichaDto;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.stream.Collectors;

@Service
public class FichaService {

    private final FichaRepository fichas;
    private final UnidadeRepository unidades;
    private final ManobristaRepository manobristas;
    private final JdbcClient jdbc;
    private final PagamentoManobristaService pagamentos;
    private final EventosNotificacao notificacoes;
    private final EventoFinanceiroService financeiroEventos;
    private final PermissoesPerfilService permissoes;

    public FichaService(FichaRepository fichas, UnidadeRepository unidades, ManobristaRepository manobristas, JdbcClient jdbc,
                        PagamentoManobristaService pagamentos, EventosNotificacao notificacoes,
                        EventoFinanceiroService financeiroEventos, PermissoesPerfilService permissoes) {
        this.permissoes = permissoes;
        this.financeiroEventos = financeiroEventos;
        this.fichas = fichas;
        this.unidades = unidades;
        this.manobristas = manobristas;
        this.jdbc = jdbc;
        this.pagamentos = pagamentos;
        this.notificacoes = notificacoes;
    }

    @Transactional(readOnly = true)
    public List<FichaResponse> listar(UsuarioLogado ator) {
        var acesso = AcessoUnidades.de(ator);
        var perm = permissoes.efetivas(ator);
        // Limite de dias do perfil: só de hoje - N em diante (fichas futuras continuam aparecendo).
        var hoje = hoje();
        // A noite de "minima - 1" também entra (caixa que fecha depois da meia-noite): busca um dia a mais e filtra.
        var minima = perm.dataMinima(hoje) == null ? null : perm.dataMinima(hoje).minusDays(1);
        var registros = minima == null
                ? (acesso.todas() ? fichas.findAllByOrderByDataDescIdDesc()
                        : fichas.findByUnidadeIdInOrderByDataDescIdDesc(acesso.unidades()))
                : (acesso.todas() ? fichas.findByDataGreaterThanEqualOrderByDataDescIdDesc(minima)
                        : fichas.findByUnidadeIdInAndDataGreaterThanEqualOrderByDataDescIdDesc(acesso.unidades(), minima));
        return registros.stream().filter(f -> perm.dentroDoLimite(f.getData(), f.getTurno(), hoje))
                .map(f -> FichaResponse.de(f).para(perm)).toList();
    }

    /** 403 quando a data é mais antiga que o limite de dias do perfil. */
    private static void exigirPodeEditar(PermissoesEfetivas perm) {
        if (!perm.editarFichas()) throw PermissoesPerfilService.negado("Seu perfil não pode editar fichas.");
    }

    private void exigirDentroDoLimite(PermissoesEfetivas perm, java.time.LocalDate data, com.parkflash.dominio.Turno turno) {
        if (!perm.dentroDoLimite(data, turno, hoje())) {
            throw PermissoesPerfilService.negado(perm.mensagemLimite());
        }
    }

    @Transactional(readOnly = true)
    public FichaResponse detalhar(Long id, UsuarioLogado ator) {
        Ficha ficha = buscar(id);
        AcessoUnidades.de(ator).exigir(ficha.getUnidadeId());
        var perm = permissoes.efetivas(ator);
        exigirDentroDoLimite(perm, ficha.getData(), ficha.getTurno());
        return FichaResponse.de(ficha).para(perm);
    }

    @Transactional
    public FichaResponse criar(FichaRequest pedido, UsuarioLogado ator) {
        AcessoUnidades.de(ator).exigir(pedido.unidadeId());
        var perm = permissoes.efetivas(ator);
        exigirDentroDoLimite(perm, pedido.data(), pedido.turno());
        if (!perm.pagarManobristas() && ator.nivel() != NivelAcesso.OPERADOR
                && Objects.requireNonNullElse(pedido.manobristas(), List.<ManobristaFichaDto>of()).stream()
                        .anyMatch(m -> Boolean.TRUE.equals(m.pagaNaFicha()) && m.diaria().signum() > 0)) {
            throw PermissoesPerfilService.negado("Seu perfil não pode registrar pagamentos.");
        }
        if (fichas.existsByDataAndUnidadeIdAndTurno(pedido.data(), pedido.unidadeId(), pedido.turno())) {
            throw duplicada();
        }
        var equipe = Objects.requireNonNullElse(pedido.manobristas(), List.<ManobristaFichaDto>of());
        // Ficha com data futura não reconhece nem paga diária agora: ela fica para a conferência quando a data
        // chegar. Pagamento marcado numa data futura é recusado em vez de ser ignorado em silêncio.
        if (ator.nivel() != NivelAcesso.OPERADOR && pedido.data().isAfter(hoje())
                && equipe.stream().anyMatch(m -> Boolean.TRUE.equals(m.pagaNaFicha()) && m.diaria().signum() > 0)) {
            throw new RegraInvalidaException("Não dá para registrar pagamento de ficha com data futura; salve como 'Falta pagar'.");
        }
        Ficha ficha = new Ficha();
        ficha.habilitarControlePagamentos();
        ficha.setResponsavelId(ator.id());
        preencher(ficha, pedido);
        try {
            fichas.saveAndFlush(ficha);
        } catch (org.springframework.dao.DataIntegrityViolationException e) {
            // Duas criações simultâneas do mesmo turno passam pela verificação acima; a segunda cai em uk_ficha_turno_vigente.
            throw duplicada();
        }
        auditar(ficha, ator.id(), "CRIAR", null);
        notificacoes.registrar(CategoriaNotificacao.FICHA_CRIADA, ficha.getId(), ficha.getUnidadeId());
        // Antes da virada do controle de diárias o sistema não controla diárias: a ficha salva só com a equipe e os valores.
        var corte = inicioControleDiarias();
        if (corte != null && ficha.getData().isBefore(corte)) return FichaResponse.de(ficha).para(perm);
        for (var linha : equipe.stream().sorted(java.util.Comparator.comparing(ManobristaFichaDto::manobristaId)).toList()) {
            registrarDiaria(ficha, linha, ator);
        }
        return FichaResponse.de(ficha).para(perm);
    }

    @Transactional(readOnly = true)
    public java.time.LocalDate inicioControleDiarias() {
        return jdbc.sql("SELECT data_corte FROM controle_diarias_inicio WHERE id = 1")
                .query(java.time.LocalDate.class).optional().orElse(null);
    }

    private void registrarDiaria(Ficha ficha, ManobristaFichaDto linha, UsuarioLogado ator) {
        if (linha.pagaNaFicha() == null || linha.diaria().signum() == 0) return;
        boolean paga = linha.pagaNaFicha();
        if (paga && ator.nivel() == NivelAcesso.OPERADOR) {
            throw new AccessDeniedException("Somente a gestão pode confirmar pagamentos.");
        }
        // O operador não cria dívida: a diária dele fica para a gestão reconhecer na conferência
        // de pagamentos, depois de conferir a ficha.
        if (ator.nivel() == NivelAcesso.OPERADOR) return;
        // Data futura: a diária entra na conferência quando a data chegar (o pagamento já foi recusado em criar).
        if (ficha.getData().isAfter(hoje())) return;
        if (paga && linha.formaPagamento() == null) {
            throw new RegraInvalidaException("Informe a forma usada para pagar a diária.");
        }
        BigDecimal valor = CalculoFicha.arredondar(linha.diaria());
        long id = pagamentos.reconhecer(ficha.getId(), new Reconhecimento(linha.manobristaId(), valor, valor,
                ficha.getData(), ficha.getTurno().name(), ficha.getUnidadeId()), ator);
        if (paga) {
            pagamentos.confirmar(new Confirmacao(UUID.randomUUID(), linha.manobristaId(),
                    List.of(new Selecionada(id, 0)), ficha.getData(), linha.formaPagamento(), true, valor), null, ator);
        }
    }

    @Transactional
    public FichaResponse atualizar(Long id, FichaRequest pedido, UsuarioLogado ator) {
        bloquear(fichas, id);
        Ficha ficha = buscar(id);
        var acesso = AcessoUnidades.de(ator);
        acesso.exigir(ficha.getUnidadeId());
        acesso.exigir(pedido.unidadeId());
        var perm = permissoes.efetivas(ator);
        exigirDentroDoLimite(perm, ficha.getData(), ficha.getTurno());
        exigirDentroDoLimite(perm, pedido.data(), pedido.turno());
        exigirPodeEditar(perm);
        exigirEdicao(ficha);
        String correcao = acompanharDiariasReconhecidas(id, ficha, pedido, perm, ator);
        if (!ficha.getData().equals(pedido.data()) || !ficha.getUnidadeId().equals(pedido.unidadeId())) {
            financeiroEventos.exigirDentroDoEvento(EventoFinanceiroService.Registro.FICHA, id, pedido.data(), pedido.unidadeId());
        }
        if (!ficha.getData().equals(pedido.data())) {
            exigirMesmoLadoDoCorte(ficha.getData(), pedido.data(), () -> {
                var reconhecidos = new HashSet<>(jdbc.sql("SELECT manobrista_id FROM diaria_a_pagar WHERE ficha_id = :id")
                        .param("id", id).query(Long.class).list());
                return Objects.requireNonNullElse(pedido.manobristas(), List.<ManobristaFichaDto>of()).stream()
                        .anyMatch(m -> m.diaria().signum() > 0 && !reconhecidos.contains(m.manobristaId()));
            });
        }
        if (fichas.existsByDataAndUnidadeIdAndTurnoAndIdNot(pedido.data(), pedido.unidadeId(), pedido.turno(), id)) {
            throw duplicada();
        }
        preencher(ficha, pedido);
        auditar(ficha, ator.id(), "ALTERAR", correcao);
        return FichaResponse.de(ficha).para(perm);
    }

    /**
     * Corrige só a data (e o turno, se enviado) de uma ficha, inclusive com diárias já pagas.
     * Propaga a data para diaria_a_pagar.data_trabalho; não toca em unidade, valores, equipe, pagamentos
     * (data_pagamento/valor) nem em diaria_anulacao (registro histórico: guarda a data original).
     * pagamento_manobrista_item não copia data/turno, e diaria_a_pagar não tem coluna de turno.
     */
    @Transactional
    public FichaResponse corrigirData(Long id, CorrecaoDataRequest pedido, UsuarioLogado ator) {
        bloquear(fichas, id);
        Ficha ficha = buscar(id);
        AcessoUnidades.de(ator).exigir(ficha.getUnidadeId());
        String motivo = pedido.motivo() == null ? "" : pedido.motivo().strip();
        if (motivo.length() < 10 || motivo.length() > 300) {
            throw new RegraInvalidaException("Informe o motivo da correção, de 10 a 300 caracteres.");
        }
        var novaData = pedido.data();
        var novoTurno = pedido.turno() == null ? ficha.getTurno() : pedido.turno();
        var dataAntiga = ficha.getData();
        var turnoAntigo = ficha.getTurno();
        if (novaData.isAfter(hoje())) {
            throw new RegraInvalidaException("A nova data não pode estar no futuro.");
        }
        if (novaData.equals(dataAntiga) && novoTurno == turnoAntigo) {
            throw new RegraInvalidaException("A nova data e o turno são iguais aos atuais.");
        }
        if (!novaData.equals(dataAntiga)) {
            financeiroEventos.exigirDentroDoEvento(EventoFinanceiroService.Registro.FICHA, id, novaData, ficha.getUnidadeId());
        }
        exigirMesmoLadoDoCorte(dataAntiga, novaData, () -> jdbc.sql("""
                SELECT EXISTS (SELECT 1 FROM ficha_manobrista fm WHERE fm.ficha_id = :id AND fm.diaria > 0
                  AND NOT EXISTS (SELECT 1 FROM diaria_a_pagar d WHERE d.ficha_id = fm.ficha_id
                                  AND d.manobrista_id = fm.manobrista_id))
                """).param("id", id).query(Boolean.class).single());
        boolean ocupado = jdbc.sql("""
                SELECT EXISTS (SELECT 1 FROM ficha WHERE data = :data AND unidade_id = :unidade
                               AND turno = :turno AND vigente = TRUE AND id <> :id)
                """).param("data", novaData).param("unidade", ficha.getUnidadeId())
                .param("turno", novoTurno.name()).param("id", id).query(Boolean.class).single();
        if (ocupado) throw duplicada();
        exigirPagamentosNaoAntesDoTrabalho(id, dataAntiga, novaData);

        jdbc.sql("SELECT id FROM diaria_a_pagar WHERE ficha_id = :id ORDER BY id FOR UPDATE")
                .param("id", id).query(Long.class).list();
        jdbc.sql("UPDATE diaria_a_pagar SET data_trabalho = :data WHERE ficha_id = :id")
                .param("data", novaData).param("id", id).update();
        int pagamentosMovidos = moverPagamentosFeitosNaFicha(id, dataAntiga, novaData);
        ficha.setData(novaData);
        ficha.setTurno(novoTurno);
        try {
            fichas.saveAndFlush(ficha);
        } catch (org.springframework.dao.DataIntegrityViolationException e) {
            throw duplicada();
        }
        auditar(ficha, ator.id(), "CORRIGIR_DATA", "De " + br(dataAntiga) + " (" + maiuscula(turnoAntigo.getRotulo())
                + ") para " + br(novaData) + " (" + maiuscula(novoTurno.getRotulo()) + "). Motivo: " + motivo
                + (pagamentosMovidos == 0 ? "" : " " + pagamentosMovidos
                + (pagamentosMovidos == 1 ? " pagamento na ficha movido" : " pagamentos na ficha movidos")
                + " para " + br(novaData) + "."));

        // Só há mês afetado quando a ficha troca de mês; no mesmo mês o resultado mensal não muda.
        var mesAntigo = java.time.YearMonth.from(dataAntiga);
        var mesNovo = java.time.YearMonth.from(novaData);
        List<String> meses = mesAntigo.equals(mesNovo) ? List.of() : List.of(mesAntigo.toString(), mesNovo.toString());
        return FichaResponse.de(ficha).comMesesAfetados(meses);
    }

    /**
     * Protege o início do controle de diárias ao mudar a data da ficha (em Corrigir data e na edição).
     * O corte só importa para diárias ainda NÃO reconhecidas: as já reconhecidas (e pagas) andam junto com a ficha
     * e continuam no financeiro. Cruzar o corte com diária não reconhecida faria ela sumir da conferência
     * (indo para antes) ou virar pendência de surpresa (vindo de antes).
     *
     * @param temDiariaNaoReconhecida só é consultado quando a mudança cruza o corte
     */
    private void exigirMesmoLadoDoCorte(java.time.LocalDate dataAntiga, java.time.LocalDate novaData,
                                        java.util.function.BooleanSupplier temDiariaNaoReconhecida) {
        var corte = inicioControleDiarias();
        boolean cruzaCorte = corte != null && (novaData.isBefore(corte) != dataAntiga.isBefore(corte));
        if (!cruzaCorte || !temDiariaNaoReconhecida.getAsBoolean()) return;
        if (novaData.isBefore(corte)) {
            throw new RegraInvalidaException("Esta ficha tem manobristas com diária ainda não reconhecida. Antes de "
                    + br(corte) + " o sistema não controla diárias, e elas sumiriam da conferência. "
                    + "Reconheça as diárias em Pagamentos de manobristas e corrija a data depois.");
        }
        throw new RegraInvalidaException("Esta ficha é anterior ao início do controle de diárias e tem manobristas sem diária reconhecida; "
                + "mover para depois de " + br(corte) + " criaria pendências de pagamento. Mantenha a data antes do início do controle.");
    }

    /**
     * Pagamento não fica antes do dia trabalhado (a mesma regra de quem paga em Pagamentos de manobristas).
     * Os pagamentos ativos que NÃO acompanham a correção (feitos em outro dia ou que juntam diárias de outras fichas;
     * ver {@link #moverPagamentosFeitosNaFicha}) limitam a nova data: ela pode ir no máximo até o mais antigo deles.
     */
    private void exigirPagamentosNaoAntesDoTrabalho(Long fichaId, java.time.LocalDate dataAntiga, java.time.LocalDate novaData) {
        var limite = jdbc.sql("""
                SELECT MIN(p.data_pagamento) FROM pagamento_manobrista p
                WHERE p.estornado_em IS NULL
                  AND EXISTS (SELECT 1 FROM pagamento_manobrista_item i JOIN diaria_a_pagar d ON d.id = i.diaria_id
                              WHERE i.pagamento_id = p.id AND d.ficha_id = :ficha)
                  AND (p.data_pagamento <> :antiga
                       OR EXISTS (SELECT 1 FROM pagamento_manobrista_item i JOIN diaria_a_pagar d ON d.id = i.diaria_id
                                  WHERE i.pagamento_id = p.id AND d.ficha_id <> :ficha))
                """).param("ficha", fichaId).param("antiga", dataAntiga)
                .query(java.time.LocalDate.class).list().stream().filter(Objects::nonNull).findFirst().orElse(null);
        if (limite != null && limite.isBefore(novaData)) {
            throw new RegraInvalidaException("Esta ficha tem diária paga em " + br(limite) + ", antes da nova data (" + br(novaData)
                    + "), e o pagamento não pode ficar antes do dia trabalhado. Escolha uma data até " + br(limite)
                    + " ou estorne o pagamento em Pagamentos de manobristas, corrija a data e pague de novo.");
        }
    }

    /**
     * Acompanha a correção da data: o pagamento ativo feito "na ficha" (data do pagamento igual à data antiga da ficha)
     * vai junto para a nova data, desde que todos os seus itens sejam diárias desta ficha. Pagamentos estornados, feitos
     * em outra data ou que juntam diárias de outras fichas não mudam. Valores nunca são alterados.
     * (O comprovante guarda só o arquivo e o hash, sem data; nada mais copia a data do pagamento.)
     */
    private int moverPagamentosFeitosNaFicha(Long fichaId, java.time.LocalDate dataAntiga, java.time.LocalDate novaData) {
        List<Long> candidatos = jdbc.sql("""
                SELECT p.id FROM pagamento_manobrista p
                WHERE p.estornado_em IS NULL AND p.data_pagamento = :antiga
                  AND EXISTS (SELECT 1 FROM pagamento_manobrista_item i JOIN diaria_a_pagar d ON d.id = i.diaria_id
                              WHERE i.pagamento_id = p.id AND d.ficha_id = :ficha)
                ORDER BY p.id FOR UPDATE
                """).param("antiga", dataAntiga).param("ficha", fichaId).query(Long.class).list();
        int movidos = 0;
        for (Long pagamentoId : candidatos) {
            // reavalia já com a linha travada
            int linhas = jdbc.sql("""
                    UPDATE pagamento_manobrista SET data_pagamento = :nova
                    WHERE id = :id AND estornado_em IS NULL AND data_pagamento = :antiga
                      AND NOT EXISTS (SELECT 1 FROM pagamento_manobrista_item i JOIN diaria_a_pagar d ON d.id = i.diaria_id
                                      WHERE i.pagamento_id = :id AND d.ficha_id <> :ficha)
                    """).param("nova", novaData).param("id", pagamentoId).param("antiga", dataAntiga)
                    .param("ficha", fichaId).update();
            movidos += linhas;
        }
        return movidos;
    }

    @Transactional
    public void excluir(Long id, UsuarioLogado ator) {
        bloquear(fichas, id);
        Ficha ficha = buscar(id);
        AcessoUnidades.de(ator).exigir(ficha.getUnidadeId());
        var perm = permissoes.efetivas(ator);
        exigirDentroDoLimite(perm, ficha.getData(), ficha.getTurno());
        exigirPodeEditar(perm);
        exigirEdicao(ficha);
        if (jdbc.sql("SELECT COUNT(*) FROM diaria_a_pagar WHERE ficha_id = :id")
                .param("id", id).query(Long.class).single() > 0) {
            throw new ConflitoException("Esta ficha tem diárias reconhecidas. Para excluir, anule as diárias em Pagamentos de manobristas (as já pagas não podem ser anuladas). Para corrigir só a data, o proprietário pode usar Corrigir data.");
        }
        ficha.mudarSituacao(SituacaoFicha.CANCELADA, null, null);
        auditar(ficha, ator.id(), "CANCELAR", null);
    }

    @Transactional
    public FichaResponse transicao(Long id, TransicaoFicha pedido, UsuarioLogado ator) {
        bloquear(fichas, id);
        Ficha ficha = buscar(id);
        AcessoUnidades.de(ator).exigir(ficha.getUnidadeId());
        var perm = permissoes.efetivas(ator);
        exigirDentroDoLimite(perm, ficha.getData(), ficha.getTurno());
        if (pedido.acao() != TransicaoFicha.Acao.ENVIAR && ator.nivel() == NivelAcesso.OPERADOR) {
            throw new AccessDeniedException("Somente a gestão pode decidir a conferência da ficha.");
        }
        if (pedido.acao() != TransicaoFicha.Acao.ENVIAR) exigirPodeEditar(perm);
        String motivo = pedido.justificativa() == null ? null : pedido.justificativa().strip();
        SituacaoFicha destino = switch (pedido.acao()) {
            case ENVIAR -> depoisDe(ficha, SituacaoFicha.EM_EDICAO, SituacaoFicha.PRONTA);
            case FECHAR -> depoisDe(ficha, SituacaoFicha.PRONTA, SituacaoFicha.FECHADA);
            case DEVOLVER, REABRIR -> {
                if (motivo == null || motivo.isBlank()) {
                    throw new RegraInvalidaException("Informe o motivo da correção.");
                }
                SituacaoFicha origem = pedido.acao() == TransicaoFicha.Acao.DEVOLVER
                        ? SituacaoFicha.PRONTA : SituacaoFicha.FECHADA;
                yield depoisDe(ficha, origem, SituacaoFicha.EM_EDICAO);
            }
        };
        ficha.mudarSituacao(destino, ator.id(), OffsetDateTime.now(ZoneOffset.UTC));
        auditar(ficha, ator.id(), pedido.acao().name(), motivo);
        if (destino == SituacaoFicha.PRONTA) {
            notificacoes.registrar(CategoriaNotificacao.FICHA_AGUARDANDO_FECHAMENTO,
                    ficha.getId() + ":" + UUID.randomUUID(), ficha.getId(), null, List.of(ficha.getUnidadeId()));
        }
        return FichaResponse.de(ficha).para(perm);
    }

    @Transactional
    public void sinalizarDivergencia(long id, String motivo, UsuarioLogado ator) {
        if (ator.nivel() == NivelAcesso.OPERADOR) throw new AccessDeniedException("Operação reservada à gestão.");
        bloquear(fichas, id);
        Ficha ficha = buscar(id);
        AcessoUnidades.de(ator).exigir(ficha.getUnidadeId());
        exigirDentroDoLimite(permissoes.efetivas(ator), ficha.getData(), ficha.getTurno());
        boolean existe = jdbc.sql("SELECT EXISTS (SELECT 1 FROM ficha_historico WHERE ficha_id = :id AND acao = 'DIVERGENCIA')")
                .param("id", id).query(Boolean.class).single();
        if (existe) return;
        auditar(ficha, ator.id(), "DIVERGENCIA", motivo.strip());
        notificacoes.registrar(CategoriaNotificacao.DIVERGENCIA_FINANCEIRA, ficha.getId(), ficha.getUnidadeId());
    }

    @Transactional(readOnly = true)
    public List<TransicaoFicha.Registro> historico(Long id, UsuarioLogado ator) {
        var acesso = AcessoUnidades.de(ator);
        var dados = jdbc.sql("SELECT unidade_id, data, turno FROM ficha WHERE id = :id").param("id", id)
                .query((rs, n) -> new Object[]{rs.getLong("unidade_id"), rs.getObject("data", java.time.LocalDate.class),
                        Turno.valueOf(rs.getString("turno"))})
                .optional().orElseThrow(() -> new NaoEncontradoException("Ficha não encontrada."));
        acesso.exigir((Long) dados[0]);
        exigirDentroDoLimite(permissoes.efetivas(ator), (java.time.LocalDate) dados[1], (Turno) dados[2]);
        String sql = """
                SELECT h.acao, u.nome AS ator, h.justificativa, h.registrado_em
                FROM ficha_historico h JOIN usuario u ON u.id = h.ator_id
                WHERE h.ficha_id = :id
                """;
        if (!acesso.todas()) {
            return jdbc.sql(sql + " AND h.unidade_id IN (:unidades) ORDER BY h.id DESC")
                    .param("id", id).param("unidades", acesso.unidades())
                    .query(TransicaoFicha.Registro.class).list();
        }
        return jdbc.sql(sql + " ORDER BY h.id DESC").param("id", id).query(TransicaoFicha.Registro.class).list();
    }

    private void auditar(Ficha ficha, Long atorId, String acao, String motivo) {
        jdbc.sql("""
                INSERT INTO ficha_historico (ficha_id, ator_id, unidade_id, acao, justificativa)
                VALUES (:ficha, :ator, :unidade, :acao, :motivo)
                """).param("ficha", ficha.getId()).param("ator", atorId).param("unidade", ficha.getUnidadeId())
                .param("acao", acao).param("motivo", motivo, java.sql.Types.VARCHAR).update();
    }

    private static SituacaoFicha depoisDe(Ficha ficha, SituacaoFicha atual, SituacaoFicha destino) {
        if (ficha.getSituacao() != atual) {
            throw new ConflitoException("A ficha está em outra etapa. Atualize e confira a situação.");
        }
        return destino;
    }

    private static void exigirEdicao(Ficha ficha) {
        depoisDe(ficha, SituacaoFicha.EM_EDICAO, SituacaoFicha.EM_EDICAO);
    }

    static void bloquear(FichaRepository fichas, long id) {
        fichas.bloquearId(id).orElseThrow(() -> new NaoEncontradoException("Ficha não encontrada."));
    }

    /**
     * As diárias já reconhecidas travam data, unidade, turno, equipe e valores da ficha. A exceção é o valor de uma
     * diária cujo pagamento foi estornado: ele é corrigido aqui e o saldo a pagar acompanha a ficha.
     *
     * @return o que registrar no histórico da ficha, ou null se nenhum valor foi corrigido
     */
    private String acompanharDiariasReconhecidas(long id, Ficha ficha, FichaRequest pedido, PermissoesEfetivas perm, UsuarioLogado ator) {
        List<DiariaDaFicha> diarias = jdbc.sql("""
                SELECT d.manobrista_id, m.nome, d.custo, d.pagamento_ativo_id IS NOT NULL AS paga,
                       EXISTS (SELECT 1 FROM pagamento_manobrista_item i WHERE i.diaria_id = d.id) AS ja_paga
                FROM diaria_a_pagar d JOIN manobrista m ON m.id = d.manobrista_id
                WHERE d.ficha_id = :id ORDER BY d.manobrista_id
                """).param("id", id).query(DiariaDaFicha.class).list();
        List<ManobristaFichaDto> equipe = Objects.requireNonNullElse(pedido.manobristas(), List.of());
        boolean mesmoTurno = ficha.getData().equals(pedido.data()) && ficha.getUnidadeId().equals(pedido.unidadeId())
                && ficha.getTurno() == pedido.turno();
        boolean podeCorrigirValor = ator.nivel() != NivelAcesso.OPERADOR && perm.pagarManobristas();
        var corrigidas = new java.util.ArrayList<String>();
        for (DiariaDaFicha diaria : diarias) {
            BigDecimal valor = equipe.stream().filter(m -> m.manobristaId().equals(diaria.manobristaId())).findFirst()
                    .map(m -> CalculoFicha.arredondar(m.diaria())).orElse(null);
            if (mesmoTurno && valor != null && valor.compareTo(diaria.custo()) == 0) continue;
            boolean soMudouOValor = mesmoTurno && valor != null && valor.signum() > 0;
            if (soMudouOValor && diaria.paga()) {
                throw new ConflitoException("A diária de " + diaria.nome() + " já foi paga. Estorne o pagamento em Pagamentos de manobristas (aba Histórico) e depois corrija o valor aqui na ficha.");
            }
            if (soMudouOValor && diaria.jaPaga() && podeCorrigirValor
                    && pagamentos.corrigirValorEstornado(id, diaria.manobristaId(), valor)) {
                corrigidas.add(diaria.nome());
                continue;
            }
            throw new ConflitoException("Esta ficha tem diárias reconhecidas. Para mudar a unidade ou as diárias, anule as diárias em Pagamentos de manobristas (as já pagas não podem ser anuladas). Para corrigir só a data ou o turno, o proprietário pode usar Corrigir data.");
        }
        if (corrigidas.isEmpty()) return null;
        // Sem os valores: quem não pode ver dinheiro também lê este histórico. O valor antigo está no pagamento estornado.
        String texto = "Valor da diária corrigido depois do estorno: " + String.join(", ", corrigidas) + ".";
        return texto.length() <= 500 ? texto : texto.substring(0, 499) + "…";
    }

    private record DiariaDaFicha(Long manobristaId, String nome, BigDecimal custo, boolean paga, boolean jaPaga) {}

    private Ficha buscar(Long id) {
        return fichas.findById(id).filter(ficha -> ficha.getSituacao() != SituacaoFicha.CANCELADA).orElseThrow(() -> new NaoEncontradoException("Ficha não encontrada."));
    }

    private static java.time.LocalDate hoje() {
        return java.time.LocalDate.now(PagamentoManobristaService.FUSO_NEGOCIO);
    }

    private static String br(java.time.LocalDate d) {
        return d.format(java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy"));
    }

    private static String maiuscula(String t) {
        return t == null || t.isEmpty() ? t : Character.toUpperCase(t.charAt(0)) + t.substring(1);
    }

    private static ConflitoException duplicada() {
        return new ConflitoException("Já existe uma ficha para esta unidade, data e turno.");
    }

    /** Valida a ficha e recalcula os totais — o servidor não confia nos totais do cliente. */
    private void preencher(Ficha ficha, FichaRequest pedido) {
        if (!pedido.unidadeId().equals(ficha.getUnidadeId()) && !unidades.existsByIdAndAtivaTrue(pedido.unidadeId())) {
            throw new RegraInvalidaException("Escolha uma unidade ativa.");
        }

        int canceladas = Objects.requireNonNullElse(pedido.fichasCanceladas(), 0);
        if (pedido.fichaFim() - pedido.fichaInicio() - canceladas < 0) {
            throw new RegraInvalidaException("A ficha final precisa ser maior que a inicial mais as canceladas.");
        }

        var anteriores = ficha.getManobristas().stream()
                .collect(Collectors.toMap(FichaManobrista::getManobristaId, FichaManobrista::getModalidade));
        List<FichaManobrista> equipe = Objects.requireNonNullElse(pedido.manobristas(), List.<ManobristaFichaDto>of())
                .stream()
                .map(m -> new FichaManobrista(m.manobristaId(), CalculoFicha.arredondar(m.diaria()),
                        Objects.requireNonNullElse(m.modalidade(),
                                anteriores.getOrDefault(m.manobristaId(), ModalidadeCusto.DIARIA_FIXA))))
                .toList();
        var ids = new HashSet<Long>();
        for (FichaManobrista m : equipe) {
            if (!ids.add(m.getManobristaId())) {
                throw new RegraInvalidaException("O mesmo manobrista aparece duas vezes na ficha.");
            }
        }
        if (manobristas.countByIdIn(ids) != ids.size()) {
            throw new RegraInvalidaException("Manobrista não encontrado.");
        }
        var novos = ids.stream().filter(id -> !anteriores.containsKey(id)).toList();
        if (!novos.isEmpty() && manobristas.countByIdInAndAtivoTrue(novos) != novos.size()) {
            throw new RegraInvalidaException("Selecione somente manobristas ativos para novos lançamentos.");
        }

        List<DespesaAdicional> despesas = Objects.requireNonNullElse(pedido.despesasAdicionais(), List.<DespesaAdicionalDto>of())
                .stream()
                .map(d -> new DespesaAdicional(d.descricao().trim(), CalculoFicha.arredondar(d.valor())))
                .toList();

        BigDecimal dinheiro = CalculoFicha.arredondar(Objects.requireNonNullElse(pedido.valorDinheiro(), BigDecimal.ZERO));
        BigDecimal cartao = CalculoFicha.arredondar(Objects.requireNonNullElse(pedido.valorCartao(), BigDecimal.ZERO));
        BigDecimal pix = Objects.requireNonNullElse(pedido.valorPix(), ficha.getValorPix());
        BigDecimal taxa = CalculoFicha.arredondar(pedido.taxaMaquininha());

        ficha.setData(pedido.data());
        ficha.setUnidadeId(pedido.unidadeId());
        ficha.setTurno(pedido.turno());
        ficha.setFichaInicio(pedido.fichaInicio());
        ficha.setFichaFim(pedido.fichaFim());
        ficha.setFichasCanceladas(canceladas);
        ficha.setTotalCarros(CalculoFicha.totalCarros(pedido.fichaInicio(), pedido.fichaFim(), canceladas));
        ficha.setValorDinheiro(dinheiro);
        ficha.setValorCartao(cartao);
        ficha.setValorPix(pix);
        if (pedido.valorInicialCaixa() != null) ficha.setValorInicialCaixa(pedido.valorInicialCaixa());
        if (pedido.valorFinalCaixa() != null) ficha.setValorFinalCaixa(pedido.valorFinalCaixa());
        if (pedido.observacoes() != null) ficha.setObservacoes(pedido.observacoes().strip());
        ficha.setTaxaMaquininha(taxa);
        ficha.setManobristas(equipe);
        ficha.setDespesasAdicionais(despesas);
        ficha.setTotalBruto(CalculoFicha.totalBruto(dinheiro, cartao, pix));
        ficha.setTotalLiquido(CalculoFicha.saldoFinal(dinheiro, cartao, pix, taxa, equipe, despesas));
    }
}
