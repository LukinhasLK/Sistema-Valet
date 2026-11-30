import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { Icone } from '../../compartilhado/Icone';
import { PerdidinhoDiz } from '../../compartilhado/perdidinho/PerdidinhoDiz';
import { useMovimentoReduzido } from '../../nucleo/estado/layout';
import type { HumorMascote } from '../../nucleo/onboarding/mascote';
import { tempoDeLeitura, usePalcoAutomatico } from './usePalcoAutomatico';
import './palco-perdidinho.scss';
import './demo-google-calendar.scss';

/**
 * Demo "Do Park Flash ao celular": 4 passos, dados fictícios, só no navegador. Sem rede, sem localStorage e sem
 * área de transferência. Os textos seguem o que o servidor publica no .ics (CalendarioService): "Evento: nome",
 * "Escala: evento", local e a descrição com contratante, responsável, unidade, veículos, equipe e situação. Sem R$.
 *
 * Rola sozinha como um vídeo, em loop (usePalcoAutomatico): um roteiro linear de quadros (QUADROS), cada um com o
 * tempo de ler a fala do Perdidinho. Os "cliques" são só visuais (data-alvo marca o elemento que a demo vai acionar);
 * nada no palco é botão. O único controle é Pausar/Assistir; a chamada fica fixa no rodapé.
 * Leitores de tela: o palco animado é aria-hidden e nada é anunciado; o roteiro completo fica numa lista oculta.
 */

const ETAPAS = [
  { titulo: 'Escolha um evento' },
  { titulo: 'Gere o link', roteiro: 'A gestão gera o link pessoal da agenda, comprido de propósito, e copia. O endereço da demonstração é fictício.' },
  { titulo: 'Assine no Google Calendar', roteiro: 'No Google Calendar, em Adicionar agenda por URL, a gestão cola o link e adiciona a agenda: fica assinada.' },
  { titulo: 'Pronto no celular' },
] as const;

const LINK = 'https://agenda.exemplo.invalid/demo/7KQ2…F9.ics';

interface Escala { horario: string; situacao: string; equipe: string }
interface EventoDemo {
  id: string; nome: string; dia: string; horario: string; local: string; contratante: string; responsavel: string;
  unidade: string; veiculos: number; equipe: number; planejado: boolean; escala: Escala;
}

const EVENTOS: EventoDemo[] = [
  {
    id: 'silva', nome: 'Casamento Silva', dia: 'Sex 12', horario: '18:00–23:30', local: 'Rua das Flores, 100', contratante: 'Buffet Alfa',
    responsavel: 'Pedro', unidade: 'Optum', veiculos: 120, equipe: 6, planejado: false,
    escala: { horario: '17:00–00:00', situacao: 'Confirmada', equipe: 'Ana, Bruno, Carla' },
  },
  {
    id: 'lima', nome: 'Festa Lima', dia: 'Sáb 13', horario: '19:00–23:00', local: 'Avenida do Parque, 450', contratante: 'Cerimonial Lima',
    responsavel: 'Marina', unidade: 'Manifesto', veiculos: 80, equipe: 4, planejado: true,
    escala: { horario: '17:00–00:00', situacao: 'Planejada', equipe: 'Ana, Bruno, Carla' },
  },
  {
    id: 'beef', nome: 'Formatura Beef', dia: 'Dom 14', horario: '20:00–02:00', local: 'Rua do Comércio, 30', contratante: 'Turma Beef',
    responsavel: 'Rafael', unidade: 'Beef', veiculos: 150, equipe: 8, planejado: false,
    escala: { horario: '19:00–03:00', situacao: 'Confirmada', equipe: 'Ana, Bruno, Carla' },
  },
];

/** Dias da semana do passo 1 (só visual; os cartões acima trazem as mesmas informações). */
const SEMANA = [
  { dia: 'Seg', n: 8 }, { dia: 'Ter', n: 9 }, { dia: 'Qua', n: 10 }, { dia: 'Qui', n: 11 },
  { dia: 'Sex', n: 12, evento: 'silva' }, { dia: 'Sáb', n: 13, evento: 'lima' }, { dia: 'Dom', n: 14, evento: 'beef' },
] as const;
/** Faixa de horas da semana (12h às 2h do dia seguinte): o bloco do evento fica na altura do seu horário. */
const SEMANA_INICIO = 12;
const SEMANA_HORAS = 14;
function faixaDe(horario: string): CSSProperties {
  const [ini, fim] = horario.split('–').map((h) => { const [hh, mm] = h.split(':').map(Number); return hh + mm / 60; });
  const fimAjustado = fim <= ini ? fim + 24 : fim;
  return {
    '--dgc-inicio': (ini - SEMANA_INICIO) / SEMANA_HORAS,
    '--dgc-duracao': (fimAjustado - ini) / SEMANA_HORAS,
  } as CSSProperties;
}

