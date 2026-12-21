import { ReactNode, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useAnimate, useReducedMotion } from 'motion/react';
import { useIsMobile } from '../nucleo/estado/layout';
import { Icone } from './Icone';
import { TRANSICAO } from './movimento';
import { usePrenderFoco } from './usePrenderFoco';
import './modal.scss';

interface Props {
  titulo: string;
  /** Linha discreta abaixo do título (ex.: unidade e turno da ficha). */
  subtitulo?: ReactNode;
  largo?: boolean;
  /**
   * `centro`: diálogo clássico. `lateral`: painel à direita no desktop (a lista continua visível atrás),
   * folha que sobe de baixo no celular.
   */
  variante?: 'centro' | 'lateral';
  /** Elementos extras no cabeçalho, antes do botão fechar (ex.: navegação anterior/próxima). */
  cabecalho?: ReactNode;
  aoFechar: () => void;
  /** Conteúdo do rodapé fixo (antigo `[pfModalFooter]`). */
  rodape?: ReactNode;
  /**
   * Há algo digitado que se perderia. Com `sujo`, Esc e toque fora NÃO fecham direto: perguntam
   * "Descartar o que você digitou?" (Descartar / Continuar editando). O botão X e os botões da própria
   * tela (Cancelar, Salvar) continuam fechando direto, porque são escolhas deliberadas.
   */
  sujo?: boolean;
  children?: ReactNode;
}

const FOCAVEIS = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Para onde o foco vai quando quem abriu o diálogo sumiu (linha excluída, lista recarregada):
 * o container marcado com `data-foco-retorno` (a lista da tela) ou, sem ele, o <main>.
 */
function focarContainerPrincipal(): void {
  const alvo = document.querySelector<HTMLElement>('[data-foco-retorno]') ?? document.querySelector<HTMLElement>('main');
  if (!alvo) return;
  if (!alvo.hasAttribute('tabindex')) alvo.setAttribute('tabindex', '-1');
  alvo.focus({ preventScroll: true });
}

