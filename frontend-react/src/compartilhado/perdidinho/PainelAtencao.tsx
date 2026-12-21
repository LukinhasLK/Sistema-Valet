import { useDeferredValue, useEffect, useId, useMemo, useRef, useState, type RefObject } from 'react';
import { Link } from 'react-router-dom';
import { motion, useDragControls, useReducedMotion } from 'motion/react';
import { Icone } from '../Icone';
import { TRANSICAO } from '../movimento';
import { usePrenderFoco } from '../usePrenderFoco';
import { usePermissoes } from '../../nucleo/estado/auth';
import type { NivelAcesso } from '../../nucleo/modelos';
import { buscarAjuda, palavrasDaBusca, rotaPermitida } from '../../nucleo/onboarding/ajuda-busca';
import type { Novidade } from '../../nucleo/onboarding/novidades';
import type { Fala } from '../../nucleo/servicos/falas-estado';
import { quandoRelativo, rotaDaNotificacao, type Avisos } from '../../nucleo/servicos/notificacoes';
import type { ItemPendencia, NivelPendencia } from '../../nucleo/servicos/pendencias';
import { reagir } from '../../nucleo/servicos/reacoes';
import './painel-atencao.scss';

const GRUPOS: { nivel: NivelPendencia; titulo: string }[] = [
  { nivel: 'URGENTE', titulo: 'Urgente' },
  { nivel: 'ATENCAO', titulo: 'Atenção' },
  { nivel: 'INFO', titulo: 'Para saber' },
];

/** Largura a partir da qual a gaveta empurra o conteúdo (app-layout.scss). */
const LARGA = '(min-width: 1600px)';

export const TEXTO_SEM_AVISOS = 'Nenhum aviso novo.';
/** Busca sem resposta: diz o termo procurado (cortado se for longo) e sugere outra palavra. */
export function textoSemResposta(termo: string): string {
  const limpo = termo.trim().replace(/\s+/g, ' ');
  const curto = limpo.length > 40 ? `${limpo.slice(0, 39).trimEnd()}…` : limpo;
  return `Não achei nada para "${curto}". Tente outra palavra.`;
}
/** Espera a pessoa parar de digitar antes de o Perdidinho ficar sem graça (não reage a cada tecla). */
export const ESPERA_SEM_RESPOSTA_MS = 600;
export const TEXTO_EM_DIA = 'Tudo em dia por aqui. Bom turno!';

interface Props {
  id: string;
  /** `gaveta`: gaveta fixa à direita do desktop (não modal). `folha`: folha inferior do celular (padrão do "Mais"). */
  variante: 'gaveta' | 'folha';
  itens: ItemPendencia[];
  /** Histórico do dia: o que o Perdidinho disse (ou diria na barra/faixa) e ainda vale hoje. */
  falas?: Fala[];
  /** Nível do usuário: filtra as respostas do "Como faço…?" e as novidades. */
  nivel?: NivelAcesso | null;
  /** Novidades ainda não vistas quando a gaveta abriu (seção "Novidades" no topo; ausente/vazio = oculta). */
  novidades?: Novidade[];
  /** Consulta inicial do "Como faço…?" (vinda da paleta); o foco vai para o campo. */
  consultaInicial?: string;
  /** Notificações (só para quem as vê; ausente = seção oculta). */
  avisos?: Avisos | null;
  /** Botão que abre: cliques nele não contam como "fora" e o foco volta para ele no Esc. */
  botao: RefObject<HTMLElement | null>;
  silenciado: boolean;
  temTour: boolean;
  /** Há pendência de verdade (não só aviso de conexão): só então "Silenciar até amanhã" faz sentido. */
  comPendencia: boolean;
  /** `devolverFoco`: levar o foco de volta ao botão (Esc e botão Fechar). */
  aoFechar: (devolverFoco?: boolean) => void;
  aoSilenciar: () => void;
  aoVoltarAvisar: () => void;
  aoReverTour: () => void;
}