const situacaoDe = (e: EventoDemo) => (e.planejado ? 'Planejado' : 'Confirmado');

/** O evento que a demo escolhe no passo 1 e que chega ao celular no passo 4. */
const ESCOLHIDO = EVENTOS[0];

type Feito = 'escolhido' | 'link' | 'copiado' | 'colado' | 'assinado' | 'aberto';
interface Quadro {
  passo: 1 | 2 | 3 | 4;
  /** O que já aconteceu na demo neste quadro. */
  feito: Feito[];
  /** Elemento que a demo "aciona" no fim do quadro (anel de clique); '' = nenhum. */
  alvo: string;
  /** Texto a mais para ler neste quadro (o tempo dele soma o da fala, quando a fala é nova). */
  ler?: string;
}

const NOTA = 'Só consulta. O operador não vê. Dá para desativar o link no Perfil.';

const itensCelular = [
  {
    id: 'evento', tipo: ESCOLHIDO.planejado ? 'provisorio' : 'evento', titulo: `Evento: ${ESCOLHIDO.nome}`, horario: ESCOLHIDO.horario,
    local: ESCOLHIDO.local, nota: ESCOLHIDO.planejado ? 'a confirmar' : null,
    campos: [
      ['Contratante', ESCOLHIDO.contratante], ['Responsável', ESCOLHIDO.responsavel], ['Unidade', ESCOLHIDO.unidade],
      ['Veículos previstos', String(ESCOLHIDO.veiculos)], ['Equipe prevista', String(ESCOLHIDO.equipe)], ['Situação', situacaoDe(ESCOLHIDO)],
    ],
  },
  {
    id: 'escala', tipo: 'escala', titulo: `Escala: ${ESCOLHIDO.nome}`, horario: ESCOLHIDO.escala.horario, local: ESCOLHIDO.local, nota: null,
    campos: [
      ['Responsável', ESCOLHIDO.responsavel], ['Unidade', ESCOLHIDO.unidade], ['Equipe', ESCOLHIDO.escala.equipe], ['Situação', ESCOLHIDO.escala.situacao],
    ],
  },
];
const camposDe = (id: string) => (itensCelular.find((it) => it.id === id)?.campos ?? []).map(([r, v]) => `${r}: ${v}`).join(', ');

/** Roteiro do vídeo, em ordem; depois do último volta ao primeiro. */
const QUADROS: Quadro[] = [
  { passo: 1, feito: [], alvo: 'evento' },
  { passo: 1, feito: ['escolhido'], alvo: 'seguir' },
  { passo: 2, feito: ['escolhido'], alvo: 'gerar' },
  { passo: 2, feito: ['escolhido', 'link'], alvo: 'copiar' },
  { passo: 2, feito: ['escolhido', 'link', 'copiado'], alvo: 'seguir' },
  { passo: 3, feito: ['escolhido', 'link', 'copiado'], alvo: 'colar' },
  { passo: 3, feito: ['escolhido', 'link', 'copiado', 'colado'], alvo: 'adicionar' },
  { passo: 3, feito: ['escolhido', 'link', 'copiado', 'colado', 'assinado'], alvo: 'seguir' },
  { passo: 4, feito: ['escolhido', 'link', 'copiado', 'colado', 'assinado'], alvo: 'item', ler: NOTA },
  { passo: 4, feito: ['escolhido', 'link', 'copiado', 'colado', 'assinado', 'aberto'], alvo: '', ler: camposDe('evento') },
];

