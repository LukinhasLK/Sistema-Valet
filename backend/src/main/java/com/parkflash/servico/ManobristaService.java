package com.parkflash.servico;

import com.parkflash.dominio.Manobrista;
import com.parkflash.dominio.NivelAcesso;
import com.parkflash.seguranca.UsuarioLogado;
import com.parkflash.erro.NaoEncontradoException;
import com.parkflash.repositorio.ManobristaRepository;
import com.parkflash.web.dto.ManobristaDto;
import org.springframework.data.domain.Sort;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.parkflash.erro.ConflitoException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.simple.JdbcClient;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

@Service
public class ManobristaService {

    private final ManobristaRepository manobristas;

    private final PixManobristaService pix;

    private final JdbcClient jdbc;

    /** Registros de operação ou dinheiro: qualquer um impede a exclusão definitiva (tabela → rótulo no singular e no plural). */
    private static final Map<String, String[]> VINCULOS = new LinkedHashMap<>();
    static {
        VINCULOS.put("ficha_manobrista", new String[] {"ficha", "fichas"});
        VINCULOS.put("diaria_a_pagar", new String[] {"diária a pagar", "diárias a pagar"});
        VINCULOS.put("diaria_anulacao", new String[] {"diária anulada", "diárias anuladas"});
        VINCULOS.put("pagamento_manobrista", new String[] {"pagamento", "pagamentos"});
        VINCULOS.put("escala_manobrista", new String[] {"escala", "escalas"});
    }

    public ManobristaService(ManobristaRepository manobristas, PixManobristaService pix, JdbcClient jdbc) {
        this.jdbc = jdbc;
        this.pix = pix;
        this.manobristas = manobristas;
    }

    @Transactional(readOnly = true)
    public List<ManobristaDto> listar(UsuarioLogado ator) {
        return manobristas.findAll(Sort.by("id")).stream()
                .map(m -> ator.nivel() == NivelAcesso.PROPRIETARIO ? ManobristaDto.de(m)
                        : new ManobristaDto(m.getId(), m.getNome(), null, null, null, m.isAtivo(), null)).toList();
    }

    @Transactional
    public ManobristaDto criar(ManobristaDto dto, UsuarioLogado ator) {
        if (ator.nivel() != NivelAcesso.PROPRIETARIO && dto.pix() != null) {
            throw new AccessDeniedException("Somente o proprietário pode cadastrar chaves Pix.");
        }
        Manobrista manobrista = new Manobrista();
        preencher(manobrista, dto);
        if (ator.nivel() != NivelAcesso.PROPRIETARIO) {
            manobrista.setAtivo(true);
            manobrista.setObservacoes(null);
        }
        manobristas.saveAndFlush(manobrista);
        if (dto.pix() != null) pix.salvar(manobrista.getId(), dto.pix(), ator);
        return ator.nivel() == NivelAcesso.PROPRIETARIO ? ManobristaDto.de(manobrista)
                : new ManobristaDto(manobrista.getId(), manobrista.getNome(), null, null, null, true, null);
    }

    @Transactional
    public ManobristaDto atualizar(Long id, ManobristaDto dto) {
        Manobrista manobrista = buscar(id);
        preencher(manobrista, dto);
        return ManobristaDto.de(manobrista);
    }

    @Transactional
    public void desativar(Long id) {
        buscar(id).setAtivo(false);
    }

    /** Exclusão definitiva: só sem nenhum vínculo operacional ou financeiro. A chave Pix cadastrada sai junto (cascata). */
    @Transactional
    public void excluir(Long id) {
        String nome = PagamentoManobristaService.bloquearManobrista(jdbc, id);
        var existentes = new ArrayList<String>();
        VINCULOS.forEach((tabela, rotulo) -> {
            long total = jdbc.sql("SELECT COUNT(*) FROM " + tabela + " WHERE manobrista_id = :id").param("id", id)
                    .query(Long.class).single();
            if (total > 0) existentes.add(total + " " + (total == 1 ? rotulo[0] : rotulo[1]));
        });
        if (!existentes.isEmpty()) {
            throw new ConflitoException(nome + " tem " + juntar(existentes)
                    + ". Para preservar o histórico, desative o manobrista.");
        }
        try {
            jdbc.sql("DELETE FROM manobrista_pix WHERE manobrista_id = :id").param("id", id).update();
            manobristas.delete(buscar(id));
            manobristas.flush();
        } catch (DataIntegrityViolationException e) {
            throw new ConflitoException("Acabou de entrar um lançamento para " + nome
                    + ". Atualize a tela: para preservar o histórico, desative o manobrista.");
        }
    }

    private static String juntar(List<String> itens) {
        if (itens.size() == 1) return itens.get(0);
        return String.join(", ", itens.subList(0, itens.size() - 1)) + " e " + itens.get(itens.size() - 1);
    }

    private Manobrista buscar(Long id) {
        return manobristas.findById(id).orElseThrow(() -> new NaoEncontradoException("Manobrista não encontrado."));
    }

    private static void preencher(Manobrista manobrista, ManobristaDto dto) {
        manobrista.setNome(dto.nome().trim());
        manobrista.setTelefone(dto.telefone());
        manobrista.setCpf(dto.cpf());
        if (dto.ativo() != null) manobrista.setAtivo(dto.ativo());
        if (dto.observacoes() != null) manobrista.setObservacoes(dto.observacoes().strip());
    }
}
