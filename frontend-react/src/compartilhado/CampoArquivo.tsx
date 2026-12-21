import { DragEvent, useEffect, useId, useRef, useState } from 'react';
import { Icone } from './Icone';
import './campo-arquivo.scss';

export interface TipoAceito {
  /** Extensões em minúsculas, sem ponto (ex.: 'pdf'). */
  extensoes: string[];
  /** MIME types para o atributo accept (ex.: 'application/pdf'). */
  mimes: string[];
}

interface Props {
  id: string;
  rotulo: string;
  arquivo: File | null;
  aoMudar: (arquivo: File | null) => void;
  tipos: TipoAceito;
  tamanhoMaximoMb: number;
  /** Texto dos tipos exibido ao usuário (ex.: "PDF"). */
  descricaoTipos: string;
  /** Abre a câmera no celular quando o input aceita imagem; é uma sugestão, o usuário ainda pode escolher da galeria. */
  camera?: boolean;
  desabilitado?: boolean;
  /** 0 a 100 quando há envio em andamento. */
  progresso?: number | null;
  /** Erro externo (ex.: falha de rede no envio). */
  erro?: string;
}

export const tamanhoLegivel = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
};

/** Área de envio de arquivo: arrastar e soltar, validação de tipo/tamanho, pré-visualização e troca/remoção. */
export function CampoArquivo({ id, rotulo, arquivo, aoMudar, tipos, tamanhoMaximoMb, descricaoTipos, camera, desabilitado, progresso, erro }: Props) {
  const [arrastando, setArrastando] = useState(false);
  const [erroLocal, setErroLocal] = useState('');
  const [miniatura, setMiniatura] = useState('');
  const entrada = useRef<HTMLInputElement>(null);
  const dicaId = useId();
  const aceitaImagem = tipos.mimes.some((m) => m.startsWith('image/'));

  useEffect(() => {
    if (!arquivo || !arquivo.type.startsWith('image/') || typeof URL.createObjectURL !== 'function') { setMiniatura(''); return; }
    const url = URL.createObjectURL(arquivo);
    setMiniatura(url);
    return () => URL.revokeObjectURL(url);
  }, [arquivo]);

  function validar(escolhido: File | undefined) {
    if (!escolhido) return;
    const extensao = escolhido.name.split('.').pop()?.toLowerCase() ?? '';
    if (!tipos.extensoes.includes(extensao) && !tipos.mimes.includes(escolhido.type)) {
      setErroLocal(`Tipo não aceito. Envie ${descricaoTipos}.`);
      return;
    }
    if (escolhido.size > tamanhoMaximoMb * 1024 * 1024) {
      setErroLocal(`O arquivo tem ${tamanhoLegivel(escolhido.size)}. O máximo é ${tamanhoMaximoMb} MB.`);
      return;
    }
    setErroLocal('');
    aoMudar(escolhido);
  }

  function aoSoltar(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setArrastando(false);
    if (!desabilitado) validar(e.dataTransfer.files[0]);
  }

  const abrir = () => entrada.current?.click();
  const remover = () => { setErroLocal(''); aoMudar(null); };
  const mensagem = erroLocal || erro || '';
  const accept = [...tipos.mimes, ...tipos.extensoes.map((x) => `.${x}`)].join(',');

  return (
    <div className="campo-arquivo" data-arrastando={arrastando || undefined}>
      <span className="pf-label" id={`${id}-rotulo`}>{rotulo}</span>
      <input ref={entrada} id={id} className="campo-arquivo__entrada" type="file" accept={accept}
        {...(camera && aceitaImagem ? { capture: 'environment' as const } : {})}
        disabled={desabilitado} aria-labelledby={`${id}-rotulo`} aria-describedby={dicaId}
        onChange={(e) => { validar(e.target.files?.[0]); e.target.value = ''; }} />

      {arquivo ? (
        <div className="campo-arquivo__escolhido" role="group" aria-label="Arquivo escolhido">
          <span className="campo-arquivo__miniatura" aria-hidden="true">
            {miniatura ? <img src={miniatura} alt="" /> : <Icone nome="documento" tamanho={24} />}
          </span>
          <span className="campo-arquivo__texto">
            <strong>{arquivo.name}</strong>
            <small>{tamanhoLegivel(arquivo.size)}</small>
            {typeof progresso === 'number' && (
              <span className="campo-arquivo__barra" role="progressbar" aria-label="Enviando comprovante" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progresso}>
                <span style={{ width: `${progresso}%` }} />
              </span>
            )}
          </span>
          <span className="campo-arquivo__acoes">
            <button type="button" className="pf-btn pf-btn--ghost" onClick={abrir} disabled={desabilitado}>Trocar</button>
            <button type="button" className="pf-btn pf-btn--ghost perigo" onClick={remover} disabled={desabilitado}>Remover</button>
          </span>
        </div>
      ) : (
        <div className="campo-arquivo__area" onDragOver={(e) => { e.preventDefault(); if (!desabilitado) setArrastando(true); }}
          onDragLeave={() => setArrastando(false)} onDrop={aoSoltar}>
          <Icone nome="documento" tamanho={28} />
          <p>Arraste o comprovante aqui ou escolha um arquivo</p>
          <button type="button" className="pf-btn pf-btn--ghost" onClick={abrir} disabled={desabilitado}>Escolher arquivo</button>
        </div>
      )}
      <p className="campo-arquivo__dica" id={dicaId}>{descricaoTipos} · até {tamanhoMaximoMb} MB</p>
      <p className="pf-error" role="alert">{mensagem}</p>
      <p className="campo-arquivo__anuncio" role="status" aria-live="polite">{arquivo ? `Arquivo ${arquivo.name} selecionado.` : ''}</p>
    </div>
  );
}

interface AnexoProps {
  nome: string;
  detalhe?: string;
  aoVer: () => void;
  aoBaixar: () => void;
  aoTrocar?: () => void;
  desabilitado?: boolean;
}

/** Comprovante já anexado: ícone, nome e ações Ver / Baixar / Trocar. */
export function AnexoExistente({ nome, detalhe, aoVer, aoBaixar, aoTrocar, desabilitado }: AnexoProps) {
  return (
    <div className="campo-arquivo__escolhido" role="group" aria-label="Comprovante anexado">
      <span className="campo-arquivo__miniatura" aria-hidden="true"><Icone nome="documento" tamanho={24} /></span>
      <span className="campo-arquivo__texto"><strong>{nome}</strong>{detalhe && <small>{detalhe}</small>}</span>
      <span className="campo-arquivo__acoes">
        <button type="button" className="pf-btn pf-btn--ghost" onClick={aoVer} disabled={desabilitado}>Ver</button>
        <button type="button" className="pf-btn pf-btn--ghost" onClick={aoBaixar} disabled={desabilitado}>Baixar</button>
        {aoTrocar && <button type="button" className="pf-btn pf-btn--ghost" onClick={aoTrocar} disabled={desabilitado}>Trocar</button>}
      </span>
    </div>
  );
}
