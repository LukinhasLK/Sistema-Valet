import { ChangeEvent, ClipboardEvent, useEffect, useId, useState } from 'react';
import './campo-dinheiro.scss';

/** Maior valor aceito pelo servidor (NUMERIC(12,2)). */
export const MAXIMO_DINHEIRO = 9_999_999_999.99;

const FORMATO = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Limpa o que a pessoa digitou ou colou: só dígitos, ponto e vírgula; no máximo 2 casas depois da vírgula.
 * "R$ 1.500,509" → "1.500,50".
 */
export function limparTextoDinheiro(texto: string): string {
  const limpo = (texto ?? '').replace(/[^\d.,]/g, '');
  const virgula = limpo.lastIndexOf(',');
  if (virgula < 0) return limpo;
  const inteiro = limpo.slice(0, virgula).replace(/,/g, '');
  return `${inteiro},${limpo.slice(virgula + 1).replace(/[.,]/g, '').slice(0, 2)}`;
}

/**
 * Texto em reais → decimal com ponto e 2 casas ("1500.00"), ou "" quando vazio.
 * Vírgula é a casa decimal; ponto é separador de milhar ("1.500" = mil e quinhentos).
 * Exceção (valor colado de planilha/sistema): sem vírgula e com UM ponto seguido de 1 ou 2 dígitos no fim,
 * o ponto é decimal ("1500.5" = 1.500,50), porque milhar sempre tem 3 dígitos.
 */
export function textoParaDecimal(texto: string): string {
  const limpo = (texto ?? '').replace(/[^\d.,]/g, '');
  if (!/\d/.test(limpo)) return '';
  let inteiro: string;
  let fracao: string;
  const virgula = limpo.lastIndexOf(',');
  if (virgula >= 0) {
    inteiro = limpo.slice(0, virgula).replace(/[.,]/g, '');
    fracao = limpo.slice(virgula + 1).replace(/[.,]/g, '');
  } else if (/^\d*\.\d{1,2}$/.test(limpo)) {
    [inteiro, fracao] = limpo.split('.');
  } else {
    inteiro = limpo.replace(/\./g, '');
    fracao = '';
  }
  inteiro = inteiro.replace(/^0+(?=\d)/, '') || '0';
  return `${inteiro}.${fracao.slice(0, 2).padEnd(2, '0')}`;
}

/** Decimal com ponto ("1500.5", "1500.00") → texto em reais sem o símbolo ("1.500,50"). Vazio/ inválido → "". */
export function decimalParaTexto(valor: string | number | null | undefined): string {
  if (valor === null || valor === undefined || valor === '') return '';
  const numero = Number(valor);
  return Number.isFinite(numero) ? FORMATO.format(numero) : '';
}

/** Mesmo valor numérico? ("1500" e "1500.00" são iguais). */
const mesmoValor = (a: string, b: string) => (a === '' || b === '' ? a === b : Number(a) === Number(b));

export interface PropsCampoDinheiro {
  id: string;
  /** Com rótulo, o campo vem completo (rótulo + campo + erro). Sem ele, use um <label htmlFor={id}> ou `aria-label`. */
  rotulo?: string;
  /** Decimal com ponto, no formato enviado à API: "1500.00" ou "" (vazio). */
  valor: string;
  /** Recebe o decimal com ponto e 2 casas ("1500.50") ou "" quando a pessoa apaga tudo. */
  aoMudar: (valor: string) => void;
  /** Chamado quando o foco sai do campo (marca o campo como tocado na validação). */
  aoSair?: () => void;
  obrigatorio?: boolean;
  desabilitado?: boolean;
  /** Valor máximo (padrão: R$ 9.999.999.999,99). Acima disso a digitação não é aceita. */
  max?: number;
  /** Mensagem de erro: aparece abaixo do campo e é ligada a ele (aria-describedby). */
  erro?: string;
  /** Destaque de inválido sem mensagem própria (a mensagem fica a cargo da tela). */
  invalido?: boolean;
  name?: string;
  placeholder?: string;
  'aria-describedby'?: string;
  'aria-label'?: string;
}

