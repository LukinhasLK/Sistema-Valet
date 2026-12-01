import { FormEvent, ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { CalendarioAgenda } from './CalendarioAgenda';
import { AgendaGoogleBotao } from '../../compartilhado/AgendaGoogle';
import { CabecalhoPagina } from '../../compartilhado/CabecalhoPagina';
import { dataHora, moeda } from '../../compartilhado/formatos';
import { usePermissoes } from '../../nucleo/estado/auth';
import { Calendario } from '../../compartilhado/Calendario';
import { dataHoraValida, somarHoras } from '../../compartilhado/dataHoraUtil';
import { Dica } from '../../compartilhado/Dica';
import { Icone } from '../../compartilhado/Icone';
import { SeletorDataHora } from '../../compartilhado/SeletorDataHora';
import { useIsMobile } from '../../nucleo/estado/layout';
import { Modal } from '../../compartilhado/Modal';
import { useConsulta } from '../../compartilhado/useConsulta';
import { avisos } from '../../nucleo/estado/aviso';
import { nomeManobrista, useManobristas } from '../../nucleo/estado/manobristas';
import { nomeUnidade, useUnidades } from '../../nucleo/estado/unidades';
import {
  agendaServico, AlteracaoEscala, Escala, Evento, SituacaoEscala, SituacaoEvento,
} from '../../nucleo/servicos/agenda';
import { mensagemDeErro } from '../../nucleo/servicos/api';
import { reagir } from '../../nucleo/servicos/reacoes';
import { AlvoDetalhe, DetalheAgenda } from './DetalheAgenda';
import { FinanceiroEvento } from './FinanceiroEvento';
import { EstadoVazio } from '../../compartilhado/EstadoVazio';
import { CampoSelecao } from '../../compartilhado/CampoSelecao';
import { CampoDinheiro } from '../../compartilhado/CampoDinheiro';
import { faltasEscala, faltasEvento, focarCampo, Faltas } from './validacao-agenda';
import './agenda.scss';

const STATUS_EVENTO: SituacaoEvento[] = ['PLANEJADO', 'CONFIRMADO', 'REALIZADO', 'CANCELADO'];
const STATUS_ESCALA: SituacaoEscala[] = ['PLANEJADA', 'CONFIRMADA', 'REALIZADA', 'CANCELADA'];
const ROTULOS: Record<SituacaoEvento | SituacaoEscala, string> = {
  PLANEJADO: 'Planejado', CONFIRMADO: 'Confirmado', REALIZADO: 'Realizado', CANCELADO: 'Cancelado',
  PLANEJADA: 'Planejada', CONFIRMADA: 'Confirmada', REALIZADA: 'Realizada', CANCELADA: 'Cancelada',
};
const TAMANHO_PAGINA = 50;
const HORAS_FIM_EVENTO = 4;
const HORAS_FIM_ESCALA = 8;
const aparar = <T extends { inicio: string; fim: string }>(v: T): T => ({ ...v, inicio: v.inicio.slice(0, 16), fim: v.fim.slice(0, 16) });
const digitando = (alvo: EventTarget | null) => !!(alvo as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable]');

const quando = (valor: string) => dataHora(valor, 'dd/MM/yyyy HH:mm');
const numeroOuNulo = (texto: string) => (texto === '' ? null : Number(texto));

/** Campo com rótulo e a mensagem do que falta logo abaixo (ligada ao campo por aria-describedby). */
function Campo({ id, rotulo, erro, children }: { id: string; rotulo: string; erro?: string; children: ReactNode }) {
  return (
    <div className="pf-field">
      <label className="pf-label" htmlFor={id}>{rotulo}</label>
      {children}
      {erro && <span id={`${id}-erro`} className="pf-error">{erro}</span>}
    </div>
  );
}

/** Mensagens visíveis (só depois de tentar salvar) e atributos de acessibilidade de cada campo. */
function usarFaltas(faltas: Faltas, mostrar: boolean, prefixo: string) {
  const mapa = new Map(mostrar ? faltas : []);
  const erro = (campo: string) => mapa.get(campo);
  const marcar = (campo: string, base = 'pf-input') => ({
    id: `${prefixo}-${campo}`,
    className: erro(campo) ? `${base} ng-invalid ng-touched` : base,
    'aria-invalid': erro(campo) ? true : undefined,
    'aria-describedby': erro(campo) ? `${prefixo}-${campo}-erro` : undefined,
  });
  return { erro, marcar };
}

/** Eventos e escalas usam a mesma tela; `tipo` vem da rota. */
export default function Agenda({ tipo = 'eventos' }: { tipo?: 'eventos' | 'escalas' }) {
  const verValores = usePermissoes().verValores;
  const unidades = useUnidades((s) => s.unidades);
  const manobristas = useManobristas((s) => s.manobristas);
  const [parametros, setParametros] = useSearchParams();
  // Visualização guardada na URL: calendário (padrão) ou lista.
  const visao = parametros.get('ver') === 'lista' ? 'lista' : 'calendario';
  const trocarVisao = (nova: 'lista' | 'calendario') => setParametros((p) => {
    const n = new URLSearchParams(p);
    if (nova === 'lista') n.set('ver', 'lista'); else n.delete('ver');
    return n;
  }, { replace: true });
  const [versao, setVersao] = useState(0);
  const navegar = useNavigate();
  const isMobile = useIsMobile();
  const [detalhe, setDetalhe] = useState<AlvoDetalhe | null>(null);
  const detalheAtual = useRef<AlvoDetalhe | null>(null);
  detalheAtual.current = detalhe;
  const [fimManual, setFimManual] = useState(false);

  const [unidade, setUnidade] = useState<number | null>(null);
  const [de, setDe] = useState('');
  const [ate, setAte] = useState('');
  const [pagina, setPagina] = useState(0);
  const [eventoEditado, setEventoEditado] = useState<Evento | null>(null);
  const [escalaEditada, setEscalaEditada] = useState<Escala | null>(null);
  const [salvando, setSalvando] = useState(false);
  /** Depois do primeiro "Salvar" com falta, cada campo obrigatório vazio mostra a sua mensagem. */
  const [mostrarFaltas, setMostrarFaltas] = useState(false);
  /** Barra o segundo toque antes do novo render (o estado sozinho chega atrasado). */
  const salvandoRef = useRef(false);
  /** Evento ou escala como estava ao abrir o formulário (para saber se algo foi digitado). */
  const [original, setOriginal] = useState('');
  const [erroForm, setErroForm] = useState('');
  const [historico, setHistorico] = useState<AlteracaoEscala[] | null>(null);
  const [carregandoHistorico, setCarregandoHistorico] = useState(false);
  const [erroHistorico, setErroHistorico] = useState('');
  const [eventosDaUnidade, setEventosDaUnidade] = useState<Evento[]>([]);
  const [consultandoEventos, setConsultandoEventos] = useState(false);
  const [erroEventos, setErroEventos] = useState('');
  const escalaAtual = useRef<Escala | null>(null);
  escalaAtual.current = escalaEditada;

  const filtro = useMemo(() => ({
    ...(unidade ? { unidadeId: unidade } : {}), ...(de ? { de } : {}), ...(ate ? { ate } : {}), pagina,
  }), [unidade, de, ate, pagina]);
  const { consulta, tentarNovamente: recarregar } = useConsulta<(Evento | Escala)[]>(
    (sinal) => (tipo === 'eventos' ? agendaServico.eventos(filtro, sinal) : agendaServico.escalas(filtro, sinal)),
    [tipo, filtro],
  );
  const itens = consulta.tipo === 'pronta' ? consulta.dados : [];

  function filtrar(novaUnidade: number | null, novoDe: string, novoAte: string) {
    setUnidade(novaUnidade);
    setDe(novoDe);
    setAte(novoAte);
    setPagina(0);
  }

  function unidadeInicial(): number | null {
    const ativas = unidades.filter((u) => u.ativa !== false);
    return ativas.find((u) => u.id === unidade)?.id ?? (ativas.length === 1 ? ativas[0].id : null);
  }

  /** `dia`: "Novo evento neste dia" já abre com o horário preenchido (não conta como digitado). */
  function abrirEvento(valor?: Evento, dia?: string) {
    setErroForm('');
    setMostrarFaltas(false);
    setFimManual(!!valor);
    const evento: Evento = valor ? aparar(valor) : {
      unidadeId: unidadeInicial(), inicio: '', fim: '', nome: '', contratante: '', local: '', responsavel: '',
      situacao: 'PLANEJADO', veiculosPrevistos: 0, capacidade: 0, equipePrevista: 0,
      valorContratado: null, despesasPrevistas: null, observacoes: '',
      ...(dia ? { inicio: `${dia}T08:00`, fim: somarHoras(`${dia}T08:00`, HORAS_FIM_EVENTO) } : {}),
    };
    setOriginal(JSON.stringify(evento));
    setEventoEditado(evento);
  }

  async function buscarEventos(escala: Escala) {
    const unidadeId = escala.unidadeId;
    setEventosDaUnidade([]);
    setErroEventos('');
    if (!unidadeId) {
      setConsultandoEventos(false);
      return;
    }
    setConsultandoEventos(true);
    const vigente = () => escalaAtual.current?.unidadeId === unidadeId;
    try {
      const eventos = await agendaServico.eventos({ unidadeId });
      if (vigente()) setEventosDaUnidade(eventos.filter((e) => e.id === escala.eventoId || e.situacao !== 'CANCELADO'));
    } catch (e) {
      if (vigente()) setErroEventos(mensagemDeErro(e));
    } finally {
      if (vigente()) setConsultandoEventos(false);
    }
  }

  function abrirEscala(valor?: Escala, dia?: string) {
    setErroForm('');
    setMostrarFaltas(false);
    setHistorico(null);
    setErroHistorico('');
    setFimManual(!!valor);
    const escala: Escala = valor ? aparar(valor) : {
      unidadeId: unidadeInicial(), eventoId: null, inicio: '', fim: '', responsavel: '', situacao: 'PLANEJADA',
      observacoes: '', manobristaIds: [],
      ...(dia ? { inicio: `${dia}T08:00`, fim: somarHoras(`${dia}T08:00`, HORAS_FIM_ESCALA) } : {}),
    };
    setOriginal(JSON.stringify(escala));
    escalaAtual.current = escala;
    setEscalaEditada(escala);
    void buscarEventos(escala);
  }

  /** "Novo evento/escala neste dia": abre o formulário com o dia já preenchido. */
  function novoNoDia(dia: string) {
    if (tipo === 'eventos') abrirEvento(undefined, dia);
    else abrirEscala(undefined, dia);
  }

  function trocarUnidadeDaEscala(unidadeId: number | null) {
    if (!escalaEditada) return;
    const escala = { ...escalaEditada, unidadeId, eventoId: null };
    escalaAtual.current = escala;
    setEscalaEditada(escala);
    void buscarEventos(escala);
  }

  /** Detalhe de leitura; o ID fica na URL (?detalhe=) para o link poder ser compartilhado. */
  const abrirDetalhe = useCallback((alvo: AlvoDetalhe | null) => {
    setDetalhe(alvo ? { ...alvo, item: aparar(alvo.item as Evento) } as AlvoDetalhe : null);
    setParametros((p) => {
      const n = new URLSearchParams(p);
      if (alvo?.item.id) n.set('detalhe', String(alvo.item.id)); else n.delete('detalhe');
      return n;
    }, { replace: true });
  }, [setParametros]);
  const abrirDoItem = (item: Evento | Escala) => abrirDetalhe('manobristaIds' in item ? { tipo: 'escala', item } : { tipo: 'evento', item });

  // ?detalhe=ID abre o evento ou a escala (links das notificações e entre evento e escala).
  const idDetalhe = Number(parametros.get('detalhe'));
  const tipoAlvo = tipo === 'eventos' ? 'evento' : 'escala';
  useEffect(() => {
    if (!Number.isSafeInteger(idDetalhe) || idDetalhe <= 0) return;
    const atual = detalheAtual.current;
    if (atual && atual.tipo === tipoAlvo && atual.item.id === idDetalhe) return;
    let ativo = true;
    const pedido: Promise<AlvoDetalhe> = tipo === 'eventos'
      ? agendaServico.evento(idDetalhe).then((item) => ({ tipo: 'evento' as const, item }))
      : agendaServico.escala(idDetalhe).then((item) => ({ tipo: 'escala' as const, item }));
    pedido.then((alvo) => { if (ativo) abrirDetalhe(alvo); }).catch((e) => { if (ativo) avisos.erro(e); });
    return () => { ativo = false; };
  }, [idDetalhe, tipo, tipoAlvo, abrirDetalhe]);

  const detalheVisivel = detalhe && detalhe.tipo === tipoAlvo && !eventoEditado && !escalaEditada ? detalhe : null;
  const navegaveis = useMemo(() => (visao === 'lista' ? itens : []), [visao, itens]);
  const indiceDetalhe = detalheVisivel ? navegaveis.findIndex((i) => i.id === detalheVisivel.item.id) : -1;

  // J/K trocam de item no detalhe (só quando a lista está na tela).
  useEffect(() => {
    if (!detalheVisivel || indiceDetalhe < 0) return;
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || digitando(e.target) || document.querySelectorAll('[role=dialog]').length > 1) return;
      const t = e.key.toLowerCase();
      if (t !== 'j' && t !== 'k') return;
      const proximo = navegaveis[indiceDetalhe + (t === 'j' ? 1 : -1)];
      if (proximo) { e.preventDefault(); abrirDoItem(proximo); }
    };
    document.addEventListener('keydown', aoTeclar);
    return () => document.removeEventListener('keydown', aoTeclar);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [detalheVisivel, indiceDetalhe, navegaveis]);

  async function verHistorico(id: number) {
    if (carregandoHistorico) return;
    setCarregandoHistorico(true);
    setErroHistorico('');
    try {
      const registros = await agendaServico.historico(id);
      if (escalaAtual.current?.id === id) setHistorico(registros);
    } catch (e) {
      if (escalaAtual.current?.id === id) setErroHistorico(mensagemDeErro(e));
    } finally {
      setCarregandoHistorico(false);
    }
  }

  async function salvar(evento: FormEvent, valor: Evento | Escala) {
    evento.preventDefault();
    if (salvandoRef.current) return;
    setErroForm('');
    const ehEscala = 'manobristaIds' in valor;
    const faltas = ehEscala ? faltasEscala(valor) : faltasEvento(valor);
    if (faltas.length) {
      // Botão sempre ativo: ao tocar com falta, cada campo diz o que precisa e o foco vai ao primeiro.
      setMostrarFaltas(true);
      setErroForm(faltas.length === 1 ? 'Falta 1 informação: veja o campo destacado.' : `Faltam ${faltas.length} informações: veja os campos destacados.`);
      focarCampo(`${ehEscala ? 'es' : 'ev'}-${faltas[0][0]}`);
      return;
    }
    salvandoRef.current = true;
    setSalvando(true);
    try {
      if ('manobristaIds' in valor) {
        const salva = await agendaServico.salvarEscala(valor);
        setEscalaEditada(null);
        if (valor.id) setDetalhe({ tipo: 'escala', item: aparar(salva ?? valor) });
        avisos.sucesso('Escala salva.');
      } else {
        const salvo = await agendaServico.salvarEvento(valor);
        setEventoEditado(null);
        if (valor.id) setDetalhe({ tipo: 'evento', item: aparar(salvo ?? valor) });
        avisos.sucesso('Evento salvo.');
      }
      recarregar();
      setVersao((v) => v + 1);
    } catch (e) {
      setErroForm(mensagemDeErro(e));
      reagir('erroAoSalvar');
    } finally {
      salvandoRef.current = false;
      setSalvando(false);
    }
  }

  const ev = eventoEditado;
  const alterarEvento = (mudanca: Partial<Evento>) => setEventoEditado((atual) => (atual ? { ...atual, ...mudanca } : atual));
  const campoEv = usarFaltas(ev ? faltasEvento(ev) : [], mostrarFaltas, 'ev');

  const mudarInicioEvento = (inicio: string) => alterarEvento({ inicio, ...(!fimManual && dataHoraValida(inicio) ? { fim: somarHoras(inicio, HORAS_FIM_EVENTO) } : {}) });
  const mudarFimEvento = (fim: string) => { setFimManual(true); alterarEvento({ fim }); };

  const es = escalaEditada;
  const alterarEscala = (mudanca: Partial<Escala>) => setEscalaEditada((atual) => {
    const nova = atual ? { ...atual, ...mudanca } : atual;
    escalaAtual.current = nova;
    return nova;
  });
  const mudarInicioEscala = (inicio: string) => alterarEscala({ inicio, ...(!fimManual && dataHoraValida(inicio) ? { fim: somarHoras(inicio, HORAS_FIM_ESCALA) } : {}) });
  const mudarFimEscala = (fim: string) => { setFimManual(true); alterarEscala({ fim }); };
  const campoEs = usarFaltas(es ? faltasEscala(es) : [], mostrarFaltas, 'es');
  /** Algo foi digitado desde que o formulário abriu (para perguntar antes de descartar). */
  const formularioSujo = !!(ev ?? es) && JSON.stringify(ev ?? es) !== original;
  const fecharEvento = () => { if (!salvandoRef.current) setEventoEditado(null); };
  const fecharEscala = () => { if (!salvandoRef.current) setEscalaEditada(null); };

  return (
    <pf-agenda>
      <div className="pf-page">
        <CabecalhoPagina titulo={tipo === 'eventos' ? 'Eventos' : 'Escalas'}
          subtitulo={tipo === 'eventos' ? 'Planeje a operação e registre as condições do evento.' : 'Organize turnos e profissionais por unidade ou evento.'}>
          {/* Eventos e Escalas só abrem para a gestão, a mesma regra do link da agenda (/api/agenda/link). */}
          <AgendaGoogleBotao />
          {tipo === 'eventos'
            ? <button type="button" className="pf-btn pf-btn--primary" onClick={() => abrirEvento()}><Icone nome="plus" tamanho={17} /> Novo evento</button>
            : <button type="button" className="pf-btn pf-btn--primary" onClick={() => abrirEscala()}><Icone nome="plus" tamanho={17} /> Nova escala</button>}
        </CabecalhoPagina>

        <div className="visoes" role="tablist" aria-label="Visualização">
          <button type="button" role="tab" aria-selected={visao === 'calendario'} className={`visao${visao === 'calendario' ? ' visao--ativa' : ''}`} onClick={() => trocarVisao('calendario')}>
            <Icone nome="eventos" tamanho={15} />Calendário
          </button>
          <button type="button" role="tab" aria-selected={visao === 'lista'} className={`visao${visao === 'lista' ? ' visao--ativa' : ''}`} onClick={() => trocarVisao('lista')}>
            <Icone nome="filtro" tamanho={15} />Lista
          </button>
        </div>

        <div className="pf-filters">
          <label className="pf-field"><span className="pf-label">Unidade</span>
            <CampoSelecao className="pf-select" value={unidade ?? ''} onChange={(e) => filtrar(numeroOuNulo(e.target.value), de, ate)}>
              <option value="">Unidades autorizadas</option>
              {unidades.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
            </CampoSelecao>
          </label>
          {visao === 'lista' && <>
          <label className="pf-field"><span className="pf-label">De</span>
            <Calendario><input className="pf-input" type="date" max={ate || undefined} value={de} onChange={(e) => filtrar(unidade, e.target.value, ate)} /></Calendario>
          </label>
          <label className="pf-field"><span className="pf-label">Até</span>
            <Calendario><input className="pf-input" type="date" min={de || undefined} value={ate} onChange={(e) => filtrar(unidade, de, e.target.value)} /></Calendario>
          </label>
          </>}
        </div>

        {/* Para onde o foco volta quando o botão que abriu um diálogo some (linha excluída, lista recarregada). */}
        <div data-foco-retorno>
          {visao === 'calendario' ? (
            <CalendarioAgenda tipo={tipo} unidade={unidade} versao={versao}
              rotuloSituacao={(item) => ROTULOS[item.situacao]}
              tituloDe={(item) => ('nome' in item ? item.nome : `${item.responsavel}${item.manobristaIds.length ? ` · ${item.manobristaIds.length} na equipe` : ''}`)}
              aoAbrir={(item) => abrirDoItem(item as Evento | Escala)}
              aoCriarNoDia={novoNoDia} />
          ) : consulta.tipo === 'carregando' ? (
            <p className="pf-card agenda-estado" role="status">Carregando agenda…</p>
          ) : consulta.tipo === 'erro' ? (
            <div className="pf-card agenda-estado">
              <p className="pf-error" role="alert">{consulta.mensagem}</p>
              <button type="button" className="pf-btn pf-btn--ghost" onClick={recarregar}>Tentar novamente</button>
            </div>
          ) : !itens.length ? (
            <EstadoVazio ilustracao="calendario" titulo={tipo === 'eventos' ? 'Nenhum evento neste recorte' : 'Nenhuma escala neste recorte'} texto="Ajuste a unidade e as datas ou inclua um novo registro." />
          ) : (
            <div className="lista-agenda">
              {tipo === 'eventos'
                ? (itens as Evento[]).map((e) => (
                  <article key={e.id} className="pf-card agenda-item">
                    <div><span className="pf-badge pf-badge--gray">{ROTULOS[e.situacao]}</span></div>
                    <div><h2>{e.nome}</h2><p>{e.contratante} · {e.local}</p></div>
                    <p>{e.unidadeId === null ? '—' : nomeUnidade(unidades, e.unidadeId)} · {quando(e.inicio)} a {quando(e.fim)}</p>
                    <p>{e.veiculosPrevistos} veículos previstos · {e.equipePrevista} profissionais</p>
                    {verValores && !e.valoresOcultos && e.valorContratado != null && <p>Valor contratado: {moeda(e.valorContratado)}</p>}
                    {verValores && !e.valoresOcultos && e.despesasPrevistas != null && <p>Despesas previstas: {moeda(e.despesasPrevistas)}</p>}
                    {verValores && !e.valoresOcultos && e.valorContratado != null && e.despesasPrevistas != null && <p>Resultado previsto: {moeda(e.valorContratado - e.despesasPrevistas)}</p>}
                    <footer>
                      {verValores && e.id && <FinanceiroEvento id={e.id} nome={e.nome} />}
                      <button type="button" className="pf-btn pf-btn--ghost" onClick={() => abrirDoItem(e)}>Ver detalhes</button>
                    </footer>
                  </article>
                ))
                : (itens as Escala[]).map((s) => (
                  <article key={s.id} className="pf-card agenda-item">
                    <div><span className="pf-badge pf-badge--gray">{ROTULOS[s.situacao]}</span></div>
                    <div><h2>{s.unidadeId === null ? '—' : nomeUnidade(unidades, s.unidadeId)}</h2><p>Responsável: {s.responsavel}</p></div>
                    <p>{quando(s.inicio)} a {quando(s.fim)}</p>
                    <p>{s.manobristaIds.map((id) => nomeManobrista(manobristas, id)).join(', ')}</p>
                    <footer><button type="button" className="pf-btn pf-btn--ghost" onClick={() => abrirDoItem(s)}>Ver detalhes</button></footer>
                  </article>
                ))}
            </div>
          )}

          {visao === 'lista' && (pagina > 0 || itens.length === TAMANHO_PAGINA) && (
            <footer aria-label="Paginação">
              <button type="button" className="pf-btn pf-btn--ghost" disabled={!pagina || consulta.tipo === 'carregando'} onClick={() => setPagina(pagina - 1)}>Anterior</button>
              <span>Página {pagina + 1}</span>
              <button type="button" className="pf-btn pf-btn--ghost" disabled={itens.length < TAMANHO_PAGINA || consulta.tipo === 'carregando'} onClick={() => setPagina(pagina + 1)}>Próxima</button>
            </footer>
          )}
        </div>
      </div>

      {detalheVisivel && (
        <DetalheAgenda alvo={detalheVisivel} aoFechar={() => abrirDetalhe(null)}
          aoEditar={() => (detalheVisivel.tipo === 'evento' ? abrirEvento(detalheVisivel.item) : abrirEscala(detalheVisivel.item))}
          aoAbrirEvento={(id) => navegar(`/app/eventos?detalhe=${id}`)} aoAbrirEscala={(id) => navegar(`/app/escalas?detalhe=${id}`)}
          cabecalho={!isMobile && indiceDetalhe >= 0 && (
            <>
              <Dica texto="Anterior" atalho="K" lado="bottom">
                <button type="button" className="sheet__nav" aria-label="Anterior" disabled={indiceDetalhe <= 0}
                  onClick={() => abrirDoItem(navegaveis[indiceDetalhe - 1])}><span className="agenda-seta-cima"><Icone nome="abrir" tamanho={17} /></span></button>
              </Dica>
              <Dica texto="Próximo" atalho="J" lado="bottom">
                <button type="button" className="sheet__nav" aria-label="Próximo" disabled={indiceDetalhe >= navegaveis.length - 1}
                  onClick={() => abrirDoItem(navegaveis[indiceDetalhe + 1])}><Icone nome="abrir" tamanho={17} /></button>
              </Dica>
            </>
          )} />
      )}

      {ev && (
        <Modal largo titulo={ev.id ? 'Editar evento' : 'Novo evento'} aoFechar={fecharEvento} sujo={formularioSujo}>
          <form onSubmit={(e) => salvar(e, ev)} noValidate>
            <p className="secundario">Todos os campos são obrigatórios, menos os marcados como opcionais.</p>
            <div className="grade">
              <Campo id="ev-nome" rotulo="Nome" erro={campoEv.erro('nome')}>
                <input {...campoEv.marcar('nome')} name="nome" required maxLength={120} value={ev.nome} onChange={(e) => alterarEvento({ nome: e.target.value })} />
              </Campo>
              <Campo id="ev-contratante" rotulo="Contratante" erro={campoEv.erro('contratante')}>
                <input {...campoEv.marcar('contratante')} name="contratante" required maxLength={120} value={ev.contratante} onChange={(e) => alterarEvento({ contratante: e.target.value })} />
              </Campo>
              <Campo id="ev-local" rotulo="Local" erro={campoEv.erro('local')}>
                <input {...campoEv.marcar('local')} name="local" required maxLength={200} value={ev.local} onChange={(e) => alterarEvento({ local: e.target.value })} />
              </Campo>
              <Campo id="ev-unidade" rotulo="Unidade responsável" erro={campoEv.erro('unidade')}>
                <CampoSelecao {...campoEv.marcar('unidade', 'pf-select')} name="unidade" required value={ev.unidadeId ?? ''} onChange={(e) => alterarEvento({ unidadeId: numeroOuNulo(e.target.value) })}>
                  <option value="" disabled>Selecione</option>
                  {unidades.map((u) => <option key={u.id} value={u.id} disabled={u.ativa === false && u.id !== ev.unidadeId}>{u.nome}</option>)}
                </CampoSelecao>
              </Campo>
            </div>
            <div className="datas">
              <SeletorDataHora id="ev-inicio" rotulo="Início" name="inicio" obrigatorio valor={ev.inicio} aoMudar={mudarInicioEvento}
                invalido={!!campoEv.erro('inicio')} mensagem={campoEv.erro('inicio')} />
              <SeletorDataHora id="ev-fim" rotulo="Fim" name="fim" obrigatorio valor={ev.fim} aoMudar={mudarFimEvento}
                referenciaInicio={ev.inicio} sugerido={!fimManual} horasSugeridas={HORAS_FIM_EVENTO}
                invalido={!!campoEv.erro('fim')} mensagem={campoEv.erro('fim')} />
            </div>
            <div className="grade">
              <Campo id="ev-responsavel" rotulo="Responsável" erro={campoEv.erro('responsavel')}>
                <input {...campoEv.marcar('responsavel')} name="responsavel" required maxLength={100} value={ev.responsavel} onChange={(e) => alterarEvento({ responsavel: e.target.value })} />
              </Campo>
              <Campo id="ev-situacao" rotulo="Situação" erro={campoEv.erro('situacao')}>
                <CampoSelecao {...campoEv.marcar('situacao', 'pf-select')} name="situacao" required value={ev.situacao} onChange={(e) => alterarEvento({ situacao: e.target.value as SituacaoEvento })}>
                  {STATUS_EVENTO.map((s) => <option key={s} value={s}>{ROTULOS[s]}</option>)}
                </CampoSelecao>
              </Campo>
              <Campo id="ev-veiculos" rotulo="Veículos previstos" erro={campoEv.erro('veiculos')}>
                <input {...campoEv.marcar('veiculos')} name="veiculos" type="number" inputMode="numeric" min={0} step={1} required value={ev.veiculosPrevistos ?? ''}
                  onChange={(e) => alterarEvento({ veiculosPrevistos: numeroOuNulo(e.target.value) as number })} />
              </Campo>
              <Campo id="ev-capacidade" rotulo="Capacidade" erro={campoEv.erro('capacidade')}>
                <input {...campoEv.marcar('capacidade')} name="capacidade" type="number" inputMode="numeric" min={0} step={1} required value={ev.capacidade ?? ''}
                  onChange={(e) => alterarEvento({ capacidade: numeroOuNulo(e.target.value) as number })} />
              </Campo>
              <Campo id="ev-equipe" rotulo="Equipe prevista" erro={campoEv.erro('equipe')}>
                <input {...campoEv.marcar('equipe')} name="equipe" type="number" inputMode="numeric" min={0} step={1} required value={ev.equipePrevista ?? ''}
                  onChange={(e) => alterarEvento({ equipePrevista: numeroOuNulo(e.target.value) as number })} />
              </Campo>
              {verValores && (
                <>
                  <CampoDinheiro id="ev-valor" name="valor" rotulo="Valor contratado (opcional)" erro={campoEv.erro('valor')}
                    valor={ev.valorContratado == null ? '' : String(ev.valorContratado)}
                    aoMudar={(t) => alterarEvento({ valorContratado: t === '' ? null : Number(t) })} />
                  <CampoDinheiro id="ev-despesas" name="despesas" rotulo="Despesas previstas (opcional)" erro={campoEv.erro('despesas')}
                    valor={ev.despesasPrevistas == null ? '' : String(ev.despesasPrevistas)}
                    aoMudar={(t) => alterarEvento({ despesasPrevistas: t === '' ? null : Number(t) })} />
                </>
              )}
            </div>
            <p className="secundario">Use o horário de São Paulo.{verValores && ' Valores informados aqui servem ao planejamento do evento.'}</p>
            <Campo id="ev-observacoes" rotulo="Observações (opcional)">
              <textarea className="pf-input" id="ev-observacoes" name="observacoes" rows={3} maxLength={1000} value={ev.observacoes} onChange={(e) => alterarEvento({ observacoes: e.target.value })} />
            </Campo>
            {erroForm && <p className="pf-error" role="alert">{erroForm}</p>}
            <footer>
              <button type="button" className="pf-btn pf-btn--ghost" disabled={salvando} onClick={fecharEvento}>Voltar</button>
              <button type="submit" className="pf-btn pf-btn--primary" disabled={salvando} aria-busy={salvando || undefined}>{salvando ? 'Salvando…' : 'Salvar evento'}</button>
            </footer>
          </form>
        </Modal>
      )}

      {es && (
        <Modal largo titulo={es.id ? 'Editar escala' : 'Nova escala'} aoFechar={fecharEscala} sujo={formularioSujo}>
          <form onSubmit={(e) => salvar(e, es)} noValidate>
            <p className="secundario">Todos os campos são obrigatórios, menos os marcados como opcionais.</p>
            <div className="grade">
              <Campo id="es-unidade" rotulo="Unidade" erro={campoEs.erro('unidade')}>
                <CampoSelecao {...campoEs.marcar('unidade', 'pf-select')} name="unidade" required value={es.unidadeId ?? ''} onChange={(e) => trocarUnidadeDaEscala(numeroOuNulo(e.target.value))}>
                  <option value="" disabled>Selecione</option>
                  {unidades.map((u) => <option key={u.id} value={u.id} disabled={u.ativa === false && u.id !== es.unidadeId}>{u.nome}</option>)}
                </CampoSelecao>
              </Campo>
              <Campo id="es-evento" rotulo="Evento (opcional)">
                <CampoSelecao id="es-evento" className="pf-select" name="evento" value={es.eventoId ?? ''} disabled={consultandoEventos || !es.unidadeId}
                  onChange={(e) => alterarEscala({ eventoId: numeroOuNulo(e.target.value) })}>
                  <option value="">Sem evento vinculado</option>
                  {eventosDaUnidade.map((evento) => <option key={evento.id} value={evento.id}>{evento.nome}</option>)}
                  {es.eventoId && !eventosDaUnidade.length && <option value={es.eventoId}>Evento #{es.eventoId}</option>}
                </CampoSelecao>
              </Campo>
            </div>
            <div className="datas">
              <SeletorDataHora id="es-inicio" rotulo="Início" name="inicio" obrigatorio valor={es.inicio} aoMudar={mudarInicioEscala}
                invalido={!!campoEs.erro('inicio')} mensagem={campoEs.erro('inicio')} />
              <SeletorDataHora id="es-fim" rotulo="Fim" name="fim" obrigatorio valor={es.fim} aoMudar={mudarFimEscala}
                referenciaInicio={es.inicio} sugerido={!fimManual} horasSugeridas={HORAS_FIM_ESCALA}
                invalido={!!campoEs.erro('fim')} mensagem={campoEs.erro('fim')} />
            </div>
            <div className="grade">
              <Campo id="es-responsavel" rotulo="Responsável" erro={campoEs.erro('responsavel')}>
                <input {...campoEs.marcar('responsavel')} name="responsavel" required maxLength={100} value={es.responsavel} onChange={(e) => alterarEscala({ responsavel: e.target.value })} />
              </Campo>
              <Campo id="es-situacao" rotulo="Situação" erro={campoEs.erro('situacao')}>
                <CampoSelecao {...campoEs.marcar('situacao', 'pf-select')} name="situacao" required value={es.situacao} onChange={(e) => alterarEscala({ situacao: e.target.value as SituacaoEscala })}>
                  {STATUS_ESCALA.map((s) => <option key={s} value={s}>{ROTULOS[s]}</option>)}
                </CampoSelecao>
              </Campo>
            </div>
            {erroEventos && <p className="pf-error" role="alert">{erroEventos}</p>}
            <fieldset id="es-manobristas" className={`papeis${campoEs.erro('manobristas') ? ' papeis--invalido' : ''}`}
              aria-invalid={campoEs.erro('manobristas') ? true : undefined}
              aria-describedby={campoEs.erro('manobristas') ? 'es-manobristas-erro' : undefined}>
              <legend className="pf-label">Manobristas</legend>
              {manobristas.length ? manobristas.map((m) => (m.ativo !== false || es.manobristaIds.includes(m.id)) && (
                <label key={m.id}>
                  <input type="checkbox" checked={es.manobristaIds.includes(m.id)}
                    onChange={(e) => alterarEscala({ manobristaIds: e.target.checked ? [...es.manobristaIds, m.id] : es.manobristaIds.filter((x) => x !== m.id) })} />
                  {' '}{m.nome}
                </label>
              )) : <p>Cadastre os manobristas antes de montar a escala.</p>}
              {campoEs.erro('manobristas') && <span id="es-manobristas-erro" className="pf-error">{campoEs.erro('manobristas')}</span>}
            </fieldset>
            <Campo id="es-observacoes" rotulo="Observações ou motivo da substituição (opcional)">
              <textarea className="pf-input" id="es-observacoes" name="observacoes" rows={3} maxLength={1000} value={es.observacoes} onChange={(e) => alterarEscala({ observacoes: e.target.value })} />
            </Campo>
            {erroForm && <p className="pf-error" role="alert">{erroForm}</p>}
            {es.id && (
              <div className="historico">
                <div>
                  <button type="button" className="pf-btn pf-btn--ghost" disabled={carregandoHistorico} onClick={() => verHistorico(es.id!)}>
                    {carregandoHistorico ? 'Carregando…' : 'Consultar alterações'}
                  </button>
                </div>
                {erroHistorico && <p className="pf-error" role="alert">{erroHistorico}</p>}
                {historico && (
                  <ul>
                    {historico.length ? historico.map((r) => (
                      <li key={r.id}>{dataHora(r.registradoEm, 'dd/MM/yyyy HH:mm', '-0300')} · {r.ator} · {ROTULOS[r.situacao]}</li>
                    )) : <li>Nenhuma mudança registrada.</li>}
                  </ul>
                )}
              </div>
            )}
            <footer>
              <button type="button" className="pf-btn pf-btn--ghost" disabled={salvando} onClick={fecharEscala}>Voltar</button>
              <button type="submit" className="pf-btn pf-btn--primary" disabled={salvando} aria-busy={salvando || undefined}>{salvando ? 'Salvando…' : 'Salvar escala'}</button>
            </footer>
          </form>
        </Modal>
      )}
    </pf-agenda>
  );
}
