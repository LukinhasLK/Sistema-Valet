# Relatório de conformidade de licenças — Park Flash

Data da auditoria: 04/12/2026. Ela vale para as versões instaladas nesta data (`frontend-react/package-lock.json`, `backend/pom.xml` e `package-lock.json` da raiz).

> Este é um levantamento técnico. Não é parecer jurídico. Os pontos marcados como **atenção** merecem confirmação com um advogado antes de grandes contratos ou de uma eventual venda da empresa.

## 1. Resumo executivo

| Item | Situação |
|---|---|
| Uso comercial do Park Flash como SaaS | **Permitido** por todas as licenças encontradas |
| Pagamento, royalties ou assinatura obrigatória | **Nenhum** |
| Licenças "copyleft" fortes (GPL/AGPL) no produto | **Nenhuma**. GPL aparece só como opção alternativa, e escolhemos a outra licença do par |
| Licenças com restrição comercial específica | **2**: Animate UI (Commons Clause) e GSAP (cláusula anti-concorrência da Webflow). Nenhuma das duas impede o Park Flash |
| Radix UI, shadcn/ui, Tailwind CSS | **Não são usados** (não estão instalados nem no código) |
| Pendências | (a) ~~incluir os avisos de licença no site publicado~~ **resolvido**: `/licencas.txt`, (b) anexar os textos integrais da LGPL-2.1 e da EPL-1.0, (c) definir a licença do próprio código do Park Flash (o repositório é público e não tem LICENSE) |

Números: o front React tem 323 pacotes instalados, dos quais **21 vão para o navegador**. O backend tem **127 bibliotecas** no `.jar` de produção e 27 só de teste. O front Angular legado tem 957 pacotes, 16 em produção (não é o padrão de publicação).

## 2. Bibliotecas citadas no pedido

| Biblioteca | Versão | Licença oficial | Uso comercial | SaaS | Restrições de distribuição | Atribuição | Pagamento | Risco |
|---|---|---|---|---|---|---|---|---|
| **Animate UI** (`@animate-ui/react`) | 2.4.6 | MIT + Commons Clause (Copyright (c) 2025 Elliot Sutton) | Sim, "including for any commercial purpose" | Sim, como parte de um aplicativo, site ou produto | **Proibido vender ou redistribuir os componentes em si, na forma original**, isolados ou em pacote (ex.: um kit de UI, um template ou uma biblioteca de componentes à venda) | Manter o aviso de copyright e a licença "em todas as cópias" | Não | **Médio-baixo**. Ver §4.1 |
| **GSAP** | 3.15.1 | Standard "No Charge" GSAP License (Webflow; vigente desde 30/04/2025, alterada em 30/05/2025) | Sim (o FAQ oficial diz que o uso comercial está coberto) | Sim, "any website, web application, or digital interface" | Proibido usar em ferramentas visuais de animação sem código que concorram com a Webflow. Proibido fazer engenharia reversa para criar produto concorrente. **Não remover avisos proprietários** | Manter o cabeçalho `@license` | Não | **Baixo**. Ver §4.2 |
| **Motion** (`motion`, `framer-motion`, `motion-dom`, `motion-utils`) | 14.10.1 / 14.7.0 | MIT (Motion B.V. / Framer B.V.) | Sim | Sim | Nenhuma | Manter o aviso MIT | Não | Baixo |
| **Lucide** (`lucide-react`) | 1.70.0 | ISC; parte dos ícones vem do Feather (MIT, Cole Bemis) | Sim | Sim | Nenhuma | Manter os avisos ISC e MIT | Não | Baixo |
| **React / React DOM / scheduler** | 19.3.1 / 0.28.0 | MIT (Meta Platforms) | Sim | Sim | Nenhuma | Manter o aviso MIT | Não | Baixo |
| **Inter** (`@fontsource/inter`) | 5.3.0 | SIL Open Font License 1.1 | Sim | Sim | A fonte não pode ser **vendida sozinha**. Versões modificadas não podem usar o nome reservado | Incluir a licença OFL ao redistribuir os arquivos da fonte | Não | Baixo |
| **Plus Jakarta Sans** (`@fontsource/plus-jakarta-sans`) | 5.3.0 | SIL OFL 1.1 | Sim | Sim | Igual à Inter | Igual à Inter | Não | Baixo |
| **Radix UI** | — | MIT (se viesse a ser usado) | — | — | — | — | — | **Não instalado** |
| **shadcn/ui** | — | MIT (se viesse a ser usado) | — | — | — | — | — | **Não instalado**. O código de referência colado na conversa não foi adicionado ao projeto |
| **Tailwind CSS** | — | MIT (se viesse a ser usado) | — | — | — | — | — | **Não instalado**. O projeto usa SCSS |

