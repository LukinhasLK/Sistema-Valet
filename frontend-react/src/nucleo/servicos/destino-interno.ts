/**
 * Destino depois do login vindo da URL (`?redirectTo=`). Só vale um caminho do próprio sistema (`/app…`).
 * Sem isto, um link forjado (`//outro-site`, `/\outro-site`, com tab ou quebra de linha no meio) levaria a
 * pessoa para outro site logo depois de digitar a senha aqui, que é o cenário de phishing.
 * Devolve o caminho já normalizado, ou null para cair na tela inicial do perfil.
 */
export function destinoInterno(valor: string | null | undefined, origem: string = window.location.origin): string | null {
  if (!valor || !valor.startsWith('/')) return null;
  let url: URL;
  try {
    // O navegador resolve o endereço como resolveria ao navegar: barra invertida vira barra, tab e quebra de linha somem.
    url = new URL(valor, origem);
  } catch {
    return null;
  }
  if (url.origin !== origem) return null;
  if (url.pathname !== '/app' && !url.pathname.startsWith('/app/')) return null;
  return url.pathname + url.search + url.hash;
}
