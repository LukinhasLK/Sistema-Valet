import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import { Icone } from '../../compartilhado/Icone';
import { moeda, numero } from '../../compartilhado/formatos';
import { PerdidinhoDiz } from '../../compartilhado/perdidinho/PerdidinhoDiz';
import { useMovimentoReduzido } from '../../nucleo/estado/layout';
import { Ficha } from '../../nucleo/modelos';
import type { HumorMascote } from '../../nucleo/onboarding/mascote';
import { calcSaldoFinal, calcTotalCarros } from '../../nucleo/servicos/calc';
import { FichaPapel } from '../fichas/FichaPapel';
import './palco-perdidinho.scss';
import './apresentacao-perdidinho.scss';

/**
 * "O turno pelo Perdidinho": sete cenas com dados fictícios, só no navegador. O visitante só assiste e navega
 * (nenhum campo). Nunca toca sozinha: "Assistir" avança a cada 7 s, pausa em qualquer interação, ao sair da tela
 * e com a aba oculta (WCAG 2.2.2). Estado visual em data-* na raiz (ver apresentacao-perdidinho.scss).
 */

const UNIDADE = 'Unidade Exemplo';
const TICKET_INICIAL = 1200;
const TICKET_FINAL = 1342;
const CANCELADOS = 2;
const DINHEIRO = 1500;
const CARTAO = 900;
const PIX = 600;
const EQUIPE = [
  { id: 1, nome: 'Ana', pix: 'a•••@exemplo.com', diaria: 150, pago: true },
  { id: 2, nome: 'Bruno', pix: 'b•••@exemplo.com', diaria: 150, pago: false },
];
const RECEITA = 42000;
const CUSTOS = 18500;
const FIXAS = 6500;
const RESULTADO = RECEITA - CUSTOS - FIXAS;
const SOCIOS = [{ nome: 'Sócio A', parte: 60 }, { nome: 'Sócio B', parte: 40 }];
const INTERVALO_MS = 7000;
const SAIDA_MS = 140;
const CARIMBO_MS = 300;

interface Cena { titulo: string; humor: HumorMascote; fala: string; descricao: string }

const CENAS: Cena[] = [
  { titulo: 'Lance o turno', humor: 'acenando', descricao: 'Ficha nova no celular com ticket final 1.342 e 140 carros.',
    fala: 'Oi, eu sou o Perdidinho. No fim do turno, o operador digita o último ticket e a conta dos carros sai sozinha.' },
  { titulo: 'Confira', humor: 'apontando', descricao: 'Resumo da ficha com tickets, carros, recebimentos e saldo, e os botões Conferir e Devolver.',
    fala: 'A gestão confere tickets, recebimentos e equipe. Não bateu? A ficha volta ao operador com o motivo escrito.' },
  { titulo: 'Feche o caixa', humor: 'comemorando', descricao: 'Ficha de caixa que é fechada e recebe o carimbo.',
    fala: 'Carimbado. Ninguém mexe mais nos números, e o histórico guarda quem lançou, conferiu e fechou.' },
  { titulo: 'Pague a equipe', humor: 'explicando', descricao: 'Diárias da equipe com chave Pix parcial: Ana paga e Bruno a pagar.',
    fala: 'As diárias aparecem com a chave Pix. Você paga pelo seu banco e marca como pago aqui.' },
  { titulo: 'Veja o resultado', humor: 'feliz', descricao: 'Resultado do mês, divisão entre sócios de 60% e 40% e relatório em PDF ou Excel.',
    fala: 'No fim do mês, o resultado vira relatório em PDF ou Excel e é dividido entre os sócios pela participação.' },
  { titulo: 'Eu aviso o que falta', humor: 'pensando', descricao: 'Painel de atenção com 2 fichas para conferir e 1 diária a pagar.',
    fala: 'Ficou ficha sem conferir ou diária sem pagar? Eu aviso no sistema, e no celular se as notificações estiverem ativadas.' },
  { titulo: 'Fim', humor: 'comemorando', descricao: '',
    fala: 'Esse é o turno inteiro, do ticket ao pagamento. Bora ver no seu estacionamento?' },
];
const TOTAL = CENAS.length;

const textoDe = (n: number) => `Cena ${n} de ${TOTAL}: ${CENAS[n - 1].titulo}. ${CENAS[n - 1].fala}`;