## 3. Demais dependências

### 3.1 Front React — o que vai para o navegador (21 pacotes)

| Licença | Pacotes |
|---|---|
| MIT | react, react-dom, scheduler, react-router, react-router-dom, @remix-run/router, motion, framer-motion, motion-dom, motion-utils, zustand, use-sync-external-store, chart.js, @kurkle/color, csstype |
| ISC | lucide-react |
| 0BSD | tslib |
| OFL-1.1 | @fontsource/inter, @fontsource/plus-jakarta-sans |
| Específicas | @animate-ui/react (MIT + Commons Clause), gsap (GSAP Standard License) |

Todas permitem uso comercial e SaaS, sem pagamento. A única obrigação comum é **manter o aviso de copyright e a licença** junto das cópias distribuídas (ver §5.1).

### 3.2 Backend Java — dentro do `.jar` de produção (127 bibliotecas)

| Licença | Qtde | Exemplos | Obrigações principais |
|---|---|---|---|
| Apache-2.0 | 102 | Spring Boot/Framework, Tomcat, Jackson, Flyway, POI, PDFBox, Google API Client, jjwt, HikariCP | Manter a licença e os arquivos **NOTICE** se distribuir; indicar modificações (não houve) |
| BSD-2/3-Clause | 6 | PostgreSQL JDBC, ANTLR, google-auth-library, api-common, curvesapi | Manter o aviso |
| EDL-1.0 (tipo BSD) | 7 | JAXB, Jakarta XML Bind/Activation, Angus | Manter o aviso |
| MIT | 4 | SLF4J, webjars-locator-lite, checker-qual | Manter o aviso |
| EPL-2.0 | 1 + 3 duplas | AspectJ; Jakarta Annotation/Transaction/Persistence | Se distribuir: disponibilizar o código-fonte **da própria biblioteca** (não o do Park Flash) |
| EPL-1.0 ou LGPL-2.1 (dupla) | 2 | Logback → escolhida a **EPL-1.0** | Idem |
| MPL-2.0 ou EPL-1.0 (dupla) | 1 | H2 → escolhida a **MPL-2.0** | Copyleft por arquivo: só arquivos do H2 modificados teriam de ser abertos (não modificamos) |
| LGPL-2.1-or-later | 1 | **Hibernate ORM** | Ver §4.3 |

Nenhuma biblioteca do servidor exige pagamento ou impede uso comercial ou SaaS. Como o `.jar` roda no próprio servidor do Park Flash e **não é entregue aos clientes**, as obrigações de distribuição (NOTICE, código-fonte de bibliotecas EPL/LGPL) não chegam nem a ser acionadas. Mesmo assim, os avisos foram reunidos em `licenses/backend/` e no `THIRD_PARTY_NOTICES.md`, para o caso de um cliente pedir uma instalação local.

### 3.3 Ferramentas de desenvolvimento (não distribuídas)

Licenças encontradas: MIT, Apache-2.0, ISC, BSD, BlueOak-1.0.0 (minimatch), MPL-2.0 (axe-core), CC-BY-4.0 (caniuse-lite, dados), MIT-0, CC0, Python-2.0 e "(BSD-3-Clause OR GPL-2.0)" (node-forge, no Angular legado; usado sob BSD). Elas não vão para o produto e não geram obrigação para o SaaS. O inventário completo está em `inventario-desenvolvimento.csv`.

### 3.4 Front Angular legado (raiz do repositório)

16 pacotes de produção: Angular (MIT), RxJS (Apache-2.0), zone.js (MIT), chart.js (MIT), gsap (GSAP License), tslib (0BSD) e outros MIT/BSD. Só é publicado com `FRONT=angular`. Não há risco novo.

### 3.5 Outros ativos

| Ativo | Observação | Risco |
|---|---|---|
| `public/marcas/google-calendar.svg` (logo do Google Calendar) | Marca registrada do Google. Pode ser usada para indicar a integração, desde que siga as diretrizes de marca do Google: sem alterar o logo e sem sugerir parceria ou endosso | **Atenção (baixo)**. Conferir as diretrizes de marca do Google |
| Capturas de tela em `public/midia/` | Telas do próprio Park Flash | Nenhum |
| Infraestrutura (PostgreSQL, OpenJDK, Nginx etc. na VPS) | Usadas no servidor, não distribuídas | Nenhum |

