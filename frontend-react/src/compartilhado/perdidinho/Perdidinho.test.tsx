import { render, screen } from '@testing-library/react';
import { gsap } from 'gsap';
import type { HumorMascote } from '../../nucleo/onboarding/mascote';
import { Perdidinho, direcaoApontada, direcaoDoAlvo, olhosDoHumor, posturaDoHumor, sobrancelhasDoHumor, tocarReacao, type TipoReacao } from './Perdidinho';

const NOVOS: HumorMascote[] = ['orgulhoso', 'aliviado', 'sonolento', 'envergonhado', 'curioso'];
const HUMORES: HumorMascote[] = ['acenando', 'explicando', 'apontando', 'comemorando', 'pensando', 'feliz', 'triste', 'chorando', 'surpreso', 'dormindo', ...NOVOS];

/** Simula o sistema pedindo "reduzir movimento". */
function sistemaReduzido() {
  const original = window.matchMedia;
  window.matchMedia = ((consulta: string) => ({ ...original(consulta), matches: consulta.includes('reduce') })) as typeof window.matchMedia;
  return () => { window.matchMedia = original; };
}

describe('Perdidinho', () => {
  afterEach(() => vi.restoreAllMocks());

  it.each(HUMORES)('desenha o humor "%s" com nome acessível', (humor) => {
    const { unmount } = render(<Perdidinho humor={humor} falando passo="p1" lado="bottom" reduzirMovimento={false} />);
    const img = screen.getByRole('img', { name: 'Perdidinho, o guia do Park Flash' });
    expect(img.getAttribute('data-humor')).toBe(humor);
    expect(img.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    unmount();
  });

  it('com movimento permitido usa o GSAP e reverte tudo ao desmontar', () => {
    const contexto = vi.spyOn(gsap, 'context');
    const { unmount } = render(<Perdidinho humor="acenando" falando passo="p1" lado="bottom" reduzirMovimento={false} />);
    expect(contexto).toHaveBeenCalled();
    const ctx = contexto.mock.results[0].value as gsap.Context;
    const reverter = vi.spyOn(ctx, 'revert');
    unmount();
    expect(reverter).toHaveBeenCalled();
  });

  it('com reduzirMovimento não anima nada, só muda a expressão', () => {
    const to = vi.spyOn(gsap, 'to');
    const timeline = vi.spyOn(gsap, 'timeline');
    const contexto = vi.spyOn(gsap, 'context');
    for (const humor of HUMORES) {
      const { container, unmount } = render(<Perdidinho humor={humor} falando passo="p1" lado="right" reduzirMovimento />);
      const alegre = humor === 'comemorando' || humor === 'feliz';
      expect(!!container.querySelector('.perdidinho__alegre')).toBe(alegre);
      expect(container.querySelector('pf-perdidinho')?.getAttribute('data-olhos')).toBe(olhosDoHumor(humor));
      expect(container.querySelector('.perdidinho--vivo')).toBeNull();
      unmount();
    }
    expect(to).not.toHaveBeenCalled();
    expect(timeline).not.toHaveBeenCalled();
    expect(contexto).not.toHaveBeenCalled();
  });

  it('pensando olha para cima e apontando olha para o item destacado', () => {
    const { container, rerender } = render(<Perdidinho humor="pensando" falando passo="p1" lado="bottom" reduzirMovimento />);
    const olhar = () => (container.querySelector('.perdidinho__olhar') as SVGGElement).style.transform;
    expect(olhar()).toContain('-2.60px');
    rerender(<Perdidinho humor="apontando" falando passo="p1" lado="right" reduzirMovimento />);
    expect(olhar()).toContain('translate(-3.20px');
    expect(direcaoDoAlvo('bottom')).toEqual({ x: 0, y: -1 });
  });

  it('decorativo some para o leitor de tela', () => {
    const { container } = render(<Perdidinho humor="acenando" falando={false} passo="p" lado="centro" reduzirMovimento decorativo />);
    expect(screen.queryByRole('img')).toBeNull();
    expect(container.querySelector('pf-perdidinho')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('novos humores: triste (olhos caídos e olhar baixo), surpreso (olhos arregalados, sem boca), dormindo (olhos fechados e "z")', () => {
    const { container, rerender } = render(<Perdidinho humor="triste" falando passo="p" lado="centro" reduzirMovimento />);
    const olhar = () => (container.querySelector('.perdidinho__olhar') as SVGGElement).style.transform;
    expect(container.querySelector('.perdidinho__tristes')).not.toBeNull();
    expect(olhar()).toContain('2.08px');

    rerender(<Perdidinho humor="surpreso" falando passo="p" lado="centro" reduzirMovimento />);
    expect(container.querySelector('.perdidinho__arregalados')).not.toBeNull();
    expect(container.querySelector('[class*="perdidinho__boca"]')).toBeNull(); // sem boca em nenhum humor

    rerender(<Perdidinho humor="dormindo" falando passo="p" lado="centro" reduzirMovimento />);
    expect(container.querySelector('.perdidinho__fechados')).not.toBeNull();
    expect(container.querySelectorAll('.perdidinho__zzz path')).toHaveLength(2);
    expect(container.querySelector('.perdidinho__olhos')).toBeNull();
  });

  it.each(HUMORES)('"%s" não tem boca (a expressão é dos olhos)', (humor) => {
    const { container } = render(<Perdidinho humor={humor} falando passo="p" lado="centro" reduzirMovimento={false} />);
    expect(container.querySelector('[class*="boca"]')).toBeNull();
  });

  it.each(HUMORES)('"%s" só tem sobrancelha quando a expressão pede', (humor) => {
    const { container } = render(<Perdidinho humor={humor} falando passo="p" lado="centro" reduzirMovimento />);
    const sb = container.querySelector('.perdidinho__sobrancelhas');
    const esperado = sobrancelhasDoHumor(humor);
    expect(sb?.getAttribute('data-forma') ?? null).toBe(esperado);
    if (sb) expect(sb.querySelectorAll('path')).toHaveLength(esperado === 'alerta' ? 1 : 2);
    expect(['triste', 'chorando', 'surpreso', 'pensando', 'explicando', 'apontando', 'orgulhoso', 'aliviado', 'envergonhado', 'curioso'].includes(humor)).toBe(!!esperado);
  });

  it('feliz: olhos em arco (^^), sem sobrancelha nem lágrima', () => {
    const { container } = render(<Perdidinho humor="feliz" falando passo="p" lado="centro" reduzirMovimento />);
    expect(container.querySelectorAll('.perdidinho__alegre path')).toHaveLength(2);
    expect(container.querySelector('pf-perdidinho')?.getAttribute('data-olhos')).toBe('alegres');
    expect(container.querySelector('.perdidinho__sobrancelhas, .perdidinho__lagrima')).toBeNull();
  });

  it('triste: olhos caídos, sobrancelhas de preocupação e olhar para baixo, sem lágrima', () => {
    const { container } = render(<Perdidinho humor="triste" falando passo="p" lado="centro" reduzirMovimento />);
    expect(container.querySelector('.perdidinho__tristes')).not.toBeNull();
    expect(container.querySelector('.perdidinho__sobrancelhas')?.getAttribute('data-forma')).toBe('tristes');
    expect((container.querySelector('.perdidinho__olhar') as SVGGElement).style.transform).toContain('2.08px');
    expect(container.querySelector('.perdidinho__lagrima')).toBeNull();
  });

  it('chorando: base do triste + uma lágrima em cada olho', () => {
    const { container } = render(<Perdidinho humor="chorando" falando passo="p" lado="centro" reduzirMovimento />);
    expect(container.querySelector('.perdidinho__tristes')).not.toBeNull();
    expect(container.querySelector('.perdidinho__sobrancelhas')?.getAttribute('data-forma')).toBe('tristes');
    expect(container.querySelectorAll('.perdidinho__lagrima')).toHaveLength(2);
    expect((container.querySelector('.perdidinho__olhar') as SVGGElement).style.transform).toContain('2.08px');
  });

  it('chorando com reduzir movimento: lágrimas paradas, sem gsap.to', () => {
    const to = vi.spyOn(gsap, 'to');
    const timeline = vi.spyOn(gsap, 'timeline');
    const { container } = render(<Perdidinho humor="chorando" falando passo="p" lado="centro" reduzirMovimento />);
    expect(container.querySelectorAll('.perdidinho__lagrima')).toHaveLength(2);
    expect(container.querySelector('.perdidinho--vivo')).toBeNull();
    expect(to).not.toHaveBeenCalled();
    expect(timeline).not.toHaveBeenCalled();
  });

  it('chorando com movimento: as lágrimas escorrem (GSAP) e tudo é revertido ao desmontar', () => {
    const timeline = vi.spyOn(gsap, 'timeline');
    const contexto = vi.spyOn(gsap, 'context');
    const { container, unmount } = render(<Perdidinho humor="chorando" falando passo="p" lado="centro" reduzirMovimento={false} />);
    const linhas = timeline.mock.results.map((r) => r.value as gsap.core.Timeline);
    const gotas = [...container.querySelectorAll('.perdidinho__lagrima')];
    expect(gotas).toHaveLength(2);
    gotas.forEach((g) => expect(linhas.some((tl) => tl.repeat() === -1 && tl.getTweensOf(g).length > 0)).toBe(true));
    const reverter = contexto.mock.results.map((r) => vi.spyOn(r.value as gsap.Context, 'revert'));
    unmount();
    reverter.forEach((r) => expect(r).toHaveBeenCalled());
  });

  it('surpreso: olhos arregalados e sobrancelhas levantadas', () => {
    const { container } = render(<Perdidinho humor="surpreso" falando passo="p" lado="centro" reduzirMovimento />);
    expect(container.querySelectorAll('.perdidinho__arregalados ellipse')).toHaveLength(2);
    expect(container.querySelector('.perdidinho__sobrancelhas')?.getAttribute('data-forma')).toBe('levantadas');
  });

  it.each(['feliz', 'triste', 'chorando', 'surpreso', 'dormindo'] as HumorMascote[])('"%s" anima com GSAP e limpa ao desmontar', (humor) => {
    const contexto = vi.spyOn(gsap, 'context');
    const { unmount } = render(<Perdidinho humor={humor} falando passo="p1" lado="centro" reduzirMovimento={false} />);
    expect(contexto).toHaveBeenCalled();
    const contextos = contexto.mock.results.map((r) => r.value as gsap.Context);
    const reverter = contextos.map((c) => vi.spyOn(c, 'revert'));
    unmount();
    reverter.forEach((r) => expect(r).toHaveBeenCalled());
  });

  it('troca de humor sem remontar: reverte o gesto anterior e começa o novo', () => {
    const contexto = vi.spyOn(gsap, 'context');
    const { rerender, container } = render(<Perdidinho humor="explicando" falando passo="p1" lado="bottom" reduzirMovimento={false} />);
    const antes = contexto.mock.results.map((r) => vi.spyOn(r.value as gsap.Context, 'revert'));
    rerender(<Perdidinho humor="surpreso" falando passo="p2" lado="bottom" reduzirMovimento={false} />);
    // Gesto e olhos recomeçam; a respiração (mesmo ritmo) continua sem reiniciar.
    expect(antes[0]).toHaveBeenCalled();
    expect(antes.filter((r) => r.mock.calls.length > 0)).toHaveLength(2);
    expect(contexto.mock.calls.length).toBeGreaterThan(antes.length);
    expect(container.querySelector('pf-perdidinho')?.getAttribute('data-humor')).toBe('surpreso');
  });

  it('com o sistema em "reduzir movimento" não anima nada, mesmo sem a prop', () => {
    const restaurar = sistemaReduzido();
    try {
      const contexto = vi.spyOn(gsap, 'context');
      const { container } = render(<Perdidinho humor="comemorando" falando passo="p1" lado="bottom" reduzirMovimento={false} />);
      expect(contexto).not.toHaveBeenCalled();
      expect(container.querySelector('.perdidinho--vivo')).toBeNull();
    } finally {
      restaurar();
    }
  });
  describe('humores do companheiro: reconhecíveis no tamanho pequeno (28–42 px)', () => {
    const SETE: HumorMascote[] = ['feliz', 'explicando', 'apontando', 'pensando', 'surpreso', 'triste', 'dormindo'];
    /** O que o olho distingue: forma dos olhos, sobrancelhas, postura do corpo, deslocamento do rosto e sinais. */
    const assinatura = (humor: HumorMascote) => {
      const { container, unmount } = render(<Perdidinho humor={humor} falando={false} passo="p" lado="centro" tamanho={28} reduzirMovimento />);
      const raiz = container.querySelector('pf-perdidinho')!;
      const a = [
        raiz.getAttribute('data-olhos'), raiz.getAttribute('data-sobrancelhas') ?? '-',
        (container.querySelector('.perdidinho__postura') as SVGGElement).style.transform,
        container.querySelector('.perdidinho__rosto')?.getAttribute('transform') ?? '-',
        container.querySelectorAll('.perdidinho__suor, .perdidinho__zzz, .perdidinho__pupila').length,
      ].join('|');
      unmount();
      return a;
    };

    it('os 7 humores têm assinaturas visuais diferentes entre si, mesmo com reduzir movimento', () => {
      const todas = SETE.map(assinatura);
      expect(new Set(todas).size).toBe(SETE.length);
    });

    it('os 5 humores novos se distinguem entre si e de todos os do companheiro (feliz, dormindo, pensando...)', () => {
      const todas = [...SETE, ...NOVOS].map(assinatura);
      expect(new Set(todas).size).toBe(SETE.length + NOVOS.length);
      // E não só pela postura: olhos ou sobrancelhas diferem dos de feliz, dormindo e pensando.
      const rosto = (h: HumorMascote) => `${olhosDoHumor(h)}|${sobrancelhasDoHumor(h)}`;
      for (const novo of NOVOS) for (const velho of ['feliz', 'dormindo', 'pensando'] as HumorMascote[]) expect(rosto(novo)).not.toBe(rosto(velho));
      expect(new Set(NOVOS.map(rosto)).size).toBe(NOVOS.length);
    });

    it('acenando não é igual ao feliz: piscadela (^ + olho aberto) em vez de ^^', () => {
      expect(olhosDoHumor('acenando')).toBe('piscadela');
      expect(assinatura('acenando')).not.toBe(assinatura('feliz'));
      const { container } = render(<Perdidinho humor="acenando" falando passo="p" lado="centro" reduzirMovimento />);
      expect(container.querySelectorAll('.perdidinho__piscadela path')).toHaveLength(1);
      expect(container.querySelectorAll('.perdidinho__piscadela rect')).toHaveLength(1);
    });

    it('apontando: olho do alvo aberto, o outro semicerrado e UMA sobrancelha levantada; espelha com o alvo à direita', () => {
      const { container, rerender } = render(<Perdidinho humor="apontando" falando passo="p" lado="centro" reduzirMovimento olhar={{ x: 0, y: 0 }} />);
      expect(container.querySelector('pf-perdidinho')?.getAttribute('data-olhos')).toBe('mirando');
      expect(container.querySelectorAll('.perdidinho__mirando > *')).toHaveLength(2);
      expect(container.querySelectorAll('.perdidinho__sobrancelhas[data-forma="alerta"] path')).toHaveLength(1);
      expect(container.querySelector('.perdidinho__rosto')?.getAttribute('transform')).not.toContain('scale(-1 1)');
      rerender(<Perdidinho humor="apontando" falando passo="p" lado="left" reduzirMovimento />); // cartão à esquerda: item à direita
      expect(container.querySelector('.perdidinho__rosto')?.getAttribute('transform')).toContain('scale(-1 1)');
    });

    it('preocupado x triste: olhos redondos abertos e sobrancelhas altas, contra olhos semicerrados e baixos', () => {
      const { container, rerender } = render(<Perdidinho humor="pensando" falando passo="p" lado="centro" reduzirMovimento />);
      expect(container.querySelectorAll('.perdidinho__redondos circle')).toHaveLength(2);
      expect(container.querySelector('.perdidinho__pupila')).toBeNull(); // a pupila é só do susto
      rerender(<Perdidinho humor="triste" falando passo="p" lado="centro" reduzirMovimento />);
      expect(container.querySelector('.perdidinho__redondos')).toBeNull();
      expect(container.querySelector('.perdidinho__tristes')).not.toBeNull();
      expect(container.querySelector('.perdidinho__suor')).toBeNull();
    });

    it('pensando (preocupado) e envergonhado: gotinha de suor; nenhum outro humor tem a gota', () => {
      for (const humor of HUMORES) {
        const { container, unmount } = render(<Perdidinho humor={humor} falando passo="p" lado="centro" reduzirMovimento />);
        expect(container.querySelectorAll('.perdidinho__suor')).toHaveLength(humor === 'pensando' || humor === 'envergonhado' ? 1 : 0);
        unmount();
      }
      expect(sobrancelhasDoHumor('pensando')).toBe('preocupadas');
    });

    it('surpreso: olhos redondos com pupila', () => {
      const { container } = render(<Perdidinho humor="surpreso" falando passo="p" lado="centro" reduzirMovimento />);
      expect(container.querySelectorAll('.perdidinho__arregalados .perdidinho__pupila')).toHaveLength(2);
    });

    it('apontando no companheiro (lado centro): corpo inclinado e rosto deslocado para cima e à esquerda, mesmo com olhar fixo', () => {
      expect(direcaoApontada('centro')).toEqual({ x: -0.7, y: -0.6 });
      expect(direcaoApontada('left')).toEqual(direcaoDoAlvo('left'));
      expect(posturaDoHumor('apontando', 'centro').rotation).toBeLessThan(-5);
      const { container } = render(<Perdidinho humor="apontando" falando passo="p" lado="centro" reduzirMovimento olhar={{ x: 0, y: 0 }} />);
      expect((container.querySelector('.perdidinho__postura') as SVGGElement).style.transform).toContain('rotate(-7.70deg)');
      expect(container.querySelector('.perdidinho__rosto')?.getAttribute('transform')).toBe('translate(-2.66 -2.04)');
    });

    it('triste fica murcho e de olhos baixos; feliz fica em pé, sem postura', () => {
      const { container, rerender } = render(<Perdidinho humor="triste" falando passo="p" lado="centro" reduzirMovimento olhar={{ x: 0, y: 0 }} />);
      const postura = () => (container.querySelector('.perdidinho__postura') as SVGGElement).style.transform;
      expect(postura()).toContain('scale(1.03, 0.94)');
      expect(container.querySelector('.perdidinho__rosto')?.getAttribute('transform')).toBe('translate(0 1.6)');
      rerender(<Perdidinho humor="feliz" falando passo="p" lado="centro" reduzirMovimento />);
      expect(postura()).toBe('none');
      expect(container.querySelector('.perdidinho__rosto')?.hasAttribute('transform')).toBe(false);
    });

    it('a postura é CSS (sem GSAP) e só transita com movimento permitido', () => {
      const { container, rerender } = render(<Perdidinho humor="explicando" falando passo="p" lado="centro" reduzirMovimento />);
      expect(container.querySelector('.perdidinho--vivo')).toBeNull(); // sem a classe, a transição CSS não se aplica
      rerender(<Perdidinho humor="dormindo" falando passo="p" lado="centro" reduzirMovimento={false} />);
      expect(container.querySelector('.perdidinho--vivo .perdidinho__postura')).not.toBeNull();
      expect((container.querySelector('.perdidinho__postura') as SVGGElement).style.transform).toContain('rotate(-6.00deg)');
    });
  });

  describe('humores novos (catálogo de emoções)', () => {
    const raiz = (c: HTMLElement) => c.querySelector('pf-perdidinho')!;
    const postura = (c: HTMLElement) => (c.querySelector('.perdidinho__postura') as SVGGElement).style.transform;
    const olhar = (c: HTMLElement) => (c.querySelector('.perdidinho__olhar') as SVGGElement).style.transform;

    it.each(NOVOS)('"%s" renderiza o data-humor, sem boca e sem recolorir o corpo', (humor) => {
      const { container } = render(<Perdidinho humor={humor} falando passo="p" lado="centro" reduzirMovimento />);
      expect(raiz(container).getAttribute('data-humor')).toBe(humor);
      expect(container.querySelector('[class*="boca"]')).toBeNull();
      expect(container.querySelectorAll('.perdidinho__lado rect')).toHaveLength(8);
      expect(container.querySelector('rect[fill^="url(#"]')).not.toBeNull();
    });

    it('orgulhoso: ^^ baixos e largos (traço 3,4), sobrancelhas calmas 1 px acima, queixo erguido e olhar um pouco acima', () => {
      const { container } = render(<Perdidinho humor="orgulhoso" falando passo="p" lado="centro" reduzirMovimento />);
      const olhos = container.querySelector('.perdidinho__orgulhoso')!;
      expect(olhos.getAttribute('stroke-width')).toBe('3.4');
      expect([...olhos.querySelectorAll('path')].map((p) => p.getAttribute('d'))).toEqual(['M16.2 39.4 Q20.5 33.4 24.8 39.4', 'M31.2 39.4 Q35.5 33.4 39.8 39.4']);
      expect(container.querySelector('.perdidinho__alegre')).toBeNull(); // não é o ^^ do feliz
      const sb = container.querySelector('.perdidinho__sobrancelhas[data-forma="calmas"]')!;
      expect(sb.querySelector('g')?.getAttribute('transform')).toBe('translate(0 -1)');
      expect(postura(container)).toBe('translate(0.00px, -1.00px) rotate(-2.00deg) scale(0.97, 1.04)');
      expect(olhar(container)).toBe('translate(0.00px, -0.78px)');
    });

    it('aliviado: olhos fechados com sobrancelhas calmas, em pé e sem "z" (não é o dormindo)', () => {
      const { container } = render(<Perdidinho humor="aliviado" falando passo="p" lado="centro" reduzirMovimento />);
      expect(container.querySelectorAll('.perdidinho__fechados path')).toHaveLength(2);
      expect(raiz(container).getAttribute('data-sobrancelhas')).toBe('calmas');
      expect(container.querySelector('.perdidinho__sobrancelhas g')?.hasAttribute('transform')).toBe(false);
      expect(container.querySelector('.perdidinho__zzz')).toBeNull();
      expect(postura(container)).toBe('none');
    });

    it('sonolento: pálpebras pesadas a meia altura, sem sobrancelha, cabeça a −3°', () => {
      const { container } = render(<Perdidinho humor="sonolento" falando passo="p" lado="centro" reduzirMovimento />);
      expect([...container.querySelectorAll('.perdidinho__pesados path')].map((p) => p.getAttribute('d')))
        .toEqual(['M17.5 34.5 H23.5 V38 A3 3 0 0 1 17.5 38 Z', 'M32.5 34.5 H38.5 V38 A3 3 0 0 1 32.5 38 Z']);
      expect(container.querySelector('.perdidinho__sobrancelhas, .perdidinho__zzz')).toBeNull();
      expect(postura(container)).toBe('translate(0.00px, 0.50px) rotate(-3.00deg) scale(1, 1)');
    });

    it('envergonhado: olhos menores (altura 9) desviados, sobrancelhas sem graça, gotinha de suor e encolhido', () => {
      const { container } = render(<Perdidinho humor="envergonhado" falando passo="p" lado="centro" reduzirMovimento />);
      const olhos = [...container.querySelectorAll('.perdidinho__pequenos rect')];
      expect(olhos.map((o) => o.getAttribute('height'))).toEqual(['9', '9']);
      expect([...container.querySelectorAll('.perdidinho__sobrancelhas[data-forma="sem-graca"] path')].map((p) => p.getAttribute('d')))
        .toEqual(['M17 26 L23 23.6', 'M33 23.6 L39 26']);
      expect(container.querySelectorAll('.perdidinho__suor')).toHaveLength(1);
      expect(olhar(container)).toBe('translate(-1.92px, 1.82px)');
      expect(postura(container)).toBe('translate(0.00px, 1.00px) rotate(-3.00deg) scale(1.03, 0.96)');
    });

    it('curioso: olhos abertos, uma sobrancelha alerta e a outra calma (sem espelhar), cabeça a 7°', () => {
      const { container } = render(<Perdidinho humor="curioso" falando passo="p" lado="centro" reduzirMovimento />);
      expect(raiz(container).getAttribute('data-olhos')).toBe('abertos');
      expect([...container.querySelectorAll('.perdidinho__sobrancelhas[data-forma="curiosa"] path')].map((p) => p.getAttribute('d')))
        .toEqual(['M15.4 25.4 Q18.8 18.4 24.6 21.2', 'M32 25.2 Q35.5 23.6 39 25.6']);
      expect(container.querySelector('.perdidinho__rosto')?.hasAttribute('transform')).toBe(false);
      expect(postura(container)).toBe('translate(0.00px, 0.00px) rotate(7.00deg) scale(1, 1)');
    });

    it('aliviado suspira uma vez ao entrar e sonolento cabeceia uma vez (sem laço)', () => {
      const timeline = vi.spyOn(gsap, 'timeline');
      const { container, unmount } = render(<Perdidinho humor="aliviado" falando passo="p" lado="centro" reduzirMovimento={false} ciclos />);
      const gesto = container.querySelector('.perdidinho__postura > g')!;
      let linhas = timeline.mock.results.map((r) => r.value as gsap.core.Timeline);
      const suspiro = linhas.filter((tl) => tl.getTweensOf(gesto).some((t) => t.vars.scaleY === 0.95));
      expect(suspiro.length).toBeGreaterThan(0);
      expect(linhas.some((tl) => tl.repeat() === -1 && tl.getTweensOf(gesto).length > 0)).toBe(false);
      unmount();
      timeline.mockClear();
      const sono = render(<Perdidinho humor="sonolento" falando passo="p" lado="centro" reduzirMovimento={false} ciclos />);
      const gesto2 = sono.container.querySelector('.perdidinho__postura > g')!;
      linhas = timeline.mock.results.map((r) => r.value as gsap.core.Timeline);
      const cabeceio = linhas.find((tl) => tl.getTweensOf(gesto2).some((t) => t.vars.rotation === -4))!;
      expect(cabeceio.getTweensOf(gesto2).map((t) => t.duration())).toEqual([0.9, 0.3]);
      expect(linhas.some((tl) => tl.repeat() === -1 && tl.getTweensOf(gesto2).length > 0)).toBe(false);
    });

    it('sonolento pisca devagar: fecha em 200 ms', () => {
      const timeline = vi.spyOn(gsap, 'timeline');
      const { container } = render(<Perdidinho humor="sonolento" falando passo="p" lado="centro" reduzirMovimento={false} />);
      const olhos = container.querySelector('.perdidinho__pesados')!.parentElement!;
      const piscar = timeline.mock.results.map((r) => r.value as gsap.core.Timeline).filter((tl) => tl.getTweensOf(olhos).length > 0);
      expect(piscar.length).toBeGreaterThan(0);
      piscar.forEach((tl) => expect(tl.getTweensOf(olhos)[0].duration()).toBe(0.2));
    });
  });

  describe('reacao (gesto de momento)', () => {
    const camada = (c: HTMLElement) => c.querySelector('.perdidinho__reacao')!;
    const linhasDa = (spy: { mock: { results: { value: unknown }[] } }, el: Element) =>
      spy.mock.results.map((r) => r.value as gsap.core.Timeline).filter((tl) => tl.getTweensOf(el).length > 0);

    it('toca uma vez quando a chave muda (não na montagem, não ao repetir a chave), sem laço e na camada própria', () => {
      const timeline = vi.spyOn(gsap, 'timeline');
      const props = { humor: 'feliz' as const, falando: false, passo: 'p', lado: 'centro' as const, reduzirMovimento: false };
      const { container, rerender } = render(<Perdidinho {...props} reacao={{ tipo: 'sim', chave: 1 }} />);
      const el = camada(container);
      expect(linhasDa(timeline, el)).toHaveLength(0); // montar não é "mudar"
      rerender(<Perdidinho {...props} reacao={{ tipo: 'sim', chave: 2 }} />);
      expect(linhasDa(timeline, el)).toHaveLength(1);
      rerender(<Perdidinho {...props} humor="orgulhoso" reacao={{ tipo: 'sim', chave: 2 }} />); // outro humor, mesma chave
      expect(linhasDa(timeline, el)).toHaveLength(1);
      rerender(<Perdidinho {...props} reacao={{ tipo: 'espichar', chave: 'b' }} />);
      const linhas = linhasDa(timeline, el);
      expect(linhas).toHaveLength(2);
      linhas.forEach((tl) => expect(tl.repeat()).toBe(0));
      // Separada do humor e do olhar: o gesto do humor e o olhar ficam em outras camadas.
      expect(el.contains(container.querySelector('.perdidinho__postura'))).toBe(true);
      expect(el.classList.contains('perdidinho__postura')).toBe(false);
    });

    it('com reduzir movimento não toca nada', () => {
      const timeline = vi.spyOn(gsap, 'timeline');
      const to = vi.spyOn(gsap, 'to');
      const props = { humor: 'feliz' as const, falando: false, passo: 'p', lado: 'centro' as const, reduzirMovimento: true };
      const { rerender } = render(<Perdidinho {...props} reacao={{ tipo: 'pulinho', chave: 1 }} />);
      rerender(<Perdidinho {...props} reacao={{ tipo: 'pulinho', chave: 2 }} />);
      rerender(<Perdidinho {...props} reacao={{ tipo: 'suspiro', chave: 3 }} />);
      expect(timeline).not.toHaveBeenCalled();
      expect(to).not.toHaveBeenCalled();
    });

    it('com o sistema em "reduzir movimento" também não toca', () => {
      const restaurar = sistemaReduzido();
      try {
        const timeline = vi.spyOn(gsap, 'timeline');
        const props = { humor: 'feliz' as const, falando: false, passo: 'p', lado: 'centro' as const, reduzirMovimento: false };
        const { rerender } = render(<Perdidinho {...props} reacao={{ tipo: 'nao', chave: 1 }} />);
        rerender(<Perdidinho {...props} reacao={{ tipo: 'nao', chave: 2 }} />);
        expect(timeline).not.toHaveBeenCalled();
      } finally {
        restaurar();
      }
    });

    it.each([['sim', 0.32], ['nao', 0.24], ['espichar', 0.54], ['encolher', 0.82], ['suspiro', 1.2], ['pulinho', 0.43]] as [TipoReacao, number][])(
      '"%s" dura o do catálogo (%s s), no máximo 1,5 s, só transform, e termina na pose neutra', (tipo, duracao) => {
        const el = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        const tl = tocarReacao(el, tipo);
        expect(tl.duration()).toBeCloseTo(duracao, 2);
        expect(tl.duration()).toBeLessThanOrEqual(1.5);
        expect(tl.repeat()).toBe(0);
        const props = new Set(tl.getChildren().flatMap((t) => Object.keys((t as gsap.core.Tween).vars)));
        ['width', 'height', 'top', 'left', 'filter', 'opacity'].forEach((p) => expect(props.has(p)).toBe(false));
        tl.progress(1);
        ['x', 'y', 'rotation'].forEach((p) => expect(Number(gsap.getProperty(el, p))).toBeCloseTo(0, 3));
        ['scaleX', 'scaleY'].forEach((p) => expect(Number(gsap.getProperty(el, p))).toBeCloseTo(1, 3));
        tl.kill();
      });

    it('desmontar no meio da reação interrompe o gesto', () => {
      const timeline = vi.spyOn(gsap, 'timeline');
      const props = { humor: 'feliz' as const, falando: false, passo: 'p', lado: 'centro' as const, reduzirMovimento: false };
      const { container, rerender, unmount } = render(<Perdidinho {...props} reacao={{ tipo: 'suspiro', chave: 1 }} />);
      rerender(<Perdidinho {...props} reacao={{ tipo: 'suspiro', chave: 2 }} />);
      const [tl] = linhasDa(timeline, camada(container));
      const matar = vi.spyOn(tl, 'kill');
      unmount();
      expect(matar).toHaveBeenCalled();
    });
  });

  describe('controles opcionais', () => {
    it('olhos="espiando": esquerdo fechado (traço) e direito aberto e menor, sem piscar', () => {
      const delayed = vi.spyOn(gsap, 'delayedCall');
      const { container } = render(<Perdidinho humor="acenando" falando passo="p" lado="centro" reduzirMovimento={false} olhos="espiando" />);
      expect(container.querySelector('pf-perdidinho')?.getAttribute('data-olhos')).toBe('espiando');
      const espiando = container.querySelector('.perdidinho__espiando');
      expect(espiando?.querySelectorAll('path.perdidinho__traco')).toHaveLength(1);
      const aberto = espiando?.querySelector('rect');
      expect([aberto?.getAttribute('width'), aberto?.getAttribute('height')]).toEqual(['6', '8']);
      expect(container.querySelector('.perdidinho__alegre')).toBeNull();
      expect(delayed).not.toHaveBeenCalled();
    });

    it('olhos substitui os do humor e a troca pisca (scaleY) sem remontar', () => {
      const from = vi.spyOn(gsap, 'from');
      const { container, rerender } = render(<Perdidinho humor="explicando" falando passo="p" lado="centro" reduzirMovimento={false} olhos="fechados" />);
      expect(container.querySelector('.perdidinho__fechados')).not.toBeNull();
      from.mockClear();
      rerender(<Perdidinho humor="explicando" falando passo="p" lado="centro" reduzirMovimento={false} olhos="abertos" />);
      expect(container.querySelector('pf-perdidinho')?.getAttribute('data-olhos')).toBe('abertos');
      expect(from.mock.calls.some(([, v]) => (v as gsap.TweenVars).scaleY === 0.1)).toBe(true);
    });

    it('olhar fixo substitui o do humor e não segue o ponteiro', () => {
      const original = window.matchMedia;
      window.matchMedia = ((q: string) => ({ ...original(q), matches: q.includes('pointer: fine') })) as typeof window.matchMedia;
      const ouvir = vi.spyOn(window, 'addEventListener');
      try {
        const { container } = render(<Perdidinho humor="pensando" falando passo="p" lado="centro" reduzirMovimento={false} olhar={{ x: 1, y: 0 }} />);
        expect((container.querySelector('.perdidinho__olhar') as SVGGElement).style.transform).toBe('translate(3.20px, 0.00px)');
        expect(ouvir.mock.calls.some(([tipo]) => tipo === 'pointermove')).toBe(false);
      } finally {
        window.matchMedia = original;
      }
    });

    it('sem olhar fixo (humor livre) segue o ponteiro em ponteiro fino', () => {
      const original = window.matchMedia;
      window.matchMedia = ((q: string) => ({ ...original(q), matches: q.includes('pointer: fine') })) as typeof window.matchMedia;
      const ouvir = vi.spyOn(window, 'addEventListener');
      try {
        render(<Perdidinho humor="acenando" falando passo="p" lado="centro" reduzirMovimento={false} />);
        expect(ouvir.mock.calls.some(([tipo]) => tipo === 'pointermove')).toBe(true);
      } finally {
        window.matchMedia = original;
      }
    });

    it('ciclos={false} desliga os loops do gesto, mas respiração e piscar continuam', () => {
      const timeline = vi.spyOn(gsap, 'timeline');
      const to = vi.spyOn(gsap, 'to');
      const delayed = vi.spyOn(gsap, 'delayedCall');
      render(<Perdidinho humor="feliz" falando passo="p" lado="centro" reduzirMovimento={false} ciclos={false} />);
      const linhas = timeline.mock.results.map((r) => r.value as gsap.core.Timeline);
      expect(linhas.some((tl) => tl.repeat() === -1)).toBe(false);
      expect(to.mock.results.some((r) => (r.value as gsap.core.Tween).repeat() === -1)).toBe(true); // respiração
      expect(delayed).not.toHaveBeenCalled(); // "feliz" tem olhos em arco: não pisca
      timeline.mockClear();
      render(<Perdidinho humor="explicando" falando passo="p2" lado="centro" reduzirMovimento={false} ciclos={false} />);
      expect(delayed).toHaveBeenCalled(); // olhos abertos continuam piscando
    });

    it('virado anima a camada própria em 200 ms; com reduzir movimento é instantâneo', () => {
      const to = vi.spyOn(gsap, 'to');
      const { rerender } = render(<Perdidinho humor="explicando" falando passo="p" lado="centro" reduzirMovimento={false} />);
      to.mockClear();
      rerender(<Perdidinho humor="explicando" falando passo="p" lado="centro" reduzirMovimento={false} virado />);
      const virar = to.mock.calls.find(([, v]) => (v as gsap.TweenVars).rotation === -6);
      expect(virar?.[1]).toMatchObject({ x: -2, duration: 0.2, ease: 'power2.out' });

      const set = vi.spyOn(gsap, 'set');
      const { container } = render(<Perdidinho humor="explicando" falando passo="p" lado="centro" reduzirMovimento virado />);
      expect(set.mock.calls.some(([, v]) => (v as gsap.TweenVars).rotation === -6)).toBe(true);
      expect(container.querySelector('.perdidinho--vivo')).toBeNull();
    });

    it('sem as props novas, nada muda (retrocompatível)', () => {
      const set = vi.spyOn(gsap, 'set');
      const { container } = render(<Perdidinho humor="dormindo" falando passo="p" lado="centro" reduzirMovimento />);
      expect(container.querySelector('pf-perdidinho')?.getAttribute('data-olhos')).toBe('fechados');
      expect(set).not.toHaveBeenCalled();
    });
  });
});
