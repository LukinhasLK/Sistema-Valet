import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useIsMobile } from '../nucleo/estado/layout';
import { hojeIso } from '../nucleo/servicos/periodo';
import { Calendario } from './Calendario';
import {
  ajustarFim, dataHoraValida, diaCurto, diaLongo, formatarDuracao, HORAS_LISTA, indiceMaisProximo, lerHora,
  mascararHora, minutosEntre, parteData, parteHora, somarDias, somarHoras,
} from './dataHoraUtil';
import { Icone } from './Icone';
import './seletor.scss';
import './seletor-data-hora.scss';

interface Props {
  /** Valor no formato datetime-local ("AAAA-MM-DDTHH:MM") ou vazio. */
  valor: string;
  aoMudar: (valor: string) => void;
  /** "Início" ou "Fim". */
  rotulo: string;
  id?: string;
  name?: string;
  obrigatorio?: boolean;
  invalido?: boolean;
  mensagem?: string;
  desabilitado?: boolean;
  /** Só para o Fim: início de referência ("+1 dia", duração e validação). */
  referenciaInicio?: string;
  /** O fim acompanha o início (ainda não foi editado à mão). */
  sugerido?: boolean;
  /** Horas somadas ao início na sugestão (usado na legenda e na hora padrão do fim). */
  horasSugeridas?: number;
}

