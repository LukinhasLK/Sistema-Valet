import { useEffect, useReducer, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icone } from '../../compartilhado/Icone';
import { PerdidinhoDiz } from '../../compartilhado/perdidinho/PerdidinhoDiz';
import { useMovimentoReduzido } from '../../nucleo/estado/layout';
import type { HumorMascote } from '../../nucleo/onboarding/mascote';
import './palco-perdidinho.scss';
import './demo-google-calendar.scss';

/**
 * Demo "Do Park Flash ao celular": 4 passos, dados fictícios, só no navegador.
 * Sem rede, sem localStorage e sem área de transferência (o "Copiar" só muda o rótulo).
 * Os textos seguem o que o servidor publica no .ics (CalendarioService): "Evento: nome", "Escala: evento",
 * local e a descrição com contratante, responsável, unidade, veículos, equipe e situação. Sem valores em R$.
 */

const ETAPAS = [
  { icone: 'eventos', titulo: 'Escolha um evento', texto: 'Um evento do Park Flash, como a gestão cadastra.' },
  { icone: 'chave', titulo: 'Gere o link', texto: 'Um link pessoal e longo, que abre a agenda sem senha.' },
  { icone: 'enviar', titulo: 'Assine no Google Calendar', texto: 'Cole o link em Adicionar agenda por URL.' },
  { icone: 'sucesso', titulo: 'Pronto no celular', texto: 'O evento e a escala aparecem na agenda.' },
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

const situacaoDe = (e: EventoDemo) => (e.planejado ? 'Planejado' : 'Confirmado');

interface Estado {
  passo: 1 | 2 | 3 | 4;
  escolhido: string | null;
  link: boolean;
  copiado: boolean;
  colado: boolean;
  assinado: boolean;
  aberto: string | null;
  interagiu: boolean;
  /** Muda a cada recomeço: devolve o foco ao título mesmo se já estava no passo 1. */
  rodada: number;
}

type Acao =
  | { tipo: 'escolher'; id: string }
  | { tipo: 'gerar' | 'copiar' | 'colar' | 'assinar' | 'seguir' | 'recomecar' }
  | { tipo: 'alternar'; id: string };

const INICIAL: Estado = { passo: 1, escolhido: null, link: false, copiado: false, colado: false, assinado: false, aberto: null, interagiu: false, rodada: 0 };

function reduzir(e: Estado, a: Acao): Estado {
  switch (a.tipo) {
    case 'escolher': return e.passo === 1 ? { ...e, escolhido: a.id, interagiu: true } : e;
    case 'gerar': return e.passo === 2 ? { ...e, link: true, interagiu: true } : e;
    case 'copiar': return e.passo === 2 && e.link ? { ...e, copiado: true } : e;
    case 'colar': return e.passo === 3 ? { ...e, colado: true } : e;
    case 'assinar': return e.passo === 3 && e.colado ? { ...e, assinado: true } : e;
    case 'alternar': return e.passo === 4 ? { ...e, aberto: e.aberto === a.id ? null : a.id } : e;
    case 'seguir':
      if (e.passo === 1 && e.escolhido) return { ...e, passo: 2 };
      if (e.passo === 2 && e.link) return { ...e, passo: 3 };
      if (e.passo === 3 && e.assinado) return { ...e, passo: 4 };
      return e;
    case 'recomecar': return { ...INICIAL, interagiu: true, rodada: e.rodada + 1 };
  }
}

function guiaDe(e: Estado): { estado: string; humor: HumorMascote; texto: string } {
  switch (e.passo) {
    case 1:
      return e.escolhido
        ? { estado: 'salvo', humor: 'feliz', texto: 'Salvo no Park Flash. Agora vamos levar para a agenda.' }
        : { estado: 'inicio', humor: 'acenando', texto: 'Você é a gestão. Escolha um evento da semana.' };
    case 2:
      return e.copiado
        ? { estado: 'copiado', humor: 'explicando', texto: 'Guarde só para você. Vazou? Gere outro e o antigo para na hora.' }
        : { estado: e.link ? 'gerado' : 'inicio', humor: 'surpreso', texto: 'Comprido de propósito: ninguém adivinha. É ele que abre a agenda, sem senha.' };
    case 3:
      return e.assinado
        ? { estado: 'assinado', humor: 'feliz', texto: 'Assinado. O Google busca as novidades sozinho.' }
        : { estado: 'inicio', humor: 'apontando', texto: 'No Google, em Adicionar agenda por URL. Cole e confirme.' };
    default:
      return { estado: 'pronto', humor: 'comemorando', texto: 'Chegou no celular. Mudou no Park Flash? Aparece aqui em algumas horas.' };
  }
}

interface Props {
  /** Mesmo destino e rótulo da chamada principal do hero. */
  destino: string;
  rotuloAcao: string;
}

export default function DemoGoogleCalendar({ destino, rotuloAcao }: Props) {
  const [e, enviar] = useReducer(reduzir, INICIAL);
  const reduzirMovimento = useMovimentoReduzido();
  const titulo = useRef<HTMLHeadingElement>(null);
  const palco = useRef<HTMLDivElement>(null);
  const botaoCopiar = useRef<HTMLButtonElement>(null);
  const botaoProximo = useRef<HTMLButtonElement>(null);
  const chaveFoco = useRef(`${e.passo}-${e.rodada}`);
  const linkAntes = useRef(e.link);
  const assinadoAntes = useRef(e.assinado);
  const [olhandoConteudo, setOlhandoConteudo] = useState(false);

  const evento = EVENTOS.find((x) => x.id === e.escolhido) ?? EVENTOS[0];
  const guia = guiaDe(e);
  const etapa = ETAPAS[e.passo - 1];
  // "Copiado" e "Assinado" têm aviso próprio (status abaixo); o balão se cala nesses instantes para não duplicar.
  const anunciarBalao = e.interagiu && !(e.passo === 2 && e.copiado) && !(e.passo === 3 && e.assinado);

  // Ao trocar de passo (ou recomeçar), o foco vai para o título. Comparar com a chave anterior mantém o StrictMode sem roubar foco.
  useEffect(() => {
    const chave = `${e.passo}-${e.rodada}`;
    if (chave === chaveFoco.current) return;
    chaveFoco.current = chave;
    titulo.current?.focus({ preventScroll: true });
    const el = palco.current;
    if (el && e.interagiu && el.getBoundingClientRect().top < 72) {
      el.scrollIntoView({ block: 'start', behavior: reduzirMovimento ? 'auto' : 'smooth' });
    }
  }, [e.passo, e.rodada]);

  // Quando um botão some, o foco vai para a próxima ação.
  useEffect(() => {
    if (e.link && !linkAntes.current) botaoCopiar.current?.focus({ preventScroll: true });
    linkAntes.current = e.link;
  }, [e.link]);
  useEffect(() => {
    if (e.assinado && !assinadoAntes.current) botaoProximo.current?.focus({ preventScroll: true });
    assinadoAntes.current = e.assinado;
  }, [e.assinado]);

  const [estreita, setEstreita] = useState(() => window.matchMedia('(max-width: 640px)').matches);
  useEffect(() => {
    const m = window.matchMedia('(max-width: 640px)');
    const aoMudar = () => setEstreita(m.matches);
    aoMudar();
    m.addEventListener('change', aoMudar);
    return () => m.removeEventListener('change', aoMudar);
  }, []);

  const itensCelular = [
    {
      id: 'evento', tipo: evento.planejado ? 'provisorio' : 'evento', titulo: `Evento: ${evento.nome}`, horario: evento.horario,
      local: evento.local, nota: evento.planejado ? 'a confirmar' : null,
      campos: [
        ['Contratante', evento.contratante], ['Responsável', evento.responsavel], ['Unidade', evento.unidade],
        ['Veículos previstos', String(evento.veiculos)], ['Equipe prevista', String(evento.equipe)], ['Situação', situacaoDe(evento)],
      ],
    },
    {
      id: 'escala', tipo: 'escala', titulo: `Escala: ${evento.nome}`, horario: evento.escala.horario, local: evento.local, nota: null,
      campos: [
        ['Responsável', evento.responsavel], ['Unidade', evento.unidade], ['Equipe', evento.escala.equipe], ['Situação', evento.escala.situacao],
      ],
    },
  ];

  return (
    <div ref={palco} className="palco dgc" data-passo={e.passo} data-ficticio="">
      <div className="palco__cabeca">
        <span className="palco__janela" aria-hidden="true"><span /><span /><span /></span>
        <p className="palco__unidade">Park Flash · Unidade Exemplo</p>
        <span className="palco__selo">Demonstração · dados fictícios</span>
      </div>

      <div className="palco__guia" data-estado={guia.estado}>
        <PerdidinhoDiz humor={guia.humor} texto={guia.texto} lado="esquerda" tamanho={estreita ? 40 : 56}
          anunciar={anunciarBalao} reduzirMovimento={reduzirMovimento}
          olhar={olhandoConteudo ? { x: 0.2, y: 1 } : undefined} />
      </div>

      <div className="palco__quadro" key={`${e.passo}-${e.rodada}`}
        onFocus={(ev) => setOlhandoConteudo(ev.target !== titulo.current)}
        onBlur={(ev) => { if (!ev.currentTarget.contains(ev.relatedTarget as Node | null)) setOlhandoConteudo(false); }}>
          <h3 ref={titulo} tabIndex={-1} className="dgc__titulo">
            <span className="pf-sr-only">Etapa {e.passo} de {ETAPAS.length} · </span>{etapa.titulo}
          </h3>

          {e.passo === 1 && (
            <>
              <div className="dgc__eventos" role="group" aria-label="Eventos da semana">
                {EVENTOS.map((ev) => {
                  const marcado = e.escolhido === ev.id;
                  return (
                    <button key={ev.id} type="button" className="dgc__evento" aria-pressed={marcado}
                      data-situacao={ev.planejado ? 'provisorio' : 'confirmado'}
                      onClick={() => enviar({ tipo: 'escolher', id: ev.id })}>
                      <span className="dgc__evento-nome">{ev.nome}</span>
                      <span className="dgc__evento-quando">{ev.dia} · {ev.horario}</span>
                      <span className="dgc__evento-local">{ev.local} · {ev.unidade}</span>
                      <span className="dgc__evento-situacao">{situacaoDe(ev)}</span>
                      {marcado && <span className="dgc__evento-salvo"><Icone nome="check" tamanho={14} />Salvo</span>}
                    </button>
                  );
                })}
              </div>
              {e.escolhido && (
                <div className="dgc__acoes">
                  <button type="button" className="pf-btn pf-btn--primary dgc__acao" onClick={() => enviar({ tipo: 'seguir' })}>
                    Próximo: gerar o link<Icone nome="seta" tamanho={16} />
                  </button>
                </div>
              )}
            </>
          )}

          {e.passo === 2 && (
            <>
              <p className="dgc__dado">Evento salvo: <strong>{evento.nome}</strong></p>
              {!e.link ? (
                <button type="button" className="pf-btn pf-btn--primary dgc__acao" onClick={() => enviar({ tipo: 'gerar' })}>Gerar link da agenda</button>
              ) : (
                <div className="dgc__link">
                  <label htmlFor="dgc-link" className="dgc__rotulo">Link da agenda</label>
                  <div className="dgc__link-linha">
                    <input id="dgc-link" type="text" readOnly className="dgc__link-campo" value={LINK} />
                    <button ref={botaoCopiar} type="button" className="pf-btn pf-btn--ghost dgc__copiar" data-copiado={e.copiado || undefined}
                      onClick={() => enviar({ tipo: 'copiar' })}>
                      {e.copiado ? <><Icone nome="check" tamanho={16} />Copiado</> : <><Icone nome="copiar" tamanho={16} />Copiar</>}
                    </button>
                  </div>
                  <p className="dgc__dica">Endereço fictício: este link não leva a lugar nenhum.</p>
                </div>
              )}
              <span className="pf-sr-only" role="status">{e.copiado ? 'Copiado' : ''}</span>
              {e.link && (
                <div className="dgc__acoes">
                  <button type="button" className="pf-btn pf-btn--primary dgc__acao" onClick={() => enviar({ tipo: 'seguir' })}>
                    Próximo: assinar no Google Calendar<Icone nome="seta" tamanho={16} />
                  </button>
                </div>
              )}
            </>
          )}

          {e.passo === 3 && (
            <>
              <div className="dgc__painel pf-surface">
                <div className="dgc__painel-cabeca">
                  <img src="/marcas/google-calendar.svg" alt="" width={20} height={20} />
                  <p className="dgc__painel-titulo">No Google Calendar</p>
                </div>
                <label htmlFor="dgc-url" className="dgc__rotulo">URL da agenda</label>
                <div className="dgc__link-linha">
                  <input id="dgc-url" type="text" readOnly className="dgc__link-campo" value={e.colado ? LINK : ''} placeholder="Cole o link aqui" />
                  <button type="button" className="pf-btn pf-btn--ghost dgc__colar" onClick={() => enviar({ tipo: 'colar' })}>Colar link</button>
                </div>
                {!e.assinado && (
                  <button type="button" className="pf-btn pf-btn--primary dgc__acao dgc__adicionar" disabled={!e.colado}
                    onClick={() => enviar({ tipo: 'assinar' })}>Adicionar agenda</button>
                )}
                {e.assinado && <p className="dgc__assinado"><Icone nome="check" tamanho={16} />Assinado</p>}
              </div>
              <span className="pf-sr-only" role="status">{e.assinado ? 'Assinado' : ''}</span>
              {e.assinado && (
                <div className="dgc__acoes">
                  <button ref={botaoProximo} type="button" className="pf-btn pf-btn--primary dgc__acao" onClick={() => enviar({ tipo: 'seguir' })}>
                    Ver no celular<Icone nome="seta" tamanho={16} />
                  </button>
                </div>
              )}
            </>
          )}

          {e.passo === 4 && (
            <>
              <div className="dgc__celular" role="group" aria-label="Agenda no celular">
                <p className="dgc__celular-dia">{evento.dia}</p>
                <ul className="dgc__agenda">
                  {itensCelular.map((it) => {
                    const aberto = e.aberto === it.id;
                    return (
                      <li key={it.id} className="dgc__item" data-tipo={it.tipo} data-aberto={aberto || undefined}>
                        <button type="button" className="dgc__item-botao" aria-expanded={aberto} aria-controls={`dgc-detalhe-${it.id}`}
                          onClick={() => enviar({ tipo: 'alternar', id: it.id })}>
                          <span className="dgc__item-titulo">{it.titulo}</span>
                          <span className="dgc__item-quando">{it.horario}{it.nota ? ` · ${it.nota}` : ''}</span>
                          <span className="dgc__item-local">{it.local}</span>
                          {it.id === 'evento' && <span className="dgc__item-check" aria-hidden="true"><Icone nome="check" tamanho={14} /></span>}
                        </button>
                        <dl id={`dgc-detalhe-${it.id}`} className="dgc__detalhe" hidden={!aberto}>
                          {it.campos.map(([rotulo, valor]) => <div key={rotulo}><dt>{rotulo}</dt><dd>{valor}</dd></div>)}
                        </dl>
                      </li>
                    );
                  })}
                </ul>
              </div>
              <p className="dgc__nota">Só consulta. O operador não vê. Dá para desativar o link no Perfil.</p>
              <div className="dgc__fim">
                <Link className="pf-btn pf-btn--primary dgc__acao" to={destino}>{rotuloAcao}<Icone nome="seta" tamanho={16} /></Link>
              </div>
            </>
          )}
      </div>

      <div className="palco__controles">
        <ol className="palco__pontos" aria-label="Progresso da demonstração">
          {ETAPAS.map((p, i) => (
            <li key={p.titulo} className="palco__ponto" aria-current={i + 1 === e.passo ? 'step' : undefined}
              data-estado={i + 1 < e.passo ? 'feito' : i + 1 === e.passo ? 'atual' : 'futuro'}>
              <span className="pf-sr-only">Etapa {i + 1} de {ETAPAS.length}: {p.titulo}</span>
            </li>
          ))}
        </ol>
        <span className="palco__progresso" aria-hidden="true">Etapa {e.passo} de {ETAPAS.length}</span>
        {e.interagiu && (
          <button type="button" className="pf-btn pf-btn--ghost pf-btn--sm palco__recomecar" onClick={() => enviar({ tipo: 'recomecar' })}>Recomeçar</button>
        )}
      </div>
    </div>
  );
}
