import { MouseEvent, ReactNode, useEffect, useRef, useState } from 'react';
import { CopyButton, CopyButtonIcon } from '@animate-ui/react/primitives/buttons/copy';
import { Icone } from './Icone';
import './botao-copiar.scss';

interface Props {
  /** Texto que vai para a área de transferência. */
  texto: string;
  children: ReactNode;
  className?: string;
  /** Chamado depois de copiar (o aviso/feedback textual continua com a tela). */
  aoCopiar?: () => void;
  /** Chamado se o navegador recusar a cópia (ex.: sem permissão). */
  aoFalhar?: () => void;
}

/**
 * Botão "Copiar" com a troca animada copiar → ✓ do Animate UI.
 * A cópia é feita aqui (não no primitivo) para a tela poder mostrar a orientação de cópia manual quando falha.
 * O toque (scale) é do primitivo; o `transform` de :active do .pf-btn fica desligado em botao-copiar.scss.
 */
export function BotaoCopiar({ texto, children, className = 'pf-btn pf-btn--ghost', aoCopiar, aoFalhar }: Props) {
  const [copiado, setCopiado] = useState(false);
  const relogio = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(relogio.current), []);

  async function copiar(e: MouseEvent<HTMLButtonElement>) {
    e.preventDefault(); // impede a cópia própria do primitivo
    try {
      await navigator.clipboard.writeText(texto);
      setCopiado(true);
      clearTimeout(relogio.current);
      relogio.current = setTimeout(() => setCopiado(false), 2000);
      aoCopiar?.();
    } catch {
      aoFalhar?.();
    }
  }

  return (
    <CopyButton type="button" className={`${className} botao-copiar`} content={texto} copied={copiado} onClick={copiar}>
      <CopyButtonIcon icon={<Icone nome="copiar" tamanho={16} />} copiedIcon={<Icone nome="check" tamanho={16} />} />
      {children}
    </CopyButton>
  );
}