/** Hora atual arredondada para baixo em passos de 30 min (marca a opção "agora" da lista). */
function horaAgora(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${d.getMinutes() >= 30 ? '30' : '00'}`;
}
const proximaMeiaHora = () => {
  const d = new Date();
  const total = d.getHours() * 60 + d.getMinutes();
  const arred = Math.min(Math.ceil(total / 30) * 30, 23 * 60 + 30);
  return `${String(Math.floor(arred / 60)).padStart(2, '0')}:${arred % 60 ? '30' : '00'}`;
};

/**
 * Data (com o Calendario do sistema) e hora (digitável, com lista de 30 em 30 min) lado a lado.
 * Entrega e recebe o mesmo formato do datetime-local.
 */
export function SeletorDataHora({
  valor, aoMudar, rotulo, id: idProp, name, obrigatorio, invalido, mensagem, desabilitado, referenciaInicio, sugerido, horasSugeridas,
}: Props) {
  const gerado = useId();
  const id = idProp ?? gerado;
  const isMobile = useIsMobile();
  const campoHora = useRef<HTMLInputElement>(null);
  const campoFolha = useRef<HTMLInputElement>(null);
  const lista = useRef<HTMLUListElement>(null);
  const caixaHora = useRef<HTMLDivElement>(null);
  const centralizar = useRef(false);
  const recemFocado = useRef(false);
  const [texto, setTexto] = useState(() => parteHora(valor));
  const [erroHora, setErroHora] = useState('');
  const [aberto, setAberto] = useState(false);
  const [ativo, setAtivo] = useState(0);
  const [navegou, setNavegou] = useState(false);
  const [posicao, setPosicao] = useState<{ left: number; top: number } | null>(null);

  const idLista = `${id}-lista`;
  const idErro = `${id}-erro`;
  const idLegenda = `${id}-legenda`;
  const refValida = !!referenciaInicio && dataHoraValida(referenciaInicio);
  const completo = dataHoraValida(valor);

  // Mudanças vindas de fora (início que arrasta o fim sugerido, calendário, edição) atualizam o texto da hora.
  useEffect(() => {
    if (!dataHoraValida(valor)) return;
    const leitura = lerHora(texto);
    if (!leitura.ok || leitura.hora !== parteHora(valor)) { setTexto(parteHora(valor)); setErroHora(''); }
    // Só quando o valor muda: o texto em digitação não deve ser sobrescrito.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [valor]);

  const dataPadrao = () => parteData(valor) || (refValida ? parteData(referenciaInicio!) : hojeIso());

  function mudarHora(hora: string) {
    let novo = `${dataPadrao()}T${hora}`;
    if (refValida) novo = ajustarFim(referenciaInicio!, novo);
    if (novo !== valor) aoMudar(novo);
  }

  function mudarData(data: string) {
    if (!data) { aoMudar(''); return; }
    const leitura = lerHora(texto);
    const hora = leitura.ok ? leitura.hora
      : refValida ? parteHora(somarHoras(referenciaInicio!, horasSugeridas ?? 0)) : '08:00';
    setTexto(hora);
    setErroHora('');
    aoMudar(`${data}T${hora}`);
  }

  function confirmar() {
    if (!texto && !valor) return;
    const leitura = lerHora(texto);
    if (leitura.ok) {
      setTexto(leitura.hora);
      setErroHora('');
      mudarHora(leitura.hora);
    } else {
      setErroHora(leitura.erro);
      const data = parteData(valor);
      if (valor !== (data ? `${data}T` : '')) aoMudar(data ? `${data}T` : '');
    }
  }

  function abrir() {
    if (desabilitado) return;
    const leitura = lerHora(texto);
    const base = leitura.ok ? leitura.hora : proximaMeiaHora();
    setAtivo(indiceMaisProximo(base));
    setNavegou(false);
    centralizar.current = true;
    setAberto(true);
  }

  function fechar(devolverFoco = false) {
    setAberto(false);
    if (devolverFoco) { requestAnimationFrame(() => campoHora.current?.focus({ preventScroll: true })); }
  }

  function escolher(hora: string) {
    setTexto(hora);
    setErroHora('');
    mudarHora(hora);
    fechar(isMobile);
  }

  function aoDigitar(bruto: string) {
    // Campo cheio e sem seleção: o dígito novo recomeça a hora.
    const digitos = bruto.replace(/\D/g, '');
    const m = mascararHora(digitos.length > 4 ? digitos.slice(-1) : digitos);
    setTexto(m);
    setNavegou(false);
    setErroHora('');
    const leitura = lerHora(m);
    if (leitura.ok) setAtivo(indiceMaisProximo(leitura.hora));
    if (!aberto) { centralizar.current = true; setAberto(true); }
    if (m.length === 5 && leitura.ok) mudarHora(leitura.hora);
  }

  function aoTeclar(e: React.KeyboardEvent) {
    // Hora completa sem tudo selecionado: o dígito digitado recomeça a hora (evita "08:00" virar mistura).
    const campo = e.target as HTMLInputElement;
    if (/^\d$/.test(e.key) && !e.metaKey && !e.ctrlKey && texto.length === 5 && campo.tagName === 'INPUT' && !campo.readOnly
      && (campo.selectionStart !== 0 || campo.selectionEnd !== 5)) {
      e.preventDefault();
      aoDigitar(e.key);
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!aberto) { abrir(); return; }
      setNavegou(true);
      setAtivo((a) => Math.max(0, Math.min(HORAS_LISTA.length - 1, a + (e.key === 'ArrowDown' ? 1 : -1))));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (aberto && navegou) escolher(HORAS_LISTA[ativo]);
      else { confirmar(); fechar(isMobile); }
    } else if (e.key === 'Escape' && aberto) {
      e.preventDefault();
      e.stopPropagation();
      fechar(isMobile);
    } else if (e.key === 'Tab') {
      confirmar();
      setAberto(false);
    }
  }

  // Posição da lista junto ao campo (desktop).
  useLayoutEffect(() => {
    if (!aberto || isMobile || !caixaHora.current) return;
    const r = caixaHora.current.getBoundingClientRect();
    const altura = 294;
    const acima = r.bottom + altura > innerHeight - 8 && r.top > altura;
    setPosicao({ left: Math.max(8, Math.min(r.right - 132, innerWidth - 140)), top: acima ? r.top - altura : r.bottom + 6 });
  }, [aberto, isMobile]);

  // Rolagem: ao abrir, centraliza a opção; depois só mantém a ativa visível.
  useLayoutEffect(() => {
    if (!aberto) return;
    const ul = lista.current;
    const item = ul?.querySelector<HTMLElement>(`[data-indice="${ativo}"]`);
    if (!ul || !item) return;
    if (centralizar.current) {
      centralizar.current = false;
      ul.scrollTop = item.offsetTop - ul.clientHeight / 2 + item.offsetHeight / 2;
    } else {
      item.scrollIntoView({ block: 'nearest' });
    }
  }, [ativo, aberto, posicao]);

  // Folha no celular: o campo da folha recebe o foco.
  useEffect(() => {
    if (aberto && isMobile) requestAnimationFrame(() => campoFolha.current?.focus({ preventScroll: true }));
  }, [aberto, isMobile]);

  // Fecha ao rolar fora da lista ou redimensionar (desktop).
  useEffect(() => {
    if (!aberto || isMobile) return;
    const rolar = (e: Event) => { if (!lista.current?.parentElement?.contains(e.target as Node)) setAberto(false); };
    const redimensionar = () => setAberto(false);
    window.addEventListener('scroll', rolar, true);
    window.addEventListener('resize', redimensionar);
    return () => { window.removeEventListener('scroll', rolar, true); window.removeEventListener('resize', redimensionar); };
  }, [aberto, isMobile]);

  // Legenda e avisos.
  const minutos = completo && refValida ? minutosEntre(referenciaInicio!, valor) : null;
  const ordemErrada = minutos !== null && minutos <= 0;
  const diaSeguinte = completo && refValida && parteData(valor) === parteData(somarDias(referenciaInicio!, 1)) && minutos! > 0;
  const longo = minutos !== null && minutos > 24 * 60;
  const erro = erroHora || (ordemErrada ? 'O fim precisa ser depois do início' : '') || (invalido ? (mensagem ?? '') : '');
  const marcarInvalido = !!erro || !!invalido;
  const descrito = [erro && idErro, refValida && idLegenda].filter(Boolean).join(' ') || undefined;

  const atual = horaAgora();
  const selecionada = lerHora(texto);
  const horaSelecionada = completo ? parteHora(valor) : selecionada.ok ? selecionada.hora : '';
  const nomeHora = `Hora de ${rotulo.toLowerCase()}`;

  const opcoes = HORAS_LISTA.map((h, i) => (
    <li key={h} id={`${id}-op-${i}`} role="option" aria-selected={h === horaSelecionada} data-indice={i}
      className={`pf-seletor__opcao${i === ativo ? ' pf-seletor__opcao--ativa' : ''}${h === horaSelecionada ? ' pf-seletor__opcao--selecionada' : ''}${h === atual ? ' pf-seletor__opcao--atual' : ''}`}
      onPointerDown={(e) => e.preventDefault()} onPointerMove={() => setAtivo(i)} onClick={() => escolher(h)}>
      <span className="pf-seletor__marca">{h === horaSelecionada && <Icone nome="check" tamanho={15} espessura={2.2} />}</span>
      <span className="pf-seletor__rotulo">{h}</span>
    </li>
  ));
  const idAtivo = aberto ? `${id}-op-${ativo}` : undefined;

  const painel = aberto && (
    <pf-seletor>
      {isMobile && <div className="pf-seletor__veu" onClick={() => fechar(true)} />}
      <div className={`pf-seletor__painel pf-seletor__painel--hora${isMobile ? ' pf-seletor__painel--folha' : ''}`}
        style={!isMobile && posicao ? { left: posicao.left, top: posicao.top } : undefined}
        role={isMobile ? 'dialog' : undefined} aria-label={isMobile ? nomeHora : undefined}
        onPointerDown={isMobile ? undefined : (e) => e.preventDefault()} onKeyDown={isMobile ? aoTeclar : undefined}>
        {isMobile && (
          <>
            <p className="pf-seletor__titulo">{nomeHora}</p>
            <input ref={campoFolha} className="pf-sdh__campo-folha" type="text" role="combobox" inputMode="numeric" enterKeyHint="done"
              autoComplete="off" placeholder="18:30" aria-label={nomeHora} aria-expanded aria-controls={idLista} aria-autocomplete="list"
              aria-activedescendant={idAtivo} value={texto} onChange={(e) => aoDigitar(e.target.value)} />
          </>
        )}
        <ul ref={lista} id={idLista} role="listbox" aria-label={nomeHora} className="pf-seletor__lista">{opcoes}</ul>
      </div>
    </pf-seletor>
  );

  return (
    <div className="pf-sdh" data-sugerido={sugerido ? 'true' : undefined}>
      <span className="pf-sdh__rotulo" id={`${id}-rotulo`}>{rotulo}</span>
      <div className="pf-sdh__grupo" role="group" aria-labelledby={`${id}-rotulo`}
        data-invalido={marcarInvalido ? 'true' : undefined} data-desabilitado={desabilitado ? 'true' : undefined}
        data-mais-um-dia={diaSeguinte ? 'true' : undefined}>
        <div className="pf-sdh__data">
          <Calendario>
            <input id={`${id}-data`} type="date" required={obrigatorio} disabled={desabilitado} aria-label={`${rotulo}, data`}
              min={refValida ? parteData(referenciaInicio!) : undefined}
              aria-invalid={marcarInvalido || undefined} aria-describedby={descrito}
              className={marcarInvalido ? 'ng-invalid ng-touched' : undefined}
              value={parteData(valor)} onChange={(e) => mudarData(e.target.value)} />
          </Calendario>
        </div>
        <div className="pf-sdh__hora" ref={caixaHora}>
          <Icone nome="relogio" tamanho={16} />
          <input ref={campoHora} id={`${id}-hora`} type="text" role="combobox" inputMode="numeric" enterKeyHint="next" autoComplete="off"
            placeholder="00:00" disabled={desabilitado} readOnly={isMobile}
            aria-label={nomeHora} aria-expanded={aberto} aria-controls={idLista} aria-autocomplete="list" aria-haspopup="listbox"
            aria-activedescendant={isMobile ? undefined : idAtivo} aria-invalid={marcarInvalido || undefined} aria-describedby={descrito}
            value={texto}
            onChange={(e) => aoDigitar(e.target.value)} onKeyDown={aoTeclar}
            onFocus={(e) => { if (!isMobile) { e.currentTarget.select(); recemFocado.current = true; abrir(); } }}
            onMouseUp={(e) => { if (recemFocado.current) { e.preventDefault(); recemFocado.current = false; } }} onClick={() => { if (!aberto) abrir(); }}
            onBlur={() => { if (!isMobile) { confirmar(); setAberto(false); } }} />
          {diaSeguinte && <span className="pf-sdh__chip" aria-hidden="true">+1 dia</span>}
        </div>
      </div>
      {name && <input type="hidden" name={name} value={valor} />}
      {refValida && (
        <div id={idLegenda} className="pf-sdh__legenda" aria-live="polite" aria-atomic="true">
          {diaSeguinte && (
            <>
              <span aria-hidden="true">Termina {diaCurto(valor)} · {formatarDuracao(minutos!)}</span>
              <span className="pf-sdh__sr">Termina {diaLongo(valor)}, às {parteHora(valor)}</span>
            </>
          )}
          {!diaSeguinte && sugerido && !!horasSugeridas && !ordemErrada && <span>Sugerido: {horasSugeridas}h depois do início</span>}
          {longo && <span className="pf-sdh__aviso" style={{ display: 'block' }}>Este evento dura {formatarDuracao(minutos!)}. Está certo?</span>}
        </div>
      )}
      {erro && <p id={idErro} className="pf-error">{erro}</p>}
      {painel && createPortal(painel, document.body)}
    </div>
  );
}
