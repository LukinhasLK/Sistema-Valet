import { FormEvent, useEffect, useId, useRef, useState } from 'react';
import { Calendario } from '../../compartilhado/Calendario';
import { Modal } from '../../compartilhado/Modal';
import { avisos } from '../../nucleo/estado/aviso';
import { fichasServico } from '../../nucleo/estado/fichas';
import { Ficha, Turno } from '../../nucleo/modelos';
import { mensagemDeErro } from '../../nucleo/servicos/api';
import { hojeIso, MESES } from '../../nucleo/servicos/periodo';
import { reagir } from '../../nucleo/servicos/reacoes';
import './corrigir-data.scss';

export const MOTIVO_MIN = 10;
export const MOTIVO_MAX = 300;

const rotuloMes = (iso: string, comAno: boolean) => {
  const nome = MESES[Number(iso.slice(5, 7)) - 1];
  return comAno ? `${nome} de ${iso.slice(0, 4)}` : nome;
};

/** Aviso de impacto quando a nova data cai em outro mês; null quando o mês não muda. */
export function avisoDeMeses(dataAtual: string, novaData: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(novaData) || dataAtual.slice(0, 7) === novaData.slice(0, 7)) return null;
  const comAno = dataAtual.slice(0, 4) !== novaData.slice(0, 4);
  return `O resultado e a divisão de lucro de ${rotuloMes(dataAtual, comAno)} e ${rotuloMes(novaData, comAno)} vão mudar.`;
}

interface Props {
  ficha: Ficha;
  aoFechar: () => void;
  aoCorrigir?: (ficha: Ficha) => void;
}

/** Diálogo do proprietário para corrigir data/turno de uma ficha, com motivo registrado no histórico. */
export function CorrigirDataDialogo({ ficha, aoFechar, aoCorrigir }: Props) {
  const id = useId();
  const [data, setData] = useState(ficha.data);
  const [turno, setTurno] = useState<Turno>(ficha.turno);
  const [motivo, setMotivo] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const campoData = useRef<HTMLInputElement>(null);
  const hoje = hojeIso();

  // O Modal foca o próprio painel ao abrir; depois dele, o foco vai ao primeiro campo.
  useEffect(() => {
    const quadro = requestAnimationFrame(() => campoData.current?.focus({ preventScroll: true }));
    return () => cancelAnimationFrame(quadro);
  }, []);

  const tamanho = motivo.trim().length;
  const motivoValido = tamanho >= MOTIVO_MIN && tamanho <= MOTIVO_MAX;
  const dataValida = /^\d{4}-\d{2}-\d{2}$/.test(data) && data <= hoje;
  const mudou = data !== ficha.data || turno !== ficha.turno;
  const meses = avisoDeMeses(ficha.data, data);
  const [tocado, setTocado] = useState(false);

  async function enviar(evento: FormEvent) {
    evento.preventDefault();
    setTocado(true);
    if (enviando || !motivoValido || !dataValida || !mudou) return;
    setEnviando(true);
    setErro(null);
    try {
      const { ficha: atualizada } = await fichasServico.corrigirData(ficha.id, { data, turno, motivo: motivo.trim() });
      avisos.sucesso('Data corrigida.');
      reagir('dataCorrigida');
      aoCorrigir?.(atualizada);
      aoFechar();
    } catch (e) {
      setErro(mensagemDeErro(e, 'Não foi possível corrigir a data agora.'));
      reagir('erroAoSalvar');
      setEnviando(false);
    }
  }

  const formulario = `${id}-form`;
  return (
    <pf-corrigir-data>
      <Modal titulo="Corrigir data" subtitulo="O motivo fica registrado no histórico da ficha." aoFechar={aoFechar}
        sujo={!enviando && (!!motivo.trim() || data !== ficha.data || turno !== ficha.turno)}
        rodape={(
          <div className="corrigir__acoes">
            <button type="button" className="pf-btn pf-btn--ghost" onClick={aoFechar} disabled={enviando}>Cancelar</button>
            <button type="submit" form={formulario} className="pf-btn pf-btn--primary" disabled={enviando}>
              {enviando ? 'Corrigindo…' : 'Corrigir data'}
            </button>
          </div>
        )}>
        <form id={formulario} className="corrigir" onSubmit={enviar} noValidate>
          <div className="pf-field">
            <label className="pf-label" htmlFor={`${id}-data`}>Nova data</label>
            <Calendario>
              <input ref={campoData} id={`${id}-data`} type="date" className="pf-input" required max={hoje}
                value={data} onChange={(e) => setData(e.target.value)}
                aria-invalid={tocado && !dataValida} aria-describedby={meses ? `${id}-meses` : undefined} />
            </Calendario>
            {tocado && !dataValida && <span className="pf-error">Informe uma data até hoje.</span>}
          </div>
          <div className="pf-field">
            <span className="pf-label" id={`${id}-turno`}>Turno</span>
            <div className="pf-radio-group" role="radiogroup" aria-labelledby={`${id}-turno`}>
              {(['dia', 'noite'] as Turno[]).map((t) => (
                <label key={t} className={`pf-radio${turno === t ? ' pf-radio--checked' : ''}`}>
                  <input type="radio" name={`${id}-turno`} value={t} checked={turno === t} onChange={() => setTurno(t)} />
                  {t === 'dia' ? 'Dia' : 'Noite'}
                </label>
              ))}
            </div>
          </div>
          {meses && <p id={`${id}-meses`} className="corrigir__meses" data-testid="aviso-meses">{meses}</p>}
          <div className="pf-field">
            <label className="pf-label" htmlFor={`${id}-motivo`}>Motivo da correção</label>
            <textarea id={`${id}-motivo`} className="pf-input" rows={3} maxLength={MOTIVO_MAX} required
              value={motivo} onChange={(e) => setMotivo(e.target.value)}
              aria-invalid={tocado && !motivoValido} aria-describedby={`${id}-contador`} />
            <div className="corrigir__rodape-campo">
              {tocado && !motivoValido
                ? <span className="pf-error">Explique o motivo com pelo menos {MOTIVO_MIN} caracteres.</span> : <span />}
              <span id={`${id}-contador`} className="corrigir__contador">{tamanho}/{MOTIVO_MAX}</span>
            </div>
          </div>
          {tocado && dataValida && !mudou && <p className="pf-error">Escolha uma data ou turno diferente do atual.</p>}
          {erro && <p className="pf-error corrigir__erro" role="alert">{erro}</p>}
        </form>
      </Modal>
    </pf-corrigir-data>
  );
}
