import { FormEvent, useMemo, useRef, useState } from 'react';
import { CabecalhoPagina } from '../../compartilhado/CabecalhoPagina';
import { Calendario } from '../../compartilhado/Calendario';
import { CampoDinheiro } from '../../compartilhado/CampoDinheiro';
import { dataBr, dataHora, moeda } from '../../compartilhado/formatos';
import { Icone } from '../../compartilhado/Icone';
import { Modal } from '../../compartilhado/Modal';
import { Paginacao, usePaginar } from '../../compartilhado/Paginacao';
import { useFormulario } from '../../compartilhado/useFormulario';
import { avisos } from '../../nucleo/estado/aviso';
import { reagir } from '../../nucleo/servicos/reacoes';
import { CLASSE_CATEGORIA, despesasServico, filtrarDespesas, TODAS_CATEGORIAS, totalDespesas, useDespesas } from '../../nucleo/estado/despesas';
import { anosDisponiveis, periodoReferencia, useFichas } from '../../nucleo/estado/fichas';
import { useIsMobile } from '../../nucleo/estado/layout';
import { nomeUnidade, useUnidades } from '../../nucleo/estado/unidades';
import { CATEGORIAS_DESPESA, CategoriaDespesa, Despesa, HistoricoDespesa } from '../../nucleo/modelos';
import { hojeIso } from '../../nucleo/servicos/periodo';
import { EstadoVazio } from '../../compartilhado/EstadoVazio';
import { CampoSelecao } from '../../compartilhado/CampoSelecao';
import { useFiltroPeriodo } from '../../compartilhado/useFiltroPeriodo';
import { BarraFiltros, FiltroPilula } from '../../compartilhado/BarraFiltros';
import './despesas.scss';

const ROTULO_HISTORICO: Record<string, string> = {
  CRIAR: 'Registrou', ANTES_EDICAO: 'Versão anterior à edição', EDITAR: 'Editou', CANCELAR: 'Cancelou',
};

interface FormDespesa extends Record<string, unknown> {
  data: string;
  unidadeId: number | null;
  categoria: CategoriaDespesa;
  descricao: string;
  valor: number | null;
}

