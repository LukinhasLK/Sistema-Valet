import { useEffect, useRef, useState } from 'react';
import type { GestoReacao } from '../../nucleo/servicos/reacoes';
import type { ReacaoPerdidinho } from './Perdidinho';

/** Depois da entrada do Perdidinho (280 ms): o gesto não briga com ela. */
export const ATRASO_GESTO_AO_MONTAR_MS = 320;

/**
 * Para um Perdidinho que nasce junto com o momento (faixa do celular, ficha de papel): a prop `reacao` não toca na
 * montagem, então o gesto é pedido um instante depois, uma vez por `tipo` recebido. Sem `tipo`, nada.
 * Com reduzir movimento o próprio Perdidinho ignora o gesto (só a expressão fica).
 */
export function useGestoAoMontar(tipo: GestoReacao | null | undefined, atrasoMs = ATRASO_GESTO_AO_MONTAR_MS): ReacaoPerdidinho | undefined {
  const [reacao, setReacao] = useState<ReacaoPerdidinho>();
  const conta = useRef(0);
  useEffect(() => {
    if (!tipo) return undefined;
    const espera = setTimeout(() => {
      conta.current += 1;
      setReacao({ tipo, chave: conta.current });
    }, atrasoMs);
    return () => clearTimeout(espera);
  }, [tipo, atrasoMs]);
  return reacao;
}
