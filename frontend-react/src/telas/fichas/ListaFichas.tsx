import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { BarraFiltros, FiltroPilula } from '../../compartilhado/BarraFiltros';
import { CabecalhoPagina } from '../../compartilhado/CabecalhoPagina';
import { CartaoKpi } from '../../compartilhado/CartaoKpi';
import { Confirmar } from '../../compartilhado/Confirmar';
import { Dica } from '../../compartilhado/Dica';
import { EstadoVazio } from '../../compartilhado/EstadoVazio';
import { dataBr, dataHora, moeda, numero } from '../../compartilhado/formatos';
import { Icone } from '../../compartilhado/Icone';
import { Modal } from '../../compartilhado/Modal';
import { pulso } from '../../compartilhado/movimento';
import { PerdidinhoDiz } from '../../compartilhado/perdidinho/PerdidinhoDiz';
import { Paginacao, usePaginar } from '../../compartilhado/Paginacao';
import { IconeSituacao, Situacao } from '../../compartilhado/Situacao';
import { lerFiltro, useFiltrosUrl } from '../../compartilhado/useFiltrosUrl';
import { DicaContextual } from '../../layout/TourGuiado';
import { ErroHttp, mensagemDeErro } from '../../nucleo/servicos/api';
import { useNivel, usePermissoes } from '../../nucleo/estado/auth';
import { avisos } from '../../nucleo/estado/aviso';
import { useDespesas } from '../../nucleo/estado/despesas';
import { anosDisponiveis, filtrarFichas, fichasServico, periodoReferencia, resumirFichas, useFichas } from '../../nucleo/estado/fichas';
import { useIsMobile } from '../../nucleo/estado/layout';
import { nomeManobrista, useManobristas } from '../../nucleo/estado/manobristas';
import { nomeUnidade, useUnidades } from '../../nucleo/estado/unidades';
import { AcaoFicha, Ficha, MODALIDADES_CUSTO, RegistroFicha, SituacaoFicha, valoresOcultos } from '../../nucleo/modelos';
import { calcLiquidoCartao, calcTaxaDescontada, calcTotalDespesas, calcTotalDiarias } from '../../nucleo/servicos/calc';
import { falaEventos, useFalaEvento } from '../../nucleo/servicos/falas-estado';
import { fichaForaDoPadrao, textoForaDoPadrao } from '../../nucleo/servicos/falas-mes';
import { notificacoesServico } from '../../nucleo/servicos/notificacoes';
import { MESES, TODAS_UNIDADES } from '../../nucleo/servicos/periodo';
import { podeAcessar } from '../../nucleo/servicos/permissoes';
import { recadoDiasFichas } from '../../nucleo/servicos/permissoes-perfil';
import { reagir } from '../../nucleo/servicos/reacoes';
import { agruparFichas, diaCurto, GrupoFichas, ModoAgrupar, MODOS_AGRUPAR, situacaoDe } from './agrupar';
import { CorrigirDataDialogo } from './CorrigirDataDialogo';
import { FichaPapel } from './FichaPapel';
import { reduzido, TRANSICAO } from '../../compartilhado/movimento';
import './fichas-list.scss';

const ROTULOS: Record<AcaoFicha, string> = {
  ENVIAR: 'Enviar para conferência', FECHAR: 'Confirmar fechamento',
  DEVOLVER: 'Devolver para edição', REABRIR: 'Reabrir ficha',
};
const EVENTOS: Record<string, string> = {
  CRIAR: 'Registrou a ficha', ALTERAR: 'Alterou a ficha', CANCELAR: 'Cancelou a ficha',
  ENVIAR: 'Enviou para conferência', FECHAR: 'Fechou a ficha',
  DEVOLVER: 'Devolveu para edição', REABRIR: 'Reabriu a ficha', CORRIGIR_DATA: 'Data corrigida', DIVERGENCIA: 'Sinalizou divergência financeira',
};
const SITUACOES: (SituacaoFicha | 'TODAS')[] = ['TODAS', 'PRONTA', 'EM_EDICAO', 'FECHADA', 'CANCELADA'];
const ROTULO_SITUACAO_FILTRO: Record<SituacaoFicha | 'TODAS', string> = {
  TODAS: 'Todas', PRONTA: 'Pronta para conferência', EM_EDICAO: 'Em edição', FECHADA: 'Fechada', CANCELADA: 'Cancelada',
};
const ROTULO_AGRUPAR: Record<ModoAgrupar, string> = { situacao: 'Situação', dia: 'Dia', nenhum: 'Sem grupos' };
const ETAPAS: { situacao: SituacaoFicha; rotulo: string }[] = [
  { situacao: 'EM_EDICAO', rotulo: 'Em edição' },
  { situacao: 'PRONTA', rotulo: 'Conferência' },
  { situacao: 'FECHADA', rotulo: 'Fechada' },
];

/** Quanto o recado "Ficha lançada… Bom trabalho!" fica à vista. */
export const RECADO_MS = 6000;

const emEdicao = (ficha: Ficha) => !ficha.situacao || ficha.situacao === 'EM_EDICAO';
const classeSaldo = (valor: number) => (valor < 0 ? 'pf-money--neg' : 'pf-money--pos');
const digitando = (alvo: EventTarget | null) => !!(alvo as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable]');

/** Faixa de tickets da ficha, como no talão: "#1000 → #1040". */
function Tickets({ ficha }: { ficha: Ficha }) {
  return (
    <span className="tickets">
      <span className="tickets__faixa">#{ficha.fichaInicio} → #{ficha.fichaFim}</span>
      {ficha.fichasCanceladas > 0 && <span className="tickets__canc">{ficha.fichasCanceladas} canc.</span>}
    </span>
  );
}

function Turno({ ficha }: { ficha: Ficha }) {
  const dia = ficha.turno === 'dia';
  return (
    <span className={`turno turno--${ficha.turno}`}>
      <Icone nome={dia ? 'dia' : 'noite'} tamanho={13} />
      {dia ? 'Dia' : 'Noite'}
    </span>
  );
}