function guiaDe(q: Quadro): { estado: string; humor: HumorMascote; texto: string } {
  const tem = (f: Feito) => q.feito.includes(f);
  switch (q.passo) {
    case 1:
      return tem('escolhido')
        ? { estado: 'salvo', humor: 'feliz', texto: 'Salvo no Park Flash. Agora vamos levar para a agenda.' }
        : { estado: 'inicio', humor: 'acenando', texto: 'Você é a gestão. Escolha um evento da semana.' };
    case 2:
      return tem('copiado')
        ? { estado: 'copiado', humor: 'explicando', texto: 'Guarde só para você. Vazou? Gere outro e o antigo para na hora.' }
        : { estado: tem('link') ? 'gerado' : 'inicio', humor: 'surpreso', texto: 'Comprido de propósito: ninguém adivinha. É ele que abre a agenda, sem senha.' };
    case 3:
      return tem('assinado')
        ? { estado: 'assinado', humor: 'feliz', texto: 'Assinado. O Google busca as novidades sozinho.' }
        : { estado: 'inicio', humor: 'apontando', texto: 'No Google, em Adicionar agenda por URL. Cole e confirme.' };
    default:
      return { estado: 'pronto', humor: 'comemorando', texto: 'Chegou no celular. Mudou no Park Flash? Aparece aqui em algumas horas.' };
  }
}

/** Quadro em que só a ação muda (a fala é a mesma do anterior): o tempo de ver o "clique" acontecer. */
const ACAO_MS = 2000;
/** Duração de cada quadro (ms): fala nova = tempo de ler (piso de 4 s); senão, o tempo da ação. Mais o texto extra. */
const TEMPOS = QUADROS.map((q, i) => {
  const fala = guiaDe(q).texto;
  const nova = i === 0 || guiaDe(QUADROS[i - 1]).texto !== fala;
  return Math.max(nova ? tempoDeLeitura(fala) : ACAO_MS, q.ler ? tempoDeLeitura(`${nova ? fala : ''} ${q.ler}`) : 0);
});
/** Duração de cada passo (a linha do ponto ativo enche nesse tempo). */
const DURACAO_PASSO = ETAPAS.map((_, i) => QUADROS.reduce((soma, q, j) => soma + (q.passo === i + 1 ? TEMPOS[j] : 0), 0));
/** Duração do pulso de "clique" no elemento alvo, que termina junto com o quadro. */
const PULSO_MS = 800;

/** Roteiro textual de cada passo (leitores de tela): o que acontece e as falas do Perdidinho. */
const ROTEIRO = ETAPAS.map((etapa, i) => {
  const falas = [...new Set(QUADROS.filter((q) => q.passo === i + 1).map((q) => guiaDe(q).texto))].join(' ');
  const acontece = i === 0
    ? `Na semana do Park Flash há ${EVENTOS.length} eventos: ${EVENTOS.map((e) => `${e.nome} (${e.dia}, ${e.horario}, ${situacaoDe(e).toLowerCase()})`).join(', ')}. A gestão escolhe ${ESCOLHIDO.nome}, que fica salvo.`
    : i === 3
      ? `No celular aparecem ${itensCelular.map((it) => `"${it.titulo}" (${it.horario}, ${it.local})`).join(' e ')}. Detalhe do evento: ${camposDe('evento')}. ${NOTA}`
      : 'roteiro' in etapa ? etapa.roteiro : '';
  return `Etapa ${i + 1} de ${ETAPAS.length}: ${etapa.titulo}. ${acontece} O Perdidinho diz: ${falas}`;
});

interface Props {
  /** Mesmo destino e rótulo da chamada principal do hero. */
  destino: string;
  rotuloAcao: string;
}

