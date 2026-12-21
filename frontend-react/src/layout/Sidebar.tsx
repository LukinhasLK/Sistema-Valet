import { useEffect, useState } from 'react';
import { NavLink, useMatch, useNavigate } from 'react-router-dom';
import * as AnimateSidebar from '@animate-ui/react/primitives/sidebar';
import { motion, useReducedMotion } from 'motion/react';
import { Dica } from '../compartilhado/Dica';
import { Icone } from '../compartilhado/Icone';
import { Logo } from '../compartilhado/Logo';
import { TRANSICAO } from '../compartilhado/movimento';
import { authServico, inicialDe, useNivel, usePermissoes, useUsuario } from '../nucleo/estado/auth';
import { rotaInicial } from '../nucleo/servicos/permissoes';
import { interfaceServico, teclaComando, useMenuRecolhido } from '../nucleo/estado/interface';
import { corDoAvatar, gruposPermitidos, type NavItem } from './itens-menu';
import './sidebar.scss';

const ROTA_NOTIFICACOES = '/app/notificacoes';

/**
 * Um item do menu. O fundo do item ATIVO (layoutId, mola do Motion) fica num irmão do link, e o realce de hover
 * que desliza entre itens é do Animate UI (Highlight). No item ativo o realce fica desligado (data-disabled):
 * assim cada propriedade tem um único dono e o ativo nunca briga com o hover.
 */
function ItemDoMenu({ item, recolhido }: { item: NavItem; recolhido: boolean }) {
  const ativo = useMatch({ path: item.rota, end: false }) !== null;
  return (
    <div className="nav-linha">
      {ativo && <motion.span layoutId="nav-ativo" className="nav-item__fundo" transition={TRANSICAO.mola} />}
      <Dica texto={item.label} lado="right" desligada={!recolhido}>
        <NavLink className={({ isActive }) => `nav-item${isActive ? ' nav-item--active' : ''}`} to={item.rota}
          data-sidebar="menu-button" data-disabled={ativo ? '' : undefined} aria-label={recolhido ? item.label : undefined}>
          <Icone nome={item.icone} tamanho={17} />
          <span className="nav-item__rotulo">{item.label}</span>
        </NavLink>
      </Dica>
    </div>
  );
}

