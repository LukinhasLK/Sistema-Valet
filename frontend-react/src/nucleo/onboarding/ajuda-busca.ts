import type { NivelAcesso, PermissoesEfetivas } from '../modelos';
import { permissoesAtuais, podeAcessar } from '../servicos/permissoes';
import { AJUDA, type RespostaAjuda } from './ajuda';

/**
 * Busca do "Como faço…?" do Perdidinho (gaveta, folha e paleta de comandos): por palavras, sem acento e sem diferenciar
 * maiúsculas, sobre a pergunta + os termos (sinônimos) de cada resposta curada. Só devolve o que o nível do usuário
 * pode ver E cuja tela de destino ele realmente pode abrir.
 */

export const MAX_RESPOSTAS = 5;

export const normalizarBusca = (texto: string) => texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** Palavras de ligação que não ajudam a achar nada ("como faço para…"). */
const LIGACAO = new Set([
  'como', 'faco', 'fazer', 'posso', 'devo', 'o', 'a', 'os', 'as', 'de', 'da', 'do', 'das', 'dos', 'um', 'uma', 'que', 'para', 'pra', 'por',
  'em', 'no', 'na', 'nos', 'nas', 'eu', 'meu', 'minha', 'se', 'e', 'ou', 'qual', 'quais', 'onde', 'quando', 'ver', 'vejo',
]);

export function palavrasDaBusca(consulta: string): string[] {
  return normalizarBusca(consulta).split(/[^a-z0-9]+/).filter((p) => p.length >= 2 && !LIGACAO.has(p));
}

/** Rota do app (`/app/fichas/nova?x=1`) → chave de permissão (`fichas/nova`). */
export function rotaPermitida(nivel: NivelAcesso | null | undefined, rota: string | undefined, permissoes: PermissoesEfetivas = permissoesAtuais()): boolean {
  if (!rota) return true;
  const chave = rota.split(/[?#]/)[0].replace(/^\/app\//, '').replace(/\/+$/, '').replace(/^fichas\/\d+\/editar$/, 'fichas/:id/editar');
  return podeAcessar(nivel, chave, permissoes);
}

/** Pontos de uma palavra no texto: 2 = aparece inteira; 1 = só o radical (lanço ~ lançar); 0 = não aparece. */
function pontos(palavra: string, texto: string): number {
  if (texto.includes(palavra)) return 2;
  if (palavra.length >= 5 && texto.includes(palavra.slice(0, Math.max(4, palavra.length - 2)))) return 1;
  return 0;
}

export function respostasVisiveis(nivel: NivelAcesso | null | undefined, base: RespostaAjuda[] = AJUDA, permissoes: PermissoesEfetivas = permissoesAtuais()): RespostaAjuda[] {
  return base.filter((r) => !!nivel && r.niveis.includes(nivel) && rotaPermitida(nivel, r.rota, permissoes));
}

export function buscarAjuda(consulta: string, nivel: NivelAcesso | null | undefined, max = MAX_RESPOSTAS, base: RespostaAjuda[] = AJUDA, permissoes: PermissoesEfetivas = permissoesAtuais()): RespostaAjuda[] {
  const palavras = palavrasDaBusca(consulta);
  if (!palavras.length) return [];
  const achadas: { r: RespostaAjuda; nota: number; ordem: number }[] = [];
  respostasVisiveis(nivel, base, permissoes).forEach((r, ordem) => {
    const pergunta = normalizarBusca(r.pergunta);
    const texto = `${pergunta} ${r.termos.map(normalizarBusca).join(' ')}`;
    let nota = 0;
    for (const p of palavras) {
      const n = pontos(p, texto);
      if (!n) return;
      nota += n + (pergunta.includes(p) ? 1 : 0);
    }
    achadas.push({ r, nota, ordem });
  });
  return achadas.sort((a, b) => b.nota - a.nota || a.ordem - b.ordem).slice(0, max).map((a) => a.r);
}
