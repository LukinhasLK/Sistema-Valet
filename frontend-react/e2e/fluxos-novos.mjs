// Testes de uso real das funções novas (modernização).
import puppeteer from 'puppeteer-core';
const BASE = process.argv[2] ?? 'http://localhost:4300';
const b = await puppeteer.launch({ executablePath: process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--disable-features=PasswordLeakDetection'] });
const r = []; const ok = (n, c, x = '') => r.push(`${c ? '✅' : '❌'} ${n}${x ? ' — ' + x : ''}`);
const esp = (ms) => new Promise((s) => setTimeout(s, ms));
async function abrir(usuario, largura = 1366, tour = false) {
  const p = await (await b.createBrowserContext()).newPage();
  await p.setViewport({ width: largura, height: 900, isMobile: largura < 700, hasTouch: largura < 700 });
  await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  p.erros = []; p.on('pageerror', (e) => p.erros.push(e.message));
  await p.goto(`${BASE}/login`, { waitUntil: 'networkidle0' });
  if (!tour) await p.evaluate(() => { const o = {}; for (let i = 1; i < 60; i++) o[i] = { versao: 1, status: 'pulado', passo: 0, atualizadoEm: 'x', dicasVistas: [] }; localStorage.setItem('parkflash.v3.onboarding', JSON.stringify(o)); });
  await p.type('#identificador', usuario); await p.type('#senha', '123456');
  await Promise.all([p.waitForNavigation({ waitUntil: 'networkidle0' }).catch(() => {}), p.click('button[type=submit]')]);
  await esp(500);
  return p;
}
const rotuloPilula = (p, r, escopo = '') => p.$eval(`${escopo} button[aria-haspopup=listbox][aria-label^="${r} "]`, (b) => b.getAttribute('aria-label'));
async function escolher(p, r, opcao, escopo = '') {
  await p.click(`${escopo} button[aria-haspopup=listbox][aria-label^="${r} "]`); await esp(250);
  const ok = await p.evaluate((o) => { const el = [...document.querySelectorAll('[role=option]')].find((x) => x.textContent.trim() === o); el?.click(); return !!el; }, opcao);
  await esp(300); return ok;
}
const clicar = (p, t) => p.evaluate((t) => { const e = [...document.querySelectorAll('button, a')].find((x) => x.textContent.trim().replace(/\s+/g, ' ') === t); e?.click(); return !!e; }, t);
try {
  // Login sem a dica da senha padrão
  const l = await (await b.createBrowserContext()).newPage();
  await l.goto(`${BASE}/login`, { waitUntil: 'networkidle0' });
  await clicar(l, 'Esqueci minha senha'); await esp(200);
  const texto = await l.evaluate(() => document.body.innerText);
  ok('Login não exibe mais a senha padrão', !texto.includes('123456') && texto.includes('proprietário'), '');

  const p = await abrir('lucasrodrigues.10@icloud.com');
  // Filtros na URL
  await p.goto(`${BASE}/app/fichas?mes=6&ano=2026&situacao=EM_EDICAO`, { waitUntil: 'networkidle0' }); await esp(400);
  const mesSel = await rotuloPilula(p, 'Mês');
  const sitSel = await rotuloPilula(p, 'Situação');
  ok('Filtros lidos da URL', mesSel === 'Mês Junho' && sitSel === 'Situação Em edição', `${mesSel} | ${sitSel}`);
  await p.click('button[aria-haspopup=listbox][aria-label^="Unidade "]'); await esp(250);
  ok('Seletor próprio abre a lista (sem menu nativo)', !!(await p.$('[role=listbox][aria-label="Unidade"]')));
  await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); await esp(300);
  ok('Filtro escolhido vai para a URL', /unidadeId=\d+/.test(p.url()), p.url());
  ok('Etiqueta ativa ganha botão de remover', !!(await p.$('button[aria-label="Remover filtro Unidade"]')));
  await p.click('button[aria-label="Remover filtro Unidade"]'); await esp(300);
  ok('Remover etiqueta tira o filtro da URL', !p.url().includes('unidadeId'), p.url());
  // Agrupamento e contadores
  const grupos = await p.$$eval('.grupo-cab__titulo', (g) => g.map((x) => x.textContent));
  ok('Lista agrupada por situação com contador', grupos.length >= 1 && !!(await p.$('.grupo-cab__contador')), grupos.join(', '));
  // J/K + Enter abre o painel lateral
  await p.keyboard.press('j'); await p.keyboard.press('j'); await esp(150);
  const cursor = await p.$eval('.linha-ficha--cursor', (t) => t.dataset.cursor).catch(() => null);
  ok('J move o cursor na lista', cursor === '1', String(cursor));
  await p.keyboard.press('Enter'); await esp(500);
  ok('Enter abre o painel lateral com ?detalhe na URL', !!(await p.$('pf-modal .sheet--lateral')) && p.url().includes('detalhe='), p.url());
  const antes = new URL(p.url()).searchParams.get('detalhe');
  await p.keyboard.press('j'); await esp(400);
  const depois = new URL(p.url()).searchParams.get('detalhe');
  ok('J no painel troca para a próxima ficha', antes !== depois, `${antes} → ${depois}`);
  await p.keyboard.press('Escape'); await esp(400);
  ok('Esc fecha o painel e limpa ?detalhe', !(await p.$('pf-modal')) && !p.url().includes('detalhe='));
  // Paleta
  await p.keyboard.down('Control'); await p.keyboard.press('k'); await p.keyboard.up('Control'); await esp(300);
  ok('Ctrl+K abre a paleta', !!(await p.$('[aria-label="Paleta de comandos"]')));
  await p.keyboard.type('relat'); await esp(150); await p.keyboard.press('Enter'); await esp(600);
  ok('Paleta navega pela busca', p.url().endsWith('/app/relatorios'), p.url());
  // Menu recolhido persistente
  await p.keyboard.press('['); await esp(300);
  await p.reload({ waitUntil: 'networkidle0' }); await esp(300);
  ok('Menu recolhido e lembrado após recarregar', !!(await p.$('pf-sidebar[data-recolhido]')));
  await p.keyboard.press('['); await esp(200);
  // Carros por mês com filtro na URL
  await p.goto(`${BASE}/app/carros-por-mes?ano=2026&mes=6`, { waitUntil: 'networkidle0' });
  ok('Carros por Mês lê filtros da URL', (await rotuloPilula(p, 'Mês')) === 'Mês Junho');
  const linhasDia = await p.$$eval('.tabela-dias tbody tr', (l) => l.map((x) => x.textContent));
  ok('Mês escolhido mostra carros por dia na tela', linhasDia.length > 2 && linhasDia.at(-1).startsWith('Total do mês'), `${linhasDia.length} linhas`);
  const pdf = await p.evaluate(async () => {
    const token = JSON.parse(localStorage.getItem('parkflash.v3.token'));
    const r = await fetch('/api/relatorios/carros/pdf?ano=2026&mes=6', { headers: { Authorization: `Bearer ${token}` } });
    const b = new Uint8Array(await r.arrayBuffer());
    return { status: r.status, inicio: String.fromCharCode(...b.slice(0, 4)), tamanho: b.length };
  });
  ok('PDF do mês gerado pela API', pdf.status === 200 && pdf.inicio === '%PDF', JSON.stringify(pdf));
  await p.goto(`${BASE}/app/despesas`, { waitUntil: 'networkidle0' });
  await clicar(p, 'Nova despesa'); await esp(400);
  const categorias = await p.$$eval('pf-modal select[name="categoria"] option:not([disabled])', (l) => l.map((o) => o.textContent.trim()));
  const okCampo = await escolher(p, 'Categoria', categorias[0], 'pf-modal');
  ok('Campo de formulário usa o seletor próprio', okCampo && (await rotuloPilula(p, 'Categoria', 'pf-modal')).endsWith(categorias[0]), await rotuloPilula(p, 'Categoria', 'pf-modal'));
  await p.keyboard.press('Escape'); await esp(400);
  await p.goto(`${BASE}/app/eventos`, { waitUntil: 'networkidle0' }); await esp(500);
  ok('Eventos abre no calendário do mês', !!(await p.$('pf-calendario-agenda .cal__grade')) && (await p.$$('pf-calendario-agenda .dia')).length === 42);
  await clicar(p, 'Evento neste dia'); await esp(500);
  const inicioNovo = await p.$eval('pf-modal input[name="inicio"]', (e) => e.value).catch(() => '');
  ok('"Evento neste dia" abre o formulário com a data do dia', /^[0-9]{4}-[0-9]{2}-[0-9]{2}T08:00$/.test(inicioNovo), inicioNovo);
  await p.keyboard.press('Escape'); await esp(400);
  const diaAlvo = await p.$eval('pf-calendario-agenda .dia:not(.dia--fora)', (b) => b.getAttribute('data-dia'));
  await p.click(`pf-calendario-agenda [data-dia="${diaAlvo}"]`); await esp(500);
  const inicioClique = await p.$eval('pf-modal input[name="inicio"]', (e) => e.value).catch(() => '');
  ok('Clicar no dia abre o cadastro com a data', inicioClique === `${diaAlvo}T08:00`, `${diaAlvo} → ${inicioClique}`);
  await p.keyboard.press('Escape'); await esp(400);
  // Seletor de data e hora + detalhe de leitura (escala 22:00 -> 06:00)
  const valorCampo = (n) => p.$eval(`pf-modal input[name="${n}"]`, (e) => e.value).catch(() => '');
  const digitarHora = async (rotulo, texto) => { await p.click(`pf-modal input[aria-label="${rotulo}"]`, { clickCount: 3 }); await p.keyboard.type(texto); await p.keyboard.press('Tab'); await esp(150); };
  await p.goto(`${BASE}/app/escalas`, { waitUntil: 'networkidle0' }); await esp(500);
  await clicar(p, 'Escala neste dia'); await esp(500);
  ok('Escala nova: fim sugerido é início + 8h', (await valorCampo('fim')).endsWith('T16:00'), await valorCampo('fim'));
  await digitarHora('Hora de início', '2200');
  ok('Escala: fim acompanha o início (22:00 -> 06:00 do dia seguinte)', (await valorCampo('inicio')).endsWith('T22:00') && (await valorCampo('fim')).endsWith('T06:00'), `${await valorCampo('inicio')} -> ${await valorCampo('fim')}`);
  ok('Escala: chip "+1 dia" e legenda aparecem', (await p.$eval('pf-modal .pf-sdh__chip', (e) => e.textContent).catch(() => '')) === '+1 dia' && !!(await p.$('pf-modal .pf-sdh__legenda span')));
  await p.click('pf-modal input[aria-label="Hora de fim"]'); await esp(200);
  ok('Lista de horas abre como listbox com 48 opções', (await p.$$('[role=listbox][aria-label="Hora de fim"] [role=option]')).length === 48);
  await p.keyboard.press('Escape'); await esp(200);
  ok('Esc fecha a lista sem fechar o formulário', !(await p.$('[role=listbox][aria-label="Hora de fim"]')) && !!(await p.$('pf-modal input[name="fim"]')));
  const unidadeNome = await p.$eval('pf-modal select[name="unidade"] option:not([disabled]):not([value=""])', (o) => o.textContent.trim());
  if (!(await p.$eval('pf-modal select[name="unidade"]', (x) => x.value))) {
    await p.click('pf-modal .pf-field:has(select[name="unidade"]) button[aria-haspopup=listbox]'); await esp(250);
    await p.evaluate((o) => [...document.querySelectorAll('[role=option]')].find((x) => x.textContent.trim() === o)?.click(), unidadeNome); await esp(300);
  }
  await p.type('pf-modal input[name="responsavel"]', 'Teste Noturno');
  await p.click('pf-modal fieldset.papeis input[type="checkbox"]');
  await clicar(p, 'Salvar escala'); await esp(900);
  ok('Escala 22:00 -> 06:00 (+1 dia) salva', !(await p.$('pf-modal input[name="inicio"]')), await p.$eval('pf-modal [role=alert]', (e) => e.textContent).catch(() => ''));
  await p.waitForSelector('.cal__item', { timeout: 4000 }).catch(() => {});
  const abriuItem = await p.evaluate(() => { const b = [...document.querySelectorAll('.cal__item')].find((x) => x.textContent.includes('Teste Noturno')) ?? document.querySelector('.cal__item'); b?.click(); return !!b; });
  await esp(600);
  ok('Clicar na escala abre o detalhe (não o formulário), com ?detalhe= e botão Editar',
    abriuItem && !!(await p.$('pf-modal .agd')) && !(await p.$('pf-modal input[name="inicio"]')) && p.url().includes('detalhe=') && !!(await p.$('pf-modal button[data-acao="editar"]')), p.url());
  await p.click('pf-modal button[data-acao="editar"]'); await esp(500);
  ok('Editar abre o formulário com o novo seletor', !!(await p.$('pf-modal input[name="inicio"]')) && (await valorCampo('inicio')).endsWith('T22:00'), await valorCampo('inicio'));
  await p.keyboard.press('Escape'); await esp(500);
  ok('Esc no formulário volta ao detalhe', !!(await p.$('pf-modal .agd')));
  await p.keyboard.press('Escape'); await esp(500);
  ok('Esc no detalhe fecha e limpa ?detalhe', !(await p.$('pf-modal')) && !p.url().includes('detalhe='), p.url());
  ok('Sem erros de JavaScript (seletor e detalhe)', p.erros.length === 0, p.erros.join(' | '));
  await p.goto(`${BASE}/app/eventos`, { waitUntil: 'networkidle0' }); await esp(500);
  await clicar(p, 'Lista'); await esp(400);
  ok('Alterna para a lista e guarda na URL', p.url().includes('ver=lista'), p.url());
  ok('Sem erros de JavaScript (novas funções)', p.erros.length === 0, p.erros.join(' | '));

  // Tour: progresso salvo e retomada
  const t = await abrir('pedro@email.com', 1366, true);
  await esp(1300);
  ok('Convite do tour no primeiro acesso', await clicar(t, 'Fazer o tour'));
  await esp(400); await t.keyboard.press('ArrowRight'); await t.keyboard.press('ArrowRight'); await esp(300);
  await t.keyboard.press('Escape'); await esp(300);
  await t.goto(`${BASE}/app/perfil`, { waitUntil: 'networkidle0' }); await esp(300);
  await clicar(t, 'Continuar'); await esp(600);
  const passo = await t.$eval('.tour__passo', (e) => e.textContent).catch(() => '');
  ok('Tour retoma do passo onde parou', passo.startsWith('Passo 3'), passo);
  await clicar(t, 'Pular tour'); await esp(300);
  ok('Pular fecha o tour', !(await t.$('.tour__cartao')));

  // Operador: paleta não oferece telas restritas
  const o = await abrir('dario@email.com');
  await o.keyboard.down('Control'); await o.keyboard.press('k'); await o.keyboard.up('Control'); await esp(300);
  const opcoes = await o.$$eval('[role=option]', (l) => l.map((x) => x.textContent));
  ok('Paleta do operador respeita permissões', !opcoes.some((x) => /Relatórios|Usuários|Despesas/.test(x)), `${opcoes.length} opções`);

  // Celular: "Mais" agrupado
  const m = await abrir('lucasrodrigues.10@icloud.com', 390);
  await clicar(m, 'Mais'); await esp(400);
  const titulos = await m.$$eval('.mais__title', (l) => l.map((x) => x.textContent));
  ok('Celular: "Mais" agrupado por contexto', titulos.includes('Financeiro') && titulos.includes('Cadastros'), titulos.join(', '));

  // Rascunho automático da Nova Ficha
  const r = await abrir('dario@email.com');
  await r.goto(`${BASE}/app/fichas/nova`, { waitUntil: 'networkidle0' });
  await r.$eval('#fichaInicio', (el) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '500'); el.dispatchEvent(new Event('input', { bubbles: true })); });
  await r.$eval('#fichaFim', (el) => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '537'); el.dispatchEvent(new Event('input', { bubbles: true })); });
  await esp(1200);
  ok('Rascunho salvo enquanto digita', !!(await r.$('.rascunho-salvo')));
  await r.reload({ waitUntil: 'networkidle0' }); await esp(600);
  ok('Ao voltar, oferece continuar o rascunho', !!(await r.$('.rascunho')));
  await clicar(r, 'Continuar'); await esp(400);
  ok('Continuar recupera o que foi digitado', (await r.$eval('#fichaFim', (e) => e.value)) === '537');
  await r.reload({ waitUntil: 'networkidle0' }); await esp(500);
  await clicar(r, 'Descartar'); await esp(300);
  await r.reload({ waitUntil: 'networkidle0' }); await esp(500);
  ok('Descartar apaga o rascunho', !(await r.$('.rascunho')));

  // Página inicial pública e planos
  const inicio = await (await b.createBrowserContext()).newPage();
  await inicio.goto(`${BASE}/`, { waitUntil: 'networkidle0' });
  ok('Sem login, o site abre no login', new URL(inicio.url()).pathname === '/login', inicio.url());
  await inicio.goto(`${BASE}/conheca`, { waitUntil: 'networkidle0' });
  ok('A apresentação continua em /conheca', !!(await inicio.$('pf-conheca .heroi')));
  ok('Apresentação mostra o Google Calendar', !!(await inicio.$('#agenda .agenda__exemplo')));
  ok('Sem faixa de celulares', (await inicio.$$('.faixa')).length === 0);
  const capturas = (await inicio.$$('img[src*="/midia/conheca/"]')).length;
  ok('No máximo 2 capturas de tela na apresentação', capturas <= 2, `${capturas}`);

  // Apresentação do Perdidinho em "Como funciona": só assiste e navega, tudo local, sem chamar a API.
  const chamadasApi = [];
  const vigiar = (req) => { if (req.url().includes('/api')) chamadasApi.push(req.url()); };
  inicio.on('request', vigiar);
  await inicio.evaluate(() => document.querySelector('#como-funciona .apresentacao-reserva')?.scrollIntoView({ block: 'center' }));
  await inicio.waitForSelector('#como-funciona [data-apresentacao]', { timeout: 8000 }).catch(() => {});
  ok('Apresentação aparece ao chegar em "Como funciona"', !!(await inicio.$('#como-funciona [data-apresentacao]')));
  const cenaApr = () => inicio.$eval('[data-apresentacao]', (e) => e.getAttribute('data-cena')).catch(() => '');
  const tocar = async (seletor) => {
    const el = await inicio.$(`[data-apresentacao] ${seletor}`);
    if (el) await el.click();
    await esp(450);
    return !!el;
  };
  ok('Apresentação: selo de dados fictícios visível', !!(await inicio.$('[data-apresentacao] .palco__selo')));
  ok('Apresentação: nenhum campo para preencher', (await inicio.$$('#como-funciona input')).length === 0);
  // Sem "reduzir movimento": toca sozinha ao entrar na tela, pausa com o mouse em cima e para quando o visitante age.
  const estadoApr = () => inicio.$eval('[data-apresentacao]', (e) => ({
    tocando: e.hasAttribute('data-tocando'), pausado: e.hasAttribute('data-pausado'),
    botao: `${e.querySelector('.palco__assistir').textContent}|${e.querySelector('.palco__assistir').getAttribute('aria-pressed')}`,
  }));
  await inicio.mouse.move(1, 1);
  ok('Apresentação: toca sozinha (botão "Pausar" com aria-pressed)', (await estadoApr()).botao === 'Pausar|true');
  await inicio.waitForFunction(() => document.querySelector('[data-apresentacao]')?.getAttribute('data-cena') === '2', { timeout: 10000 }).catch(() => {});
  ok('Apresentação: avança sozinha para a cena 2', (await cenaApr()) === '2');
  const quadroApr = await (await inicio.$('[data-apresentacao] .palco__quadro')).boundingBox();
  await inicio.mouse.move(quadroApr.x + quadroApr.width / 2, quadroApr.y + quadroApr.height / 2); await esp(200);
  ok('Apresentação: mouse em cima pausa', (await estadoApr()).pausado);
  await inicio.mouse.move(1, 1); await esp(200);
  const retomou = await estadoApr();
  ok('Apresentação: tirar o mouse retoma', retomou.tocando && !retomou.pausado);
  await tocar('.palco__assistir');
  ok('Apresentação: Pausar para e vira "Assistir"', (await estadoApr()).botao === 'Assistir|false');
  await tocar('.palco__assistir');
  ok('Apresentação: Assistir volta a tocar', (await estadoApr()).botao === 'Pausar|true');
  await tocar('.palco__ponto[aria-label^="Cena 1"]');
  ok('Apresentação: interagir (ponto da cena 1) para a reprodução', (await cenaApr()) === '1' && (await estadoApr()).botao === 'Assistir|false');
  ok('Apresentação: Próximo vai à cena 2', await tocar('.palco__proximo') && (await cenaApr()) === '2');
  await inicio.focus('[data-apresentacao] .palco__proximo');
  await inicio.keyboard.press('ArrowRight'); await esp(450);
  ok('Apresentação: seta direita vai à cena 3 com a ficha carimbada', (await cenaApr()) === '3' && !!(await inicio.$('[data-apresentacao] .papel--fechada')));
  ok('Apresentação: Anterior volta à cena 2', await tocar('.palco__anterior') && (await cenaApr()) === '2');
  ok('Apresentação: o anúncio traz a fala da cena', (await inicio.$eval('[data-apresentacao] [role=status]', (e) => e.textContent)).includes('Cena 2 de 7: Confira.'));
  await tocar('.palco__ponto[aria-label^="Cena 7"]');
  ok('Apresentação: ponto 7 mostra a chamada para /planos', (await inicio.$eval('[data-apresentacao] .apr__chamada', (a) => a.getAttribute('href')).catch(() => '')) === '/planos');
  await tocar('.palco__ponto[aria-label^="Cena 1"]');
  await tocar('.palco__assistir');
  ok('Apresentação: Assistir marca aria-pressed', (await inicio.$eval('[data-apresentacao] .palco__assistir', (e) => e.getAttribute('aria-pressed'))) === 'true');
  await tocar('.palco__proximo');
  ok('Apresentação: clicar Próximo pausa', (await inicio.$eval('[data-apresentacao] .palco__assistir', (e) => e.getAttribute('aria-pressed'))) === 'false');
  await tocar('.palco__ponto[aria-label^="Cena 7"]');
  await tocar('.apr__repetir');
  ok('Apresentação: Assistir de novo volta à cena 1 com foco no título', (await cenaApr()) === '1' && (await inicio.evaluate(() => document.activeElement?.textContent ?? '')).startsWith('Cena 1 de 7'));
  inicio.off('request', vigiar);
  ok('Apresentação não chama a API', chamadasApi.length === 0, chamadasApi.join(' '));
  const linksTopo = await inicio.$$eval('.topo__nav a', (l) => l.map((x) => x.getAttribute('href')));
  ok('Menu da apresentação sem links para a raiz', linksTopo.includes('/google-calendar') && !linksTopo.some((h) => h?.startsWith('/#')), linksTopo.join(' '));
  await inicio.goto(`${BASE}/google-calendar`, { waitUntil: 'networkidle0' });
  const tituloGc = await inicio.$eval('h1', (e) => e.textContent).catch(() => '');
  ok('Página do Google Calendar', tituloGc.includes('agenda da operação'), tituloGc);
  // Demo do Google Calendar: sem "reduzir movimento", simula as ações sozinha; o visitante assume com um clique.
  await inicio.mouse.move(1, 1);
  await inicio.evaluate(() => document.querySelector('.gc-demo-reserva')?.scrollIntoView({ block: 'center' }));
  await inicio.waitForSelector('.dgc', { timeout: 8000 }).catch(() => {});
  const silvaMarcado = () => inicio.$$eval('.dgc__evento', (l) => l.find((b) => b.textContent.includes('Casamento Silva'))?.getAttribute('aria-pressed'));
  await inicio.waitForFunction(() => [...document.querySelectorAll('.dgc__evento')].some((b) => b.getAttribute('aria-pressed') === 'true'), { timeout: 8000 }).catch(() => {});
  ok('Demo Google Calendar: toca sozinha (escolhe "Casamento Silva" sem foco movido)', (await silvaMarcado()) === 'true' && (await inicio.evaluate(() => !document.querySelector('.dgc')?.contains(document.activeElement))));
  // Centro do quadro (o topo fixo da página cobre o alto do palco).
  const quadroGc = await (await inicio.$('.dgc .palco__quadro')).boundingBox();
  await inicio.mouse.move(quadroGc.x + quadroGc.width / 2, quadroGc.y + quadroGc.height / 2); await esp(200);
  ok('Demo Google Calendar: mouse em cima pausa', await inicio.$eval('.dgc', (e) => e.hasAttribute('data-pausado')));
  await inicio.mouse.move(1, 1); await esp(200);
  ok('Demo Google Calendar: Pausar para e vira "Assistir"', await (async () => {
    await (await inicio.$('.dgc .palco__assistir')).click(); await inicio.mouse.move(1, 1); await esp(200);
    return (await inicio.$eval('.dgc .palco__assistir', (e) => `${e.textContent}|${e.getAttribute('aria-pressed')}`)) === 'Assistir|false';
  })());
  await (await inicio.$('.dgc .palco__assistir')).click(); await inicio.mouse.move(1, 1); await esp(200);
  const passoGc = await inicio.$eval('.dgc', (e) => e.getAttribute('data-passo'));
  if (passoGc === '1') {
    await inicio.evaluate(() => [...document.querySelectorAll('.dgc__evento')].find((b) => b.textContent.includes('Festa Lima'))?.scrollIntoView({ block: 'center' }));
    const lima = await inicio.evaluateHandle(() => [...document.querySelectorAll('.dgc__evento')].find((b) => b.textContent.includes('Festa Lima')));
    await lima.asElement()?.click(); await esp(300);
    ok('Demo Google Calendar: clicar num cartão para o automático e a demo segue interativa',
      (await inicio.$eval('.dgc .palco__assistir', (e) => e.getAttribute('aria-pressed'))) === 'false'
      && (await inicio.$$eval('.dgc__evento', (l) => l.find((b) => b.textContent.includes('Festa Lima'))?.getAttribute('aria-pressed'))) === 'true');
  } else {
    await (await inicio.$('.dgc .palco__quadro button')).click(); await esp(300);
    ok('Demo Google Calendar: clicar numa ação para o automático', (await inicio.$eval('.dgc .palco__assistir', (e) => e.getAttribute('aria-pressed'))) === 'false', `passo ${passoGc}`);
  }

  // Com "reduzir movimento", nenhuma das duas peças toca sozinha: o visitante escolhe "Assistir".
  const calmo = await (await b.createBrowserContext()).newPage();
  await calmo.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await calmo.goto(`${BASE}/conheca`, { waitUntil: 'networkidle0' });
  await calmo.evaluate(() => document.querySelector('#como-funciona .apresentacao-reserva')?.scrollIntoView({ block: 'center' }));
  await calmo.waitForSelector('[data-apresentacao]', { timeout: 8000 }).catch(() => {});
  await esp(2000);
  ok('Reduzir movimento: a apresentação não toca sozinha (cena 1, "Assistir")', await calmo.$eval('[data-apresentacao]', (e) => e.getAttribute('data-cena') === '1'
    && !e.hasAttribute('data-tocando') && e.querySelector('.palco__assistir').getAttribute('aria-pressed') === 'false').catch(() => false));
  await calmo.goto(`${BASE}/google-calendar`, { waitUntil: 'networkidle0' });
  await calmo.evaluate(() => document.querySelector('.gc-demo-reserva')?.scrollIntoView({ block: 'center' }));
  await calmo.waitForSelector('.dgc', { timeout: 8000 }).catch(() => {});
  await esp(3500);
  ok('Reduzir movimento: a demo do Google Calendar não toca sozinha', await calmo.$eval('.dgc', (e) => !e.hasAttribute('data-tocando')
    && !e.querySelector('.dgc__evento[aria-pressed="true"]') && e.querySelector('.palco__assistir').getAttribute('aria-pressed') === 'false').catch(() => false));
  ok('Página do Google Calendar explica iPhone e Outlook', await inicio.evaluate(() => [...document.querySelectorAll('.gc__app h3')].map((h) => h.textContent).join(',') === 'Google Calendar,iPhone,Outlook'));
  ok('Navegação da apresentação tem Planos', await inicio.evaluate(() => [...document.querySelectorAll('.topo__nav a')].some((a) => a.textContent === 'Planos')));
  await inicio.goto(`${BASE}/planos`, { waitUntil: 'networkidle0' });
  const planos = await inicio.$$eval('.plano h2', (l) => l.map((x) => x.textContent));
  ok('Página de planos lista os planos', planos.length === 3, planos.join(', '));
  const precos = await inicio.$$eval('.plano__preco', (l) => l.map((x) => x.textContent));
  ok('Planos sem preço inventado (sob consulta)', precos.every((t) => t === 'Sob consulta'), precos.join(' | '));
  const logado = await abrir('lucasrodrigues.10@icloud.com');
  await logado.goto(`${BASE}/`, { waitUntil: 'networkidle0' });
  ok('Com login, a página inicial leva ao sistema', logado.url().includes('/app/'), logado.url());

  // Landing
  const lp = await (await b.createBrowserContext()).newPage();
  await lp.goto(`${BASE}/conheca`, { waitUntil: 'networkidle0' });
  await esp(200);
  const h1 = await lp.$eval('h1', (e) => e.textContent);
  // A apresentação usa valores fictícios em R$ que não são preço: fica fora da checagem.
  const corpo = await lp.evaluate(() => {
    const ficticio = document.querySelector('[data-ficticio]')?.innerText ?? '';
    return ficticio ? document.body.innerText.split(ficticio).join('') : document.body.innerText;
  });
  ok('Landing pública com o slogan', h1.includes('Seu estacionamento') && h1.includes('sob controle'), h1);
  ok('Landing sem preços nem depoimentos', !/R\$\s?\d|depoimento|clientes atendidos/i.test(corpo));

  // Google Calendar: link de agenda no Perfil
  const g = await abrir('pedro@email.com');
  await g.goto(`${BASE}/app/perfil`, { waitUntil: 'networkidle0' }); await esp(400);
  ok('Perfil do gerente oferece o Google Calendar', await clicar(g, 'Gerar link da agenda'));
  await g.waitForSelector('#perfil-agenda-url', { timeout: 5000 }).catch(() => {});
  const link = await g.$eval('#perfil-agenda-url', (e) => e.value).catch(() => '');
  ok('Link da agenda gerado', /\/api\/agenda\/[A-Za-z0-9_-]{40,}\.ics$/.test(link), link.replace(/agenda\/.{6}.*\.ics/, 'agenda/…ics'));
  const ics = link ? await (await fetch(link)).text() : '';
  ok('O link abre a agenda sem login', ics.startsWith('BEGIN:VCALENDAR') && ics.includes('X-WR-CALNAME:Park Flash'));
  ok('Botão leva ao Google Calendar', await g.$eval('a[href*="calendar.google.com"]', (a) => a.target === '_blank').catch(() => false));
  const op = await abrir('dario@email.com');
  await op.goto(`${BASE}/app/perfil`, { waitUntil: 'networkidle0' }); await esp(300);
  ok('Operador não vê o Google Calendar', !(await op.$('#perfil-agenda')));

  // Sócio: entra direto na própria sociedade e não vê a operação
  const sc = await abrir('francisco@email.com');
  await esp(600);
  ok('Sócio entra em Minha sociedade', sc.url().endsWith('/app/sociedade'), sc.url());
  await sc.waitForSelector('.unidade', { timeout: 8000 }).catch(() => {});
  const titulo = await sc.$eval('h1', (e) => e.textContent).catch(() => '');
  ok('Título da tela do sócio', titulo.includes('Minha sociedade'), titulo);
  const menuSocio = await sc.$$eval('nav a', (l) => l.map((a) => a.getAttribute('href')));
  ok('Menu do sócio sem fichas nem equipe', !menuSocio.some((h) => /fichas|manobristas|despesas|relatorios/.test(h ?? '')), menuSocio.join(' '));
  await sc.goto(`${BASE}/app/fichas`, { waitUntil: 'networkidle0' }); await esp(300);
  ok('Sócio que digita /app/fichas volta para a sociedade', sc.url().endsWith('/app/sociedade'), sc.url());
  ok('Sem erros de JavaScript (sócio)', sc.erros.length === 0, sc.erros.join(' | '));
  const dono = await abrir('lucasrodrigues.10@icloud.com');
  await dono.goto(`${BASE}/app/sociedade`, { waitUntil: 'networkidle0' }); await esp(500);
  ok('Proprietário escolhe o sócio na Sociedade', !!(await dono.$('button[aria-label^="Sócio "]')));
  // Usuários com sócios cadastrados (a tela quebrava só para o proprietário, que vê os sócios)
  await dono.goto(`${BASE}/app/usuarios`, { waitUntil: 'networkidle0' }); await esp(500);
  const telaUsuarios = await dono.evaluate(() => ({ h1: document.querySelector('h1')?.textContent, quebrou: document.body.innerText.includes('Unexpected Application Error') }));
  ok('Proprietário abre Usuários com sócios cadastrados', telaUsuarios.h1 === 'Usuários' && !telaUsuarios.quebrou, JSON.stringify(telaUsuarios));

  // Fechamento com a ficha de papel
  await dono.goto(`${BASE}/app/fichas?mes=6&ano=2026&detalhe=10`, { waitUntil: 'networkidle0' }); await esp(500);
  await clicar(dono, 'Enviar para conferência'); await esp(250);
  await clicar(dono, 'Confirmar'); await esp(900);
  await clicar(dono, 'Confirmar fechamento'); await esp(500);
  ok('Fechamento mostra a ficha de papel', !!(await dono.$('pf-ficha-papel .papel__picote')));
  ok('Fechamento sem espaço de assinatura', !(await dono.$('pf-ficha-papel canvas')));
  await clicar(dono, 'Fechar ficha'); await esp(400);
  ok('O canhoto rasga ao fechar', !!(await dono.$('.papel--fechada')));
  await esp(1800);
  const situacao = await dono.$eval('.det', (d) => d.textContent).catch(() => '');
  ok('Ficha fica fechada', situacao.includes('Fechada'), situacao.slice(0, 60));
  ok('Sem erros de JavaScript (fechamento)', dono.erros.length === 0, dono.erros.join(' | '));

  // Perdidinho ajudante: painel "Precisa da sua atenção" (gestão vê as pendências do nível, operador não)
  const criada = await dono.evaluate(async () => {
    const token = JSON.parse(localStorage.getItem('parkflash.v3.token'));
    const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
    const r = await fetch('/api/fichas', { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: hoje, unidadeId: 1, turno: 'noite', fichaInicio: 100, fichaFim: 150, fichasCanceladas: 0, valorDinheiro: 100, valorCartao: 50, taxaMaquininha: 2, manobristas: [], despesasAdicionais: [], totalBruto: 0, totalLiquido: 0, totalCarros: 0 }) });
    return r.status;
  });
  ok('Ficha aberta do mês disponível para o teste do ajudante', criada === 201 || criada === 409, `${criada} (409 = o dia já tem ficha de outro passo)`);
  await dono.goto(`${BASE}/app/dashboard`, { waitUntil: 'networkidle0' }); await esp(700);
  const botaoAj = 'pf-ajudante-perdidinho[data-variante=barra] button.ajud__botao';
  const rotuloAj = await dono.$eval(botaoAj, (e) => e.getAttribute('aria-label')).catch(() => '');
  ok('Ajudante na barra do topo com número de pendências', /Pendências: [1-9]/.test(rotuloAj), rotuloAj);
  const lugar = await dono.evaluate((sel) => {
    const e = document.querySelector(sel); const r = e.getBoundingClientRect();
    const barra = e.closest('header.barra-topo'); const br = barra?.getBoundingClientRect();
    const main = document.querySelector('main');
    const sino = barra?.querySelector('a[href="/app/notificacoes"]');
    const fixos = [...document.querySelectorAll('pf-ajudante-perdidinho, pf-balao-companheiro')].filter((x) => getComputedStyle(x).position === 'fixed');
    return { dentroDaBarra: !!barra, altura: br && Math.round(br.height), topo: br && Math.round(br.top), pos: barra && getComputedStyle(barra).position,
      antesDoMain: !!barra && !!main && !!(barra.compareDocumentPosition(main) & Node.DOCUMENT_POSITION_FOLLOWING),
      l: Math.round(r.width), a: Math.round(r.height), direita: Math.round(innerWidth - r.right), nome: barra?.getAttribute('aria-label'),
      semSino: !sino && !document.querySelector('header.barra-topo a[href="/app/notificacoes"], aside a[href="/app/notificacoes"]'), fixos: fixos.length, rodape: parseFloat(getComputedStyle(document.querySelector('main')).paddingBottom) };
  }, botaoAj);
  ok('Ajudante dentro da barra superior de 48 px, colada no topo, antes do main', lugar.dentroDaBarra && lugar.altura === 48 && lugar.topo === 0 && lugar.pos === 'sticky' && lugar.antesDoMain && lugar.nome === 'Barra do topo', JSON.stringify(lugar));
  ok('Botão do Perdidinho com alvo de 44 px, sem sino na barra nem na sidebar, nada fixo no canto', lugar.l >= 44 && lugar.a >= 44 && lugar.semSino && lugar.fixos === 0, JSON.stringify(lugar));
  ok('Sem reserva de rodapé no conteúdo desktop (antigo padding-bottom de 68 px)', lugar.rodape < 60, String(lugar.rodape));
  await dono.click(botaoAj); await esp(500);
  const painelAj = await dono.evaluate(() => {
    const d = document.querySelector('pf-painel-atencao [role=dialog]');
    const c = d && getComputedStyle(d); const r = d?.getBoundingClientRect();
    return d ? { foco: document.activeElement?.tagName === 'H2' && d.contains(document.activeElement), modal: d.getAttribute('aria-modal'),
      gaveta: { pos: c.position, largura: Math.round(r.width), direita: Math.round(innerWidth - r.right), topo: Math.round(r.top), baixo: Math.round(innerHeight - r.bottom), borda: c.borderLeftWidth },
      barraVisivel: (() => { const b = document.querySelector('button.ajud__botao').getBoundingClientRect(); return document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)?.closest('button.ajud__botao') !== null; })(),
      textos: [...d.querySelectorAll('li a')].map((a) => a.textContent), expandido: document.querySelector('button.ajud__botao')?.getAttribute('aria-expanded') } : null;
  });
  ok('Gaveta fixa à direita (380 px, colada na borda, abaixo da barra), sem cobrir o botão do Perdidinho', !!painelAj && painelAj.gaveta.pos === 'fixed' && painelAj.gaveta.largura === 380 && painelAj.gaveta.direita === 0 && painelAj.gaveta.topo >= 0 && painelAj.gaveta.topo <= 48 && painelAj.gaveta.baixo === 0 && painelAj.barraVisivel, JSON.stringify(painelAj?.gaveta));
  const avisosGaveta = await dono.evaluate(() => { const s = [...document.querySelectorAll('pf-painel-atencao section')].find((x) => x.querySelector('h3')?.textContent === 'Avisos');
    return s ? { links: [...s.querySelectorAll('a')].map((a) => a.getAttribute('href')), botoes: [...s.querySelectorAll('button')].map((b) => b.textContent), itens: s.querySelectorAll('li').length, vazio: s.querySelector('.painel__vazio')?.textContent } : null; });
  ok('Gaveta tem a seção Avisos (itens ou "Nenhum aviso novo.") com "Ver todas" para /app/notificacoes', !!avisosGaveta && avisosGaveta.links.includes('/app/notificacoes') && (avisosGaveta.itens > 0 || avisosGaveta.vazio === 'Nenhum aviso novo.') && avisosGaveta.itens <= 5, JSON.stringify(avisosGaveta));
  ok('Painel abre, não modal, com foco no título', !!painelAj && painelAj.foco && painelAj.modal === null && painelAj.expandido === 'true', JSON.stringify(painelAj));
  // A ficha do mês ainda não fechada aparece como "não enviada" (em edição) ou "esperando conferência" (pronta), nunca nas duas.
  ok('Painel lista a ficha do mês ainda não fechada', !!painelAj && painelAj.textos.some((t) => /ainda não enviadas? travam? a divisão de lucro|esperando sua conferência/.test(t)), (painelAj?.textos ?? []).join(' | '));
  await dono.keyboard.press('Escape'); await esp(400);
  const aposEsc = await dono.evaluate(() => ({ painel: !!document.querySelector('pf-painel-atencao [role=dialog]'), foco: document.activeElement?.classList.contains('ajud__botao') }));
  ok('Esc fecha o painel e devolve o foco ao botão', !aposEsc.painel && aposEsc.foco, JSON.stringify(aposEsc));
  ok('Sem erros de JavaScript (ajudante)', dono.erros.length === 0, dono.erros.join(' | '));

  const opAj = await abrir('dario@email.com');
  await opAj.goto(`${BASE}/app/fichas`, { waitUntil: 'networkidle0' }); await esp(600);
  const rotuloOp = await opAj.$eval(botaoAj, (e) => e.getAttribute('aria-label')).catch(() => '');
  ok('Operador não vê pendências de gestão', rotuloOp.includes('Pendências: nenhuma'), rotuloOp);

  const celAj = await abrir('lucasrodrigues.10@icloud.com', 390);
  await celAj.goto(`${BASE}/app/dashboard`, { waitUntil: 'networkidle0' }); await esp(700);
  const alvoCel = await celAj.$eval('pf-ajudante-perdidinho[data-variante=topo] button.ajud__botao', (e) => { const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }).catch(() => null);
  ok('Celular: botão do ajudante no topo com alvo de 44 px', !!alvoCel && alvoCel[0] >= 44 && alvoCel[1] >= 44, String(alvoCel));
  await celAj.click('pf-ajudante-perdidinho[data-variante=topo] button.ajud__botao'); await esp(600);
  const folhaCel = await celAj.evaluate(() => { const d = document.querySelector('pf-painel-atencao [role=dialog]'); return d ? d.getAttribute('aria-modal') : null; });
  ok('Celular: abre folha inferior modal', folhaCel === 'true', String(folhaCel));
  const celAvisos = await celAj.evaluate(() => ({ sinoNoTopo: !!document.querySelector('header.topbar a[href="/app/notificacoes"]'),
    avisos: [...document.querySelectorAll('pf-painel-atencao section')].some((x) => x.querySelector('h3')?.textContent === 'Avisos'),
    verTodas: !!document.querySelector('pf-painel-atencao a[href="/app/notificacoes"]') }));
  ok('Celular: sem sino no topo; a folha tem Avisos com "Ver todas"', !celAvisos.sinoNoTopo && celAvisos.avisos && celAvisos.verTodas, JSON.stringify(celAvisos));
  await celAj.keyboard.press('Escape'); await esp(500);
  ok('Celular: Esc fecha a folha', !(await celAj.$('pf-painel-atencao [role=dialog]')));

  // ===== Falas do Perdidinho (etapa 1) =====
  const ontemSP = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(Date.now() - 24 * 3600_000));
  // O gerente de demonstração não tem unidades (não vê fichas); o escopo dele é coberto no teste de integração do backend.
  const gerente = await abrir('lucasrodrigues.10@icloud.com');
  const fichaOntem = await gerente.evaluate(async (data) => {
    const token = JSON.parse(localStorage.getItem('parkflash.v3.token'));
    const h = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
    const unidades = await (await fetch('/api/unidades', { headers: h })).json();
    const r = await fetch('/api/fichas', { method: 'POST', headers: h, body: JSON.stringify({
      data, unidadeId: unidades[0].id, turno: 'noite', fichaInicio: 5000, fichaFim: 5021, fichasCanceladas: 0, totalCarros: 21,
      valorDinheiro: 210, valorCartao: 0, valorPix: 0, taxaMaquininha: 2, manobristas: [], despesasAdicionais: [], totalBruto: 210, totalLiquido: 210,
    }) });
    return r.status;
  }, ontemSP);
  await gerente.goto(`${BASE}/app/dashboard`, { waitUntil: 'networkidle0' }); await esp(3500);
  const balao = await gerente.$eval('pf-balao-companheiro', (e) => e.textContent).catch(() => null);
  await gerente.click('button.ajud__botao'); await esp(600);
  const disse = await gerente.evaluate(() => {
    const s = document.querySelector('pf-painel-atencao [aria-labelledby$="-disse"]');
    return s ? [...s.querySelectorAll('li')].map((l) => l.textContent) : null;
  });
  ok('Painel (gestão): resumo de ontem no balão ou em "Hoje o Perdidinho disse"',
    (!!balao && /Ontem: \d+ carros?/.test(balao)) || (!!disse && disse.some((t) => /Ontem: \d+ carros?/.test(t))),
    `ficha ontem HTTP ${fichaOntem}; balão=${balao}; histórico=${JSON.stringify(disse)}`);
  ok('Resumo de ontem não tem valor vazio nem "undefined"', !(disse ?? []).some((t) => /undefined|null|\{/.test(t)) && !/undefined|null/.test(balao ?? ''));

  // ===== Falas do Perdidinho (etapa 3): "Como faço…?" na gaveta e na paleta =====
  const campoAjuda = 'pf-painel-atencao input[type=search]';
  await gerente.waitForSelector(campoAjuda, { timeout: 3000 }).catch(() => null);
  await gerente.type(campoAjuda, 'pix'); await esp(600);
  const ajudaPix = await gerente.evaluate(() => {
    const s = document.querySelector('pf-painel-atencao section[aria-labelledby$="-ajuda"]');
    if (!s) return null;
    return { respostas: s.querySelectorAll('li').length, atalhos: s.querySelectorAll('li a[href]').length, aviso: s.querySelector('[role=status]')?.textContent, label: !!s.querySelector('label[for]') };
  });
  ok('Gerente: "pix" no "Como faço…?" mostra respostas com atalho e avisa a quantidade', !!ajudaPix && ajudaPix.respostas >= 1 && ajudaPix.atalhos >= 1 && /^\d+ respostas?$/.test(ajudaPix.aviso ?? '') && ajudaPix.label, JSON.stringify(ajudaPix));
  await gerente.keyboard.press('Escape'); await esp(500);
  await gerente.keyboard.down('Control'); await gerente.keyboard.press('k'); await gerente.keyboard.up('Control'); await esp(400);
  await gerente.type('.paleta input', 'pix'); await esp(400);
  const grupoAjuda = await gerente.evaluate(() => [...document.querySelectorAll('.paleta__grupo')].map((g) => g.textContent));
  ok('Paleta (Ctrl+K): grupo "Ajuda" com respostas para "pix"', grupoAjuda.includes('Ajuda'), JSON.stringify(grupoAjuda));
  await gerente.evaluate(() => [...document.querySelectorAll('.paleta [role=option]')].find((o) => o.closest('li')?.querySelector('.paleta__grupo')?.textContent === 'Ajuda')?.click());
  await esp(800);
  const abriuComResposta = await gerente.evaluate(() => {
    const c = document.querySelector('pf-painel-atencao input[type=search]');
    return c ? { valor: c.value, respostas: document.querySelectorAll('pf-painel-atencao section[aria-labelledby$="-ajuda"] li').length } : null;
  });
  ok('Escolher uma resposta na paleta abre a gaveta do Perdidinho já com a resposta', !!abriuComResposta && abriuComResposta.valor === 'pix' && abriuComResposta.respostas >= 1, JSON.stringify(abriuComResposta));
  ok('Sem erros de JavaScript (falas, painel)', gerente.erros.length === 0, gerente.erros.join(' | '));

  const oper = await abrir('dario@email.com');
  await oper.goto(`${BASE}/app/fichas/nova`, { waitUntil: 'networkidle0' }); await esp(500);
  // O operador de demonstração não tem unidades: o aviso de recebimentos não depende da unidade.
  await oper.type('#fichaInicio', '1000'); await oper.type('#fichaFim', '1010');
  await oper.click('#dinheiro'); await oper.type('#dinheiro', '0'); await oper.keyboard.press('Tab'); await esp(500);
  const aviso10 = await oper.$eval('.resumo__fala pf-perdidinho-diz', (e) => e.textContent).catch(() => null);
  ok('Operador: aviso inline sobre recebimentos zerados, junto de "Lançar Ficha"', !!aviso10 && aviso10.includes('Nenhum recebimento lançado para 10 carros'), String(aviso10));
  const posicao = await oper.evaluate(() => {
    const fala = document.querySelector('.resumo__fala'); const botao = [...document.querySelectorAll('.resumo__card button')].find((b) => b.textContent.includes('Lançar'));
    return !!fala && !!botao && !!(fala.compareDocumentPosition(botao) & Node.DOCUMENT_POSITION_PRECEDING);
  });
  ok('O aviso vem depois do botão Lançar (o botão não sai do lugar)', posicao);
  const semUnidade = await oper.evaluate(() => ({
    texto: document.body.innerText.includes('Você ainda não tem unidade liberada'),
    travado: !![...document.querySelectorAll('.resumo__card button')].find((b) => b.textContent.includes('Lançar'))?.disabled,
  }));
  ok('Operador sem unidade liberada: recado claro e Lançar travado', semUnidade.texto && semUnidade.travado, JSON.stringify(semUnidade));
  ok('Sem erros de JavaScript (falas, operador)', oper.erros.length === 0, oper.erros.join(' | '));

  // Corrigir data (só proprietário). Na demonstração o controle de diárias começa hoje: o servidor só aceita
  // levar a ficha para hoje, e recusa as que têm manobristas sem diária reconhecida. Tenta da mais nova (de hoje: troca o turno) para trás.
  const prop = await abrir('lucasrodrigues.10@icloud.com');
  const hojeLocal = await prop.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
  const setarData = (v) => prop.$eval('input[type=date]', (i, x) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(i, x);
    i.dispatchEvent(new Event('input', { bubbles: true }));
  }, v);
  const envia = () => prop.evaluate(() => { const b = document.querySelector('pf-corrigir-data button[type=submit]'); b?.click(); return !!b; });
  let abriu = false, vistoAcao = false, focoData = false, avisoOk = false, textoErro = '';
  for (let n = 0; n < 8 && !avisoOk; n++) {
    await prop.goto(`${BASE}/app/fichas?mes=0&agrupar=nenhum`, { waitUntil: 'networkidle0' }); await esp(500);
    const total = await prop.$$eval('[data-cursor]', (l) => l.length);
    if (n >= total) break;
    const alvo = await prop.evaluate((i) => { const l = [...document.querySelectorAll("[data-cursor]")]; const el = l[i]; if (!el || /cancelada/i.test(el.textContent)) return false; el.click(); return true; }, n);
    if (!alvo) continue;
    abriu = true; await esp(600);
    if (!(await clicar(prop, 'Corrigir data'))) continue;
    vistoAcao = true; await esp(500);
    focoData = await prop.evaluate(() => document.activeElement?.type === 'date');
    await setarData(hojeLocal);
    await prop.type('textarea', 'Data lançada errada na ficha de papel');
    await envia(); await esp(900);
    if (await prop.$('pf-corrigir-data [role=alert]')) { // já existe ficha ali: tenta o outro turno
      await prop.evaluate(() => document.querySelector('pf-corrigir-data input[type=radio]:not(:checked)')?.click());
      await envia(); await esp(900);
    }
    avisoOk = await prop.evaluate(() => document.body.innerText.includes('Data corrigida.'));
    textoErro = await prop.$eval('pf-corrigir-data [role=alert]', (e) => e.textContent).catch(() => '');
  }
  ok('Proprietário abre uma ficha no painel', abriu, prop.url());
  ok('Proprietário vê "Corrigir data" no detalhe', vistoAcao);
  ok('Diálogo abre com o foco na data', focoData);
  ok('Corrigir data mostra "Data corrigida."', avisoOk, textoErro.slice(0, 120));
  ok('Diálogo fecha após corrigir', !(await prop.$('pf-corrigir-data')));
  const linhas = await prop.$$eval('.linha-tempo li', (l) => l.map((x) => x.textContent)).catch(() => []);
  ok('Histórico do detalhe mostra "Data corrigida" com o motivo', linhas.some((t) => t.includes('Data corrigida') && t.includes('Data lançada errada')), linhas[linhas.length - 1] ?? '');
  ok('Sem erros de JavaScript (corrigir data)', prop.erros.length === 0, prop.erros.join(' | '));
} catch (e) { r.push(`❌ ERRO NO ROTEIRO: ${e.message}`); }
console.log(r.join('\n'));
await b.close();
