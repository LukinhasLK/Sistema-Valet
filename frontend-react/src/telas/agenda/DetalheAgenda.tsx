import { ReactNode, useEffect, useState } from 'react';
import { diaCurto, formatarDuracao, minutosEntre, parteData, parteHora, somarDias } from '../../compartilhado/dataHoraUtil';
import { moeda } from '../../compartilhado/formatos';
import { Icone } from '../../compartilhado/Icone';
import { Modal } from '../../compartilhado/Modal';
import { usePermissoes } from '../../nucleo/estado/auth';
import { nomeManobrista, useManobristas } from '../../nucleo/estado/manobristas';
import { nomeUnidade, useUnidades } from '../../nucleo/estado/unidades';
import { agendaServico, Escala, Evento } from '../../nucleo/servicos/agenda';
import { FinanceiroEvento } from './FinanceiroEvento';
import './detalhe-agenda.scss';

export type AlvoDetalhe = { tipo: 'evento'; item: Evento } | { tipo: 'escala'; item: Escala };

export const ROTULO_SITUACAO: Record<string, string> = {
  PLANEJADO: 'Planejado', CONFIRMADO: 'Confirmado', REALIZADO: 'Realizado', CANCELADO: 'Cancelado',
  PLANEJADA: 'Planejada', CONFIRMADA: 'Confirmada', REALIZADA: 'Realizada', CANCELADA: 'Cancelada',
};
const TOM: Record<string, string> = {
  PLANEJADO: 'gray', PLANEJADA: 'gray', CONFIRMADO: 'blue', CONFIRMADA: 'blue', REALIZADO: 'green', REALIZADA: 'green', CANCELADO: 'red', CANCELADA: 'red',
};

const rotuloDia = (v: string) => {
  const t = diaCurto(v).replace('.', '');
  return t.charAt(0).toUpperCase() + t.slice(1);
};

/** "Ter, 01/12 · 15:00 → 21:00 · 6h", com "+1 dia" quando passa da meia-noite. */
export function Quando({ inicio, fim }: { inicio: string; fim: string }) {
  const min = minutosEntre(inicio, fim);
  const duracao = min > 0 ? ` · ${formatarDuracao(min)}` : '';
  const mesmoDia = parteData(inicio) === parteData(fim);
  const seguinte = parteData(fim) === parteData(somarDias(inicio, 1));
  return (
    <span>
      {rotuloDia(inicio)} · {parteHora(inicio)} → {mesmoDia || seguinte ? '' : `${rotuloDia(fim)}, `}{parteHora(fim)}
      {seguinte && <> <span className="agd__chip">+1 dia</span></>}{duracao}
    </span>
  );
}

interface Props {
  alvo: AlvoDetalhe;
  aoFechar: () => void;
  aoEditar: () => void;
  aoAbrirEvento: (id: number) => void;
  aoAbrirEscala: (id: number) => void;
  cabecalho?: ReactNode;
}

