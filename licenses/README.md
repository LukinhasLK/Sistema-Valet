# licenses/

Textos de licença e avisos de direitos autorais dos componentes de terceiros usados pelo Park Flash, copiados **sem alteração** dos pacotes instalados (auditoria de 04/12/2026).

| Pasta / arquivo | Conteúdo |
|---|---|
| `frontend/` | LICENSE de cada pacote que vai para o navegador (front React) |
| `fontes/` | Licença SIL OFL 1.1 das fontes Inter e Plus Jakarta Sans |
| `backend/` | LICENSE e NOTICE extraídos dos `.jar` de produção, a MPL-2.0 e as referências da LGPL-2.1 e da EPL-1.0 |
| `inventario-frontend-producao.csv` | Pacote, versão e licença (front, produção) |
| `inventario-backend-producao.csv` | Artefato e licença declarada no POM (backend, produção) |
| `inventario-desenvolvimento.csv` | Ferramentas de build e teste e front Angular legado |
| `RELATORIO_CONFORMIDADE.md` | Análise de uso comercial, SaaS, obrigações e riscos |

O resumo dos avisos fica em [`../THIRD_PARTY_NOTICES.md`](../THIRD_PARTY_NOTICES.md).

## Como refazer a auditoria

1. Front: para cada caminho de `npm ls --all --parseable --omit=dev` (em `frontend-react/`), leia o campo `license` do `package.json` e os arquivos `LICENSE*`/`NOTICE*` do pacote.
2. Backend: rode `./mvnw -o dependency:list -DincludeScope=runtime` (em `backend/`). Para cada artefato, leia `<licenses>` do POM em `~/.m2` e os arquivos `META-INF/LICENSE*`/`NOTICE*` de dentro do `.jar`.
3. Compare com esta pasta e atualize o relatório e o `THIRD_PARTY_NOTICES.md`.
