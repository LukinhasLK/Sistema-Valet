<div align="center">

# ⚡ Park Flash

**Gestão para estacionamentos e serviços de valet**

Ficha de caixa por turno, pagamento da equipe, agenda de eventos, relatórios e divisão de lucro entre sócios.

![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-5-646CFF?logo=vite&logoColor=white)
![Java](https://img.shields.io/badge/Java-17-ED8B00?logo=openjdk&logoColor=white)
![Spring Boot](https://img.shields.io/badge/Spring%20Boot-3.5-6DB33F?logo=springboot&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-H2%20%2F%20Postgres-4169E1?logo=postgresql&logoColor=white)
![JWT](https://img.shields.io/badge/Auth-JWT%20%2B%20BCrypt-000000?logo=jsonwebtokens&logoColor=white)

**No ar em [hitmanpark.com](https://hitmanpark.com)** · [Conheça o produto](https://hitmanpark.com/conheca) · [Planos](https://hitmanpark.com/planos)

</div>

---

## Sumário

- [Sobre o projeto](#sobre-o-projeto)
- [Funcionalidades](#funcionalidades)
- [Perfis de acesso](#perfis-de-acesso)
- [Páginas públicas](#páginas-públicas)
- [Tecnologias](#tecnologias)
- [Arquitetura](#arquitetura)
- [Como rodar](#como-rodar)
- [Usuários de demonstração](#usuários-de-demonstração)
- [Regras de negócio](#regras-de-negócio)
- [API REST](#api-rest)
- [Segurança](#segurança)
- [Testes](#testes)
- [Configuração](#configuração)
- [Publicação](#publicação)
- [Estrutura de pastas](#estrutura-de-pastas)
- [Autor](#autor)

## Sobre o projeto

Em estacionamentos com manobristas, o fechamento de cada turno costuma ser feito em fichas de papel:
quantos carros entraram, quanto foi recebido em dinheiro, cartão e Pix, quanto se pagou de diária aos
manobristas e quais despesas surgiram. No fim do mês, alguém ainda precisa somar tudo, descontar
aluguel e seguro e dividir o resultado entre os sócios de cada unidade.

O **Park Flash** digitaliza esse processo. O operador lança a ficha do turno pelo celular, de pé e com uma mão.
O sistema calcula os totais, e a gestão acompanha de onde estiver os indicadores, os pagamentos da equipe,
a agenda de eventos e a divisão de lucro de cada sócio.

Quem guia o usuário é o **Perdidinho**, o mascote do sistema: ele apresenta as telas no primeiro acesso,
dá dicas e reage ao que acontece (ficha salva, pagamento feito, erro de rede).

## Funcionalidades

- 📝 **Fichas de caixa por turno:** lançamento por unidade, data e turno (dia ou noite), com cálculo automático de carros, taxa da maquininha, diárias e saldo. A ficha passa por **Em edição → Pronta → Fechada** e pode ser cancelada. O rascunho fica salvo no aparelho enquanto o operador digita.
- 📊 **Dashboard:** faturamento, fichas, carros, resultado do mês, gráficos e pendências do dia.
- 📈 **Relatórios:** resultado por período e unidade, com exportação em **PDF** e **Excel**.
- 🚗 **Carros por mês:** comparativo mensal e anual de movimento.
- 🧑‍✈️ **Manobristas:** cadastro, chave Pix e extrato de dias trabalhados e diárias.
- 💳 **Pagamentos de manobristas:** conferência das diárias, Pix para pagamento manual, comprovantes, histórico e estornos. [Guia do módulo](docs/pagamentos-manobristas.md)
- 💸 **Despesas:** aluguel, seguro, manutenção e outras, descontadas do resultado.
- 📅 **Eventos e escalas:** agenda da operação com calendário, que também aparece no Google Calendar, no calendário do iPhone e no Outlook por um link de assinatura (só para a gestão).
- 🔔 **Notificações no celular:** avisos para a gestão por Web Push, com caixa de notificações no sistema. [Configuração do push](docs/notificacoes-push.md)
- 🤝 **Divisão de lucro:** rateio do resultado de cada unidade entre os sócios, por percentual e com vigência.
- 🏢 **Unidades, sócios e usuários:** cadastros com validação, acesso por unidade e histórico de alterações administrativas.
- 📱 **Feito para o celular:** menu lateral no computador, barra inferior no celular e instalável como app (PWA).

## Perfis de acesso

As telas e o menu se adaptam a quem entra, e o servidor confere cada permissão.

| Perfil | O que acessa |
|---|---|
| **Proprietário** | tudo |
| **Gerente** | Dashboard, Fichas (lançar, editar e excluir), Relatórios, Manobristas, Pagamentos, Despesas, Carros por mês, Eventos, Escalas e Notificações |
| **Operador** | Fichas (ver e lançar) e Manobristas (ver e cadastrar), só das unidades liberadas para ele |
| **Sócio** | Minha sociedade: as unidades em que tem participação e a parte dele no resultado |

Todos os perfis têm a tela **Meu perfil**. A regra de cada rota fica em [`permissoes.ts`](frontend-react/src/nucleo/servicos/permissoes.ts) (front) e [`SecurityConfig.java`](backend/src/main/java/com/parkflash/config/SecurityConfig.java) (servidor).

## Páginas públicas

| Rota | O que mostra |
|---|---|
| `/conheca` | Apresentação do produto: o Perdidinho mostra um turno em 7 cenas, com dados fictícios, rodando sozinha como um vídeo |
| `/planos` | Planos Essencial, Operação e Rede, com comparação de recursos |
| `/google-calendar` | Demonstração da integração com a agenda |
| `/login` | Entrada no sistema |

Os planos e os contatos comerciais ficam em [`planos-dados.ts`](frontend-react/src/telas/conheca/planos-dados.ts).

## Tecnologias

| Camada | Tecnologias |
|---|---|
| **Front end** | React 18, TypeScript, Vite 5, React Router 6, Zustand, SCSS com design tokens, Chart.js 4, Motion e GSAP |
| **Back end** | Java 17, Spring Boot 3.5, Spring Web, Spring Data JPA e JdbcClient, Bean Validation, Maven |
| **Banco de dados** | H2 em arquivo (desenvolvimento) e PostgreSQL (produção), com migrações Flyway |
| **Segurança** | Spring Security, JWT (JJWT), senhas com BCrypt, chaves Pix cifradas |
| **Integrações** | Web Push (VAPID), feed de agenda `.ics` e Google Calendar (opcional) |
| **Documentação** | Swagger UI (springdoc-openapi) |
| **Testes** | Vitest + Testing Library (front), JUnit 5 + MockMvc (back), Puppeteer + axe-core (uso real e acessibilidade) |

## Arquitetura

```mermaid
flowchart LR
    U[Usuário] --> A[React + Vite<br/>localhost:4200]
    A -- "HTTP /api + JWT" --> C[Controllers REST]
    subgraph Spring Boot - localhost:8080
        C --> S[Services<br/>regras de negócio]
        S --> R[Repositories<br/>JPA / JdbcClient]
        F[Spring Security<br/>filtro JWT] -.-> C
        S --> N[Notificações<br/>Web Push]
        S --> G[Agenda<br/>.ics / Google Calendar]
    end
    R --> D[(H2 / PostgreSQL)]
```

- O **front end** cuida da interface e guarda apenas o token de sessão e o rascunho da ficha no navegador.
- O **back end** é a fonte da verdade: valida os dados, aplica as permissões e recalcula todos os valores.
- O **Flyway** cria as tabelas e, no ambiente local, carrega os dados de demonstração.
- É um **monólito modular**: uma API e um banco por cliente.

## Como rodar

**Pré-requisitos:** Java 17+ e Node.js 20+. Não é preciso instalar Maven nem banco de dados.

```bash
# 1) Back end (terminal 1): http://localhost:8080
cd backend
./mvnw spring-boot:run          # Windows: mvnw.cmd spring-boot:run

# 2) Front end (terminal 2): http://localhost:4200
cd frontend-react
npm ci
npm run dev
```

Abra **http://localhost:4200** e entre com um dos [usuários de demonstração](#usuários-de-demonstração).
A documentação interativa da API fica em **http://localhost:8080/swagger-ui.html**.

> O Vite encaminha `/api` para a porta 8080 (sem problemas de CORS). Para apontar para outra API, use `API_ALVO=http://127.0.0.1:PORTA npm run dev`.
> Para recriar os dados demonstrativos, pare o back end e mova somente `backend/data/parkflash.mv.db` para um backup.

<details>
<summary><strong>Usando PostgreSQL</strong></summary>

Com o PostgreSQL instalado, crie o banco e rode o back end com o perfil `postgres`:

```bash
createdb parkflash
cd backend
SPRING_PROFILES_ACTIVE=postgres JWT_SEGREDO=um-segredo-longo-com-32-caracteres-ou-mais \
  PIX_SEGREDO=outro-segredo-longo DB_USUARIO=postgres DB_SENHA=sua-senha ./mvnw spring-boot:run
```

As mesmas migrações Flyway criam as tabelas no PostgreSQL.
</details>

<details>
<summary><strong>Versão anterior em Angular</strong></summary>

A primeira versão do front, em Angular 19, continua na raiz (`src/`, `angular.json`, `package.json`) como alternativa.
Ela roda com `npm ci && npm start` na raiz e pode ser publicada com `FRONT=angular ./deploy/publicar.sh`.
O front atual e publicado é o de `frontend-react/`.
</details>

## Usuários de demonstração

Existem só no banco de demonstração local (`backend/src/main/resources/db/demo`). Todos usam a senha **`123456`**, que pode ser trocada em **Meu perfil**.

| Usuário | Perfil |
|---|---|
| `lucasrodrigues.10@icloud.com` | Proprietário |
| `pedro@email.com` | Gerente |
| `dario@email.com` | Operador |
| `francisco@email.com` | Sócio |

## Regras de negócio

Os cálculos são feitos no servidor ([`CalculoFicha.java`](backend/src/main/java/com/parkflash/servico/CalculoFicha.java), com `BigDecimal` e arredondamento em 2 casas).
O front ([`calc.ts`](frontend-react/src/nucleo/servicos/calc.ts)) usa as mesmas fórmulas apenas para a prévia enquanto o usuário digita.

```
totalCarros     = fichaFim − fichaInício − canceladas   (nunca negativo)
taxaDescontada  = valorCartão × (taxa / 100)
líquidoCartão   = valorCartão − taxaDescontada
totalBruto      = dinheiro + cartão + Pix
saldoFinal      = dinheiro + Pix + líquidoCartão − totalDiárias − totalDespesas
lucroFichas     = Σ saldoFinal das fichas do período
resultado       = lucroFichas − despesas fixas
parteDoSócio    = resultado da unidade × (percentual do sócio / 100)
```

Validações aplicadas no servidor:

- Não pode haver duas fichas com a mesma unidade, data e turno.
- O mesmo manobrista não pode aparecer duas vezes na ficha.
- As participações dos sócios numa unidade precisam somar exatamente 100%.
- E-mail de usuário e nome de unidade são únicos.
- Unidade, manobrista ou sócio com histórico não é excluído: é desativado.
- Não se registra pagamento de ficha com data futura.
- Os totais enviados pelo front são ignorados: o servidor recalcula tudo.

## API REST

A lista completa, com os formatos de entrada e saída, fica no **Swagger** (`/swagger-ui.html`). Visão geral:

| Rotas | Quem pode |
|---|---|
| `POST /api/auth/login` · `GET /api/agenda/{token}.ics` | público (o feed `.ics` usa um token secreto) |
| `/api/auth/me`, `/api/auth/senha`, `/api/pendencias`, `/api/conquistas` | qualquer usuário logado |
| `GET/POST /api/fichas`, `GET /api/unidades`, `GET/POST /api/manobristas` | Proprietário, Gerente e Operador |
| `PUT/DELETE /api/fichas`, `/api/relatorios`, `/api/despesas`, `/api/pagamentos-manobristas`, `/api/eventos`, `/api/escalas`, `/api/notificacoes`, `/api/agenda/link` | Gerente e Proprietário |
| `/api/usuarios`, `/api/socios`, alterações em `/api/unidades` e `/api/manobristas`, `/api/relatorios/divisao-lucro` | Proprietário |
| `GET /api/sociedade` | Proprietário e Sócio |

Os erros seguem um formato padrão, `{ "status", "mensagem", "campos" }`: 400 (validação), 401 (sem login),
403 (sem permissão), 404 (não encontrado) e 409 (conflito). O front mostra a `mensagem` num aviso.

## Segurança

- **Login com JWT:** `POST /api/auth/login` devolve um token assinado, enviado no cabeçalho `Authorization` de cada requisição.
- **Senhas com BCrypt:** o banco guarda só o hash, e a senha nunca é devolvida pela API.
- **Permissões no servidor:** o Spring Security bloqueia cada rota conforme o perfil, e os serviços conferem o acesso por unidade. O menu do front só esconde o que o perfil não pode abrir.
- **Usuário recarregado a cada requisição:** um token alterado é recusado, e um usuário desativado perde o acesso na hora. O usuário também pode sair de todos os aparelhos.
- **Chaves Pix cifradas** no banco com `PIX_SEGREDO`.
- **Segredos fora do Git:** chaves JWT, Pix, VAPID e a credencial do Google ficam só no servidor.

## Testes

```bash
cd backend && ./mvnw test                 # back end: JUnit 5 + MockMvc (H2)

cd frontend-react
npm run lint && npm run typecheck
npm test                                  # front end: Vitest + Testing Library
npm run e2e                               # uso real: navegador + API de demonstração + axe-core
```

- **Back end:** cálculos, login, permissões por perfil e por unidade, fichas, pagamentos, rateio, agenda e notificações.
- **Front end:** cálculos, períodos, permissões, máscaras, serviços, telas e as falas do Perdidinho.
- **Uso real (e2e):** fluxos completos no navegador e checagem de acessibilidade das telas principais.

## Configuração

| Variável | Padrão | Uso |
|---|---|---|
| `JWT_SEGREDO` | segredo de desenvolvimento | **obrigatório no perfil `postgres`** (mínimo 32 caracteres) |
| `JWT_EXPIRACAO` | `8h` | validade do token |
| `PIX_SEGREDO` | segredo de desenvolvimento | cifra as chaves Pix; **nunca troque depois de em uso** |
| `CORS_ORIGENS` | `http://localhost:4200` | origens liberadas |
| `PORT` | `8080` | porta do servidor |
| `FLYWAY_LOCATIONS` | `classpath:db/migration,classpath:db/demo` | use só `classpath:db/migration` para começar sem dados de demonstração |
| `ADMIN_EMAIL` / `ADMIN_SENHA` / `ADMIN_NOME` | — | se o banco começar sem usuários, cria o primeiro Proprietário |
| `DB_URL` / `DB_USUARIO` / `DB_SENHA` | `jdbc:postgresql://localhost:5432/parkflash` | só no perfil `postgres` |
| `PUSH_VAPID_PUBLICA` / `PUSH_VAPID_PRIVADA` / `PUSH_VAPID_CONTATO` | — | chaves do Web Push |
| `PUSH_ENVIAR` | `true` | `false` desliga o envio (ensaios e testes) |
| `PARKFLASH_URL_PUBLICA` | `https://hitmanpark.com` | endereço usado nos links de agenda |
| `GOOGLE_CALENDAR_ATIVO` / `GOOGLE_CALENDAR_CREDENCIAIS` | `false` / — | sincronização em tempo real com o Google Calendar (caminho do arquivo da credencial, fora do Git) |

## Publicação

O passo a passo de publicação na VPS, com backup antes de instalar e o comando para voltar à versão anterior, está em
[`deploy/LEIAME.md`](deploy/LEIAME.md). Em resumo, `./deploy/publicar.sh` roda todos os testes (back end, front end e uso real),
compila e envia o pacote. A instalação na VPS é feita em seguida, depois de um backup do banco.

## Estrutura de pastas

```
valetgest-completo/
├── frontend-react/                # Front end atual (React + Vite)
│   ├── src/
│   │   ├── nucleo/                # estado (zustand), modelos, serviços da API, cálculos, permissões, onboarding
│   │   ├── compartilhado/         # componentes reutilizáveis (Modal, CampoDinheiro, Calendario...) e o Perdidinho
│   │   ├── layout/                # sidebar (computador), barra inferior (celular), tour guiado, paleta de comandos
│   │   ├── telas/                 # uma pasta por tela, incluindo as páginas públicas (conheca)
│   │   └── rotas.tsx              # rotas e proteção por perfil
│   └── e2e/                       # testes de uso real e de acessibilidade
│
├── backend/                       # Back end (Java / Spring Boot)
│   └── src/main/
│       ├── java/com/parkflash/
│       │   ├── dominio/           # entidades JPA
│       │   ├── repositorio/       # Spring Data JPA
│       │   ├── servico/           # regras de negócio, CalculoFicha, relatórios PDF/Excel
│       │   ├── notificacao/       # fila e envio de Web Push
│       │   ├── google/            # sincronização com o Google Calendar
│       │   ├── seguranca/         # JWT
│       │   ├── config/            # Spring Security, CORS, Swagger
│       │   ├── erro/              # respostas de erro padronizadas
│       │   └── web/               # controllers REST + DTOs
│       └── resources/db/          # migrações Flyway + dados de demonstração
│
├── deploy/                        # scripts de publicação e guia da VPS
├── docs/                          # guias dos módulos e relatórios
└── src/, angular.json             # versão anterior do front (Angular)
```

## Autor

Desenvolvido por **Lucas Rodrigues** ([@LukinhasLK](https://github.com/LukinhasLK)).