export function Modal({ titulo, subtitulo, largo = false, variante = 'centro', cabecalho, aoFechar, rodape, sujo = false, children }: Props) {
  const [escopo, animar] = useAnimate<HTMLDivElement>();
  const painel = useRef<HTMLDivElement>(null);
  const fechar = useRef<HTMLButtonElement>(null);
  const fechando = useRef(false);
  const aoFecharAtual = useRef(aoFechar);
  aoFecharAtual.current = aoFechar;
  const reduzir = useReducedMotion();
  const isMobile = useIsMobile();
  const lateral = variante === 'lateral' && !isMobile;

  const [perguntando, setPerguntando] = useState(false);
  const idPergunta = useId();
  const conteudo = useRef<HTMLDivElement>(null);
  const continuar = useRef<HTMLButtonElement>(null);
  const sujoAtual = useRef(sujo);
  sujoAtual.current = sujo;
  /** Quem abriu o diálogo (lido na primeira renderização, antes de o foco entrar no painel). */
  const [abridor] = useState(() => (typeof document !== 'undefined' ? document.activeElement as HTMLElement | null : null));

  // Foco inicial no próprio diálogo: o leitor de tela anuncia o título, sem anel de foco no botão fechar.
  usePrenderFoco(painel, painel);

  // Ao fechar: o foco volta para quem abriu (feito pelo usePrenderFoco). Se ele sumiu da tela, vai para a lista/conteúdo
  // principal, em vez de se perder no <body> (o leitor de tela recomeçaria do topo da página).
  useEffect(() => () => {
    if (abridor?.isConnected) return;
    const ativo = document.activeElement;
    if (!ativo || ativo === document.body || !ativo.isConnected || painel.current?.contains(ativo)) focarContainerPrincipal();
  }, [abridor]);

  // Pergunta aberta: o resto do diálogo fica inerte (Tab não sai da pergunta) e o foco vai para a opção segura.
  useEffect(() => {
    const el = conteudo.current;
    if (!el) return;
    el.toggleAttribute('inert', perguntando);
    if (perguntando) continuar.current?.focus({ preventScroll: true });
    return () => el.removeAttribute('inert');
  }, [perguntando]);

  // Posição "fora da tela" de onde o painel entra e para onde volta ao fechar.
  const fora = lateral ? { x: 28, opacity: 0 } : isMobile ? { y: 40, opacity: 0 } : { y: 10, scale: 0.985, opacity: 0 };

  useLayoutEffect(() => {
    if (reduzir) return;
    void animar(escopo.current, { opacity: [0, 1] }, TRANSICAO.rapida);
    void animar(painel.current!, {
      opacity: [0, 1],
      ...(lateral ? { x: [28, 0] } : isMobile ? { y: [40, 0] } : { y: [10, 0], scale: [0.985, 1] }),
    }, TRANSICAO.mola);
    // Só na abertura: a variante não muda enquanto o painel está aberto.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const solicitarFechamento = async (evento?: { stopPropagation(): void }) => {
    evento?.stopPropagation();
    if (fechando.current) return;
    fechando.current = true;
    if (!reduzir && escopo.current && painel.current) {
      await Promise.all([
        animar(escopo.current, { opacity: 0 }, TRANSICAO.saida),
        animar(painel.current, fora, TRANSICAO.saida),
      ]).catch(() => undefined);
    }
    aoFecharAtual.current();
  };

  /** Campo em que a pessoa estava quando a pergunta abriu (o foco volta para ele em "Continuar editando"). */
  const focoAntesDaPergunta = useRef<HTMLElement | null>(null);

  /** Esc e toque fora: com algo digitado, pergunta antes de descartar. */
  const pedirFechamento = (evento?: { stopPropagation(): void }) => {
    evento?.stopPropagation();
    if (sujoAtual.current) {
      const ativo = document.activeElement as HTMLElement | null;
      focoAntesDaPergunta.current = ativo && ativo !== painel.current && painel.current?.contains(ativo) ? ativo : null;
      setPerguntando(true);
      return;
    }
    void solicitarFechamento();
  };

  const voltarAEditar = () => {
    setPerguntando(false);
    // O diálogo continua aberto como estava: o foco volta ao campo de antes (ou ao primeiro do formulário).
    requestAnimationFrame(() => {
      const antes = focoAntesDaPergunta.current;
      const alvo = antes?.isConnected ? antes : conteudo.current?.querySelector<HTMLElement>(`.sheet__body :is(${FOCAVEIS})`) ?? painel.current;
      alvo?.focus({ preventScroll: true });
    });
  };

  return (
    <pf-modal>
      <div ref={escopo} className={`backdrop${lateral ? ' backdrop--lateral' : ''}`} onClick={() => pedirFechamento()}>
        <div
          ref={painel}
          className={`sheet${largo ? ' sheet--wide' : ''}${lateral ? ' sheet--lateral' : ''}`}
          role="dialog"
          aria-modal="true"
          aria-label={titulo}
          tabIndex={-1}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if (e.key !== 'Escape') return;
            e.preventDefault();
            if (perguntando) { e.stopPropagation(); voltarAEditar(); return; }
            pedirFechamento(e);
          }}
        >
          <div ref={conteudo} className="sheet__conteudo">
          <header className="sheet__head">
            <div className="sheet__titulos">
              <h2 className="sheet__title">{titulo}</h2>
              {subtitulo && <p className="sheet__subtitle">{subtitulo}</p>}
            </div>
            <div className="sheet__head-acoes">
              {cabecalho}
              <button ref={fechar} type="button" className="sheet__close" aria-label="Fechar" title="Fechar (Esc)" onClick={() => solicitarFechamento()}>
                <Icone nome="fechar" tamanho={18} />
              </button>
            </div>
          </header>
          <div className="sheet__body">{children}</div>
          <footer className="sheet__footer">{rodape}</footer>
          </div>
          {perguntando && (
            <div className="sheet__pergunta" role="alertdialog" aria-modal="true" aria-labelledby={idPergunta}>
              <div className="sheet__pergunta-caixa">
                <p id={idPergunta} className="sheet__pergunta-titulo">Descartar o que você digitou?</p>
                <div className="sheet__pergunta-acoes">
                  <button type="button" className="pf-btn pf-btn--ghost" onClick={() => void solicitarFechamento()}>Descartar</button>
                  <button ref={continuar} type="button" className="pf-btn pf-btn--primary" onClick={voltarAEditar}>Continuar editando</button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </pf-modal>
  );
}
