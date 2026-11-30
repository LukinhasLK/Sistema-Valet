import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { Icone } from '../../compartilhado/Icone';
import { moeda, numero } from '../../compartilhado/formatos';
import { PerdidinhoDiz } from '../../compartilhado/perdidinho/PerdidinhoDiz';
import { useMovimentoReduzido } from '../../nucleo/estado/layout';
import { Ficha } from '../../nucleo/modelos';
import type { HumorMascote } from '../../nucleo/onboarding/mascote';
import { calcSaldoFinal, calcTotalCarros } from '../../nucleo/servicos/calc';
import { FichaPapel } from '../fichas/FichaPapel';
import { tempoDeLeitura, usePalcoAutomatico } from './usePalcoAutomatico';
import './palco-perdidinho.scss';
import './apresentacao-perdidinho.scss';

/**
 * "O turno pelo Perdidinho": sete cenas com dados fictícios, só no navegador. Rola sozinha como um vídeo, em loop,
 * sem nada para o visitante conduzir: o único controle é Pausar/Assistir (WCAG 2.2.2), e a chamada para os planos
 * fica fixa no rodapé. Cada cena dura o tempo de ler a fala (tempoDeLeitura, piso de 4 s). Congela fora da tela e
 * com a aba oculta (usePalcoAutomatico). Movimento reduzido: também rola, com troca instantânea e o Perdidinho parado.
 *
 * Leitores de tela: o palco animado (guia e quadro) é aria-hidden e nada é anunciado nas trocas; o roteiro completo,
 * cena por cena, fica numa lista visualmente oculta. Estado visual em data-* na raiz (ver apresentacao-perdidinho.scss).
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
const SAIDA_MS = 140;
const CARIMBO_MS = 300;

interface Cena {
  titulo: string; humor: HumorMascote; fala: string;
  /** O que a miniatura mostra (vai no roteiro para leitores de tela). */
  descricao: string;
  /** Tempo a mais para olhar a cena, além da leitura da fala. */
  extraMs?: number;
}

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
  { titulo: 'Fim', humor: 'comemorando', extraMs: 2500,
    descricao: 'Resumo do turno: lance o turno, confira, feche o caixa, pague a equipe, veja o resultado e receba os avisos.',
    fala: 'Esse é o turno inteiro, do ticket ao pagamento. Bora ver no seu estacionamento?' },
];
const TOTAL = CENAS.length;
/** Duração de cada cena (ms): ler o título e a fala, mais o tempo extra da cena. */
const TEMPOS = CENAS.map((c) => tempoDeLeitura(`${c.titulo} ${c.fala}`) + (c.extraMs ?? 0));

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
  const [cena, setCena] = useState(1);
  // O quadro acompanha `cena` com 140 ms de atraso: é o tempo da saída da cena anterior.
  const [cenaQuadro, setCenaQuadro] = useState(1);
  const [carimbou, setCarimbou] = useState(false);
  const { tocando, pausado, alternar } = usePalcoAutomatico({
    raiz, atraso: TEMPOS[cena - 1], chave: cena,
    aoPassar: () => setCena((n) => (n >= TOTAL ? 1 : n + 1)),
  });

  useEffect(() => {
    if (cena === cenaQuadro) return;
    const espera = setTimeout(() => setCenaQuadro(cena), reduzirMovimento ? 0 : SAIDA_MS);
    return () => clearTimeout(espera);
  }, [cena, cenaQuadro, reduzirMovimento]);

  // Momento assinatura: a ficha abre e, 300 ms depois, é carimbada. Sem movimento, já nasce fechada.
  useEffect(() => {
    setCarimbou(false);
    if (cenaQuadro !== 3 || reduzirMovimento) return;
    const espera = setTimeout(() => setCarimbou(true), CARIMBO_MS);
    return () => clearTimeout(espera);
  }, [cenaQuadro, reduzirMovimento]);

  const dados = CENAS[cena - 1];
  const quadro = CENAS[cenaQuadro - 1];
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
    <div ref={raiz} className="palco apr" role="group" aria-label="O turno pelo Perdidinho"
      data-apresentacao="" data-ficticio="" data-cena={cena} data-tocando={tocando || undefined}
      data-pausado={pausado || undefined}>
      <div className="palco__cabeca">
        <span className="palco__janela" aria-hidden="true"><span /><span /><span /></span>
        <p className="palco__unidade">Park Flash · {UNIDADE}</p>
        <span className="palco__selo">Demonstração · dados fictícios</span>
      </div>

      {/* Palco animado: só visual. O conteúdo para leitores de tela está no roteiro abaixo. */}
      <div className="palco__guia" aria-hidden="true">
        <PerdidinhoDiz humor={dados.humor} texto={dados.fala} lado="esquerda" tamanho={estreita ? 56 : 112}
          anunciar={false} reduzirMovimento={reduzirMovimento} olhar={{ x: 0.9, y: 0.1 }} />
      </div>

      <div className="palco__quadro" aria-hidden="true" data-saindo={cena !== cenaQuadro || undefined}>
        <div className="apr__cena" key={cenaQuadro}>
          <p className="apr__titulo">{quadro.titulo}</p>

          {cenaQuadro === 1 && (
            <div className="apr__tela">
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
            <div className="apr__tela">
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
            <div className="apr__tela">
              <FichaPapel ficha={ficha} unidade={UNIDADE} fechada={reduzirMovimento || carimbou} mascote={false} />
            </div>
          )}

          {cenaQuadro === 4 && (
            <div className="apr__tela">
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
            <div className="apr__tela">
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
            <div className="apr__tela">
              <div className="apr__atencao">
                <p className="apr__atencao-titulo">Precisa da sua atenção</p>
                <p className="apr__atencao-item"><Icone nome="alerta" tamanho={16} />2 fichas para conferir</p>
                <p className="apr__atencao-item"><Icone nome="alerta" tamanho={16} />1 diária a pagar</p>
              </div>
            </div>
          )}

          {cenaQuadro === TOTAL && (
            <ul className="apr__lista-final">
              {CENAS.slice(0, TOTAL - 1).map((c) => <li key={c.titulo}><Icone nome="check" tamanho={14} />{c.titulo}</li>)}
            </ul>
          )}
        </div>
      </div>

      <ol className="pf-sr-only" aria-label="Roteiro da apresentação, cena por cena">
        {CENAS.map((c, i) => (
          <li key={c.titulo}>Cena {i + 1} de {TOTAL}: {c.titulo}. O Perdidinho diz: {c.fala} Na tela: {c.descricao}</li>
        ))}
      </ol>

      <div className="palco__controles">
        {/* Progresso só visual (não leva a lugar nenhum): a linha do ponto atual enche no tempo da cena. */}
        <ol className="palco__pontos" aria-hidden="true">
          {CENAS.map((c, i) => (
            <li key={c.titulo} className="palco__ponto" data-estado={i + 1 < cena ? 'feito' : i + 1 === cena ? 'atual' : 'futuro'}>
              {i + 1 === cena && (
                <span key={cena} className="palco__linha" style={{ '--palco-intervalo': `${TEMPOS[i]}ms` } as CSSProperties} />
              )}
            </li>
          ))}
        </ol>
        <span className="palco__progresso" aria-hidden="true">
          {cena} de {TOTAL}
          <span className="apr__barra" style={{ '--apr-progresso': (cena - 1) / (TOTAL - 1) } as CSSProperties} />
        </span>
        <Link className="pf-btn pf-btn--primary pf-btn--sm palco__chamada" to="/planos">Ver os planos<Icone nome="seta" tamanho={16} /></Link>
        <button type="button" className="pf-btn pf-btn--ghost pf-btn--sm palco__assistir" onClick={alternar}>
          {tocando ? 'Pausar' : 'Assistir'}
        </button>
      </div>
    </div>
  );
}