/** Fala 13: "Como faço…?" — busca por palavras nas respostas curadas, filtradas pelo nível e pela permissão da tela. */
function ComoFaco({ idBase, nivel, consultaInicial, campo, aoNavegar }: {
  idBase: string; nivel: NivelAcesso | null; consultaInicial: string; campo: RefObject<HTMLInputElement | null>; aoNavegar: () => void;
}) {
  const [consulta, setConsulta] = useState(consultaInicial);
  useEffect(() => { if (consultaInicial) setConsulta(consultaInicial); }, [consultaInicial]);
  const adiada = useDeferredValue(consulta);
  const permissoes = usePermissoes();
  const resultados = useMemo(() => buscarAjuda(adiada, nivel, undefined, undefined, permissoes), [adiada, nivel, permissoes]);
  const buscando = palavrasDaBusca(adiada).length > 0;
  const semResposta = buscando && !resultados.length;
  const aviso = !buscando ? '' : resultados.length ? `${resultados.length} ${resultados.length === 1 ? 'resposta' : 'respostas'}` : textoSemResposta(adiada);
  // Sem resposta: o Perdidinho da barra fica sem graça uma vez (só ao entrar nesse estado, depois de parar de digitar).
  // O texto já é anunciado pela região viva acima; a reação não anuncia nada.
  useEffect(() => {
    if (!semResposta) return undefined;
    const espera = setTimeout(() => reagir('buscaSemResultado'), ESPERA_SEM_RESPOSTA_MS);
    return () => clearTimeout(espera);
  }, [semResposta]);
  return (
    <section className="painel__ajuda" aria-labelledby={`${idBase}-ajuda`}>
      <h3 id={`${idBase}-ajuda`} className="painel__grupo-titulo">Como faço…?</h3>
      <label className="painel__ajuda-label" htmlFor={`${idBase}-ajuda-campo`}>Pergunte ao Perdidinho</label>
      <input ref={campo} id={`${idBase}-ajuda-campo`} className="painel__ajuda-campo" type="search" autoComplete="off" enterKeyHint="search"
        placeholder="Ex.: lançar ficha, pix, pagar diária" value={consulta} onChange={(e) => setConsulta(e.target.value)} />
      <p className="painel__ajuda-aviso" role="status" aria-live="polite" aria-atomic="true">{aviso}</p>
      {resultados.length > 0 && (
        <ul className="painel__ajuda-lista">
          {resultados.map((r) => (
            <li key={r.id} className="painel__resposta">
              <strong className="painel__resposta-pergunta">{r.pergunta}</strong>
              <p className="painel__resposta-texto">{r.resposta}</p>
              {r.rota && r.rotulo && rotaPermitida(nivel, r.rota, permissoes) && (
                <Link className="pf-btn pf-btn--ghost pf-btn--sm painel__resposta-atalho" to={r.rota} onClick={aoNavegar}>{r.rotulo}</Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Fala 16: novidade mais nova ("Novo: …") com link quando há tela; as demais ficam atrás de "e mais N". */
function NovidadesNoTopo({ novidades, nivel, tituloId, aoNavegar }: { novidades: Novidade[]; nivel: NivelAcesso | null; tituloId: string; aoNavegar: () => void }) {
  const item = (n: Novidade) => {
    const texto = /^novo:/i.test(n.texto.trim()) ? n.texto.trim() : `Novo: ${n.texto.trim()}`;
    return n.rota && rotaPermitida(nivel, n.rota)
      ? (
        <Link className="painel__item" to={n.rota} onClick={aoNavegar}>
          <span className="painel__texto">{texto}<small className="painel__origem">Ver como funciona</small></span>
          <Icone nome="seta" tamanho={15} />
        </Link>
      )
      : <div className="painel__item painel__item--so-info"><span className="painel__texto">{texto}</span></div>;
  };
  const [primeira, ...resto] = novidades;
  return (
    <section className="painel__grupo painel__novidades" aria-labelledby={`${tituloId}-novidades`}>
      <h3 id={`${tituloId}-novidades`} className="painel__grupo-titulo">Novidades</h3>
      <ul className="painel__lista"><li>{item(primeira)}</li></ul>
      {resto.length > 0 && (
        <details className="painel__mais">
          <summary>
            <span className="painel__mais-texto">e mais {resto.length} {resto.length === 1 ? 'novidade' : 'novidades'}</span>
            <Icone nome="abrir" tamanho={15} className="painel__mais-seta" />
          </summary>
          <ul className="painel__lista">{resto.map((n) => <li key={n.id}>{item(n)}</li>)}</ul>
        </details>
      )}
    </section>
  );
}

function Conteudo({ nivel, novidades, consultaInicial, campoAjuda, itens, falas, avisos, tituloId, titulo, silenciado, temTour, comPendencia, aoFechar, aoNavegar, aoSilenciar, aoVoltarAvisar, aoReverTour, comFechar }: {
  nivel: NivelAcesso | null; novidades: Novidade[]; consultaInicial: string; campoAjuda: RefObject<HTMLInputElement | null>;
  itens: ItemPendencia[]; falas: Fala[]; avisos: Avisos | null; tituloId: string; titulo: RefObject<HTMLHeadingElement | null>; silenciado: boolean; temTour: boolean; comPendencia: boolean; comFechar: boolean;
  aoFechar: (devolverFoco?: boolean) => void; aoNavegar: () => void; aoSilenciar: () => void; aoVoltarAvisar: () => void; aoReverTour: () => void;
}) {
  return (
    <>
      <header className="painel__cabeca">
        <h2 id={tituloId} ref={titulo} tabIndex={-1} className="painel__titulo">Precisa da sua atenção</h2>
        {comFechar && (
          <button type="button" className="painel__fechar" aria-label="Fechar painel" title="Fechar (Esc)" onClick={() => aoFechar(true)}>
            <Icone nome="fechar" tamanho={16} />
          </button>
        )}
      </header>

      <div className="painel__corpo">
      {novidades.length > 0 && <NovidadesNoTopo novidades={novidades} nivel={nivel} tituloId={tituloId} aoNavegar={aoNavegar} />}
      {itens.length === 0 && falas.length === 0 && (
        <p className="painel__vazio">{TEXTO_EM_DIA}</p>
      )}
      {itens.length > 0 && (
        GRUPOS.map(({ nivel, titulo: nome }) => {
          const doGrupo = itens.filter((i) => i.nivel === nivel);
          if (!doGrupo.length) return null;
          return (
            <section key={nivel} className="painel__grupo" data-nivel={nivel} aria-labelledby={`${tituloId}-${nivel}`}>
              <h3 id={`${tituloId}-${nivel}`} className="painel__grupo-titulo">
                {nivel === 'URGENTE' && <Icone nome="alerta" tamanho={13} />}
                {nome}
              </h3>
              <ul className="painel__lista">
                {doGrupo.map((item) => (
                  <li key={item.id}>
                    {item.rota ? (
                      <Link className="painel__item" to={item.rota} onClick={aoNavegar}>
                        <span className="painel__texto">{item.texto}{item.grupo && <small className="painel__origem">{item.grupo}</small>}</span>
                        <span className="painel__qtd" aria-hidden="true">{item.quantidade}</span>
                        <Icone nome="seta" tamanho={15} />
                      </Link>
                    ) : (
                      <div className="painel__item painel__item--so-info">
                        <span className="painel__texto">{item.texto}{item.grupo && <small className="painel__origem">{item.grupo}</small>}</span>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          );
        })
      )}

      {avisos && (
        <section className="painel__grupo painel__avisos" aria-labelledby={`${tituloId}-avisos`}>
          <h3 id={`${tituloId}-avisos`} className="painel__grupo-titulo">Avisos</h3>
          {avisos.itens.length === 0 ? (
            <p className="painel__vazio painel__vazio--avisos">{TEXTO_SEM_AVISOS}</p>
          ) : (
            <ul className="painel__lista">
              {avisos.itens.map((n) => (
                <li key={n.id} data-aviso={n.id} data-lida={n.lida || undefined}>
                  <Link className="painel__item" to={rotaDaNotificacao(n)} onClick={() => { if (!n.lida) avisos.marcarLida(n.id); aoNavegar(); }}>
                    <span className="painel__texto">{n.titulo}
                      <small className="painel__origem"><time dateTime={n.criadoEm}>{quandoRelativo(n.criadoEm)}</time>{n.lida ? ' · lida' : ''}</small>
                    </span>
                    <Icone nome="seta" tamanho={15} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <div className="painel__avisos-acoes">
            {!!avisos.total && (
              <button type="button" className="pf-btn pf-btn--ghost pf-btn--sm" onClick={() => void avisos.marcarLidas()}>Marcar como lidas</button>
            )}
            <Link className="pf-btn pf-btn--ghost pf-btn--sm" to="/app/notificacoes" onClick={aoNavegar}>Ver todas</Link>
          </div>
        </section>
      )}

      {falas.length > 0 && (
        <section className="painel__grupo painel__disse" aria-labelledby={`${tituloId}-disse`}>
          <h3 id={`${tituloId}-disse`} className="painel__grupo-titulo">Hoje o Perdidinho disse</h3>
          <ul className="painel__lista">
            {falas.map((fala) => (
              <li key={fala.id} data-fala={fala.numero}>
                {fala.acao ? (
                  <Link className="painel__item" to={fala.acao.rota} onClick={aoNavegar}>
                    <span className="painel__texto">{fala.texto}<small className="painel__origem">{fala.acao.rotulo}</small></span>
                    <Icone nome="seta" tamanho={15} />
                  </Link>
                ) : (
                  <div className="painel__item painel__item--so-info"><span className="painel__texto">{fala.texto}</span></div>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      </div>

      <ComoFaco idBase={tituloId} nivel={nivel} consultaInicial={consultaInicial} campo={campoAjuda} aoNavegar={aoNavegar} />

      <footer className="painel__rodape">
        {(silenciado || comPendencia) && (
          <button type="button" className="pf-btn pf-btn--ghost pf-btn--sm" onClick={silenciado ? aoVoltarAvisar : aoSilenciar}>
            {silenciado ? 'Voltar a avisar' : 'Silenciar até amanhã'}
          </button>
        )}
        {temTour && <button type="button" className="pf-btn pf-btn--ghost pf-btn--sm" onClick={aoReverTour}>Rever tour</button>}
      </footer>
      {silenciado && <p className="painel__nota">Sem acenos até amanhã. O número continua valendo.</p>}
    </>
  );
}

/**
 * Painel "Precisa da sua atenção". No desktop é uma gaveta NÃO modal à direita (380 px): o foco vai para o título,
 * Esc fecha e devolve o foco ao botão, Tab saindo da gaveta fecha; clicar fora fecha só quando ela sobrepõe o conteúdo
 * (< 1600 px; acima disso o layout a reserva e a pessoa segue trabalhando ao lado). No celular é uma folha inferior
 * no padrão do "Mais" (mesma mola, arrastar para baixo, foco preso). As seções são as mesmas nas duas.
 */
export function PainelAtencao(props: Props) {
  const { id, variante, botao, aoFechar } = props;
  const reduzir = useReducedMotion() ?? false;
  const titulo = useRef<HTMLHeadingElement>(null);
  const caixa = useRef<HTMLDivElement>(null);
  const tituloId = useId();
  const arrastar = useDragControls();
  const semCaixa = useRef<HTMLDivElement>(null);
  const campoAjuda = useRef<HTMLInputElement>(null);
  const consultaInicial = props.consultaInicial ?? '';
  const folha = variante === 'folha';

  // Folha: foco preso, começa no título e volta ao botão ao fechar.
  usePrenderFoco(folha ? caixa : semCaixa, titulo);

  useEffect(() => {
    if (!folha) titulo.current?.focus({ preventScroll: true });
  }, [folha]);

  // Aberto pela paleta com uma pergunta: o foco vai para o campo, com a resposta já à vista.
  useEffect(() => {
    if (!consultaInicial) return;
    const t = setTimeout(() => campoAjuda.current?.focus({ preventScroll: true }), 50);
    return () => clearTimeout(t);
  }, [consultaInicial]);

  // Esc fecha (a não ser que outro diálogo modal esteja por cima); clicar fora fecha o painel desktop.
  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const modal = document.querySelector('[aria-modal="true"], dialog[open]');
      if (modal && !caixa.current?.contains(modal) && modal !== caixa.current) return;
      aoFechar(!folha);
    };
    const aoClicar = (e: PointerEvent) => {
      const alvo = e.target as Node;
      if (caixa.current?.contains(alvo) || botao.current?.contains(alvo)) return;
      // Em telas largas a gaveta empurra o conteúdo: clicar nele é trabalhar, não dispensar.
      if (window.matchMedia(LARGA).matches) return;
      aoFechar(false);
    };
    // Tab saindo da gaveta (do último elemento para frente, ou do título/primeiro para trás) fecha: o foco segue o caminho natural.
    const aoTab = (e: KeyboardEvent) => {
      const c = caixa.current;
      if (folha || e.key !== 'Tab' || !c || !c.contains(document.activeElement)) return;
      const focaveis = [...c.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')];
      const ativo = document.activeElement as HTMLElement;
      const saiPraFrente = !e.shiftKey && (focaveis.length === 0 || ativo === focaveis[focaveis.length - 1]);
      const saiPraTras = e.shiftKey && (ativo === titulo.current || ativo === focaveis[0]);
      if (saiPraFrente || saiPraTras) aoFechar(false);
    };
    document.addEventListener('keydown', aoTeclar);
    if (!folha) document.addEventListener('keydown', aoTab);
    if (!folha) document.addEventListener('pointerdown', aoClicar);
    return () => {
      document.removeEventListener('keydown', aoTeclar);
      document.removeEventListener('keydown', aoTab);
      document.removeEventListener('pointerdown', aoClicar);
    };
  }, [aoFechar, botao, folha]);

  const conteudo = (
    <Conteudo nivel={props.nivel ?? null} novidades={props.novidades ?? []} consultaInicial={consultaInicial} campoAjuda={campoAjuda} itens={props.itens} falas={props.falas ?? []} avisos={props.avisos ?? null} tituloId={tituloId} titulo={titulo} silenciado={props.silenciado} temTour={props.temTour} comPendencia={props.comPendencia}
      comFechar={!folha} aoFechar={aoFechar} aoNavegar={() => aoFechar(false)}
      aoSilenciar={props.aoSilenciar} aoVoltarAvisar={props.aoVoltarAvisar} aoReverTour={props.aoReverTour} />
  );

  if (folha) {
    return (
      <pf-painel-atencao data-variante="folha">
        <motion.div className="painel-fundo" onClick={() => aoFechar(false)}
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: TRANSICAO.saida }} transition={TRANSICAO.rapida}>
          <motion.div ref={caixa} id={id} className="painel painel--folha" role="dialog" aria-modal="true" aria-labelledby={tituloId}
            onClick={(e) => e.stopPropagation()}
            initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%', transition: TRANSICAO.saida }} transition={TRANSICAO.mola}
            drag="y" dragListener={false} dragControls={arrastar} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={(_, info) => { if (info.offset.y > 90 || info.velocity.y > 500) aoFechar(false); }}>
            <div className="painel__alca" aria-hidden="true" onPointerDown={(e) => arrastar.start(e)}><span className="painel__handle" /></div>
            {conteudo}
          </motion.div>
        </motion.div>
      </pf-painel-atencao>
    );
  }

  return (
    <pf-painel-atencao data-variante="gaveta">
      <motion.div ref={caixa} id={id} className="painel painel--gaveta" role="dialog" aria-labelledby={tituloId}
        initial={reduzir ? { opacity: 0 } : { x: '100%' }} animate={reduzir ? { opacity: 1 } : { x: 0 }}
        exit={reduzir ? { opacity: 0, transition: TRANSICAO.saida } : { x: '100%', transition: TRANSICAO.saida }}
        transition={TRANSICAO.base}>
        {conteudo}
      </motion.div>
    </pf-painel-atencao>
  );
}
