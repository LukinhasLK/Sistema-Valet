package com.parkflash.servico;

import com.parkflash.dominio.NivelAcesso;
import com.parkflash.erro.RegraInvalidaException;

import java.time.LocalDate;

/**
 * Permissões que valem para um usuário agora.
 *
 * @param diasFichasPassadas null = sem limite; 0 = só hoje; N = hoje e os N dias anteriores (0..365)
 */
public record PermissoesEfetivas(Integer diasFichasPassadas, boolean verValores, boolean verPainelRelatorios,
                                 boolean pagarManobristas, boolean editarFichas) {

    public static final int MAXIMO_DIAS = 365;

    /** Proprietário (e Sócio, cujas rotas já são limitadas) não têm restrição. */
    public static final PermissoesEfetivas TUDO = new PermissoesEfetivas(null, true, true, true, true);

    /** Primeira data visível, ou null quando não há limite. */
    public LocalDate dataMinima(LocalDate hoje) {
        return diasFichasPassadas == null ? null : hoje.minusDays(diasFichasPassadas);
    }

    /**
     * A ficha está dentro do limite de dias? O turno da NOITE com data = dataMinima - 1 conta como dentro: o caixa
     * da noite fecha depois da meia-noite e precisa continuar acessível a quem vê "só hoje".
     */
    public boolean dentroDoLimite(LocalDate data, com.parkflash.dominio.Turno turno, LocalDate hoje) {
        var minima = dataMinima(hoje);
        if (minima == null || !data.isBefore(minima)) return true;
        return turno == com.parkflash.dominio.Turno.NOITE && data.equals(minima.minusDays(1));
    }

    public String mensagemLimite() {
        return diasFichasPassadas == 0 ? "Seu perfil vê só os caixas de hoje."
                : "Seu perfil vê só os caixas dos últimos " + diasFichasPassadas + " dias.";
    }

    /** Regras de combinação; lança 400 com mensagem em português. */
    public void validar(NivelAcesso perfil) {
        if (diasFichasPassadas != null && (diasFichasPassadas < 0 || diasFichasPassadas > MAXIMO_DIAS)) {
            throw new RegraInvalidaException("Os dias de caixas passados devem ficar entre 0 e " + MAXIMO_DIAS + ".");
        }
        if (diasFichasPassadas != null && verPainelRelatorios) {
            throw new RegraInvalidaException("Para limitar os caixas passados, desligue Dashboard e relatórios: eles mostram o ano inteiro.");
        }
        if (perfil == NivelAcesso.OPERADOR) {
            if (verPainelRelatorios) throw new RegraInvalidaException("O Operador não tem Dashboard e relatórios.");
            if (pagarManobristas) throw new RegraInvalidaException("O Operador não paga manobristas.");
            if (editarFichas) throw new RegraInvalidaException("O Operador não edita fichas.");
        }
        if (!verValores && verPainelRelatorios) {
            throw new RegraInvalidaException("Para ver Dashboard e relatórios, ligue Ver valores.");
        }
        if (!verValores && editarFichas) {
            throw new RegraInvalidaException("Para editar fichas, ligue Ver valores.");
        }
    }
}
