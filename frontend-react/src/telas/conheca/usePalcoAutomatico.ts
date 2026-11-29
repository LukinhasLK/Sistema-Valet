import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

/**
 * Reprodução automática das apresentações públicas (ApresentacaoPerdidinho e DemoGoogleCalendar).
 *
 * - Intenção (`tocando`): começa ligada, exceto com prefers-reduced-motion (aí o visitante escolhe "Assistir").
 *   Qualquer clique/toque/tecla num controle do palco desliga a intenção (o visitante assumiu).
 * - Efetivo (`correndo`): a intenção só corre com o palco >= 50% visível, aba visível, sem mouse em cima
 *   e sem foco de teclado dentro (exceto no próprio botão Pausar/Assistir). Ao sair a causa da pausa, retoma de onde parou (o tempo restante é guardado).
 * - O hook agenda UM temporizador por `chave`: quando a peça muda de cena/estado, a chave muda e o tempo recomeça.
 *   O foco nunca é movido e nada é anunciado aqui: isso fica a cargo do componente.
 */

interface Opcoes {
  raiz: RefObject<HTMLElement>;
  reduzirMovimento: boolean;
  /** Tempo (ms) até `aoPassar` no estado atual; null = nada a agendar. */
  atraso: number | null;
  /** Identifica o estado atual: ao mudar, o tempo recomeça. */
  chave: unknown;
  aoPassar: () => void;
}

const ALTERNAR = '.palco__assistir';
const CONTROLE = 'button, a, input, select, textarea, [role="button"]';
const MODIFICADORAS = new Set(['Tab', 'Shift', 'Control', 'Alt', 'Meta']);

export function usePalcoAutomatico({ raiz, reduzirMovimento, atraso, chave, aoPassar }: Opcoes) {
  const [tocando, setTocando] = useState(() => !reduzirMovimento);
  const [visivel, setVisivel] = useState(() => typeof IntersectionObserver === 'undefined');
  const [aba, setAba] = useState(() => !document.hidden);
  const [mouse, setMouse] = useState(false);
  const [foco, setFoco] = useState(false);
  const passar = useRef(aoPassar);
  useEffect(() => { passar.current = aoPassar; });
  const marca = useRef<{ chave: unknown; atraso: number | null; restante: number } | null>(null);

  // Preferência ligada em tempo real: para na hora.
  useEffect(() => { if (reduzirMovimento) setTocando(false); }, [reduzirMovimento]);

  // Visitante parou: o próximo "Assistir" recomeça o tempo do estado.
  useEffect(() => { if (!tocando) marca.current = null; }, [tocando]);

  useEffect(() => {
    const el = raiz.current;
    if (!el) return;
    // Foco vindo de clique/toque não pausa (o clique já decide); só o foco de teclado, que pode vir de fora (Tab).
    let porPonteiro = false;
    const aoTeclarDoc = () => { porPonteiro = false; };
    const aoEntrar = (ev: Event) => { if ((ev as PointerEvent).pointerType !== 'touch') setMouse(true); };
    const aoSair = (ev: Event) => { if ((ev as PointerEvent).pointerType !== 'touch') setMouse(false); };
    const aoFocar = (ev: FocusEvent) => {
      const alvo = ev.target as HTMLElement;
      setFoco(!porPonteiro && !alvo.closest(ALTERNAR));
    };
    const aoDesfocar = (ev: FocusEvent) => { if (!el.contains(ev.relatedTarget as Node | null)) setFoco(false); };
    const aoApertar = (ev: Event) => {
      porPonteiro = true;
      const alvo = ev.target as HTMLElement;
      if (alvo.closest(CONTROLE) && !alvo.closest(ALTERNAR)) setTocando(false);
    };
    const aoTeclar = (ev: KeyboardEvent) => {
      if (MODIFICADORAS.has(ev.key) || (ev.target as HTMLElement).closest(ALTERNAR)) return;
      setTocando(false);
    };
    el.addEventListener('pointerenter', aoEntrar);
    el.addEventListener('pointerleave', aoSair);
    el.addEventListener('focusin', aoFocar);
    el.addEventListener('focusout', aoDesfocar);
    el.addEventListener('pointerdown', aoApertar, true);
    el.addEventListener('keydown', aoTeclar, true);
    document.addEventListener('keydown', aoTeclarDoc, true);

    let observador: IntersectionObserver | undefined;
    if ('IntersectionObserver' in window) {
      observador = new IntersectionObserver(([e]) => {
        const alturaTela = e.rootBounds?.height ?? window.innerHeight;
        // Palco mais alto que metade da tela (celular): basta ocupar metade da tela.
        setVisivel(e.isIntersecting && (e.intersectionRatio >= 0.5 || e.intersectionRect.height >= alturaTela * 0.5));
      }, { threshold: [0, 0.25, 0.5, 0.75, 1] });
      observador.observe(el);
    }
    const aoMudarAba = () => setAba(!document.hidden);
    document.addEventListener('visibilitychange', aoMudarAba);
    return () => {
      el.removeEventListener('pointerenter', aoEntrar);
      el.removeEventListener('pointerleave', aoSair);
      el.removeEventListener('focusin', aoFocar);
      el.removeEventListener('focusout', aoDesfocar);
      el.removeEventListener('pointerdown', aoApertar, true);
      el.removeEventListener('keydown', aoTeclar, true);
      document.removeEventListener('keydown', aoTeclarDoc, true);
      observador?.disconnect();
      document.removeEventListener('visibilitychange', aoMudarAba);
    };
  }, [raiz]);

  const correndo = tocando && visivel && aba && !mouse && !foco;

  useEffect(() => {
    if (!correndo || atraso == null) return;
    if (!marca.current || marca.current.chave !== chave || marca.current.atraso !== atraso) {
      marca.current = { chave, atraso, restante: atraso };
    }
    const atual = marca.current;
    const inicio = Date.now();
    const espera = setTimeout(() => passar.current(), atual.restante);
    return () => { clearTimeout(espera); atual.restante = Math.max(0, atual.restante - (Date.now() - inicio)); };
  }, [correndo, atraso, chave]);

  const iniciar = useCallback(() => setTocando(true), []);
  const parar = useCallback(() => setTocando(false), []);
  /** Intenção ligada mas parada por hover, foco, fora da tela ou aba oculta (a linha de progresso congela). */
  const pausado = tocando && !correndo;
  return { tocando, correndo, pausado, iniciar, parar };
}