export function Sidebar() {
  const usuario = useUsuario();
  const nivel = useNivel();
  const permissoes = usePermissoes();
  const navegar = useNavigate();
  const recolhido = useMenuRecolhido();
  // Logo e busca trocam de forma ao alternar o menu; o fade delas só roda depois da primeira alternância (não ao abrir o app).
  const [recolhidoInicial] = useState(recolhido);
  const [alternou, setAlternou] = useState(false);
  if (!alternou && recolhido !== recolhidoInicial) setAlternou(true);
  // As notificações moram dentro do Perdidinho (seção Avisos); a tela completa continua neste menu e na paleta.
  const grupos = gruposPermitidos(nivel, permissoes)
    .map((g) => ({ ...g, itens: g.itens.filter((i) => i.rota !== ROTA_NOTIFICACOES) }))
    .filter((g) => g.itens.length > 0);

  // "[" recolhe/expande o menu (fora de campos de texto).
  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      const alvo = e.target instanceof Element ? e.target : null;
      if (e.key !== '[' || e.metaKey || e.ctrlKey || e.altKey || alvo?.closest('input, textarea, select, [contenteditable], [role=dialog]')) return;
      e.preventDefault();
      interfaceServico.alternarMenu(recolhido);
    };
    document.addEventListener('keydown', aoTeclar);
    return () => document.removeEventListener('keydown', aoTeclar);
  }, [recolhido]);

  function sair() {
    authServico.logout();
    navegar('/login');
  }

  const largura = recolhido ? 'var(--pf-sidebar-w-recolhida)' : 'var(--pf-sidebar-w)';
  // Com movimento reduzido, sem data-collapsible o Animate UI não faz o fade/blur dos rótulos (ele só zera a largura).
  const reduzirMovimento = useReducedMotion();

  return (
    <pf-sidebar data-recolhido={recolhido ? '' : undefined} data-alternou={alternou ? '' : undefined}>
      {/* Controlado: a preferência continua sendo a do app (useMenuRecolhido); o Provider só anima e atende ⌘/Ctrl+B. */}
      <AnimateSidebar.Provider className="sidebar-provider" open={!recolhido} onOpenChange={(aberto) => interfaceServico.alternarMenu(aberto)}
        data-collapsible={reduzirMovimento ? undefined : recolhido ? 'icon' : ''}>
      {/* Gap reserva a largura no fluxo; Container (fixo) carrega a sidebar. Os dois animam a mesma largura, sincronizados. */}
      <AnimateSidebar.Gap className="sidebar-vao" style={{ width: largura }} />
      <AnimateSidebar.Container className="sidebar-fixa" style={{ width: largura }}>
      <aside className="sidebar" aria-label="Menu lateral">
        <div className="sidebar__brand">
          <NavLink to={rotaInicial(nivel, permissoes)} className="sidebar__logo">
            {recolhido ? <img src="/favicon.svg" alt="Park Flash" width={28} height={28} /> : <Logo tamanho={18} />}
          </NavLink>
          <Dica texto={recolhido ? 'Expandir menu' : 'Recolher menu'} atalho="[" lado="right">
            <button type="button" className="sidebar__recolher" aria-label={recolhido ? 'Expandir menu' : 'Recolher menu'}
              aria-expanded={!recolhido} onClick={() => interfaceServico.alternarMenu(recolhido)}>
              <AnimateSidebar.TriggerIcon open={<Icone nome="recolher" tamanho={17} />} closed={<Icone nome="expandir" tamanho={17} />} />
            </button>
          </Dica>
        </div>

        <Dica texto="Buscar ou ir para…" atalho={`${teclaComando}K`} lado="right" desligada={!recolhido}>
          <button type="button" className="sidebar__busca" onClick={interfaceServico.abrirPaleta} data-tour="paleta"
            aria-label={recolhido ? 'Buscar ou ir para' : undefined} aria-keyshortcuts="Meta+K Control+K">
            <Icone nome="busca" tamanho={16} />
            <span className="sidebar__busca-texto">Buscar ou ir para…</span>
            <kbd className="sidebar__busca-atalho">{teclaComando}K</kbd>
          </button>
        </Dica>

        <nav className="sidebar__nav" aria-label="Navegação principal" data-tour="menu">
          <AnimateSidebar.Highlight className="sidebar__grupos">
            {grupos.map((grupo) => (
              <div key={grupo.id} className="grupo" role="group" aria-labelledby={`grupo-${grupo.id}`}>
                <p id={`grupo-${grupo.id}`} className="grupo__titulo" data-sidebar="group-label">{grupo.titulo}</p>
                {grupo.itens.map((item) => <ItemDoMenu key={item.rota} item={item} recolhido={recolhido} />)}
              </div>
            ))}
          </AnimateSidebar.Highlight>
        </nav>

        {usuario && (
          <footer className="sidebar__user">
            <Dica texto="Meu perfil" lado="right" desligada={!recolhido}>
              <NavLink className="sidebar__user-link" to="/app/perfil" aria-label={recolhido ? 'Meu perfil' : undefined} data-tour="perfil">
                <span className="pf-avatar" style={{ background: corDoAvatar(usuario.nome) }}>{inicialDe(usuario)}</span>
                <span className="sidebar__user-info">
                  <span className="sidebar__user-name">{usuario.nome}</span>
                  <span className="sidebar__user-role">{usuario.nivel}</span>
                </span>
              </NavLink>
            </Dica>
            <Dica texto="Sair da conta" lado={recolhido ? 'right' : 'top'}>
              <button type="button" className="sidebar__logout" aria-label="Sair" onClick={sair}>
                <Icone nome="sair" tamanho={16} />
              </button>
            </Dica>
          </footer>
        )}
      </aside>
      </AnimateSidebar.Container>
      </AnimateSidebar.Provider>
    </pf-sidebar>
  );
}