/**
 * Campo de dinheiro em reais: mostra "R$ 1.500,00", aceita "1500", "1.500", "1.500,50", "1500,5" e valores colados.
 * Ponto de milhar é ignorado; vírgula é decimal. Teclado numérico com vírgula no celular (inputMode="decimal").
 * Enquanto a pessoa digita, o texto não é reescrito (nada de cursor pulando); ao sair, vira "1.500,00".
 */
export function CampoDinheiro({
  id, rotulo, valor, aoMudar, aoSair, obrigatorio, desabilitado, max = MAXIMO_DINHEIRO, erro, invalido, name,
  placeholder = '0,00', 'aria-describedby': descritoPor, 'aria-label': rotuloAcessivel,
}: PropsCampoDinheiro) {
  const [texto, setTexto] = useState(() => decimalParaTexto(valor));
  const idErro = `${useId()}-erro`;

  // Valor trocado por fora (rascunho, reset do formulário): mostra o novo, a não ser que seja o mesmo que já está digitado.
  useEffect(() => {
    setTexto((atual) => (mesmoValor(textoParaDecimal(atual), valor) ? atual : decimalParaTexto(valor)));
  }, [valor]);

  function aplicar(bruto: string) {
    const limpo = limparTextoDinheiro(bruto);
    const decimal = textoParaDecimal(limpo);
    if (decimal !== '' && Number(decimal) > max) return; // acima do máximo: a tecla não entra
    setTexto(limpo);
    if (decimal !== valor) aoMudar(decimal);
  }

  function aoColar(e: ClipboardEvent<HTMLInputElement>) {
    const colado = e.clipboardData.getData('text');
    const el = e.currentTarget;
    // Campo inteiro selecionado (ou vazio): o valor colado substitui tudo, já interpretado ("1500.5" vira 1.500,50).
    const tudo = el.selectionStart === 0 && el.selectionEnd === el.value.length;
    if (!tudo) return;
    e.preventDefault();
    const decimal = textoParaDecimal(colado);
    if (decimal !== '' && Number(decimal) > max) return;
    setTexto(decimalParaTexto(decimal));
    if (decimal !== valor) aoMudar(decimal);
  }

  const comErro = !!erro || !!invalido;
  const descricao = [descritoPor, erro ? idErro : undefined].filter(Boolean).join(' ') || undefined;

  const campo = (
    <span className="pf-dinheiro" data-desabilitado={desabilitado || undefined}>
      <span className="pf-dinheiro__prefixo" aria-hidden="true">R$</span>
      <input
        id={id}
        name={name}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        enterKeyHint="next"
        className={`pf-input pf-dinheiro__campo${comErro ? ' ng-invalid ng-touched' : ''}`}
        value={texto}
        placeholder={placeholder}
        required={obrigatorio}
        aria-required={obrigatorio || undefined}
        disabled={desabilitado}
        aria-invalid={comErro || undefined}
        aria-describedby={descricao}
        aria-label={rotuloAcessivel}
        onChange={(e: ChangeEvent<HTMLInputElement>) => aplicar(e.target.value)}
        onPaste={aoColar}
        onBlur={() => {
          // Ao sair, o texto fica no formato de reais ("1500,5" → "1.500,50").
          setTexto(decimalParaTexto(textoParaDecimal(texto)));
          aoSair?.();
        }}
      />
    </span>
  );

  if (!rotulo) {
    return (
      <>
        {campo}
        {erro && <span id={idErro} className="pf-error">{erro}</span>}
      </>
    );
  }
  return (
    <div className="pf-field">
      <label className="pf-label" htmlFor={id}>{rotulo}{obrigatorio && <span aria-hidden="true"> *</span>}</label>
      {campo}
      {erro && <span id={idErro} className="pf-error">{erro}</span>}
    </div>
  );
}
