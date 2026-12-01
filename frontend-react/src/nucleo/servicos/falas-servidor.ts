import { useEffect, useMemo } from 'react';
import { create } from 'zustand';
import { useAuth } from '../estado/auth';
import { api } from './api';
import { diaSP } from './falas-estado';
import type { ConquistasServidor, DiariasAPagar } from './falas-mes';
import { mesAnteriorDe } from './falas-util';
import { pagamentosServico } from './pagamentos-manobristas';
import { relatoriosServico } from './relatorios';
import type { NivelAcesso } from '../modelos';

/**
 * Dados do servidor para as falas 4, 8 e 14, buscados sob demanda (uma vez por dia e usuário, só para proprietário e gerente,
 * só quando a tela inicial ou o painel do Perdidinho estão à vista). Falha = sem dado = a fala não acontece.
 */

export interface DadosServidorFalas {
  conquistas: ConquistasServidor | null;
  lucroMesAnterior: number | null;
  diarias: DiariasAPagar | null;
}

interface Estado extends DadosServidorFalas {
  usuarioId: number | null;
  dia: string;
}

const VAZIO: Estado = { usuarioId: null, dia: '', conquistas: null, lucroMesAnterior: null, diarias: null };
export const useDadosServidorFalas = create<Estado>(() => VAZIO);

const buscando = new Set<string>();

/** Só para testes e para troca de usuário. */
export function reiniciarDadosServidorFalas(): void {
  buscando.clear();
  useDadosServidorFalas.setState(VAZIO);
}

const FILTRO_VAZIO = { inicio: '', fim: '', manobristaId: 0, unidadeId: 0, busca: '', situacao: '' as const };

async function buscar(usuarioId: number, nivel: NivelAcesso, dia: string, pagar: boolean): Promise<void> {
  const parcial = (p: Partial<DadosServidorFalas>) => {
    const atual = useDadosServidorFalas.getState();
    // Resposta atrasada de outro usuário ou de outro dia é descartada.
    if (atual.usuarioId !== usuarioId || atual.dia !== dia) return;
    useDadosServidorFalas.setState(p);
  };
  const tarefas: Promise<void>[] = [
    api.get<ConquistasServidor>('/conquistas').then((c) => parcial({ conquistas: c })).catch(() => undefined),
  ];
  // Gerente sem "Pagar manobristas" não tem acesso ao resumo de diárias.
  if (pagar) {
    tarefas.push(pagamentosServico.resumo(FILTRO_VAZIO)
      .then((r) => parcial({ diarias: { manobristas: r.manobristasPendentes, valor: r.aPagar } })).catch(() => undefined));
  }
  // O resultado do mês só vale nos 3 primeiros dias e só o proprietário o vê.
  if (nivel === 'Proprietário' && Number(dia.slice(8, 10)) <= 3) {
    const ant = mesAnteriorDe(dia);
    tarefas.push(relatoriosServico.divisao({ mes: ant.mes, ano: ant.ano })
      .then((d) => parcial({ lucroMesAnterior: d.resultado })).catch(() => undefined));
  }
  await Promise.all(tarefas);
}

/** Dispara a busca (uma por usuário e dia) quando `ativo`. */
export function useBuscarDadosDasFalas(usuarioId: number | null, nivel: NivelAcesso | null, ativo: boolean, pagar = true): DadosServidorFalas {
  const estado = useDadosServidorFalas();
  const dia = diaSP();
  const permitido = usuarioId !== null && (nivel === 'Proprietário' || nivel === 'Gerente');
  useEffect(() => {
    if (!ativo || !permitido || usuarioId === null || !nivel) return;
    const chave = `${usuarioId}:${dia}`;
    if (buscando.has(chave)) return;
    buscando.add(chave);
    useDadosServidorFalas.setState({ ...VAZIO, usuarioId, dia });
    void buscar(usuarioId, nivel, dia, pagar);
  }, [ativo, permitido, usuarioId, nivel, dia, pagar]);
  const vale = permitido && estado.usuarioId === usuarioId && estado.dia === dia;
  const { conquistas, lucroMesAnterior, diarias } = estado;
  return useMemo(
    () => (vale ? { conquistas, lucroMesAnterior, diarias } : VAZIO_DADOS),
    [vale, conquistas, lucroMesAnterior, diarias],
  );
}

const VAZIO_DADOS: DadosServidorFalas = { conquistas: null, lucroMesAnterior: null, diarias: null };

// Logout ou troca de conta: nada do usuário anterior sobra.
useAuth.subscribe((estado, anterior) => {
  if (estado.usuario?.id !== anterior.usuario?.id) reiniciarDadosServidorFalas();
});
