import { useEffect, useRef, useState, type RefObject } from 'react';

/**
 * Reprodução das apresentações públicas (ApresentacaoPerdidinho e DemoGoogleCalendar): rolam como um vídeo.
 *
 * - Toca sozinha desde a montagem, em loop, inclusive com prefers-reduced-motion (aí a peça só tira o movimento).
 *   Não há controle: clique, toque, hover, foco ou teclas no palco não mudam nada.
 * - Economia: com o palco fora da tela (menos de metade à vista) ou a aba oculta, o tempo congela; ao voltar,
 *   retoma de onde parou (o tempo restante do estado é guardado). `congelado` avisa a peça (a linha de progresso para).
 * - Um temporizador por `chave`: quando a peça muda de estado, a chave muda e o tempo recomeça.
 *   O foco nunca é movido e nada é anunciado aqui.
 */

interface Opcoes {
  raiz: RefObject<HTMLElement | null>;
  /** Tempo (ms) no estado atual até `aoPassar`. */
  atraso: number;
  /** Identifica o estado atual: ao mudar, o tempo recomeça. */
  chave: unknown;
  aoPassar: () => void;
}

export function usePalcoAutomatico({ raiz, atraso, chave, aoPassar }: Opcoes) {
  const [visivel, setVisivel] = useState(() => typeof IntersectionObserver === 'undefined');
  const [aba, setAba] = useState(() => !document.hidden);
  const passar = useRef(aoPassar);
  useEffect(() => { passar.current = aoPassar; });
  const marca = useRef<{ chave: unknown; atraso: number; restante: number } | null>(null);

  useEffect(() => {
    const el = raiz.current;
    if (!el) return;
    let observador: IntersectionObserver | undefined;
    if (typeof IntersectionObserver !== 'undefined') {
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
      observador?.disconnect();
      document.removeEventListener('visibilitychange', aoMudarAba);
    };
  }, [raiz]);

  const correndo = visivel && aba;

  useEffect(() => {
    if (!correndo) return;
    if (!marca.current || marca.current.chave !== chave || marca.current.atraso !== atraso) {
      marca.current = { chave, atraso, restante: atraso };
    }
    const atual = marca.current;
    const inicio = Date.now();
    const espera = setTimeout(() => passar.current(), atual.restante);
    return () => { clearTimeout(espera); atual.restante = Math.max(0, atual.restante - (Date.now() - inicio)); };
  }, [correndo, atraso, chave]);

  /** Fora da tela ou com a aba oculta: o tempo (e a linha de progresso) congela. */
  return { congelado: !correndo };
}

/** Piso de tempo por cena: menos que isso não dá para ler nem olhar a miniatura. */
export const LEITURA_MINIMA_MS = 2800;

/**
 * Tempo (ms) para ler um texto num ritmo ágil: 0,6 s para achar o texto e olhar a cena, mais ~350 palavras por minuto
 * (170 ms por palavra), com piso de 2,8 s.
 */
export function tempoDeLeitura(texto: string): number {
  const palavras = texto.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(LEITURA_MINIMA_MS, 600 + palavras * 170);
}