## 4. Análise dos pontos de atenção

### 4.1 Animate UI — Commons Clause

- **Permitido:** usar os componentes dentro do Park Flash, cobrar dos clientes pelo SaaS, modificar e estilizar os componentes.
- **Proibido:** vender ou redistribuir **os componentes em si**. Exemplos: publicar um "kit de componentes do Park Flash" baseado neles, vender templates ou temas com eles, ou reempacotá-los como biblioteca.
- **Na prática:** o valor do Park Flash está na gestão de manobristas, fichas e pagamentos, não nos componentes. O uso atual (sidebar e botão de copiar) está dentro do permitido.
- **Risco residual:**
  - a Commons Clause não é uma licença de código aberto aprovada pela OSI, e alguns departamentos jurídicos de clientes grandes bloqueiam essa cláusula em auditorias de fornecedor;
  - o código do primitivo é distribuído no bundle JS e precisa levar o aviso (ver §5.1).
- **Alternativa, se um cliente exigir só licenças OSI:** o mesmo efeito pode ser obtido só com o Motion (MIT). Pela instrução recebida, **nenhuma biblioteca foi trocada**.

### 4.2 GSAP — Standard "No Charge" License (Webflow)

- O Park Flash é um aplicativo web de gestão, não uma ferramenta de criação visual de animações. Portanto, não é "Prohibited Use".
- **Pontos de atenção:**
  - a licença incorpora os Termos de Serviço da Webflow (a página deles não pôde ser lida nesta auditoria);
  - a Webflow pode revogar a licença em caso de descumprimento e pode mudar os termos;
  - versões já lançadas continuam valendo sob os termos originais, o que favorece manter a versão fixa (3.15.1).
- **Obrigação concreta:** não remover o cabeçalho `@license` do GSAP. O build atual do Vite preserva esse cabeçalho no bundle (verificado).

### 4.3 Hibernate ORM — LGPL-2.1

- A LGPL permite uso comercial e em software proprietário, desde que a biblioteca seja usada sem modificação e o usuário possa trocá-la.
- No SaaS não há distribuição, então não há obrigação.
- Se algum dia o `.jar` for entregue a um cliente:
  - incluir o texto da LGPL-2.1;
  - indicar onde obter o código-fonte do Hibernate;
  - manter o Hibernate como `.jar` separado dentro do pacote, como o Spring Boot já faz em `BOOT-INF/lib`.

## 5. Lacunas encontradas e ações recomendadas

1. **Avisos no navegador — resolvido.** O bundle preservava só alguns comentários `@license`. Agora `frontend-react/scripts/gerar-licencas.mjs` gera `public/licencas.txt` antes de cada build, com o aviso e a licença integral de todos os componentes enviados ao navegador. O arquivo fica disponível em `/licencas.txt`, sem link no rodapé. O teste `src/testes/licencas.test.ts` falha se o arquivo ficar desatualizado.
2. **Textos integrais da LGPL-2.1 e da EPL-1.0.** As bibliotecas Hibernate, Logback e H2 não trazem o texto dentro do `.jar`. Hoje há só a referência oficial em `licenses/backend/REFERENCIAS-LGPL-2.1-e-EPL-1.0.txt`. Basta anexar os textos de gnu.org e eclipse.org; não os baixei sem sua autorização.
3. **Licença do próprio Park Flash.** O repositório `Sistema-Valet` é **público** e não tem arquivo LICENSE. Sem licença, o código é "todos os direitos reservados", mas o fato de estar público facilita cópia. Recomendo decidir entre tornar o repositório privado ou declarar explicitamente uma licença proprietária.
4. **Marca do Google Calendar.** Conferir o uso do logo com as diretrizes de marca do Google.
5. **Manutenção.** Refazer esta auditoria a cada nova dependência. O roteiro usado está descrito em `licenses/README.md`.

## 6. Conclusão

O Park Flash pode ser comercializado como SaaS com todas as dependências atuais, **sem pagamento de licenças ou royalties**. Não há copyleft que obrigue a abrir o código do Park Flash. As duas licenças com restrições comerciais (Animate UI e GSAP) não alcançam o modelo de negócio atual. Para ficar 100% em conformidade, falta só anexar dois textos de licença (item 5.2).
