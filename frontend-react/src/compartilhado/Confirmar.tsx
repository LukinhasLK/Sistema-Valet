import { Modal } from './Modal';
import './confirmar.scss';

interface Props {
  /** Título do diálogo. Padrão: "Confirmar exclusão". */
  titulo?: string;
  mensagem: string;
  /** Botão da ação (vermelho). Padrão: "Excluir". Diga o que acontece: "Sim, cancelar ficha". */
  rotuloConfirmar?: string;
  /** Botão que só fecha. Padrão: "Cancelar". Use "Voltar" quando a ação também se chama "cancelar…". */
  rotuloCancelar?: string;
  aoConfirmar: () => void;
  aoCancelar: () => void;
}

export function Confirmar({
  titulo = 'Confirmar exclusão', mensagem, rotuloConfirmar = 'Excluir', rotuloCancelar = 'Cancelar', aoConfirmar, aoCancelar,
}: Props) {
  return (
    <pf-confirm>
      <Modal titulo={titulo} aoFechar={aoCancelar}>
        <p className="msg">{mensagem}</p>
        <div className="acoes">
          <button type="button" className="pf-btn pf-btn--ghost" onClick={aoCancelar}>{rotuloCancelar}</button>
          <button type="button" className="pf-btn pf-btn--danger" onClick={aoConfirmar}>{rotuloConfirmar}</button>
        </div>
      </Modal>
    </pf-confirm>
  );
}