function useMidia(consulta: string): boolean {
  const [vale, setVale] = useState(() => window.matchMedia(consulta).matches);
  useEffect(() => {
    const m = window.matchMedia(consulta);
    const aoMudar = () => setVale(m.matches);
    aoMudar();
    m.addEventListener('change', aoMudar);
    return () => m.removeEventListener('change', aoMudar);
  }, [consulta]);
  return vale;
}

export default function ApresentacaoPerdidinho() {
  const reduzirMovimento = useMovimentoReduzido();
  const estreita = useMidia('(max-width: 640px)');
  const raiz = useRef<HTMLDivElement>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const focarTitulo = useRef(false);
  const [cena, setCena] = useState(1);
  // O quadro acompanha `cena` com 140 ms de atraso: é o tempo da saída da cena anterior.
  const [cenaQuadro, setCenaQuadro] = useState(1);
  const [tocando, setTocando] = useState(false);
  const [anuncio, setAnuncio] = useState('');
  const [carimbou, setCarimbou] = useState(false);
  const [miraChamada, setMiraChamada] = useState(false);

  const ir = useCallback((n: number) => {
    const alvo = Math.min(TOTAL, Math.max(1, n));
    setCena(alvo);
    setAnuncio(textoDe(alvo));
  }, []);
  const pausar = useCallback(() => setTocando(false), []);

  useEffect(() => {
    if (cena === cenaQuadro) return;
    const espera = setTimeout(() => setCenaQuadro(cena), reduzirMovimento ? 0 : SAIDA_MS);
    return () => clearTimeout(espera);
  }, [cena, cenaQuadro, reduzirMovimento]);

  useEffect(() => {
    if (focarTitulo.current && cena === cenaQuadro) {
      focarTitulo.current = false;
      titulo.current?.focus({ preventScroll: true });
    }
  }, [cenaQuadro, cena]);

  // Momento assinatura: a ficha abre e, 300 ms depois, é carimbada. Sem movimento, já nasce fechada.
  useEffect(() => {
    setCarimbou(false);
    if (cenaQuadro !== 3 || reduzirMovimento) return;
    const espera = setTimeout(() => setCarimbou(true), CARIMBO_MS);
    return () => clearTimeout(espera);
  }, [cenaQuadro, reduzirMovimento]);

  // Reprodução automática: só depois de "Assistir", avança a cada 7 s e para na última cena.
  useEffect(() => {
    if (!tocando) return;
    if (cena >= TOTAL) { setTocando(false); return; }
    const espera = setTimeout(() => ir(cena + 1), INTERVALO_MS);
    return () => clearTimeout(espera);
  }, [tocando, cena, ir]);

  // Pausa quando a seção sai da tela e quando a aba fica oculta.
  useEffect(() => {
    const el = raiz.current;
    let observador: IntersectionObserver | undefined;
    if (el && 'IntersectionObserver' in window) {
      observador = new IntersectionObserver(([e]) => { if (!e.isIntersecting) setTocando(false); });
      observador.observe(el);
    }
    const aoMudarAba = () => { if (document.hidden) setTocando(false); };
    document.addEventListener('visibilitychange', aoMudarAba);
    return () => { observador?.disconnect(); document.removeEventListener('visibilitychange', aoMudarAba); };
  }, []);

  const alternar = () => {
    if (tocando) { setTocando(false); return; }
    if (cena >= TOTAL) ir(1);
    setTocando(true);
  };
  const repetir = () => { focarTitulo.current = true; setTocando(false); ir(1); };

  const aoTeclar = (ev: KeyboardEvent<HTMLDivElement>) => {
    const alvo = ev.target as HTMLElement;
    // Qualquer tecla (menos Tab) pausa, exceto no próprio botão Assistir/Pausar, que alterna.
    if (ev.key !== 'Tab' && !alvo.closest('.palco__assistir')) pausar();
    if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
    const destino = ev.key === 'ArrowRight' ? cena + 1 : ev.key === 'ArrowLeft' ? cena - 1 : ev.key === 'Home' ? 1 : ev.key === 'End' ? TOTAL : 0;
    if (!destino) return;
    ev.preventDefault();
    ir(destino);
  };

  const dados = CENAS[cena - 1];
  const quadro = CENAS[cenaQuadro - 1];
  const humor = cena === TOTAL && miraChamada ? 'feliz' : dados.humor;
  const carros = calcTotalCarros(TICKET_INICIAL, TICKET_FINAL, CANCELADOS);
  const recebimentos = DINHEIRO + CARTAO + PIX;
  const saldo = calcSaldoFinal({
    valorDinheiro: DINHEIRO, valorCartao: CARTAO, valorPix: PIX, taxaMaquininha: 0,
    manobristas: EQUIPE.map((m) => ({ manobristaId: m.id, diaria: m.diaria })), despesasAdicionais: [],
  });
  const ficha = {
    id: 1, data: '2026-03-14', unidadeId: 1, turno: 'dia', fichaInicio: TICKET_INICIAL, fichaFim: TICKET_FINAL,
    fichasCanceladas: CANCELADOS, totalCarros: carros, valorDinheiro: DINHEIRO, valorCartao: CARTAO, valorPix: PIX,
    taxaMaquininha: 0, manobristas: EQUIPE.map((m) => ({ manobristaId: m.id, diaria: m.diaria })), despesasAdicionais: [],
    totalBruto: recebimentos, totalLiquido: saldo,
  } as Ficha;

  return (
    <div ref={raiz} className="palco apr" role="group" aria-label="O turno pelo Perdidinho" tabIndex={0}
      data-apresentacao="" data-ficticio="" data-cena={cena} data-tocando={tocando || undefined}
      onKeyDown={aoTeclar} onPointerDownCapture={(ev) => { if (!(ev.target as HTMLElement).closest('.palco__assistir')) pausar(); }}>
      <div className="palco__cabeca">
        <span className="palco__janela" aria-hidden="true"><span /><span /><span /></span>
        <p className="palco__unidade">Park Flash · {UNIDADE}</p>
        <span className="palco__selo">Demonstração · dados fictícios</span>
      </div>

      <div className="palco__guia">
        <PerdidinhoDiz humor={humor} texto={dados.fala} lado="esquerda" tamanho={estreita ? 56 : 112}
          anunciar={false} reduzirMovimento={reduzirMovimento} olhar={{ x: 0.9, y: 0.1 }} />
      </div>

      <div className="palco__quadro" data-saindo={cena !== cenaQuadro || undefined}>
        <div className="apr__cena" key={cenaQuadro}>
          <h3 ref={titulo} tabIndex={-1} className="apr__titulo">
            <span className="pf-sr-only">Cena {cenaQuadro} de {TOTAL}: </span>{quadro.titulo}
          </h3>

          {cenaQuadro === 1 && (
            <div className="apr__tela" role="img" aria-label={quadro.descricao}>
              <div className="apr__celular">
                <p className="apr__celular-topo">Nova ficha · Turno Dia</p>
                <div className="apr__campo"><span>Ticket inicial</span><strong>{numero(TICKET_INICIAL)}</strong></div>
                <div className="apr__campo"><span>Cancelados</span><strong>{CANCELADOS}</strong></div>
                <div className="apr__campo apr__campo--final"><span>Ticket final</span><strong>{numero(TICKET_FINAL)}</strong></div>
                <p className="apr__destaque">{numero(carros)} carros</p>
              </div>
            </div>
          )}

          {cenaQuadro === 2 && (
            <div className="apr__tela" role="img" aria-label={quadro.descricao}>
              <dl className="apr__resumo">
                <div><dt>Tickets</dt><dd>#{numero(TICKET_INICIAL)} a #{numero(TICKET_FINAL)}</dd></div>
                <div><dt>Carros</dt><dd>{numero(carros)}</dd></div>
                <div><dt>Dinheiro</dt><dd>{moeda(DINHEIRO)}</dd></div>
                <div><dt>Cartão</dt><dd>{moeda(CARTAO)}</dd></div>
                <div><dt>Pix</dt><dd>{moeda(PIX)}</dd></div>
                <div><dt>Equipe</dt><dd>{EQUIPE.map((m) => m.nome).join(' e ')}</dd></div>
                <div className="apr__resumo-saldo"><dt>Saldo final</dt><dd>{moeda(saldo)}</dd></div>
              </dl>
              <div className="apr__botoes">
                <span className="apr__botao apr__botao--principal">Conferir</span>
                <span className="apr__botao">Devolver ao operador</span>
              </div>
            </div>
          )}

          {cenaQuadro === 3 && (
            <div className="apr__tela" role="img" aria-label={quadro.descricao}>
              <FichaPapel ficha={ficha} unidade={UNIDADE} fechada={reduzirMovimento || carimbou} mascote={false} />
            </div>
          )}

          {cenaQuadro === 4 && (
            <div className="apr__tela" role="img" aria-label={quadro.descricao}>
              <ul className="apr__equipe">
                {EQUIPE.map((m) => (
                  <li key={m.id} data-pago={m.pago || undefined}>
                    <div>
                      <p className="apr__equipe-nome">{m.nome} · {moeda(m.diaria)}</p>
                      <p className="apr__equipe-pix">Chave Pix: {m.pix}</p>
                    </div>
                    <span className="apr__situacao">{m.pago ? 'Pago' : 'A pagar'}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {cenaQuadro === 5 && (
            <div className="apr__tela" role="img" aria-label={quadro.descricao}>
              <dl className="apr__relatorio">
                <div><dt>Receita</dt><dd>{moeda(RECEITA)}</dd></div>
                <div><dt>Custos</dt><dd>{moeda(CUSTOS)}</dd></div>
                <div><dt>Despesas fixas</dt><dd>{moeda(FIXAS)}</dd></div>
                <div className="apr__relatorio-resultado"><dt>Resultado</dt><dd>{moeda(RESULTADO)}</dd></div>
              </dl>
              <div className="apr__socios">
                {SOCIOS.map((s) => <span key={s.nome} className="apr__socio" style={{ '--apr-parte': s.parte } as CSSProperties}>{s.nome} {s.parte}%</span>)}
              </div>
              <div className="apr__formatos"><span className="apr__formato">PDF</span><span className="apr__formato">Excel</span></div>
            </div>
          )}

          {cenaQuadro === 6 && (
            <div className="apr__tela" role="img" aria-label={quadro.descricao}>
              <div className="apr__atencao">
                <p className="apr__atencao-titulo">Precisa da sua atenção</p>
                <p className="apr__atencao-item"><Icone nome="alerta" tamanho={16} />2 fichas para conferir</p>
                <p className="apr__atencao-item"><Icone nome="alerta" tamanho={16} />1 diária a pagar</p>
              </div>
            </div>
          )}

          {cenaQuadro === TOTAL && (
            <>
              <ul className="apr__lista-final">
                {CENAS.slice(0, TOTAL - 1).map((c) => <li key={c.titulo}><Icone nome="check" tamanho={14} />{c.titulo}</li>)}
              </ul>
              <div className="apr__acoes">
                <Link className="pf-btn pf-btn--primary apr__chamada" to="/planos"
                  onMouseEnter={() => setMiraChamada(true)} onMouseLeave={() => setMiraChamada(false)}
                  onFocus={() => setMiraChamada(true)} onBlur={() => setMiraChamada(false)}>
                  Quero usar no meu estacionamento<Icone nome="seta" tamanho={16} />
                </Link>
                <button type="button" className="pf-btn pf-btn--ghost apr__repetir" onClick={repetir}>Assistir de novo</button>
              </div>
            </>
          )}
        </div>
      </div>

      <div className="palco__controles">
        <button type="button" className="pf-btn pf-btn--ghost pf-btn--sm palco__anterior" aria-disabled={cena === 1 || undefined}
          onClick={() => { if (cena > 1) ir(cena - 1); }}><Icone nome="voltar" tamanho={16} />Anterior</button>
        <ol className="palco__pontos" aria-label="Cenas">
          {CENAS.map((c, i) => (
            <li key={c.titulo}>
              <button type="button" className="palco__ponto" aria-label={`Cena ${i + 1} de ${TOTAL}: ${c.titulo}`}
                aria-current={i + 1 === cena ? 'step' : undefined} data-estado={i + 1 < cena ? 'feito' : i + 1 === cena ? 'atual' : 'futuro'}
                onClick={() => ir(i + 1)}>
                {tocando && !reduzirMovimento && i + 1 === cena && <span key={cena} className="apr__linha" aria-hidden="true" />}
              </button>
            </li>
          ))}
        </ol>
        <span className="palco__progresso" aria-hidden="true">
          {cena} de {TOTAL}
          <span className="apr__barra" style={{ '--apr-progresso': (cena - 1) / (TOTAL - 1) } as CSSProperties} />
        </span>
        {tocando && reduzirMovimento && <span className="apr__assistindo">Assistindo · {cena} de {TOTAL}</span>}
        <button type="button" className="pf-btn pf-btn--ghost pf-btn--sm palco__assistir" aria-pressed={tocando} onClick={alternar}>
          {tocando ? 'Pausar' : 'Assistir'}
        </button>
        <button type="button" className="pf-btn pf-btn--primary pf-btn--sm palco__proximo" aria-disabled={cena === TOTAL || undefined}
          onClick={() => { if (cena < TOTAL) ir(cena + 1); }}>Próximo<Icone nome="seta" tamanho={16} /></button>
      </div>

      <span className="pf-sr-only" role="status" aria-live="polite">{anuncio}</span>
    </div>
  );
}