/** Detalhe de leitura de um evento ou de uma escala (painel lateral no desktop, folha no celular). */
export function DetalheAgenda({ alvo, aoFechar, aoEditar, aoAbrirEvento, aoAbrirEscala, cabecalho }: Props) {
  const verValores = usePermissoes().verValores;
  const unidades = useUnidades((s) => s.unidades);
  const manobristas = useManobristas((s) => s.manobristas);
  const [eventoVinculado, setEventoVinculado] = useState<Evento | null>(null);
  const [escalasLigadas, setEscalasLigadas] = useState<Escala[] | null>(null);
  const idItem = alvo.item.id;
  const eventoId = alvo.tipo === 'escala' ? alvo.item.eventoId : null;
  const unidadeId = alvo.item.unidadeId;

  useEffect(() => {
    setEventoVinculado(null);
    setEscalasLigadas(null);
    let ativo = true;
    if (alvo.tipo === 'escala' && eventoId) {
      agendaServico.evento(eventoId).then((e) => { if (ativo) setEventoVinculado(e); }).catch(() => undefined);
    }
    if (alvo.tipo === 'evento' && idItem && unidadeId) {
      agendaServico.escalas({ unidadeId }).then((l) => { if (ativo) setEscalasLigadas(l.filter((s) => s.eventoId === idItem)); })
        .catch(() => { if (ativo) setEscalasLigadas([]); });
    }
    return () => { ativo = false; };
  }, [alvo.tipo, idItem, eventoId, unidadeId]);

  const unidade = unidadeId === null ? '—' : nomeUnidade(unidades, unidadeId);
  const selo = (situacao: string) => <span className={`pf-badge pf-badge--${TOM[situacao]}`}>{ROTULO_SITUACAO[situacao]}</span>;

  const rodape = (
    <div className="agd__acoes">
      {verValores && alvo.tipo === 'evento' && alvo.item.id && <FinanceiroEvento id={alvo.item.id} nome={alvo.item.nome} />}
      <button type="button" className="pf-btn pf-btn--primary" data-acao="editar" onClick={aoEditar}>
        <Icone nome="editar" tamanho={16} /> Editar
      </button>
    </div>
  );

  if (alvo.tipo === 'escala') {
    const e = alvo.item;
    const equipe = e.manobristaIds;
    const previstos = eventoVinculado?.equipePrevista;
    return (
      <Modal variante="lateral" titulo={eventoVinculado?.nome ?? `Escala · ${unidade}`} subtitulo={eventoVinculado ? `Escala · ${unidade}` : undefined}
        aoFechar={aoFechar} cabecalho={cabecalho} rodape={rodape}>
        <div className="agd">
          <div className="agd__selo">{selo(e.situacao)}</div>
          <p className="agd__quando"><Icone nome="relogio" tamanho={16} /><Quando inicio={e.inicio} fim={e.fim} /></p>
          <dl className="agd__lista">
            <div><dt>Unidade</dt><dd>{unidade}</dd></div>
            <div><dt>Responsável</dt><dd>{e.responsavel}</dd></div>
            {e.eventoId && (
              <div><dt>Evento</dt><dd><button type="button" className="agd__link" onClick={() => aoAbrirEvento(e.eventoId!)}>
                {eventoVinculado?.nome ?? `Evento #${e.eventoId}`} <Icone nome="avancar" tamanho={14} /></button></dd></div>
            )}
          </dl>
          <p className="agd__titulo">Equipe · {previstos ? `${equipe.length} de ${previstos} previstos` : `${equipe.length} na equipe`}</p>
          {equipe.length ? (
            <ul className="agd__equipe">
              {equipe.map((id) => {
                const nome = nomeManobrista(manobristas, id);
                return <li key={id}><span className="agd__avatar" aria-hidden="true">{nome.trim().charAt(0).toUpperCase()}</span>{nome}</li>;
              })}
            </ul>
          ) : <p className="agd__vazio">Nenhum profissional escalado.</p>}
          {e.observacoes && (<><p className="agd__titulo">Observações</p><p className="agd__obs">{e.observacoes}</p></>)}
        </div>
      </Modal>
    );
  }

  const v = alvo.item;
  const mostraValores = verValores && !v.valoresOcultos;
  return (
    <Modal variante="lateral" titulo={v.nome} subtitulo={`${v.contratante} · ${unidade}`} aoFechar={aoFechar} cabecalho={cabecalho} rodape={rodape}>
      <div className="agd">
        <div className="agd__selo">{selo(v.situacao)}</div>
        <p className="agd__quando"><Icone nome="relogio" tamanho={16} /><Quando inicio={v.inicio} fim={v.fim} /></p>
        <dl className="agd__lista">
          <div><dt>Local</dt><dd>{v.local}</dd></div>
          <div><dt>Contratante</dt><dd>{v.contratante}</dd></div>
          <div><dt>Responsável</dt><dd>{v.responsavel}</dd></div>
          <div><dt>Unidade</dt><dd>{unidade}</dd></div>
          <div><dt>Veículos previstos</dt><dd>{v.veiculosPrevistos}</dd></div>
          <div><dt>Equipe prevista</dt><dd>{v.equipePrevista}</dd></div>
          {mostraValores && v.valorContratado != null && <div><dt>Valor contratado</dt><dd>{moeda(v.valorContratado)}</dd></div>}
          {mostraValores && v.despesasPrevistas != null && <div><dt>Despesas previstas</dt><dd>{moeda(v.despesasPrevistas)}</dd></div>}
          {mostraValores && v.valorContratado != null && v.despesasPrevistas != null && <div><dt>Resultado previsto</dt><dd>{moeda(v.valorContratado - v.despesasPrevistas)}</dd></div>}
        </dl>
        <p className="agd__titulo">Escalas deste evento</p>
        {escalasLigadas === null ? <p className="agd__vazio" role="status">Carregando…</p> : escalasLigadas.length ? (
          <ul className="agd__escalas">
            {escalasLigadas.map((s) => (
              <li key={s.id}>
                <button type="button" className="agd__escala" onClick={() => aoAbrirEscala(s.id!)}>
                  <span><strong><Quando inicio={s.inicio} fim={s.fim} /></strong>
                    <small>{s.responsavel} · {s.manobristaIds.length} na equipe</small></span>
                  <span className={`pf-badge pf-badge--${TOM[s.situacao]}`}>{ROTULO_SITUACAO[s.situacao]}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : <p className="agd__vazio">Nenhuma escala ligada a este evento.</p>}
        {v.observacoes && (<><p className="agd__titulo">Observações</p><p className="agd__obs">{v.observacoes}</p></>)}
      </div>
    </Modal>
  );
}
