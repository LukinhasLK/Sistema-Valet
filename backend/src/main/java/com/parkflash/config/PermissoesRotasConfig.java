package com.parkflash.config;

import com.parkflash.seguranca.UsuarioLogado;
import com.parkflash.servico.PermissoesEfetivas;
import com.parkflash.servico.PermissoesPerfilService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

import java.util.function.Predicate;

/**
 * Rotas ligadas e desligadas pelas permissões do perfil (lidas a cada requisição, então a mudança vale na hora).
 * Cada regra é um interceptador com os próprios padrões de caminho: o Spring compara o caminho já decodificado e
 * normalizado (%6F, ponto-e-vírgula etc.), sem comparar texto cru da URL.
 */
@Configuration
public class PermissoesRotasConfig implements WebMvcConfigurer {

    private final PermissoesPerfilService permissoes;

    public PermissoesRotasConfig(PermissoesPerfilService permissoes) {
        this.permissoes = permissoes;
    }

    @Override
    public void addInterceptors(InterceptorRegistry registro) {
        exigir(registro, PermissoesEfetivas::pagarManobristas, "Seu perfil não tem acesso a pagamentos de manobristas.",
                new String[]{"/api/pagamentos-manobristas", "/api/pagamentos-manobristas/**"}, new String[0]);
        // divisao-lucro é só do proprietário (regra do SecurityConfig) e fica de fora para manter a mensagem de nível.
        exigir(registro, PermissoesEfetivas::verPainelRelatorios, "Seu perfil não tem acesso a relatórios.",
                new String[]{"/api/relatorios", "/api/relatorios/**"}, new String[]{"/api/relatorios/divisao-lucro", "/api/relatorios/divisao-lucro/**"});
        // Financeiro do evento mostra os valores das fichas; despesas são dinheiro da operação.
        exigir(registro, PermissoesEfetivas::verValores, "Seu perfil não pode ver valores.",
                new String[]{"/api/eventos/*/financeiro", "/api/eventos/*/financeiro/**", "/api/despesas", "/api/despesas/**"}, new String[0]);
    }

    private void exigir(InterceptorRegistry registro, Predicate<PermissoesEfetivas> regra, String mensagem,
                        String[] padroes, String[] excecoes) {
        registro.addInterceptor(new HandlerInterceptor() {
            @Override
            public boolean preHandle(HttpServletRequest req, HttpServletResponse res, Object handler) {
                Authentication auth = SecurityContextHolder.getContext().getAuthentication();
                if (auth != null && auth.getPrincipal() instanceof UsuarioLogado ator && !regra.test(permissoes.efetivas(ator))) {
                    throw PermissoesPerfilService.negado(mensagem);
                }
                return true;
            }
        }).addPathPatterns(padroes).excludePathPatterns(excecoes);
    }
}