export default function DemoGoogleCalendar({ destino, rotuloAcao }: Props) {
  const [indice, setIndice] = useState(0);
  const palco = useRef<HTMLDivElement>(null);
  const reduzirMovimento = useMovimentoReduzido();
  const { tocando, pausado, alternar } = usePalcoAutomatico({
    raiz: palco, atraso: TEMPOS[indice], chave: indice,
    aoPassar: () => setIndice((n) => (n + 1) % QUADROS.length),
  });
  const q = QUADROS[indice];
  const tem = (f: Feito) => q.feito.includes(f);
  // O anel de "clique" acompanha o quadro; pausado, congela junto com o tempo (CSS).
  const { alvo } = q;
  const guia = guiaDe(q);
  const etapa = ETAPAS[q.passo - 1];

  const [estreita, setEstreita] = useState(() => window.matchMedia('(max-width: 640px)').matches);
  useEffect(() => {
    const m = window.matchMedia('(max-width: 640px)');
    const aoMudar = () => setEstreita(m.matches);
    aoMudar();
    m.addEventListener('change', aoMudar);
    return () => m.removeEventListener('change', aoMudar);
  }, []);

  return (
    <div ref={palco} className="palco dgc" role="group" aria-label="Do Park Flash ao celular" data-passo={q.passo} data-ficticio=""
      data-tocando={tocando || undefined} data-pausado={pausado || undefined}
      style={{ '--dgc-pulso-atraso': `${TEMPOS[indice] - PULSO_MS}ms` } as CSSProperties}>
      <div className="palco__cabeca">
        <span className="palco__janela" aria-hidden="true"><span /><span /><span /></span>
        <p className="palco__unidade">Park Flash · Unidade Exemplo</p>
        <span className="palco__selo">Demonstração · dados fictícios</span>
      </div>

      {/* Palco animado: só visual. O conteúdo para leitores de tela está no roteiro abaixo. */}
      <div className="palco__guia" aria-hidden="true" data-estado={guia.estado}>
        <PerdidinhoDiz humor={guia.humor} texto={guia.texto} lado="esquerda" tamanho={estreita ? 56 : 112}
          anunciar={false} reduzirMovimento={reduzirMovimento} />
      </div>

      <div className="palco__quadro" aria-hidden="true" key={q.passo}>
          <p className="dgc__titulo">{etapa.titulo}</p>

          {q.passo === 1 && (
            <>
              <div className="dgc__eventos">
                {EVENTOS.map((ev) => {
                  const marcado = tem('escolhido') && ev.id === ESCOLHIDO.id;
                  return (
                    <div key={ev.id} className="dgc__evento" data-marcado={marcado || undefined}
                      data-alvo={(alvo === 'evento' && ev.id === ESCOLHIDO.id) || undefined}
                      data-situacao={ev.planejado ? 'provisorio' : 'confirmado'}>
                      <span className="dgc__evento-nome">{ev.nome}</span>
                      <span className="dgc__evento-quando">{ev.dia} · {ev.horario}</span>
                      <span className="dgc__evento-local">{ev.local} · {ev.unidade}</span>
                      <span className="dgc__evento-situacao">{situacaoDe(ev)}</span>
                      {marcado && <span className="dgc__evento-salvo"><Icone nome="check" tamanho={14} />Salvo</span>}
                    </div>
                  );
                })}
              </div>
              <div className="dgc__semana">
                <p className="dgc__semana-titulo">Semana do Park Flash</p>
                <div className="dgc__semana-dias">
                  {SEMANA.map((d) => {
                    const ev = EVENTOS.find((x) => x.id === ('evento' in d ? d.evento : ''));
                    return (
                      <div key={d.n} className="dgc__dia" data-marcado={(ev && tem('escolhido') && ev.id === ESCOLHIDO.id) || undefined}>
                        <span className="dgc__dia-nome">{d.dia} {d.n}</span>
                        {ev && (
                          <span className="dgc__dia-evento" data-situacao={ev.planejado ? 'provisorio' : 'confirmado'} style={faixaDe(ev.horario)}>
                            {ev.nome}<span className="dgc__dia-hora">{ev.horario.split('–')[0]}</span>
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
              {/* A vaga do "Próximo" fica reservada: escolher um evento não encolhe a semana. */}
              {tem('escolhido') ? (
                <div className="dgc__acoes">
                  <span className="pf-btn pf-btn--primary dgc__acao" data-alvo={alvo === 'seguir' || undefined}>
                    Próximo: gerar o link<Icone nome="seta" tamanho={16} />
                  </span>
                </div>
              ) : <div className="dgc__acoes-vaga" />}
            </>
          )}

          {q.passo === 2 && (
            <>
              <p className="dgc__dado">Evento salvo: <strong>{ESCOLHIDO.nome}</strong></p>
              {!tem('link') ? (
                <span className="pf-btn pf-btn--primary dgc__acao" data-alvo={alvo === 'gerar' || undefined}>Gerar link da agenda</span>
              ) : (
                <div className="dgc__link">
                  <p className="dgc__rotulo">Link da agenda</p>
                  <div className="dgc__link-linha">
                    <span className="dgc__link-campo">{LINK}</span>
                    <span className="pf-btn pf-btn--ghost dgc__copiar" data-copiado={tem('copiado') || undefined} data-alvo={alvo === 'copiar' || undefined}>
                      {tem('copiado') ? <><Icone nome="check" tamanho={16} />Copiado</> : <><Icone nome="copiar" tamanho={16} />Copiar</>}
                    </span>
                  </div>
                  <p className="dgc__dica">Endereço fictício: este link não leva a lugar nenhum.</p>
                </div>
              )}
              {tem('link') && (
                <div className="dgc__acoes">
                  <span className="pf-btn pf-btn--primary dgc__acao" data-alvo={alvo === 'seguir' || undefined}>
                    Próximo: assinar no Google Calendar<Icone nome="seta" tamanho={16} />
                  </span>
                </div>
              )}
            </>
          )}

          {q.passo === 3 && (
            <>
              <div className="dgc__painel pf-surface">
                <div className="dgc__painel-cabeca">
                  <img src="/marcas/google-calendar.svg" alt="" width={20} height={20} />
                  <p className="dgc__painel-titulo">No Google Calendar</p>
                </div>
                <p className="dgc__rotulo">URL da agenda</p>
                <div className="dgc__link-linha">
                  <span className="dgc__link-campo" data-vazio={!tem('colado') || undefined}>{tem('colado') ? LINK : 'Cole o link aqui'}</span>
                  <span className="pf-btn pf-btn--ghost dgc__colar" data-alvo={alvo === 'colar' || undefined}>Colar link</span>
                </div>
                {!tem('assinado') && (
                  <span className="pf-btn pf-btn--primary dgc__acao dgc__adicionar" data-alvo={alvo === 'adicionar' || undefined}
                    data-desligado={!tem('colado') || undefined}>Adicionar agenda</span>
                )}
                {tem('assinado') && <p className="dgc__assinado"><Icone nome="check" tamanho={16} />Assinado</p>}
              </div>
              {tem('assinado') && (
                <div className="dgc__acoes">
                  <span className="pf-btn pf-btn--primary dgc__acao" data-alvo={alvo === 'seguir' || undefined}>
                    Ver no celular<Icone nome="seta" tamanho={16} />
                  </span>
                </div>
              )}
            </>
          )}

          {q.passo === 4 && (
            <div className="dgc__pronto">
              <div className="dgc__celular">
                <p className="dgc__celular-dia">{ESCOLHIDO.dia}</p>
                <ul className="dgc__agenda">
                  {itensCelular.map((it) => {
                    const aberto = it.id === 'evento' && tem('aberto');
                    return (
                      <li key={it.id} className="dgc__item" data-tipo={it.tipo} data-aberto={aberto || undefined}>
                        <div className="dgc__item-cabeca" data-alvo={(alvo === 'item' && it.id === 'evento') || undefined}>
                          <span className="dgc__item-titulo">{it.titulo}</span>
                          <span className="dgc__item-quando">{it.horario}{it.nota ? ` · ${it.nota}` : ''}</span>
                          <span className="dgc__item-local">{it.local}</span>
                          {it.id === 'evento' && <span className="dgc__item-check"><Icone nome="check" tamanho={14} /></span>}
                        </div>
                        {aberto && (
                          <dl className="dgc__detalhe">
                            {it.campos.map(([rotulo, valor]) => <div key={rotulo}><dt>{rotulo}</dt><dd>{valor}</dd></div>)}
                          </dl>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
              <p className="dgc__nota">{NOTA}</p>
            </div>
          )}
      </div>

      <ol className="pf-sr-only" aria-label="Roteiro da demonstração, etapa por etapa">
        {ROTEIRO.map((texto) => <li key={texto}>{texto}</li>)}
      </ol>

      <div className="palco__controles">
        {/* Progresso só visual (não leva a lugar nenhum): a linha do ponto atual enche no tempo do passo. */}
        <ol className="palco__pontos" aria-hidden="true">
          {ETAPAS.map((p, i) => (
            <li key={p.titulo} className="palco__ponto" data-estado={i + 1 < q.passo ? 'feito' : i + 1 === q.passo ? 'atual' : 'futuro'}>
              {i + 1 === q.passo && (
                <span key={q.passo} className="palco__linha" style={{ '--palco-intervalo': `${DURACAO_PASSO[i]}ms` } as CSSProperties} />
              )}
            </li>
          ))}
        </ol>
        <span className="palco__progresso" aria-hidden="true">Etapa {q.passo} de {ETAPAS.length}</span>
        <Link className="pf-btn pf-btn--primary pf-btn--sm palco__chamada" to={destino}>{rotuloAcao}<Icone nome="seta" tamanho={16} /></Link>
        <button type="button" className="pf-btn pf-btn--ghost pf-btn--sm palco__assistir" onClick={alternar}>
          {tocando ? 'Pausar' : 'Assistir'}
        </button>
      </div>
    </div>
  );
}