export default function Despesas() {
  const isMobile = useIsMobile();
  const todasDespesas = useDespesas((s) => s.despesas);
  const fichas = useFichas((s) => s.fichas);
  const unidades = useUnidades((s) => s.unidades);
  const anos = useMemo(() => anosDisponiveis(fichas, todasDespesas), [fichas, todasDespesas]);

  const referencia = useMemo(() => periodoReferencia(fichas), [fichas]);
  const periodo = useFiltroPeriodo({
    mesPadrao: referencia.mes, anoPadrao: referencia.ano, anos, rotuloTodosMeses: 'Todos os meses',
    unidades, rotuloTodasUnidades: 'Todas',
  });
  const { mes, ano, unidadeId } = periodo;
  const [categoria, setCategoria] = useState<string>(TODAS_CATEGORIAS);
  const [verCanceladas, setVerCanceladas] = useState(false);

  const despesas = useMemo(
    () => filtrarDespesas(todasDespesas, { mes, ano, unidadeId, categoria, canceladas: verCanceladas }),
    [todasDespesas, mes, ano, unidadeId, categoria, verCanceladas],
  );
  const paginacao = usePaginar(despesas);
  const total = totalDespesas(despesas);

  const [formAberto, setFormAberto] = useState(false);
  const [emEdicao, setEmEdicao] = useState<Despesa | null>(null);
  const unidadesParaLancamento = unidades.filter((u) => u.ativa !== false || u.id === emEdicao?.unidadeId);
  const [paraCancelar, setParaCancelar] = useState<Despesa | null>(null);
  const [motivoCancelamento, setMotivoCancelamento] = useState('');
  const [cancelando, setCancelando] = useState(false);
  const [carregandoHistorico, setCarregandoHistorico] = useState(false);
  const [historico, setHistorico] = useState<HistoricoDespesa[] | null>(null);
  const [detalhe, setDetalhe] = useState<Despesa | null>(null);
  const detalheAtual = useRef<Despesa | null>(null);
  detalheAtual.current = detalhe;
  /** Trava contra dois toques: o estado mostra "Salvando…" e o ref barra o reenvio antes do novo render. */
  const [salvando, setSalvando] = useState(false);
  const salvandoRef = useRef(false);
  const cancelandoRef = useRef(false);

  const f = useFormulario<FormDespesa>(
    { data: hojeIso(), unidadeId: null, categoria: 'Outros', descricao: '', valor: null },
    (v) => ({ data: !v.data, unidadeId: v.unidadeId === null, descricao: !v.descricao, valor: v.valor === null || v.valor < 0.01 }),
  );
  const [valoresIniciais, setValoresIniciais] = useState<FormDespesa>(f.valores);
  /** Algo foi digitado desde que o formulário abriu (para perguntar antes de descartar). */
  const formularioSujo = formAberto && JSON.stringify(f.valores) !== JSON.stringify(valoresIniciais);

  const classe = (c: CategoriaDespesa) => `pf-badge ${CLASSE_CATEGORIA[c]}`;

  function abrirForm(despesa?: Despesa) {
    setEmEdicao(despesa ?? null);
    const lancaveis = unidades.filter((u) => u.ativa !== false || u.id === despesa?.unidadeId);
    const valores: FormDespesa = despesa
      ? { data: despesa.data, unidadeId: despesa.unidadeId, categoria: despesa.categoria, descricao: despesa.descricao, valor: despesa.valor }
      : { data: hojeIso(), unidadeId: lancaveis.some((u) => u.id === unidadeId) ? unidadeId : null, categoria: 'Outros', descricao: '', valor: null };
    f.resetar(valores);
    setValoresIniciais(valores);
    setDetalhe(null);
    setFormAberto(true);
  }

  async function salvar(evento: FormEvent) {
    evento.preventDefault();
    if (salvandoRef.current) return;
    if (!f.valido) {
      f.tocarTodos();
      return;
    }
    const v = f.valores;
    const dados = { data: v.data, categoria: v.categoria, descricao: v.descricao, unidadeId: v.unidadeId!, valor: Number(v.valor) };
    salvandoRef.current = true;
    setSalvando(true);
    try {
      if (emEdicao) await despesasServico.atualizar({ ...dados, id: emEdicao.id });
      else await despesasServico.adicionar(dados);
      setFormAberto(false);
      avisos.sucesso('Despesa salva.');
    } catch (erro) {
      avisos.erro(erro);
      reagir('erroAoSalvar');
    } finally {
      salvandoRef.current = false;
      setSalvando(false);
    }
  }

  const fecharFormulario = () => { if (!salvandoRef.current) setFormAberto(false); };

  function abrirDetalhe(despesa: Despesa | null) {
    setDetalhe(despesa);
    setHistorico(null);
  }

  function abrirCancelamento(despesa: Despesa) {
    setDetalhe(null);
    setMotivoCancelamento('');
    setParaCancelar(despesa);
  }

  async function consultarHistorico(despesa: Despesa) {
    if (carregandoHistorico) return;
    setCarregandoHistorico(true);
    try {
      const registros = await despesasServico.historico(despesa.id);
      if (detalheAtual.current === despesa) setHistorico(registros);
    } catch (erro) {
      avisos.erro(erro);
    } finally {
      setCarregandoHistorico(false);
    }
  }

  async function confirmarCancelamento() {
    const motivo = motivoCancelamento.trim();
    if (!paraCancelar || !motivo || cancelandoRef.current) return;
    cancelandoRef.current = true;
    setCancelando(true);
    try {
      await despesasServico.cancelar(paraCancelar.id, motivo);
      setParaCancelar(null);
      avisos.sucesso('Despesa cancelada. O registro permanece no histórico.');
    } catch (erro) {
      avisos.erro(erro);
      reagir('erroAoSalvar');
    } finally {
      cancelandoRef.current = false;
      setCancelando(false);
    }
  }

  return (
    <pf-despesas>
      <div className="pf-page">
        <CabecalhoPagina titulo="Despesas" subtitulo="Despesas fixas (aluguel, seguro, manutenção) — descontadas do resultado do mês">
          <button type="button" className="pf-btn pf-btn--primary" onClick={() => abrirForm()}>
            <Icone nome="plus" tamanho={17} />
            Nova despesa
          </button>
        </CabecalhoPagina>

        <BarraFiltros ativos={periodo.ativos} aoLimpar={periodo.limpar}>
          {periodo.etiquetas}
          <FiltroPilula rotulo="Categoria" icone="despesas" valor={categoria} padrao={TODAS_CATEGORIAS}
            opcoes={[{ valor: TODAS_CATEGORIAS, rotulo: 'Todas' }, ...CATEGORIAS_DESPESA.map((c) => ({ valor: c, rotulo: c }))]} aoMudar={setCategoria} />
        </BarraFiltros>

        {/* A opção troca a lista: com ela marcada aparecem só as canceladas (não "também"). */}
        <label className="so-canceladas">
          <input type="checkbox" checked={verCanceladas} onChange={(e) => setVerCanceladas(e.target.checked)} /> Ver só as canceladas
        </label>

        {/* Barra de resumo (classe própria: ".barra" é a da BarraFiltros e deslocava os filtros). */}
        <div className="pf-card resumo-barra">
          <span className="resumo-barra__qtd">
            {despesas.length} {verCanceladas ? (despesas.length === 1 ? 'despesa cancelada' : 'despesas canceladas') : (despesas.length === 1 ? 'despesa' : 'despesas')}
          </span>
          <span className="resumo-barra__total">{verCanceladas ? 'Valor dos registros cancelados:' : 'Total:'} <strong>{moeda(total)}</strong></span>
        </div>

        {/* Para onde o foco volta quando o botão que abriu um diálogo some (linha excluída, lista recarregada). */}
        <div data-foco-retorno>
          {despesas.length === 0 ? (
            verCanceladas ? (
              <EstadoVazio ilustracao="busca" titulo="Nenhuma despesa cancelada neste período" texto="As despesas canceladas aparecem aqui, com o histórico preservado.">
                <button type="button" className="pf-btn pf-btn--ghost" onClick={() => setVerCanceladas(false)}>Ver despesas ativas</button>
              </EstadoVazio>
            ) : (
              <EstadoVazio ilustracao="busca" titulo="Nenhuma despesa neste período" texto="Ajuste os filtros ou registre uma nova despesa.">
                <button type="button" className="pf-btn pf-btn--primary" onClick={() => abrirForm()}>
                  <Icone nome="plus" tamanho={17} />
                  Nova despesa
                </button>
              </EstadoVazio>
            )
          ) : isMobile ? (
            <div className="cards">
              {paginacao.visiveis.map((d) => (
                <article key={d.id} className="pf-card card-despesa">
                  <div className="card-despesa__info">
                    <span className={classe(d.categoria)}>{d.categoria}</span>
                    <button type="button" className="acao card-despesa__desc" onClick={() => abrirDetalhe(d)}>{d.descricao}</button>
                    <p className="card-despesa__meta">{nomeUnidade(unidades, d.unidadeId)} · {dataBr(d.data)}</p>
                  </div>
                  <p className="card-despesa__valor">{moeda(d.valor)}</p>
                </article>
              ))}
            </div>
          ) : (
            <div className="pf-card tabela">
              <div className="pf-table-wrap">
                <table className="pf-table">
                  <thead>
                    <tr><th>Data</th><th>Unidade</th><th>Categoria</th><th>Descrição</th><th className="num">Valor</th><th className="actions">Ações</th></tr>
                  </thead>
                  <tbody>
                    {paginacao.visiveis.map((d) => (
                      <tr key={d.id}>
                        <td>{dataBr(d.data)}</td>
                        <td>{nomeUnidade(unidades, d.unidadeId)}</td>
                        <td><span className={classe(d.categoria)}>{d.categoria}</span></td>
                        <td>{d.descricao}</td>
                        <td className="num">{moeda(d.valor)}</td>
                        <td className="actions">
                          <button type="button" className="acao" onClick={() => abrirDetalhe(d)}>Ver</button>
                          {!d.cancelada && (
                            <>
                              <button type="button" className="acao" onClick={() => abrirForm(d)}>Editar</button>
                              <button type="button" className="acao acao--danger" onClick={() => abrirCancelamento(d)}>Cancelar</button>
                            </>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          <Paginacao pagina={paginacao.pagina} paginas={paginacao.paginas} aoSelecionar={paginacao.setPagina} />
        </div>
      </div>

      {formAberto && (
        <Modal titulo={emEdicao ? 'Editar despesa' : 'Nova despesa'} aoFechar={fecharFormulario} sujo={formularioSujo}>
          <form className="modal-form" onSubmit={salvar} noValidate>
            <div className="modal-form__par">
              <div className="pf-field">
                <label className="pf-label" htmlFor="d-data">Data</label>
                <Calendario><input id="d-data" type="date" {...f.campo('data')} /></Calendario>
              </div>
              <div className="pf-field">
                <label className="pf-label" htmlFor="d-unidade">Unidade</label>
                <CampoSelecao id="d-unidade" className={f.classe('unidadeId', 'pf-select')} value={f.valores.unidadeId ?? ''}
                  onChange={(e) => f.definir('unidadeId', e.target.value === '' ? null : Number(e.target.value))} onBlur={() => f.tocar('unidadeId')}>
                  <option value="" disabled>Selecione</option>
                  {unidadesParaLancamento.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
                </CampoSelecao>
                {f.invalido('unidadeId') && <span className="pf-error">Escolha a unidade.</span>}
              </div>
            </div>
            <div className="pf-field">
              <label className="pf-label" htmlFor="d-categoria">Categoria</label>
              <CampoSelecao id="d-categoria" {...f.campo('categoria')} className="pf-select">
                {CATEGORIAS_DESPESA.map((c) => <option key={c} value={c}>{c}</option>)}
              </CampoSelecao>
            </div>
            <div className="pf-field">
              <label className="pf-label" htmlFor="d-descricao">Descrição</label>
              <input id="d-descricao" type="text" placeholder="Ex.: aluguel do terreno" {...f.campo('descricao')} />
              {f.invalido('descricao') && <span className="pf-error">Descreva a despesa.</span>}
            </div>
            <CampoDinheiro id="d-valor" name="valor" rotulo="Valor" valor={f.valores.valor == null ? '' : String(f.valores.valor)}
              aoMudar={(t) => f.definir('valor', t === '' ? null : Number(t))} aoSair={() => f.tocar('valor')}
              erro={f.invalido('valor') ? 'Informe um valor maior que zero.' : undefined} />
            <div className="modal-form__acoes">
              <button type="button" className="pf-btn pf-btn--ghost" disabled={salvando} onClick={fecharFormulario}>Cancelar</button>
              <button type="submit" className="pf-btn pf-btn--primary" disabled={salvando} aria-busy={salvando || undefined}>
                {salvando ? 'Salvando…' : emEdicao ? 'Salvar alterações' : 'Salvar despesa'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {detalhe && (
        <Modal titulo="Detalhe da despesa" aoFechar={() => abrirDetalhe(null)}>
          <dl className="det">
            <div><dt>Data</dt><dd>{dataBr(detalhe.data)}</dd></div>
            <div><dt>Unidade</dt><dd>{nomeUnidade(unidades, detalhe.unidadeId)}</dd></div>
            <div><dt>Categoria</dt><dd><span className={classe(detalhe.categoria)}>{detalhe.categoria}</span></dd></div>
            <div><dt>Descrição</dt><dd>{detalhe.descricao}</dd></div>
            <div className="det--total"><dt>Valor</dt><dd>{moeda(detalhe.valor)}</dd></div>
          </dl>
          {historico ? (
            <ul>
              {historico.length ? historico.map((r) => (
                <li key={r.id}>
                  {dataHora(r.registradoEm, 'dd/MM/yyyy HH:mm', '-0300')} · {r.ator} · {ROTULO_HISTORICO[r.acao]} {moeda(r.valor)}
                  {r.justificativa && ` (${r.justificativa})`}
                </li>
              )) : <li>Sem alterações registradas.</li>}
            </ul>
          ) : (
            <button type="button" className="pf-btn pf-btn--ghost" disabled={carregandoHistorico} onClick={() => consultarHistorico(detalhe)}>
              {carregandoHistorico ? 'Carregando…' : 'Ver histórico'}
            </button>
          )}
          <div className="modal-form__acoes">
            {!detalhe.cancelada && (
              <>
                <button type="button" className="pf-btn pf-btn--ghost" onClick={() => abrirCancelamento(detalhe)}>Cancelar despesa</button>
                <button type="button" className="pf-btn pf-btn--ghost" onClick={() => abrirForm(detalhe)}>Editar</button>
              </>
            )}
            <button type="button" className="pf-btn pf-btn--dark" onClick={() => abrirDetalhe(null)}>Fechar</button>
          </div>
        </Modal>
      )}

      {paraCancelar && (
        <Modal titulo="Cancelar despesa" sujo={!!motivoCancelamento.trim()} aoFechar={() => setParaCancelar(null)}>
          <p>“{paraCancelar.descricao}” deixará de compor o resultado do período. O histórico será preservado.</p>
          <div className="pf-field">
            <label className="pf-label" htmlFor="d-motivo">Motivo</label>
            <textarea className="pf-input" id="d-motivo" maxLength={500} rows={3} required
              value={motivoCancelamento} onChange={(e) => setMotivoCancelamento(e.target.value)} />
          </div>
          <div className="modal-form__acoes">
            <button type="button" className="pf-btn pf-btn--ghost" disabled={cancelando} onClick={() => setParaCancelar(null)}>Voltar</button>
            <button type="button" className="pf-btn pf-btn--primary" disabled={cancelando || !motivoCancelamento.trim()} onClick={confirmarCancelamento}>
              {cancelando ? 'Cancelando…' : 'Confirmar cancelamento'}
            </button>
          </div>
        </Modal>
      )}
    </pf-despesas>
  );
}