export default function ListaFichas() {
  const isMobile = useIsMobile();
  const navegar = useNavigate();
  const nivel = useNivel();
  const permissoes = usePermissoes();
  const todas = useFichas((s) => s.fichas);
  const despesas = useDespesas((s) => s.despesas);
  const unidades = useUnidades((s) => s.unidades);
  const manobristas = useManobristas((s) => s.manobristas);
  const anos = useMemo(() => anosDisponiveis(todas, despesas), [todas, despesas]);
  const podeEditar = podeAcessar(nivel, 'fichas/:id/editar', permissoes);
  const podeLancar = podeAcessar(nivel, 'fichas/nova');
  const ehProprietario = nivel === 'Proprietário';
  /** Gerente/operador sem nenhuma unidade liberada: não há o que lançar nem ver; explica o caminho. */
  const semUnidade = (nivel === 'Gerente' || nivel === 'Operador') && !unidades.some((u) => u.ativa !== false);
  const [parametros, setParametros] = useSearchParams();
  const referencia = useMemo(() => periodoReferencia(todas), [todas]);

  // Filtros na URL: o link copiado abre a mesma lista.
  const filtros = useFiltrosUrl({
    busca: { padrao: '', ler: lerFiltro.texto },
    mes: { padrao: referencia.mes, ler: lerFiltro.inteiro(0, 12) },
    ano: { padrao: referencia.ano, ler: (b: string) => { const n = Number(b); return anos.includes(n) ? n : undefined; } },
    unidadeId: { padrao: TODAS_UNIDADES, ler: (b: string) => { const n = Number(b); return unidades.some((u) => u.id === n) ? n : undefined; } },
    manobristaId: { padrao: null as number | null, ler: lerFiltro.idOuNulo },
    situacao: { padrao: 'TODAS' as SituacaoFicha | 'TODAS', ler: lerFiltro.opcao(SITUACOES) },
    agrupar: { padrao: 'situacao' as ModoAgrupar, ler: lerFiltro.opcao(MODOS_AGRUPAR) },
    /** `antigas`: a mais antiga primeiro (link da fala do Perdidinho sobre fichas esperando conferência). */
    ordem: { padrao: 'recentes' as 'recentes' | 'antigas', ler: lerFiltro.opcao(['recentes', 'antigas'] as const) },
  });
  const { busca, mes, ano, unidadeId, manobristaId, situacao, agrupar, ordem } = filtros.valores;
  const filtrosAtivos = filtros.ativos - (agrupar !== 'situacao' ? 1 : 0) - (ordem !== 'recentes' ? 1 : 0);

  const fichas = useMemo(
    () => filtrarFichas(todas, { mes, ano, unidadeId, busca }, (id) => nomeUnidade(unidades, id))
      .filter((ficha) => manobristaId === null || ficha.manobristas.some((linha) => linha.manobristaId === manobristaId))
      .filter((ficha) => situacao === 'TODAS' || situacaoDe(ficha) === situacao)
      .sort((a, b) => (ordem === 'antigas' ? a.data.localeCompare(b.data) || a.id - b.id : 0)),
    [todas, mes, ano, unidadeId, busca, unidades, manobristaId, situacao, ordem],
  );
  const grupos = useMemo(() => agruparFichas(fichas, agrupar), [fichas, agrupar]);
  const ordenadas = useMemo(() => grupos.flatMap((g) => g.fichas), [grupos]);
  const paginacao = usePaginar(ordenadas);
  const resumo = useMemo(() => resumirFichas(fichas), [fichas]);
  /** Perfil sem "ver valores" (ou ficha que chegou sem dinheiro): some o que é faturamento e resultado, sem R$ 0,00 falso. */
  const semDinheiro = !permissoes.verValores || fichas.some(valoresOcultos);
  const recadoDias = recadoDiasFichas(permissoes.diasFichasPassadas);
  /** Dinheiro de uma ficha, ou "—" quando está oculto para este perfil. */
  const dinheiroDe = (ficha: Ficha, valor: number | null | undefined) => (valoresOcultos(ficha) ? '—' : moeda(valor));
  const custoManobrista = useMemo(
    () => calcTotalDiarias(fichas.flatMap((ficha) => ficha.manobristas.filter((linha) => linha.manobristaId === manobristaId))),
    [fichas, manobristaId],
  );

  // Grupos da página atual (o cabeçalho mostra o total do grupo inteiro).
  const gruposDaPagina = useMemo(() => {
    const visiveis = new Set(paginacao.visiveis.map((f) => f.id));
    return grupos.map((g) => ({ ...g, fichasPagina: g.fichas.filter((f) => visiveis.has(f.id)) })).filter((g) => g.fichasPagina.length);
  }, [grupos, paginacao.visiveis]);

  const [recolhidos, setRecolhidos] = useState<Set<string>>(new Set());
  const alternarGrupo = (chave: string) => setRecolhidos((r) => {
    const novo = new Set(r);
    if (novo.has(chave)) novo.delete(chave); else novo.add(chave);
    return novo;
  });
  const navegaveis = useMemo(
    () => gruposDaPagina.flatMap((g) => (recolhidos.has(g.chave) ? [] : g.fichasPagina)),
    [gruposDaPagina, recolhidos],
  );

  const [cursor, setCursor] = useState<number | null>(null);
  const [detalhe, setDetalhe] = useState<Ficha | null>(null);
  const [paraExcluir, setParaExcluir] = useState<Ficha | null>(null);
  /** Proprietário: ficha cuja data está sendo corrigida / exclusão barrada por diárias reconhecidas. */
  const [corrigindo, setCorrigindo] = useState<Ficha | null>(null);
  const [exclusaoBarrada, setExclusaoBarrada] = useState<{ ficha: Ficha; mensagem: string } | null>(null);
  const [acao, setAcao] = useState<AcaoFicha | null>(null);
  const [justificativa, setJustificativa] = useState('');
  const [indicandoDivergencia, setIndicandoDivergencia] = useState(false);
  const [alterando, setAlterando] = useState(false);
  /** O servidor confirmou o fechamento: o canhoto rasga antes de voltar ao detalhe. */
  const [rasgando, setRasgando] = useState(false);
  const [consultandoHistorico, setConsultandoHistorico] = useState(false);
  const [historico, setHistorico] = useState<RegistroFicha[] | null>(null);
  const detalheAtual = useRef<Ficha | null>(null);
  detalheAtual.current = detalhe;
  const focoEtapa = useRef<HTMLElement | null>(null);
  const acoesDaFicha = useRef<HTMLDivElement>(null);
  const seloSituacao = useRef<HTMLDivElement>(null);
  const lista = useRef<HTMLDivElement>(null);
  const [pedidoFoco, setPedidoFoco] = useState(0);

  // Fala 12: ficha nova lançada (vale por 10 min; fechável).
  const lancada = useFalaEvento((s) => s.fichaLancada);
  const recado = useMemo(() => {
    if (!lancada || Date.now() - lancada.em > 10 * 60_000) return null;
    const unidade = unidades.find((u) => u.id === lancada.unidadeId)?.nome;
    if (!unidade) return null;
    return `Ficha de ${unidade} lançada: ${lancada.carros} ${lancada.carros === 1 ? 'carro' : 'carros'}. Bom trabalho!`;
  }, [lancada, unidades]);

  const [recadoPausado, setRecadoPausado] = useState(false);
  /** Fechado pela pessoa: o foco (que estava no botão Fechar) vai para a lista, não se perde no topo da página. */
  const fecharRecado = useCallback(() => {
    const tinhaFoco = !!document.activeElement?.closest('.recado-lancada');
    falaEventos.limparFichaLancada();
    setRecadoPausado(false);
    if (tinhaFoco && lista.current) {
      lista.current.tabIndex = -1;
      lista.current.focus({ preventScroll: true });
    }
  }, []);

  // O recado some sozinho em ~6 s (o único retorno do lançamento). Com o ponteiro ou o foco nele, espera a pessoa terminar de ler.
  useEffect(() => {
    if (!recado || recadoPausado) return;
    const espera = setTimeout(falaEventos.limparFichaLancada, RECADO_MS);
    return () => clearTimeout(espera);
  }, [recado, recadoPausado]);

  // Fala 7: ficha PRONTA com muito menos carros que o habitual (mesmo dia da semana, unidade e turno), no detalhe da conferência.
  const foraDoPadrao = useMemo(
    () => (detalhe && podeEditar && situacaoDe(detalhe) === 'PRONTA' ? fichaForaDoPadrao(detalhe, todas) : null),
    [detalhe, podeEditar, todas],
  );

  // Leva o foco à etapa aberta (ou às ações) depois que ela aparece na tela.
  useEffect(() => {
    if (pedidoFoco) (focoEtapa.current ?? acoesDaFicha.current)?.focus({ preventScroll: acao === 'FECHAR' });
  }, [pedidoFoco, acao]);

  // No fechamento, a ficha de papel fica no fim do painel: rola até ela ao abrir a etapa e de novo
  // no carimbo, para o rasgo e o Perdidinho orgulhoso acontecerem à vista.
  useEffect(() => {
    if (acao !== 'FECHAR') return;
    const quadro = requestAnimationFrame(() => {
      document.querySelector('pf-ficha-papel')?.scrollIntoView({ block: 'center', behavior: reduzido() ? 'auto' : 'smooth' });
    });
    return () => cancelAnimationFrame(quadro);
  }, [acao, rasgando]);

  const abrirDetalhe = useCallback((ficha: Ficha | null) => {
    setDetalhe(ficha);
    setAcao(null);
    setRasgando(false);
    setIndicandoDivergencia(false);
    setJustificativa('');
    setHistorico(null);
    // ?detalhe=ID na URL: o link da ficha aberta pode ser compartilhado.
    setParametros((p) => {
      const novos = new URLSearchParams(p);
      if (ficha) novos.set('detalhe', String(ficha.id)); else novos.delete('detalhe');
      return novos;
    }, { replace: true });
  }, [setParametros]);

  // ?detalhe=ID abre a ficha (links das notificações, do painel e da paleta de comandos).
  const idDetalhe = Number(parametros.get('detalhe'));
  const pedeCorrecao = useRef(false);
  pedeCorrecao.current = !!parametros.get('corrigir');
  useEffect(() => {
    if (!Number.isSafeInteger(idDetalhe) || idDetalhe <= 0 || detalheAtual.current?.id === idDetalhe) return;
    let ativo = true;
    fichasServico.detalhe(idDetalhe).then((f) => {
      if (!ativo) return;
      abrirDetalhe(f);
      // ?corrigir=1: vindo da edição barrada por diárias reconhecidas.
      if (ehProprietario && f.situacao !== 'CANCELADA' && pedeCorrecao.current) setCorrigindo(f);
      setParametros((p) => { const n = new URLSearchParams(p); n.delete('corrigir'); return n; }, { replace: true });
    }).catch((e) => { if (ativo) avisos.erro(e); });
    return () => { ativo = false; };
  }, [idDetalhe, abrirDetalhe, ehProprietario, setParametros]);

  // Atalhos da lista: J/K percorrem, Enter abre, N cria (estilo Linear). No detalhe, J/K trocam de ficha.
  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || digitando(e.target) || paraExcluir || corrigindo || exclusaoBarrada) return;
      const tecla = e.key.toLowerCase();
      if (detalheAtual.current) {
        if (tecla !== 'j' && tecla !== 'k') return;
        if (acao || indicandoDivergencia) return;
        const i = navegaveis.findIndex((f) => f.id === detalheAtual.current?.id);
        const proxima = navegaveis[i + (tecla === 'j' ? 1 : -1)];
        if (proxima) { e.preventDefault(); setCursor(navegaveis.indexOf(proxima)); abrirDetalhe(proxima); }
        return;
      }
      if (document.querySelector('[role=dialog]')) return;
      if (tecla === 'j' || tecla === 'arrowdown') {
        if (tecla === 'arrowdown' && cursor === null) return;
        e.preventDefault();
        setCursor((c) => Math.min((c ?? -1) + 1, navegaveis.length - 1));
      } else if (tecla === 'k' || (tecla === 'arrowup' && cursor !== null)) {
        e.preventDefault();
        setCursor((c) => Math.max((c ?? 1) - 1, 0));
      } else if (tecla === 'enter' && cursor !== null && navegaveis[cursor]) {
        e.preventDefault();
        abrirDetalhe(navegaveis[cursor]);
      } else if (tecla === 'escape' && cursor !== null) {
        setCursor(null);
      } else if (tecla === 'n' && podeLancar) {
        e.preventDefault();
        navegar('/app/fichas/nova');
      }
    };
    document.addEventListener('keydown', aoTeclar);
    return () => document.removeEventListener('keydown', aoTeclar);
  }, [navegaveis, cursor, acao, indicandoDivergencia, paraExcluir, corrigindo, exclusaoBarrada, podeLancar, navegar, abrirDetalhe]);

  useEffect(() => setCursor(null), [fichas, paginacao.pagina]);
  useEffect(() => {
    if (cursor === null) return;
    lista.current?.querySelector<HTMLElement>(`[data-cursor="${cursor}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [cursor]);

  function prepararAcao(etapa: AcaoFicha | 'DIVERGENCIA' | null) {
    setAcao(etapa === 'DIVERGENCIA' ? null : etapa);
    setIndicandoDivergencia(etapa === 'DIVERGENCIA');
    setJustificativa('');
    setPedidoFoco((n) => n + 1);
  }

  async function sinalizarDivergencia() {
    const motivo = justificativa.trim();
    if (!detalhe || !motivo || alterando) return;
    setAlterando(true);
    try {
      await notificacoesServico.divergencia(detalhe.id, motivo);
      prepararAcao(null);
      setHistorico(null);
      notificacoesServico.atualizarContador();
      avisos.sucesso('Divergência sinalizada.');
    } catch (erro) {
      avisos.erro(erro);
    } finally {
      setAlterando(false);
    }
  }

  async function registrarTransicao() {
    const ficha = detalhe;
    if (!ficha || !acao || alterando) return;
    setAlterando(true);
    try {
      const atual = await fichasServico.transicao(ficha.id, acao, justificativa.trim() || undefined);
      if (acao === 'FECHAR') {
        // O momento do fechamento: o canhoto se destaca e a ficha é carimbada.
        setRasgando(true);
        await new Promise((fim) => setTimeout(fim, reduzido() ? 600 : 1800)); // dá tempo de ver o carimbo e o Perdidinho orgulhoso
      }
      if (detalheAtual.current?.id === ficha.id) {
        abrirDetalhe(atual);
        setPedidoFoco((n) => n + 1);
        requestAnimationFrame(() => { if (seloSituacao.current) pulso(seloSituacao.current); });
      }
      avisos.sucesso(acao === 'FECHAR' ? 'Ficha fechada.' : 'Situação da ficha atualizada.');
      // Fechada ou devolvida, a ficha não está mais "aguardando fechamento": o aviso sai da gaveta.
      if (acao === 'FECHAR' || acao === 'DEVOLVER') void notificacoesServico.resolver('FICHA', ficha.id, ['FICHA_AGUARDANDO_FECHAMENTO']);
      // Fechar tem o Perdidinho da ficha de papel (orgulhoso); enviar e devolver, o da barra.
      if (acao === 'ENVIAR') reagir('fichaEnviada');
      else if (acao === 'DEVOLVER') reagir('fichaDevolvida');
    } catch (erro) {
      avisos.erro(erro);
      reagir('erroAoSalvar');
    } finally {
      setAlterando(false);
    }
  }

  async function consultarHistorico() {
    const ficha = detalhe;
    if (!ficha || consultandoHistorico) return;
    setConsultandoHistorico(true);
    try {
      const registros = await fichasServico.historico(ficha.id);
      if (detalheAtual.current === ficha) setHistorico(registros);
    } catch (erro) {
      avisos.erro(erro);
    } finally {
      setConsultandoHistorico(false);
    }
  }

  async function confirmarExclusao() {
    const ficha = paraExcluir;
    setParaExcluir(null);
    if (!ficha) return;
    try {
      await fichasServico.excluir(ficha.id);
      avisos.sucesso('Ficha cancelada.');
      void notificacoesServico.resolver('FICHA', ficha.id, ['FICHA_AGUARDANDO_FECHAMENTO', 'PAGAMENTO_PENDENTE']);
    } catch (erro) {
      if (ehProprietario && erro instanceof ErroHttp && erro.status === 409) {
        setExclusaoBarrada({ ficha, mensagem: mensagemDeErro(erro) });
        reagir('exclusaoRecusada');
      } else {
        avisos.erro(erro);
        reagir('erroAoSalvar');
      }
    }
  }

  /** Depois da correção: o detalhe mostra a ficha nova e o histórico já traz a linha "Data corrigida". */
  async function aoCorrigirData(atualizada: Ficha) {
    if (detalheAtual.current?.id !== atualizada.id) return;
    abrirDetalhe(atualizada);
    try {
      const registros = await fichasServico.historico(atualizada.id);
      if (detalheAtual.current?.id === atualizada.id) setHistorico(registros);
    } catch { /* o botão "Ver histórico" continua disponível */ }
  }

  /** Quebra do saldo usada no detalhe. */
  const calculos = detalhe && {
    taxaDescontada: calcTaxaDescontada(detalhe.valorCartao, detalhe.taxaMaquininha),
    liquidoCartao: calcLiquidoCartao(detalhe.valorCartao, detalhe.taxaMaquininha),
    totalDiarias: calcTotalDiarias(detalhe.manobristas),
    totalDespesas: calcTotalDespesas(detalhe.despesasAdicionais ?? []),
  };
  const ocultoNoDetalhe = !!detalhe && valoresOcultos(detalhe);
  const motivoObrigatorio = acao === 'DEVOLVER' || acao === 'REABRIR';
  const refEtapa = (el: HTMLElement | null) => { focoEtapa.current = el; };
  const indiceDetalhe = detalhe ? navegaveis.findIndex((f) => f.id === detalhe.id) : -1;

  const acoesDetalhe = detalhe && (podeEditar || emEdicao(detalhe)) && (
    <div ref={acoesDaFicha} className="det__acoes" tabIndex={-1} role="group" aria-label="Ações da ficha">
      {indicandoDivergencia ? (
        <>
          <button type="button" className="pf-btn pf-btn--ghost" disabled={alterando} onClick={() => prepararAcao(null)}>Voltar</button>
          <button type="button" className="pf-btn pf-btn--primary" onClick={sinalizarDivergencia} disabled={alterando || !justificativa.trim()}>Sinalizar divergência</button>
        </>
      ) : acao ? (
        <>
          <button type="button" className="pf-btn pf-btn--ghost" disabled={alterando} onClick={() => prepararAcao(null)}>Voltar</button>
          <button type="button" className="pf-btn pf-btn--primary" onClick={registrarTransicao}
            disabled={alterando || (motivoObrigatorio && !justificativa.trim())}>
            {alterando ? (rasgando ? 'Fechada' : 'Salvando…') : acao === 'FECHAR' ? 'Fechar ficha' : 'Confirmar'}</button>
        </>
      ) : (
        <>
          {podeEditar && <button type="button" className="pf-btn pf-btn--quiet" onClick={() => prepararAcao('DIVERGENCIA')}>Sinalizar divergência</button>}
          {ehProprietario && situacaoDe(detalhe) !== 'CANCELADA' && (
            <button type="button" className="pf-btn pf-btn--ghost" data-acao="corrigir-data" onClick={() => setCorrigindo(detalhe)}>Corrigir data</button>
          )}
          {emEdicao(detalhe) ? (
            <>
              {podeEditar && (
                <>
                  <button type="button" className="pf-btn pf-btn--ghost" onClick={() => { setParaExcluir(detalhe); abrirDetalhe(null); }}>Cancelar ficha</button>
                  <Link className="pf-btn pf-btn--ghost" to={`/app/fichas/${detalhe.id}/editar`}>Editar</Link>
                </>
              )}
              <button type="button" className="pf-btn pf-btn--primary" onClick={() => prepararAcao('ENVIAR')}>Enviar para conferência</button>
            </>
          ) : podeEditar && detalhe.situacao === 'PRONTA' ? (
            <>
              <button type="button" className="pf-btn pf-btn--ghost" onClick={() => prepararAcao('DEVOLVER')}>Devolver para edição</button>
              <button type="button" className="pf-btn pf-btn--primary" onClick={() => prepararAcao('FECHAR')}>Confirmar fechamento</button>
            </>
          ) : podeEditar && detalhe.situacao === 'FECHADA' ? (
            <button type="button" className="pf-btn pf-btn--ghost" onClick={() => prepararAcao('REABRIR')}>Reabrir ficha</button>
          ) : null}
        </>
      )}
    </div>
  );

  const opcoesMes = [{ valor: 0, rotulo: 'Todos os meses' }, ...MESES.map((nome, i) => ({ valor: i + 1, rotulo: nome }))];
  const opcoesUnidade = [{ valor: TODAS_UNIDADES, rotulo: 'Todas' }, ...unidades.map((u) => ({ valor: u.id, rotulo: u.nome }))];
  const textoResultado = `${fichas.length}${fichas.length === 1 ? ' ficha encontrada' : ' fichas encontradas'}`;

  const cabecalhoGrupo = (grupo: GrupoFichas) => {
    const aberto = !recolhidos.has(grupo.chave);
    return (
      <button type="button" className="grupo-cab" aria-expanded={aberto} onClick={() => alternarGrupo(grupo.chave)}>
        <Icone nome="abrir" tamanho={14} className={`grupo-cab__seta${aberto ? '' : ' grupo-cab__seta--fechada'}`} />
        {grupo.situacao && <IconeSituacao tipo={grupo.situacao} />}
        <span className="grupo-cab__titulo">{grupo.titulo}</span>
        <span className="grupo-cab__contador">{grupo.fichas.length}</span>
        <span className="grupo-cab__resumo">
          {numero(grupo.resumo.carros)} carros{!semDinheiro && <> · <span className={classeSaldo(grupo.resumo.liquido)}>{moeda(grupo.resumo.liquido)}</span></>}
        </span>
      </button>
    );
  };

  const seletorAgrupar = (
    <FiltroPilula rotulo="Agrupar" icone="ajustes" valor={agrupar} padrao="situacao"
      opcoes={MODOS_AGRUPAR.map((m) => ({ valor: m, rotulo: ROTULO_AGRUPAR[m] }))} aoMudar={(v) => filtros.definir({ agrupar: v })} />
  );

  let indiceNavegavel = -1;

  return (
    <pf-fichas-list>
      <div className="pf-page">
        <CabecalhoPagina sobretitulo="Operação" titulo="Fichas" subtitulo="Controle de veículos e caixa por turno: tickets, cancelamentos, recebimentos e equipe.">
          {!isMobile && <pf-barra-filtros className="no-cabecalho">{seletorAgrupar}</pf-barra-filtros>}
          {podeLancar && (
            <Dica texto="Lançar uma nova ficha" atalho="N" lado="bottom">
              <Link className="pf-btn pf-btn--primary" to="/app/fichas/nova" data-tour="nova-ficha">
                <Icone nome="plus" tamanho={17} />
                Nova ficha
              </Link>
            </Dica>
          )}
        </CabecalhoPagina>

        {/* Atalhos de teclado: só em telas com mouse/teclado (no celular não há "/" nem J/K). */}
        <div className="so-teclado"><DicaContextual id="fichas" /></div>

        {semUnidade && (
          <p className="sem-unidade-lista" role="status">
            <Icone nome="unidades" tamanho={17} />
            Você ainda não tem unidade liberada. Peça ao dono para liberar em Usuários.
          </p>
        )}

        {/* Recado do lançamento: flutua sobre a tela (não empurra busca nem filtros) e some sozinho. */}
        <AnimatePresence>
          {recado && (
            <motion.div key="recado" className="recado-lancada nao-imprimir"
              initial={reduzido() ? { opacity: 0 } : { opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
              exit={reduzido() ? { opacity: 0 } : { opacity: 0, y: 8, transition: TRANSICAO.saida }} transition={TRANSICAO.rapida}
              onPointerEnter={() => setRecadoPausado(true)} onPointerLeave={() => setRecadoPausado(false)}
              onFocus={() => setRecadoPausado(true)} onBlur={() => setRecadoPausado(false)}>
              <PerdidinhoDiz humor="feliz" tamanho={48} reduzirMovimento={reduzido()}
                texto={recado} aoFechar={fecharRecado} />
            </motion.div>
          )}
        </AnimatePresence>

        {recadoDias && (
          <p className="recado-dias" role="note">
            <Icone nome="info" tamanho={15} />
            {recadoDias}
          </p>
        )}

        <div data-tour="filtros-fichas">
          <BarraFiltros busca={busca} aoBuscar={(texto) => filtros.definir({ busca: texto })} placeholder="Buscar unidade ou data…"
            ativos={filtrosAtivos} aoLimpar={() => filtros.definir({ busca: '', mes: referencia.mes, ano: referencia.ano, unidadeId: TODAS_UNIDADES, manobristaId: null, situacao: 'TODAS', ordem: 'recentes' })}
            resultado={textoResultado}>
            <FiltroPilula rotulo="Mês" icone="eventos" valor={mes} padrao={referencia.mes} opcoes={opcoesMes} aoMudar={(v) => filtros.definir({ mes: v })} />
            <FiltroPilula rotulo="Ano" valor={ano} padrao={referencia.ano} opcoes={anos.map((a) => ({ valor: a, rotulo: String(a) }))} aoMudar={(v) => filtros.definir({ ano: v })} />
            <FiltroPilula rotulo="Unidade" icone="unidades" valor={unidadeId} padrao={TODAS_UNIDADES} opcoes={opcoesUnidade} aoMudar={(v) => filtros.definir({ unidadeId: v })} />
            <FiltroPilula rotulo="Situação" valor={situacao} padrao="TODAS"
              opcoes={SITUACOES.map((s) => ({ valor: s, rotulo: ROTULO_SITUACAO_FILTRO[s] }))} aoMudar={(v) => filtros.definir({ situacao: v })} />
            <FiltroPilula rotulo="Manobrista" icone="manobristas" valor={manobristaId ?? 0} padrao={0}
              opcoes={[{ valor: 0, rotulo: 'Todos' }, ...manobristas.map((m) => ({ valor: m.id, rotulo: m.nome }))]}
              aoMudar={(v) => filtros.definir({ manobristaId: v || null })} />
            {isMobile && seletorAgrupar}
          </BarraFiltros>
        </div>

        {manobristaId !== null && (
          <p className="nota-manobrista">
            <Icone nome="info" tamanho={15} />
            Custo registrado de <strong>{nomeManobrista(manobristas, manobristaId)}</strong> no período: <strong>{moeda(custoManobrista)}</strong>. Os indicadores mostram os totais das fichas filtradas.
          </p>
        )}

        {/* Resumo do período filtrado */}
        <section className="pf-grid-kpi">
          <CartaoKpi rotulo="Fichas" icone="fichas" valor={numero(resumo.fichas)} numero={resumo.fichas} formato={numero} />
          <CartaoKpi rotulo="Carros" icone="carros" valor={numero(resumo.carros)} numero={resumo.carros} formato={numero} />
          {!semDinheiro && (
            <>
              <CartaoKpi rotulo="Total bruto" icone="dinheiro" valor={moeda(resumo.bruto)} numero={resumo.bruto} formato={moeda} />
              <CartaoKpi rotulo="Líquido" icone="tendencia" valor={moeda(resumo.liquido)} numero={resumo.liquido} formato={moeda} tom={resumo.liquido >= 0 ? 'success' : 'danger'} />
            </>
          )}
        </section>

        {/* Listagem */}
        <div ref={lista} className="lista" data-tour="lista-fichas" data-foco-retorno>
          {fichas.length === 0 ? (
            todas.length === 0 ? (
              <div className="pf-card fichas-vazio" role="status">
                <PerdidinhoDiz humor="explicando" tamanho={64} reduzirMovimento={reduzido()}
                  titulo="Nenhuma ficha lançada ainda"
                  texto={podeLancar
                    ? 'Cada turno vira uma ficha, com tickets, recebimentos e equipe. Lance a primeira para começar.'
                    : 'As fichas registram o caixa de cada turno. Quando alguém lançar, elas aparecem aqui.'}
                  acao={podeLancar ? { rotulo: 'Lançar a primeira ficha', aoClicar: () => navegar('/app/fichas/nova') } : undefined} />
              </div>
            ) : (
              <EstadoVazio ilustracao="busca" titulo="Nenhuma ficha com esses filtros"
                texto={busca ? `Nada encontrado para “${busca}” no período.` : 'Não há fichas neste período com os filtros escolhidos.'}>
                <button type="button" className="pf-btn pf-btn--ghost" onClick={filtros.limpar}>Limpar filtros</button>
                {podeLancar && <Link className="pf-btn pf-btn--primary" to="/app/fichas/nova"><Icone nome="plus" tamanho={16} />Nova ficha</Link>}
              </EstadoVazio>
            )
          ) : isMobile ? (
            <div className="cards">
              {gruposDaPagina.map((grupo) => (
                <section key={grupo.chave} className="grupo-m">
                  {agrupar !== 'nenhum' && cabecalhoGrupo(grupo)}
                  {!recolhidos.has(grupo.chave) && grupo.fichasPagina.map((ficha) => (
                    <button key={ficha.id} type="button" className="card-ficha" data-entrada-linha
                      onClick={() => abrirDetalhe(ficha)}>
                      <span className="card-ficha__topo">
                        <span className="card-ficha__data">{dataBr(ficha.data)} <small>{diaCurto(ficha.data)}</small></span>
                        {!semDinheiro && <span className={`card-ficha__valor ${classeSaldo(ficha.totalLiquido)}`}>{dinheiroDe(ficha, ficha.totalLiquido)}</span>}
                      </span>
                      <span className="card-ficha__meta">
                        {nomeUnidade(unidades, ficha.unidadeId)} · <Turno ficha={ficha} />
                      </span>
                      <span className="card-ficha__rodape">
                        <Tickets ficha={ficha} />
                        <span className="card-ficha__carros">{numero(ficha.totalCarros)} carros</span>
                      </span>
                      {agrupar !== 'situacao' && <Situacao tipo={ficha.situacao} />}
                    </button>
                  ))}
                </section>
              ))}
            </div>
          ) : (
            <div className="pf-card tabela">
              <div className="pf-table-wrap">
                <table className="pf-table pf-table--fichas">
                  <thead>
                    <tr>
                      <th>Data</th><th>Unidade</th><th className="col-secundaria">Turno</th><th>Tickets</th>
                      <th className="num">Carros</th>
                      {!semDinheiro && <><th className="num col-secundaria">Bruto</th><th className="num">Líquido</th></>}
                      {agrupar !== 'situacao' && <th>Situação</th>}
                      <th className="actions"><span className="pf-sr-only">Ações</span></th>
                    </tr>
                  </thead>
                  {gruposDaPagina.map((grupo) => (
                    <tbody key={grupo.chave}>
                      {agrupar !== 'nenhum' && (
                        <tr className="linha-grupo"><th colSpan={(semDinheiro ? 6 : 8) + (agrupar !== 'situacao' ? 1 : 0)} scope="colgroup">{cabecalhoGrupo(grupo)}</th></tr>
                      )}
                      {!recolhidos.has(grupo.chave) && grupo.fichasPagina.map((ficha) => {
                        indiceNavegavel += 1;
                        const i = indiceNavegavel;
                        return (
                          <tr key={ficha.id} data-cursor={i}
                            className={`linha-ficha${cursor === i ? ' linha-ficha--cursor' : ''}${detalhe?.id === ficha.id ? ' linha-ficha--aberta' : ''}${situacaoDe(ficha) === 'CANCELADA' ? ' linha-ficha--cancelada' : ''}`}
                            onClick={(e) => { if (!(e.target as HTMLElement).closest('a, button')) { setCursor(i); abrirDetalhe(ficha); } }}>
                            <td>
                              <span className="data">{dataBr(ficha.data)}</span>
                              <span className="data__dia">{diaCurto(ficha.data)}</span>
                            </td>
                            <td>{nomeUnidade(unidades, ficha.unidadeId)}</td>
                            <td className="col-secundaria"><Turno ficha={ficha} /></td>
                            <td><Tickets ficha={ficha} /></td>
                            <td className="num">{numero(ficha.totalCarros)}</td>
                            {!semDinheiro && (
                              <>
                                <td className="num col-secundaria">{dinheiroDe(ficha, ficha.totalBruto)}</td>
                                <td className={`num ${valoresOcultos(ficha) ? '' : classeSaldo(ficha.totalLiquido)}`}>{dinheiroDe(ficha, ficha.totalLiquido)}</td>
                              </>
                            )}
                            {agrupar !== 'situacao' && <td><Situacao tipo={ficha.situacao} estilo="texto" /></td>}
                            <td className="actions">
                              <span className="acoes-linha">
                                <button type="button" className="acao" onClick={() => { setCursor(i); abrirDetalhe(ficha); }}>Ver</button>
                                {podeEditar && emEdicao(ficha) && (
                                  <>
                                    <Link className="acao" to={`/app/fichas/${ficha.id}/editar`}>Editar</Link>
                                    <button type="button" className="acao acao--danger" onClick={() => setParaExcluir(ficha)}>Cancelar ficha</button>
                                  </>
                                )}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  ))}
                </table>
              </div>
              <p className="atalhos so-teclado" aria-hidden="true">
                <kbd>J</kbd><kbd>K</kbd> navegar · <kbd>Enter</kbd> abrir · <kbd>/</kbd> buscar{podeLancar && <> · <kbd>N</kbd> nova ficha</>}
              </p>
            </div>
          )}
        </div>
        <Paginacao pagina={paginacao.pagina} paginas={paginacao.paginas} aoSelecionar={paginacao.setPagina} />
      </div>

      {/* Detalhe: painel lateral (desktop) ou folha (celular) */}
      {detalhe && calculos && (
        <Modal variante="lateral" titulo={`Ficha de ${dataBr(detalhe.data)}`}
          subtitulo={<>{nomeUnidade(unidades, detalhe.unidadeId)} · Turno {detalhe.turno === 'dia' ? 'dia' : 'noite'}</>}
          aoFechar={() => abrirDetalhe(null)} rodape={acoesDetalhe} sujo={!alterando && !!justificativa.trim()}
          cabecalho={!isMobile && indiceDetalhe >= 0 && (
            <>
              <Dica texto="Ficha anterior" atalho="K" lado="bottom">
                <button type="button" className="sheet__nav" aria-label="Ficha anterior" disabled={indiceDetalhe <= 0}
                  onClick={() => { const f = navegaveis[indiceDetalhe - 1]; setCursor(indiceDetalhe - 1); abrirDetalhe(f); }}>
                  <Icone nome="abrir" tamanho={17} className="seta-cima" />
                </button>
              </Dica>
              <Dica texto="Próxima ficha" atalho="J" lado="bottom">
                <button type="button" className="sheet__nav" aria-label="Próxima ficha" disabled={indiceDetalhe >= navegaveis.length - 1}
                  onClick={() => { const f = navegaveis[indiceDetalhe + 1]; setCursor(indiceDetalhe + 1); abrirDetalhe(f); }}>
                  <Icone nome="abrir" tamanho={17} />
                </button>
              </Dica>
            </>
          )}>
          <pf-ficha-detalhe>
            {/* Etapas do fluxo da ficha */}
            <div ref={seloSituacao} className="fluxo" aria-label={`Situação: ${ROTULO_SITUACAO_FILTRO[situacaoDe(detalhe)]}`}>
              {situacaoDe(detalhe) === 'CANCELADA' ? (
                <Situacao tipo="CANCELADA" />
              ) : ETAPAS.map((etapa, i) => {
                const atual = ETAPAS.findIndex((e) => e.situacao === situacaoDe(detalhe));
                return (
                  <span key={etapa.situacao} className={`fluxo__etapa${i < atual ? ' fluxo__etapa--feita' : ''}${i === atual ? ' fluxo__etapa--atual' : ''}`}>
                    <IconeSituacao tipo={i <= atual ? (i === atual ? etapa.situacao : 'FECHADA') : 'EM_EDICAO'} tamanho={15} />
                    {etapa.rotulo}
                  </span>
                );
              })}
            </div>

            <div className="talao" aria-label="Tickets do turno">
              <div className="talao__bloco">
                <span className="talao__rotulo">Ticket inicial</span>
                <span className="talao__valor">#{detalhe.fichaInicio}</span>
              </div>
              <Icone nome="seta" tamanho={18} className="talao__seta" />
              <div className="talao__bloco">
                <span className="talao__rotulo">Ticket final</span>
                <span className="talao__valor">#{detalhe.fichaFim}</span>
              </div>
              <div className="talao__picote" aria-hidden="true" />
              <div className="talao__bloco talao__bloco--total">
                <span className="talao__rotulo">Carros</span>
                <span className="talao__valor">{numero(detalhe.totalCarros)}</span>
                <span className="talao__nota">{detalhe.fichasCanceladas} cancelado{detalhe.fichasCanceladas === 1 ? '' : 's'}</span>
              </div>
            </div>

            {foraDoPadrao && (
              <PerdidinhoDiz humor="curioso" tamanho={40} anunciar={false} reduzirMovimento={reduzido()} texto={textoForaDoPadrao(foraDoPadrao)} />
            )}

            <dl className="det">
              <div className="det__linha"><dt>Situação</dt><dd>{ROTULO_SITUACAO_FILTRO[situacaoDe(detalhe)]}</dd></div>
              {detalhe.fechadoEm && <div className="det__linha"><dt>Fechada em</dt><dd>{dataHora(detalhe.fechadoEm, 'dd/MM/yyyy HH:mm', '-0300')}</dd></div>}

              {!ocultoNoDetalhe && detalhe.valorInicialCaixa != null && <div className="det__linha"><dt>Caixa inicial</dt><dd>{moeda(detalhe.valorInicialCaixa)}</dd></div>}
              {!ocultoNoDetalhe && detalhe.valorFinalCaixa != null && <div className="det__linha"><dt>Caixa final</dt><dd>{moeda(detalhe.valorFinalCaixa)}</dd></div>}
            </dl>

            <p className="det__titulo">Caixa</p>
            {ocultoNoDetalhe ? (
              <>
                <dl className="det det--caixa">
                  <div className="det__linha"><dt>Custo da equipe ({detalhe.manobristas.length})</dt><dd>{moeda(calculos.totalDiarias)}</dd></div>
                </dl>
                <p className="det__nota">Os valores em dinheiro desta ficha não aparecem para o seu perfil.</p>
              </>
            ) : (
            <dl className="det det--caixa">
              <div className="det__linha"><dt><Icone nome="dinheiro" tamanho={15} />Dinheiro</dt><dd>{moeda(detalhe.valorDinheiro)}</dd></div>
              <div className="det__linha"><dt><Icone nome="cartao" tamanho={15} />Cartão</dt><dd>{moeda(detalhe.valorCartao)}</dd></div>
              <div className="det__linha"><dt><Icone nome="pix" tamanho={15} />Pix</dt><dd>{moeda(detalhe.valorPix ?? 0)}</dd></div>
              <div className="det__sep" />
              <div className="det__linha det__linha--neg"><dt>Taxa da maquininha ({detalhe.taxaMaquininha}%)</dt><dd>− {moeda(calculos.taxaDescontada)}</dd></div>
              <div className="det__linha det__linha--neg"><dt>Custo da equipe ({detalhe.manobristas.length})</dt><dd>− {moeda(calculos.totalDiarias)}</dd></div>
              <div className="det__linha det__linha--neg"><dt>Despesas adicionais</dt><dd>− {moeda(calculos.totalDespesas)}</dd></div>
              <div className="det__linha det__linha--total">
                <dt>Saldo final</dt>
                <dd className={classeSaldo(detalhe.totalLiquido)}>{moeda(detalhe.totalLiquido)}</dd>
              </div>
            </dl>
            )}

            {detalhe.manobristas.length > 0 && (
              <>
                <p className="det__titulo">Equipe</p>
                <ul className="det__lista">
                  {detalhe.manobristas.map((m) => (
                    <li key={m.manobristaId}>
                      <div>{nomeManobrista(manobristas, m.manobristaId)}<p className="det__nota">{MODALIDADES_CUSTO[m.modalidade ?? 'DIARIA_FIXA']}</p></div>
                      <span>{moeda(m.diaria)}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}

            {(detalhe.despesasAdicionais?.length ?? 0) > 0 && (
              <>
                <p className="det__titulo">Despesas adicionais</p>
                <ul className="det__lista">
                  {(detalhe.despesasAdicionais ?? []).map((d, i) => <li key={`${d.descricao}-${i}`}><span>{d.descricao}</span><span>{ocultoNoDetalhe ? '—' : moeda(d.valor)}</span></li>)}
                </ul>
              </>
            )}

            {detalhe.observacoes && (
              <>
                <p className="det__titulo">Observações</p>
                <p className="det__obs">{detalhe.observacoes}</p>
              </>
            )}

            {historico ? (
              <>
                <p className="det__titulo">Histórico</p>
                <ol className="linha-tempo">
                  {historico.length ? historico.map((r, i) => (
                    <li key={i}>
                      <span className="linha-tempo__ponto" aria-hidden="true" />
                      <span className="linha-tempo__texto"><strong>{r.ator}</strong> · {EVENTOS[r.acao] ?? r.acao}{r.justificativa && ` (${r.justificativa})`}</span>
                      <span className="linha-tempo__quando">{dataHora(r.registradoEm, 'dd/MM/yyyy HH:mm', '-0300')}</span>
                    </li>
                  )) : <li className="linha-tempo__vazio">Sem alterações registradas.</li>}
                </ol>
              </>
            ) : (
              <button type="button" className="pf-btn pf-btn--ghost pf-btn--sm det__historico" disabled={consultandoHistorico} onClick={consultarHistorico}>
                <Icone nome="historico" tamanho={15} />
                {consultandoHistorico ? 'Carregando…' : 'Ver histórico'}
              </button>
            )}

            {indicandoDivergencia ? (
              <div className="pf-field det__etapa">
                <label className="pf-label" htmlFor="motivo-divergencia">Descreva a divergência encontrada</label>
                <textarea ref={refEtapa} className="pf-input" id="motivo-divergencia" rows={3} maxLength={500} required
                  value={justificativa} onChange={(e) => setJustificativa(e.target.value)} />
                <p className="det__ajuda">A gestão autorizada receberá um alerta. Os valores da ficha serão preservados.</p>
              </div>
            ) : acao ? (
              <div className="pf-field det__etapa">
                <h3 ref={refEtapa} tabIndex={-1} className="det__etapa-titulo">{ROTULOS[acao]}</h3>
                {motivoObrigatorio ? (
                  <>
                    <label className="pf-label" htmlFor="motivo-ficha">Motivo da correção</label>
                    <textarea className="pf-input" id="motivo-ficha" rows={3} maxLength={500} required
                      value={justificativa} onChange={(e) => setJustificativa(e.target.value)} />
                  </>
                ) : acao === 'FECHAR' ? (
                  <>
                    {!ocultoNoDetalhe && detalhe.totalLiquido < 0 && (
                      <p className="det__saldo-alerta"><Icone nome="alerta" tamanho={16} />A ficha tem saldo negativo de {moeda(detalhe.totalLiquido)}. Confira os recebimentos e os custos antes de fechar.</p>
                    )}
                    <FichaPapel ficha={detalhe} unidade={nomeUnidade(unidades, detalhe.unidadeId)} fechada={rasgando} />
                    <p className="det__ajuda">O fechamento bloqueia alterações até que a ficha seja reaberta.</p>
                  </>
                ) : (
                  <p className="det__ajuda">A ficha ficará disponível para a conferência da gestão.</p>
                )}
              </div>
            ) : null}
          </pf-ficha-detalhe>
        </Modal>
      )}

      {corrigindo && ehProprietario && (
        <CorrigirDataDialogo ficha={corrigindo} aoFechar={() => setCorrigindo(null)} aoCorrigir={aoCorrigirData} />
      )}

      {exclusaoBarrada && (
        <pf-confirm><Modal titulo="Não foi possível cancelar" aoFechar={() => setExclusaoBarrada(null)}>
          <p className="msg">{exclusaoBarrada.mensagem}</p>
          <div className="acoes">
            <button type="button" className="pf-btn pf-btn--ghost" onClick={() => setExclusaoBarrada(null)}>Fechar</button>
            <button type="button" className="pf-btn pf-btn--primary"
              onClick={() => { setCorrigindo(exclusaoBarrada.ficha); setExclusaoBarrada(null); }}>Corrigir data</button>
          </div>
        </Modal></pf-confirm>
      )}

      {/* Cancelamento */}
      {paraExcluir && (
        <Confirmar titulo="Cancelar esta ficha?" rotuloConfirmar="Sim, cancelar ficha" rotuloCancelar="Voltar"
          mensagem={`A ficha de ${dataBr(paraExcluir.data)} (${nomeUnidade(unidades, paraExcluir.unidadeId)}) ficará no histórico com a situação Cancelada.`}
          aoConfirmar={confirmarExclusao} aoCancelar={() => setParaExcluir(null)} />
      )}
    </pf-fichas-list>
  );
}
