import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CabecalhoPagina } from '../../compartilhado/CabecalhoPagina';
import { Calendario } from '../../compartilhado/Calendario';
import { CampoDinheiro } from '../../compartilhado/CampoDinheiro';
import { dataHora, moeda } from '../../compartilhado/formatos';
import { Icone } from '../../compartilhado/Icone';
import { cpfValido, telefoneValido } from '../../compartilhado/mascara';
import { Confirmar } from '../../compartilhado/Confirmar';
import { Modal } from '../../compartilhado/Modal';
import { reduzido } from '../../compartilhado/movimento';
import { PerdidinhoDiz } from '../../compartilhado/perdidinho/PerdidinhoDiz';
import { useFormulario } from '../../compartilhado/useFormulario';
import { useAuth, useNivel, usePermissoes, useUsuario } from '../../nucleo/estado/auth';
import { ErroHttp, mensagemDeErro } from '../../nucleo/servicos/api';
import { reagir } from '../../nucleo/servicos/reacoes';
import { avisos } from '../../nucleo/estado/aviso';
import { fichasServico, useFichas } from '../../nucleo/estado/fichas';
import { useIsMobile } from '../../nucleo/estado/layout';
import { manobristasServico, useManobristas } from '../../nucleo/estado/manobristas';
import { useUnidades } from '../../nucleo/estado/unidades';
import { Ficha, ModalidadeCusto, MODALIDADES_CUSTO, Turno } from '../../nucleo/modelos';
import {
  calcLiquidoCartao, calcSaldoFinal, calcTaxaDescontada, calcTotalBruto, calcTotalCarros, calcTotalDespesas, calcTotalDiarias,
} from '../../nucleo/servicos/calc';
import {
  avisoDaData, avisoDiariasForaDoControle, MotivoFicha, resumirMotivos, textoSaldo, textoSemForma, textoSemRecebimento, textoTicketAnterior, textoTicketMenor, ultimaFichaAntes,
} from '../../nucleo/servicos/falas';
import type { Forma, TipoPix } from '../../nucleo/servicos/pagamentos-manobristas';
import { somarDias } from '../../nucleo/servicos/falas-util';
import { hojeIso } from '../../nucleo/servicos/periodo';
import { descartarRascunho, lerRascunho, RascunhoFicha, salvarRascunho } from '../../nucleo/servicos/rascunho-ficha';
import { CampoSelecao } from '../../compartilhado/CampoSelecao';
import './nova-ficha.scss';

const ETAPAS = [
  { titulo: 'Identificação', subtitulo: 'Onde e quando o serviço aconteceu' },
  { titulo: 'Controle de Carros', subtitulo: 'Numeração das fichas do dia' },
  { titulo: 'Recebimentos', subtitulo: 'Dinheiro, cartão e Pix do dia' },
  { titulo: 'Equipe e Despesas', subtitulo: 'Manobristas, custos e despesas do dia' },
  { titulo: 'Resumo Final', subtitulo: 'Confira antes de lançar' },
] as const;

const MODALIDADES = Object.entries(MODALIDADES_CUSTO) as [ModalidadeCusto, string][];

interface LinhaEquipe {
  chave: number;
  manobristaId: number | null;
  /** '' (falta escolher), PENDENTE, CONFERIR ou a forma paga no dia. */
  pagamento: string;
  modalidade: ModalidadeCusto;
  diaria: number | null;
  tocada: boolean;
}

interface LinhaDespesa {
  chave: number;
  descricao: string;
  valor: number | null;
}

interface CamposFicha extends Record<string, unknown> {
  unidadeId: number | null;
  data: string;
  turno: Turno;
  fichaInicio: number | null;
  fichaFim: number | null;
  fichasCanceladas: number | null;
  valorDinheiro: number | null;
  valorCartao: number | null;
  valorPix: number | null;
  valorInicialCaixa: number | null;
  valorFinalCaixa: number | null;
  observacoes: string;
  taxaMaquininha: number | null;
}

interface DadosRascunho {
  campos: CamposFicha;
  equipe: Omit<LinhaEquipe, 'chave'>[];
  despesas: Omit<LinhaDespesa, 'chave'>[];
  etapa: number;
}

/** O formulário tem algo digitado além dos valores iniciais? (não guarda rascunho de formulário vazio) */
function temConteudo(d: DadosRascunho): boolean {
  const c = d.campos;
  return c.unidadeId !== null || c.fichaInicio !== null || c.fichaFim !== null || c.valorDinheiro !== null
    || c.valorCartao !== null || c.valorPix !== null || !!c.observacoes || d.despesas.length > 0
    || d.equipe.some((l) => l.manobristaId !== null);
}

/** Conteúdo comparável (sem a etapa nem as marcas de "campo tocado"): diz se a edição mudou algo na ficha salva. */
const conteudo = (d: Pick<DadosRascunho, 'campos' | 'equipe' | 'despesas'>) => JSON.stringify([
  Object.keys(d.campos).sort().map((k) => [k, d.campos[k]]),
  d.equipe.map((l) => [l.manobristaId, l.diaria, l.modalidade, l.pagamento]),
  d.despesas.map((x) => [x.descricao, x.valor]),
]);

/** Campos do formulário com os valores de uma ficha já salva. */
const camposDaFicha = (ficha: Ficha): CamposFicha => ({
  unidadeId: ficha.unidadeId, data: ficha.data, turno: ficha.turno,
  fichaInicio: ficha.fichaInicio, fichaFim: ficha.fichaFim, fichasCanceladas: ficha.fichasCanceladas,
  valorDinheiro: ficha.valorDinheiro, valorCartao: ficha.valorCartao, valorPix: ficha.valorPix ?? null,
  valorInicialCaixa: ficha.valorInicialCaixa ?? null, valorFinalCaixa: ficha.valorFinalCaixa ?? null,
  observacoes: ficha.observacoes ?? '', taxaMaquininha: ficha.taxaMaquininha,
});

let proximaChave = 1;
/** `pagamento`: situação inicial da linha ('' = falta escolher; 'CONFERIR' na edição e para o operador, que só tem essa opção). */
const novaLinha = (pagamento: string, manobristaId: number | null = null, diaria: number | null = 80,
  modalidade: ModalidadeCusto = 'DIARIA_FIXA'): LinhaEquipe =>
  ({ chave: proximaChave++, manobristaId, pagamento, modalidade, diaria, tocada: false });

const equipeDaFicha = (ficha: Ficha) => ficha.manobristas.map((m) => novaLinha('CONFERIR', m.manobristaId, m.diaria, m.modalidade));
const despesasDaFicha = (ficha: Ficha): LinhaDespesa[] =>
  (ficha.despesasAdicionais ?? []).map((d) => ({ chave: proximaChave++, descricao: d.descricao, valor: d.valor }));

/** Número do formulário → decimal com ponto do CampoDinheiro ("" quando vazio). */
const paraCampoDinheiro = (n: number | null | undefined) => (n === null || n === undefined ? '' : String(n));
/** Decimal com ponto do CampoDinheiro → número enviado à API (null quando vazio), o mesmo formato de antes. */
const doCampoDinheiro = (texto: string) => (texto === '' ? null : Number(texto));

/** Opcional, entre zero e 9.999.999.999,99, com até dois decimais (como o Angular com pattern). */
const valorMonetario = (v: number | null) => v === null || (v >= 0 && v <= 9999999999.99 && /^\d+(\.\d{1,2})?$/.test(String(v)));
const naoNegativo = (v: number | null) => v === null || v >= 0;

/** Situações que registram o pagamento no dia (o servidor recusa com data futura). */
const PAGO_NO_DIA = new Set(['PIX', 'DINHEIRO', 'TRANSFERENCIA', 'OUTRA']);
export const TEXTO_PAGO_DATA_FUTURA = 'Com data futura, marque "Falta pagar": o pagamento só pode ser registrado quando a data chegar.';

const linhaEquipeValida = (l: LinhaEquipe) =>
  l.manobristaId !== null && l.diaria !== null && l.diaria >= 0 && !(l.diaria > 0 && !l.pagamento);
const linhaDespesaValida = (d: LinhaDespesa) => !!d.descricao && d.valor !== null && d.valor >= 0;

/** Conteúdo da ficha como está salva no sistema ('' para ficha nova ou não encontrada). */
function conteudoSalvo(fichaId: number | null): string {
  const ficha = fichaId === null ? undefined : fichasServico.porId(fichaId);
  return ficha ? conteudo({ campos: camposDaFicha(ficha), equipe: equipeDaFicha(ficha), despesas: despesasDaFicha(ficha) }) : '';
}

/** Função (e não constante): a data de hoje é calculada ao abrir a tela, não quando o app carregou. */
const vazio = (): CamposFicha => ({
  unidadeId: null, data: hojeIso(), turno: 'dia', fichaInicio: null, fichaFim: null, fichasCanceladas: null,
  valorDinheiro: null, valorCartao: null, valorPix: null, valorInicialCaixa: null, valorFinalCaixa: null, observacoes: '', taxaMaquininha: 2,
});

export default function NovaFicha() {
  /** Preenchido pela rota `fichas/:id/editar`. */
  const { id } = useParams();
  const navegar = useNavigate();
  const isMobile = useIsMobile();
  const nivel = useNivel();
  const permissoes = usePermissoes();
  const [edicaoBarrada, setEdicaoBarrada] = useState<string | null>(null);
  const usuarioId = useUsuario()?.id;
  const fichas = useFichas((s) => s.fichas);
  const todasUnidades = useUnidades((s) => s.unidades);
  const manobristasDisponiveis = useManobristas((s) => s.manobristas);
  /** Marcar a diária como paga na ficha: Gerente só se o Proprietário liberou "Pagar manobristas". */
  const podeConfirmar = nivel === 'Proprietário' || (nivel === 'Gerente' && permissoes.pagarManobristas);
  /** Sem "ver valores": digita dinheiro, cartão e Pix, mas a prévia de totais e saldo fica escondida. */
  const verTotais = permissoes.verValores;
  /** Com limite de dias: vale hoje − N, mais o turno da noite do dia anterior (hoje − N − 1). */
  const dataMinima = !id && permissoes.diasFichasPassadas !== null ? somarDias(hojeIso(), -(permissoes.diasFichasPassadas + 1)) : undefined;
  const podeCadastrarPix = nivel === 'Proprietário';
  /** O operador só pode "Deixar para conferência": já vem marcado e o campo nem aparece para ele. */
  const pagamentoPadrao = podeConfirmar ? '' : 'CONFERIR';
  const pagina = useRef<HTMLElement>(null);

  const [emEdicao, setEmEdicao] = useState<Ficha | null>(null);
  const [etapa, setEtapa] = useState(0);
  const [inicioControle, setInicioControle] = useState<string | null>(null);
  useEffect(() => { void fichasServico.inicioControleDiarias().then(setInicioControle); }, []);
  const [novoManobristaAberto, setNovoManobristaAberto] = useState(false);
  const [enviado, setEnviado] = useState(false);
  const [salvando, setSalvando] = useState(false);
  /** Trava síncrona: dois toques rápidos em "Lançar" não podem salvar duas vezes (o estado só muda no próximo render). */
  const salvandoAgora = useRef(false);
  const [rolarParaErro, setRolarParaErro] = useState(0);
  const [equipe, setEquipe] = useState<LinhaEquipe[]>(() => [novaLinha(pagamentoPadrao)]);
  const [despesas, setDespesas] = useState<LinhaDespesa[]>([]);

  /** A numeração final precisa cobrir a inicial mais as fichas canceladas. */
  const f = useFormulario<CamposFicha>(vazio(), (v) => ({
    unidadeId: v.unidadeId === null,
    data: !v.data,
    turno: !v.turno,
    fichaInicio: v.fichaInicio === null || v.fichaInicio < 0,
    fichaFim: v.fichaFim === null || v.fichaFim < 0,
    fichasCanceladas: !naoNegativo(v.fichasCanceladas),
    valorDinheiro: !naoNegativo(v.valorDinheiro),
    valorCartao: !naoNegativo(v.valorCartao),
    valorPix: !valorMonetario(v.valorPix),
    valorInicialCaixa: !valorMonetario(v.valorInicialCaixa),
    valorFinalCaixa: !valorMonetario(v.valorFinalCaixa),
    observacoes: v.observacoes.length > 500,
    taxaMaquininha: v.taxaMaquininha === null || v.taxaMaquininha < 0 || v.taxaMaquininha > 100,
    _form: Number(v.fichaFim ?? 0) - Number(v.fichaInicio ?? 0) - Number(v.fichasCanceladas ?? 0) < 0,
  }));
  const v = f.valores;

  // Edição: carrega a ficha (só se ainda estiver em edição).
  useEffect(() => {
    if (!id) return;
    const ficha = fichasServico.porId(Number(id));
    if (!ficha) {
      navegar('/app/fichas', { replace: true });
      return;
    }
    if (ficha.situacao && ficha.situacao !== 'EM_EDICAO') {
      avisos.erro(null, 'A ficha precisa voltar para edição antes de ser alterada.');
      navegar('/app/fichas', { replace: true });
      return;
    }
    setEmEdicao(ficha);
    setEquipe(equipeDaFicha(ficha));
    setDespesas(despesasDaFicha(ficha));
    f.resetar(camposDaFicha(ficha));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const unidades = todasUnidades.filter((u) => u.ativa !== false || u.id === emEdicao?.unidadeId);
  /** Sem unidade liberada não há como lançar: explica já na abertura, em vez de um seletor vazio ("Nada encontrado"). */
  const semUnidade = !emEdicao && !id && unidades.length === 0;
  /** Linha nova da equipe com a situação inicial certa para quem está lançando. */
  const linhaNova = (manobristaId: number | null = null) => novaLinha(emEdicao ? 'CONFERIR' : pagamentoPadrao, manobristaId);

  /* ----------------------------------------------------------------- */
  /* Rascunho no aparelho                                               */
  /* ----------------------------------------------------------------- */
  const fichaIdRascunho = id ? Number(id) : null;
  const [rascunho, setRascunho] = useState<RascunhoFicha<DadosRascunho> | null>(null);
  /** Só grava depois de decidir sobre um rascunho existente (para não sobrescrevê-lo com o formulário vazio). */
  const [podeGravar, setPodeGravar] = useState(false);
  const [salvoEm, setSalvoEm] = useState<string | null>(null);

  useEffect(() => {
    if (usuarioId === undefined) return;
    const existente = lerRascunho<DadosRascunho>(usuarioId, fichaIdRascunho);
    if (existente && temConteudo(existente.dados) && conteudo(existente.dados) !== conteudoSalvo(fichaIdRascunho)) setRascunho(existente);
    else setPodeGravar(true);
  }, [usuarioId, fichaIdRascunho]);

  /** Gravação que ainda espera o intervalo da digitação (sair da tela antes dele não pode perder o último valor). */
  const gravacaoPendente = useRef<(() => void) | null>(null);
  useEffect(() => () => gravacaoPendente.current?.(), []);

  useEffect(() => {
    if (!podeGravar || usuarioId === undefined || salvando) return;
    const dados: DadosRascunho = {
      campos: v,
      equipe: equipe.map(({ chave: _c, ...l }) => l),
      despesas: despesas.map(({ chave: _c, ...d }) => d),
      etapa,
    };
    if (!temConteudo(dados)) return;
    // Edição sem mudança não vira rascunho: senão, só abrir a ficha faria valores antigos voltarem por cima dela depois.
    if (id && (!emEdicao || conteudo(dados) === conteudoSalvo(emEdicao.id))) {
      if (emEdicao) {
        descartarRascunho(usuarioId, fichaIdRascunho);
        setSalvoEm(null);
      }
      return;
    }
    const gravar = () => {
      gravacaoPendente.current = null;
      // Saiu da conta: o logout já apagou os rascunhos deste aparelho, e eles não podem voltar.
      if (useAuth.getState().usuario?.id !== usuarioId) return;
      salvarRascunho(usuarioId, fichaIdRascunho, dados);
    };
    gravacaoPendente.current = gravar;
    const timer = setTimeout(() => {
      gravar();
      setSalvoEm(new Date().toISOString());
    }, 600);
    // Celular: trocar de aplicativo ou fechar a aba congela o temporizador; grava na hora.
    const aoSair = () => { if (document.visibilityState === 'hidden') gravacaoPendente.current?.(); };
    document.addEventListener('visibilitychange', aoSair);
    return () => {
      clearTimeout(timer);
      gravacaoPendente.current = null;
      document.removeEventListener('visibilitychange', aoSair);
    };
  }, [podeGravar, usuarioId, fichaIdRascunho, v, equipe, despesas, etapa, salvando, id, emEdicao]);

  function continuarRascunho() {
    if (!rascunho) return;
    const d = rascunho.dados;
    f.resetar({ ...vazio(), ...d.campos });
    setEquipe(d.equipe.length
      ? d.equipe.map((l) => ({ ...l, pagamento: l.pagamento || (emEdicao ? 'CONFERIR' : pagamentoPadrao), chave: proximaChave++ }))
      : [linhaNova()]);
    setDespesas(d.despesas.map((x) => ({ ...x, chave: proximaChave++ })));
    setEtapa(Math.min(Math.max(0, d.etapa), ETAPAS.length - 1));
    setSalvoEm(rascunho.salvoEm);
    setRascunho(null);
    setPodeGravar(true);
  }

  function descartarRascunhoAtual() {
    if (usuarioId !== undefined) descartarRascunho(usuarioId, fichaIdRascunho);
    setRascunho(null);
    setPodeGravar(true);
  }

  /* ----------------------------------------------------------------- */
  /* Equipe e despesas (listas dinâmicas)                               */
  /* ----------------------------------------------------------------- */

  const alterarLinha = (chave: number, mudanca: Partial<LinhaEquipe>) =>
    setEquipe((lista) => lista.map((l) => (l.chave === chave ? { ...l, ...mudanca } : l)));
  const alterarDespesa = (chave: number, mudanca: Partial<LinhaDespesa>) =>
    setDespesas((lista) => lista.map((d) => (d.chave === chave ? { ...d, ...mudanca } : d)));

  /** Esconde da lista quem já foi escolhido em outra linha. */
  function opcoesManobrista(chave: number) {
    const escolhidos = new Set(equipe.filter((l) => l.chave !== chave).map((l) => l.manobristaId));
    return manobristasDisponiveis.filter((m) => !escolhidos.has(m.id)
      && (m.ativo !== false || emEdicao?.manobristas.some((linha) => linha.manobristaId === m.id)));
  }

  /** O mesmo manobrista não pode aparecer duas vezes na equipe. */
  const idsEscolhidos = equipe.map((l) => l.manobristaId).filter((i) => i != null);
  const manobristaRepetido = new Set(idsEscolhidos).size !== idsEscolhidos.length;

  /* ----------------------------------------------------------------- */
  /* Cálculos                                                           */
  /* ----------------------------------------------------------------- */

  const totalCarros = calcTotalCarros(Number(v.fichaInicio), Number(v.fichaFim), Number(v.fichasCanceladas));
  const taxaDescontada = calcTaxaDescontada(Number(v.valorCartao), Number(v.taxaMaquininha));
  const liquidoCartao = calcLiquidoCartao(Number(v.valorCartao), Number(v.taxaMaquininha));

  function dadosPagamento(opcao: string): { pagaNaFicha?: boolean; formaPagamento?: Forma } {
    if (emEdicao || !opcao || opcao === 'CONFERIR') return {};
    if (opcao === 'PENDENTE') return { pagaNaFicha: false };
    return { pagaNaFicha: true, formaPagamento: opcao as Forma };
  }

  /** Todas as linhas contam no total, mesmo antes de escolher o manobrista. */
  const equipeInformada = equipe.map((m) => ({
    manobristaId: Number(m.manobristaId ?? 0),
    diaria: Number(m.diaria ?? 0),
    modalidade: m.modalidade,
    ...dadosPagamento(m.pagamento),
  }));
  const despesasInformadas = despesas
    .map((d) => ({ descricao: String(d.descricao ?? ''), valor: Number(d.valor ?? 0) }))
    .filter((d) => d.descricao);

  /** Já existe ficha para a mesma data, unidade e turno (avisa enquanto o usuário preenche). */
  const erroDuplicada = useMemo(
    () => !!v.unidadeId && !!v.data
      && fichas.some((x) => x.id !== emEdicao?.id && x.data === v.data && x.unidadeId === Number(v.unidadeId) && x.turno === (v.turno ?? 'dia')),
    [fichas, v.unidadeId, v.data, v.turno, emEdicao],
  );

  const totalDiarias = calcTotalDiarias(equipeInformada);
  const totalDespesas = calcTotalDespesas(despesasInformadas);
  const saldoFinal = calcSaldoFinal({
    valorDinheiro: Number(v.valorDinheiro), valorCartao: Number(v.valorCartao), valorPix: Number(v.valorPix),
    taxaMaquininha: Number(v.taxaMaquininha), manobristas: equipeInformada, despesasAdicionais: despesasInformadas,
  });


  /* ----------------------------------------------------------------- */
  /* Navegação do stepper                                               */
  /* ----------------------------------------------------------------- */

  const CAMPOS_DA_ETAPA: (keyof CamposFicha)[][] = [
    ['unidadeId', 'data', 'turno'],
    ['fichaInicio', 'fichaFim', 'fichasCanceladas'],
    ['valorDinheiro', 'valorCartao', 'valorPix', 'valorInicialCaixa', 'valorFinalCaixa', 'observacoes', 'taxaMaquininha'],
    [], // equipe e despesas: validadas linha a linha em etapaValida
  ];

  /** Ficha nova com data que ainda não chegou: salva, mas a diária só vai para a conferência quando a data chegar. */
  const dataFutura = !emEdicao && /^\d{4}-\d{2}-\d{2}$/.test(v.data ?? '') && v.data > hojeIso();
  const pagoComDataFutura = (l: LinhaEquipe) => dataFutura && PAGO_NO_DIA.has(l.pagamento);

  function etapaValida(indice: number): boolean {
    const camposOk = (CAMPOS_DA_ETAPA[indice] ?? []).every((campo) => !f.erros[campo]);
    if (indice === 1) return camposOk && !f.erros._form; // depende do validador cruzado
    if (indice === 3) {
      return equipe.every(linhaEquipeValida) && !manobristaRepetido && !equipe.some(pagoComDataFutura) && despesas.every(linhaDespesaValida);
    }
    return camposOk;
  }

  function tocarEtapa(indice: number) {
    (CAMPOS_DA_ETAPA[indice] ?? []).forEach((campo) => f.tocar(campo));
    if (indice === 3) setEquipe((lista) => lista.map((l) => ({ ...l, tocada: true })));
  }

  function avancar() {
    if (!etapaValida(etapa)) {
      tocarEtapa(etapa);
      setRolarParaErro((n) => n + 1); // o erro pode estar fora da tela: sem isto, "Continuar" parece travado
      return;
    }
    setEtapa((atual) => Math.min(atual + 1, ETAPAS.length - 1));
  }
  const voltar = () => setEtapa((atual) => Math.max(atual - 1, 0));
  const irPara = (indice: number) => {
    if (indice <= etapa || etapaValida(etapa)) setEtapa(indice);
  };

  /* ----------------------------------------------------------------- */
  /* Envio                                                              */
  /* ----------------------------------------------------------------- */

  const podeLancar = [0, 1, 2, 3].every(etapaValida);
  const sequenciaInvalida = !!f.erros._form && (!!f.tocados.fichaFim || enviado);
  const pixInvalido = !!f.tocados.valorPix && !!f.erros.valorPix;
  const invalido = (nome: keyof CamposFicha) => !!f.erros[nome] && (!!f.tocados[nome] || enviado);

  /* ----------------------------------------------------------------- */
  /* Fala 10: o Perdidinho explica o motivo, inline, acima de "Lançar"  */
  /* ----------------------------------------------------------------- */
  const nomeUnidadeAtual = todasUnidades.find((u) => u.id === Number(v.unidadeId))?.nome;
  const ultimaDaUnidade = useMemo(
    () => (v.unidadeId && v.data ? ultimaFichaAntes(fichas, Number(v.unidadeId), v.data, v.turno ?? 'dia', emEdicao?.id) : null),
    [fichas, v.unidadeId, v.data, v.turno, emEdicao],
  );
  const noResumoDoCelular = isMobile && etapa === 4;
  const recebeuAlgo = (Number(v.valorDinheiro) || 0) + (Number(v.valorCartao) || 0) + (Number(v.valorPix) || 0) > 0;
  const tocouRecebimento = !!(f.tocados.valorDinheiro || f.tocados.valorCartao || f.tocados.valorPix);
  const falaListaBloqueios: (MotivoFicha & { exibido: boolean })[] = [];
  const bloqueio = (texto: string, campo: string, etapaDoCampo: number, exibidoNoCampo: boolean) =>
    falaListaBloqueios.push({ texto, campo, etapa: etapaDoCampo, bloqueia: true, exibido: exibidoNoCampo && (!isMobile || etapa === etapaDoCampo) });
  if (f.erros.unidadeId) bloqueio('Falta escolher a unidade.', '#unidade', 0, invalido('unidadeId'));
  if (f.erros.data) bloqueio('Falta a data.', '#data', 0, invalido('data'));
  if (erroDuplicada) bloqueio('Já existe uma ficha desta unidade para esta data e turno.', '#unidade', 0, true);
  if (f.erros.fichaInicio) bloqueio('Falta o ticket inicial.', '[name="fichaInicio"]', 1, invalido('fichaInicio'));
  if (f.erros.fichaFim) bloqueio('Falta o ticket final.', '[name="fichaFim"]', 1, invalido('fichaFim'));
  if (f.erros._form && !f.erros.fichaFim) {
    bloqueio(textoTicketMenor(Number(v.fichaInicio ?? 0), Number(v.fichaFim ?? 0)), '[name="fichaFim"]', 1, sequenciaInvalida);
  }
  if (f.erros.fichasCanceladas) bloqueio('Confira o número de fichas canceladas.', '[name="fichasCanceladas"]', 1, invalido('fichasCanceladas'));
  (['valorDinheiro', 'valorCartao', 'valorPix', 'valorInicialCaixa', 'valorFinalCaixa', 'taxaMaquininha', 'observacoes'] as (keyof CamposFicha)[])
    .filter((c) => f.erros[c]).slice(0, 1)
    .forEach((c) => bloqueio('Há um valor inválido em Recebimentos.', `[name="${String(c)}"]`, 2, c === 'valorPix' ? pixInvalido : invalido(c)));
  equipe.forEach((linha) => {
    const exibido = linha.tocada || enviado;
    const alvo = `[data-linha="${linha.chave}"] `;
    const nome = manobristasDisponiveis.find((m) => m.id === linha.manobristaId)?.nome;
    if (linha.manobristaId === null) bloqueio('Falta escolher o manobrista.', `${alvo}:is(button, select, input)`, 3, exibido);
    else if (linha.diaria === null || linha.diaria < 0) bloqueio(`Informe o custo de ${nome ?? 'um manobrista'}.`, `${alvo}.linha__valor input`, 3, false);
    else if (!emEdicao && linha.diaria > 0 && !linha.pagamento) bloqueio(textoSemForma(nome ?? 'um manobrista'), `${alvo}.linha__pagamento :is(button, select)`, 3, exibido);
    else if (pagoComDataFutura(linha)) bloqueio(TEXTO_PAGO_DATA_FUTURA, `${alvo}.linha__pagamento :is(button, select)`, 3, true);
  });
  if (manobristaRepetido) bloqueio('O mesmo manobrista foi escolhido mais de uma vez.', '.linha--equipe :is(button, select)', 3, true);
  if (despesas.some((d) => !linhaDespesaValida(d))) bloqueio('Complete a descrição e o valor de cada despesa.', '.linha--despesa input', 3, false);

  const avisosFala: MotivoFicha[] = [];
  const textoForaDoControle = !emEdicao
    ? avisoDiariasForaDoControle(v.data ?? '', inicioControle, equipe.some((l) => l.manobristaId !== null && (l.diaria ?? 0) > 0))
    : null;
  if (textoForaDoControle) avisosFala.push({ texto: textoForaDoControle, campo: '#data', etapa: 3, bloqueia: false, anunciar: false });
  const mostrarAvisosDeValor = tocouRecebimento || enviado || noResumoDoCelular;
  if (mostrarAvisosDeValor && totalCarros > 0 && !recebeuAlgo) {
    avisosFala.push({ texto: textoSemRecebimento(totalCarros), campo: '[name="valorDinheiro"]', etapa: 2, bloqueia: false });
  }
  if (verTotais && mostrarAvisosDeValor && saldoFinal < 0) {
    avisosFala.push({ texto: textoSaldo(saldoFinal), campo: '[name="valorDinheiro"]', etapa: 2, bloqueia: false, anunciar: false });
  }
  // Data antiga ou no futuro: só na ficha nova (editar uma ficha antiga é normal).
  const avisoData = !emEdicao && v.data && !f.erros.data ? avisoDaData(v.data, hojeIso()) : null;
  // Data futura: o servidor aceita (a diária entra na conferência quando a data chegar); só "pago no dia" é recusado.
  const textoData = avisoData && dataFutura
    ? `${avisoData} Se estiver certa, pode lançar: a diária vai para a conferência quando a data chegar.`
    : avisoData;
  if (textoData) avisosFala.push({ texto: textoData, campo: '#data', etapa: 0, bloqueia: false });
  if (f.tocados.fichaInicio && !f.erros.fichaInicio && ultimaDaUnidade && nomeUnidadeAtual && v.fichaInicio !== null && ultimaDaUnidade.fichaFim !== v.fichaInicio) {
    avisosFala.push({ texto: textoTicketAnterior(nomeUnidadeAtual, ultimaDaUnidade.fichaFim), campo: '[name="fichaInicio"]', etapa: 1, bloqueia: false });
  }
  // Bloqueios: depois de tentar lançar (no lugar da linha genérica) ou na etapa Resumo do celular, só os que o campo não mostra.
  const bloqueiaAgora = !podeLancar || erroDuplicada;
  const motivosFala: MotivoFicha[] = [
    ...(bloqueiaAgora && (enviado || noResumoDoCelular) ? falaListaBloqueios.filter((b) => enviado || !b.exibido) : []),
    ...avisosFala,
  ];
  const falaFicha = resumirMotivos(motivosFala);
  const [focoPedido, setFocoPedido] = useState<{ seletor: string; n: number } | null>(null);
  const irParaCampo = (m: MotivoFicha) => {
    if (m.etapa !== undefined && isMobile) setEtapa(m.etapa);
    if (m.campo) setFocoPedido((atual) => ({ seletor: m.campo!, n: (atual?.n ?? 0) + 1 }));
  };
  // Celular: cada etapa começa do topo (antes, a tela ficava na altura em que o botão "Continuar" foi tocado).
  const etapaAnterior = useRef(etapa);
  useEffect(() => {
    if (etapaAnterior.current === etapa) return;
    etapaAnterior.current = etapa;
    if (isMobile) window.scrollTo(0, 0);
  }, [etapa, isMobile]);

  // Depois que a etapa certa aparece, leva o foco ao campo (só por pedido da pessoa, nunca sozinho).
  useEffect(() => {
    if (!focoPedido) return;
    const alvo = pagina.current?.querySelector<HTMLElement>(focoPedido.seletor);
    alvo?.scrollIntoView({ block: 'center', behavior: reduzido() ? 'auto' : 'smooth' });
    alvo?.focus({ preventScroll: true });
  }, [focoPedido, etapa]);

  // Depois de marcar os erros: rola até o primeiro e foca o campo.
  useEffect(() => {
    if (!rolarParaErro) return;
    const erro = pagina.current?.querySelector('.pf-error');
    const campo = erro?.closest('.pf-field, fieldset, section') ?? erro;
    campo?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    campo?.querySelector<HTMLElement>('input, select')?.focus({ preventScroll: true });
  }, [rolarParaErro]);

  async function lancar(evento: FormEvent) {
    evento.preventDefault();
    if (salvandoAgora.current) return;
    setEnviado(true);
    if (!podeLancar || erroDuplicada) {
      f.tocarTodos();
      setEquipe((lista) => lista.map((l) => ({ ...l, tocada: true })));
      // Leva o usuário de volta à primeira etapa com pendência e rola até o erro.
      const pendente = erroDuplicada ? 0 : [0, 1, 2, 3].find((e) => !etapaValida(e));
      if (pendente !== undefined) setEtapa(pendente);
      setRolarParaErro((n) => n + 1);
      return;
    }

    const dados: Omit<Ficha, 'id'> = {
      data: v.data,
      unidadeId: v.unidadeId!,
      turno: v.turno,
      fichaInicio: Number(v.fichaInicio),
      fichaFim: Number(v.fichaFim),
      fichasCanceladas: Number(v.fichasCanceladas),
      totalCarros,
      valorDinheiro: Number(v.valorDinheiro),
      valorCartao: Number(v.valorCartao),
      valorPix: Number(v.valorPix),
      valorInicialCaixa: v.valorInicialCaixa,
      valorFinalCaixa: v.valorFinalCaixa,
      observacoes: v.observacoes,
      taxaMaquininha: Number(v.taxaMaquininha),
      manobristas: equipeInformada,
      despesasAdicionais: despesasInformadas,
      totalBruto: calcTotalBruto(Number(v.valorDinheiro), Number(v.valorCartao), Number(v.valorPix)),
      totalLiquido: saldoFinal,
    };

    salvandoAgora.current = true;
    setSalvando(true);
    try {
      if (emEdicao) await fichasServico.atualizar({ ...dados, id: emEdicao.id });
      else await fichasServico.adicionar(dados);
    } catch (erro) {
      // Diárias já reconhecidas: o proprietário pode seguir pelo "Corrigir data", mas só quando foi a data ou o turno que mudou.
      const mudouDataOuTurno = emEdicao && (dados.data !== emEdicao.data || dados.turno !== emEdicao.turno);
      if (mudouDataOuTurno && nivel === 'Proprietário' && erro instanceof ErroHttp && erro.status === 409) {
        setEdicaoBarrada(mensagemDeErro(erro));
        return;
      }
      // O rascunho continua no aparelho: nada do que foi digitado se perde.
      avisos.erro(erro, 'Não foi possível lançar agora. Os dados continuam salvos neste aparelho; tente de novo.');
      reagir('erroAoSalvar');
      return;
    } finally {
      salvandoAgora.current = false;
      setSalvando(false);
    }
    gravacaoPendente.current = null;
    if (usuarioId !== undefined) descartarRascunho(usuarioId, fichaIdRascunho);
    setPodeGravar(false);
    // Ficha nova: o único retorno é o recado do Perdidinho em Fichas (fala 12), para todos os níveis (nada de dois avisos juntos).
    if (emEdicao) avisos.sucesso('Ficha atualizada.');
    reagir('fichaLancada');
    navegar('/app/fichas');
  }

  const classe = (nome: keyof CamposFicha, base = 'pf-input') => (invalido(nome) ? `${base} ng-invalid ng-touched` : base);

  /** Campo numérico ligado ao formulário principal. */
  const numero = (nome: keyof CamposFicha) => ({ ...f.numero(nome), className: classe(nome) });

  /** Campo de dinheiro ligado ao formulário principal: guarda number (ou null), o mesmo enviado à API. */
  const dinheiro = (nome: 'valorDinheiro' | 'valorCartao' | 'valorPix' | 'valorInicialCaixa' | 'valorFinalCaixa') => ({
    name: nome,
    valor: paraCampoDinheiro(v[nome]),
    aoMudar: (texto: string) => f.definir(nome, doCampoDinheiro(texto)),
    aoSair: () => f.tocar(nome),
    invalido: invalido(nome),
  });

  /* ----------------------------------------------------------------- */
  /* Cadastro rápido de manobrista                                      */
  /* ----------------------------------------------------------------- */

  const nm = useFormulario({ nome: '', telefone: '', cpf: '', tipoPix: 'CPF' as TipoPix, chavePix: '' }, (x) => ({
    nome: !x.nome, telefone: !telefoneValido(x.telefone), cpf: !cpfValido(x.cpf),
  }));

  const [salvandoManobrista, setSalvandoManobrista] = useState(false);
  const salvandoManobristaAgora = useRef(false);
  const nmSujo = !!(nm.valores.nome || nm.valores.telefone || nm.valores.cpf || nm.valores.chavePix);

  async function salvarNovoManobrista(evento: FormEvent) {
    evento.preventDefault();
    if (salvandoManobristaAgora.current) return;
    if (!nm.valido) {
      nm.tocarTodos();
      return;
    }
    let criadoId: number;
    salvandoManobristaAgora.current = true;
    setSalvandoManobrista(true);
    try {
      const { tipoPix, chavePix, ...cadastro } = nm.valores;
      const criado = await manobristasServico.salvarManobrista({
        ...cadastro, pix: podeCadastrarPix && chavePix.trim() ? { tipo: tipoPix, chave: chavePix.trim() } : undefined,
      });
      criadoId = criado.id;
    } catch (erro) {
      avisos.erro(erro);
      return;
    } finally {
      salvandoManobristaAgora.current = false;
      setSalvandoManobrista(false);
    }
    // Aproveita a primeira linha vazia da equipe, se houver.
    setEquipe((lista) => {
      const vaga = lista.find((l) => l.manobristaId == null);
      return vaga ? lista.map((l) => (l === vaga ? { ...l, manobristaId: criadoId } : l)) : [...lista, linhaNova(criadoId)];
    });
    nm.resetar({ nome: '', telefone: '', cpf: '', tipoPix: 'CPF', chavePix: '' });
    setNovoManobristaAberto(false);
  }

  const mostrar = (indice: number) => !isMobile || etapa === indice;

  /** "Rascunho salvo às HH:MM": ao lado do título/etapa, com o espaço sempre reservado (nada empurra o formulário). */
  const rascunhoSalvo = (
    <p className="rascunho-salvo" role="status" aria-live="polite">
      {salvoEm && !rascunho && <><Icone nome="check" tamanho={14} /> Salvo neste aparelho às {dataHora(salvoEm, 'dd/MM HH:mm').slice(6)}</>}
    </p>
  );

  return (
    <pf-nova-ficha ref={pagina}>
      <form className="pf-page nova" onSubmit={lancar} noValidate>
        {rascunho && (
          <div className="rascunho" role="alert">
            <Icone nome="historico" tamanho={18} />
            <p>
              <strong>Você tem um rascunho {emEdicao ? 'desta ficha' : 'de ficha'}</strong> salvo neste aparelho em {dataHora(rascunho.salvoEm, 'dd/MM HH:mm')}.
              {' '}Quer continuar de onde parou?
            </p>
            <div className="rascunho__acoes">
              <button type="button" className="pf-btn pf-btn--ghost pf-btn--sm" onClick={descartarRascunhoAtual}>Descartar</button>
              <button type="button" className="pf-btn pf-btn--primary pf-btn--sm" onClick={continuarRascunho}>Continuar</button>
            </div>
          </div>
        )}
        {semUnidade && (
          <div className="sem-unidade" role="alert">
            <Icone nome="unidades" tamanho={18} />
            {nivel === 'Proprietário' ? (
              <p>Nenhuma unidade ativa cadastrada. <Link to="/app/unidades">Cadastre a primeira em Unidades</Link> para lançar fichas.</p>
            ) : (
              <p>Você ainda não tem unidade liberada. Peça ao dono para liberar em Usuários.</p>
            )}
          </div>
        )}
        {!isMobile ? (
          <CabecalhoPagina titulo={emEdicao ? 'Editar ficha' : 'Nova ficha'}
            subtitulo={emEdicao ? 'Corrija os dados do fechamento' : 'Lance o fechamento do dia'}>
            {rascunhoSalvo}
          </CabecalhoPagina>
        ) : (
          /* Stepper mobile */
          <div className="stepper">
            <div className="stepper__barra" role="progressbar" aria-label="Progresso da ficha" aria-valuenow={etapa + 1} aria-valuemin={1} aria-valuemax={ETAPAS.length}>
              {ETAPAS.map((e, i) => <span key={e.titulo} className={`stepper__seg${i <= etapa ? ' stepper__seg--ativo' : ''}`} />)}
            </div>
            <div className="stepper__linha">
              <p className="stepper__contador">Etapa {etapa + 1} de {ETAPAS.length}</p>
              {rascunhoSalvo}
            </div>
            <h1 className="stepper__titulo">{ETAPAS[etapa].titulo}</h1>
            <p className="stepper__sub">{ETAPAS[etapa].subtitulo}</p>
          </div>
        )}

        <div className="nova__corpo">
          <div className="nova__principal">

            {/* 1. Identificação */}
            {mostrar(0) && (
              <section className="pf-card secao">
                {!isMobile && <h2 className="secao__titulo">1. Identificação</h2>}
                <div className="grid grid--3">
                  <div className="pf-field">
                    <label className="pf-label" htmlFor="unidade">Unidade</label>
                    <CampoSelecao id="unidade" className={classe('unidadeId', 'pf-select')} value={v.unidadeId ?? ''}
                      onChange={(e) => f.definir('unidadeId', e.target.value === '' ? null : Number(e.target.value))} onBlur={() => f.tocar('unidadeId')}>
                      <option value="" disabled>Selecione a unidade</option>
                      {unidades.map((u) => <option key={u.id} value={u.id}>{u.nome}</option>)}
                    </CampoSelecao>
                    {invalido('unidadeId') && <span className="pf-error">Escolha a unidade.</span>}
                  </div>
                  <div className="pf-field">
                    <label className="pf-label" htmlFor="data">Data</label>
                    <Calendario><input id="data" type="date" min={dataMinima} {...f.campo('data')} className={classe('data')} /></Calendario>
                    {invalido('data') && <span className="pf-error">Informe a data.</span>}
                  </div>
                  <div className="pf-field">
                    <span className="pf-label">Turno</span>
                    <div className="pf-radio-group">
                      {(['dia', 'noite'] as Turno[]).map((t) => (
                        <label key={t} className={`pf-radio${v.turno === t ? ' pf-radio--checked' : ''}`}>
                          <input type="radio" name="turno" value={t} checked={v.turno === t} onChange={() => f.definir('turno', t)} />
                          {t === 'dia' ? 'Dia' : 'Noite'}
                        </label>
                      ))}
                    </div>
                  </div>
                </div>
                {erroDuplicada && <p className="pf-error secao__aviso">Já existe uma ficha desta unidade para esta data e turno.</p>}
              </section>
            )}

            {/* 2. Controle de carros */}
            {mostrar(1) && (
              <section className="pf-card secao">
                {!isMobile && <h2 className="secao__titulo">2. Controle de Carros</h2>}
                <div className="grid grid--4">
                  <div className="pf-field">
                    <label className="pf-label" htmlFor="fichaInicio">Ticket inicial</label>
                    <input id="fichaInicio" min={0} inputMode="numeric" placeholder="0" {...numero('fichaInicio')} />
                    {invalido('fichaInicio') && <span className="pf-error">Informe a ficha inicial.</span>}
                  </div>
                  <div className="pf-field">
                    <label className="pf-label" htmlFor="fichaFim">Ticket final</label>
                    <input id="fichaFim" min={0} inputMode="numeric" placeholder="0" {...numero('fichaFim')} />
                    {invalido('fichaFim') && <span className="pf-error">Informe a ficha final.</span>}
                  </div>
                  <div className="pf-field">
                    <label className="pf-label" htmlFor="canceladas">Fichas canceladas</label>
                    <input id="canceladas" min={0} inputMode="numeric" placeholder="0" {...numero('fichasCanceladas')} />
                  </div>
                  <div className="pf-field">
                    <label className="pf-label" htmlFor="totalCarros">Total real de carros</label>
                    <input id="totalCarros" className="pf-input" type="text" readOnly value={totalCarros} />
                  </div>
                </div>
                {sequenciaInvalida && <p className="pf-error secao__aviso">A ficha final precisa ser maior que a inicial somada às canceladas.</p>}
              </section>
            )}

            {/* 3. Recebimentos e conferência de caixa */}
            {mostrar(2) && (
              <>
                <section className="pf-card secao">
                  {!isMobile && <h2 className="secao__titulo">3. Recebimentos</h2>}
                  <div className="grid grid--3">
                    <div className="pf-field">
                      <label className="pf-label" htmlFor="dinheiro">Valor em Dinheiro (R$)</label>
                      <CampoDinheiro id="dinheiro" {...dinheiro('valorDinheiro')} />
                    </div>
                    <div className="pf-field">
                      <label className="pf-label" htmlFor="cartao">Valor em Cartão (R$)</label>
                      <CampoDinheiro id="cartao" {...dinheiro('valorCartao')} />
                    </div>
                    <div className="pf-field">
                      <label className="pf-label" htmlFor="recebimento-pix">Valor em Pix (R$)</label>
                      <CampoDinheiro id="recebimento-pix" {...dinheiro('valorPix')} invalido={pixInvalido}
                        aria-describedby={pixInvalido ? 'recebimento-pix-erro' : undefined} />
                      {pixInvalido && <span id="recebimento-pix-erro" className="pf-error">Informe um valor entre zero e R$ 9.999.999.999,99 com até dois decimais.</span>}
                    </div>
                    <div className="pf-field">
                      <label className="pf-label" htmlFor="taxa">Taxa da maquininha (%)</label>
                      <input id="taxa" min={0} max={100} step={0.01} inputMode="decimal" {...numero('taxaMaquininha')} />
                    </div>
                    {verTotais && (
                      <>
                        <div className="pf-field">
                          <label className="pf-label" htmlFor="taxaDesc">Taxa descontada</label>
                          <input id="taxaDesc" className="pf-input" type="text" readOnly value={moeda(taxaDescontada)} />
                        </div>
                        <div className="pf-field">
                          <label className="pf-label" htmlFor="liqCartao">Valor líquido cartão</label>
                          <input id="liqCartao" className="pf-input" type="text" readOnly value={moeda(liquidoCartao)} />
                        </div>
                      </>
                    )}
                  </div>
                </section>

                <section className="pf-card secao">
                  <h2 className="secao__titulo">Conferência de caixa</h2>
                  <div className="grid grid--3">
                    <div className="pf-field">
                      <label className="pf-label" htmlFor="abertura-caixa">Caixa inicial (R$, opcional)</label>
                      <CampoDinheiro id="abertura-caixa" {...dinheiro('valorInicialCaixa')} placeholder="" />
                      {invalido('valorInicialCaixa') && <span className="pf-error">Informe um valor válido com até dois decimais.</span>}
                    </div>
                    <div className="pf-field">
                      <label className="pf-label" htmlFor="fechamento-caixa">Caixa final (R$, opcional)</label>
                      <CampoDinheiro id="fechamento-caixa" {...dinheiro('valorFinalCaixa')} placeholder="" />
                      {invalido('valorFinalCaixa') && <span className="pf-error">Informe um valor válido com até dois decimais.</span>}
                    </div>
                  </div>
                  <p className="secao__vazio secao__dica">Os valores de caixa servem para conferência. A receita soma dinheiro, cartão e Pix.</p>
                  <div className="pf-field">
                    <label className="pf-label" htmlFor="ficha-observacoes">Observações</label>
                    <textarea id="ficha-observacoes" maxLength={500} rows={3} {...f.campo('observacoes')} />
                  </div>
                </section>
              </>
            )}

            {/* 4. Manobristas */}
            {mostrar(3) && (
              <section className="pf-card secao">
                {!isMobile && <h2 className="secao__titulo">4. Manobristas</h2>}
                <p className="secao__vazio equipe__orientacao">
                  Escolha a modalidade e informe o custo em reais.{!emEdicao && !podeConfirmar && ' O pagamento fica para a conferência do gerente.'}
                </p>

                {equipe.map((linha) => {
                  const mostrarErros = linha.tocada || enviado;
                  const tocar = () => alterarLinha(linha.chave, { tocada: true });
                  return (
                    <div key={linha.chave} className="linha linha--equipe" data-linha={linha.chave} onBlur={tocar}>
                      <div className="pf-field linha__principal">
                        <span className="pf-label">Manobrista</span>
                        <CampoSelecao className={`pf-select${mostrarErros && linha.manobristaId === null ? ' ng-invalid ng-touched' : ''}`}
                          value={linha.manobristaId ?? ''} aria-label="Manobrista"
                          onChange={(e) => alterarLinha(linha.chave, { manobristaId: e.target.value === '' ? null : Number(e.target.value) })}>
                          <option value="" disabled>Selecione</option>
                          {opcoesManobrista(linha.chave).map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
                        </CampoSelecao>
                        {mostrarErros && linha.manobristaId === null && <span className="pf-error">Escolha o manobrista.</span>}
                      </div>

                      <label className="pf-field linha__modalidade">
                        <span className="pf-label">Modalidade de custo</span>
                        <CampoSelecao className="pf-select" value={linha.modalidade}
                          onChange={(e) => alterarLinha(linha.chave, { modalidade: e.target.value as ModalidadeCusto })}>
                          {MODALIDADES.map(([valor, rotulo]) => <option key={valor} value={valor}>{rotulo}</option>)}
                        </CampoSelecao>
                      </label>

                      <div className="pf-field linha__valor">
                        <label className="pf-label" htmlFor={`custo-${linha.chave}`}>Custo informado (R$)</label>
                        <CampoDinheiro id={`custo-${linha.chave}`} valor={paraCampoDinheiro(linha.diaria)}
                          aoMudar={(texto) => alterarLinha(linha.chave, { diaria: doCampoDinheiro(texto) })} />
                      </div>

                      {!emEdicao && podeConfirmar && (linha.diaria ?? 0) > 0 && (
                        <label className="pf-field linha__pagamento">
                          <span className="pf-label">Situação do pagamento</span>
                          <CampoSelecao className="pf-select" value={linha.pagamento} onChange={(e) => alterarLinha(linha.chave, { pagamento: e.target.value })}>
                            <option value="" disabled>Selecione a situação</option>
                            {podeConfirmar && <option value="PENDENTE">Falta pagar</option>}
                            {/* Data futura: não dá para registrar pagamento ainda (só aparece se já estava escolhido, para explicar o erro). */}
                            {podeConfirmar && (!dataFutura || PAGO_NO_DIA.has(linha.pagamento)) && (
                              <>
                                <option value="PIX">Pago no dia · Pix</option>
                                <option value="DINHEIRO">Pago no dia · Dinheiro</option>
                                <option value="TRANSFERENCIA">Pago no dia · Transferência</option>
                                <option value="OUTRA">Pago no dia · Outra forma</option>
                              </>
                            )}
                            <option value="CONFERIR">Deixar para conferência</option>
                          </CampoSelecao>
                          {(linha.diaria ?? 0) > 0 && !linha.pagamento && mostrarErros && <span className="pf-error">Informe se o custo foi pago.</span>}
                          {pagoComDataFutura(linha) && <span className="pf-error">{TEXTO_PAGO_DATA_FUTURA}</span>}
                        </label>
                      )}
                      <button type="button" className="linha__remover linha__remover--equipe" aria-label="Remover manobrista"
                        disabled={equipe.length === 1} onClick={() => setEquipe((lista) => lista.filter((l) => l.chave !== linha.chave))}>
                        <Icone nome="excluir" tamanho={17} />
                      </button>
                    </div>
                  );
                })}

                {manobristaRepetido && <p className="pf-error secao__aviso">O mesmo manobrista foi escolhido mais de uma vez.</p>}
                {textoForaDoControle && <p className="secao__vazio secao__aviso" role="status">{textoForaDoControle} A marcação de pagamento não gera pagamento nessa data.</p>}

                <div className="secao__links">
                  <button type="button" className="pf-link-btn" onClick={() => setEquipe((l) => [...l, linhaNova()])}>+ Adicionar Manobrista</button>
                  <button type="button" className="pf-link-btn" onClick={() => setNovoManobristaAberto(true)}>+ Novo Manobrista</button>
                </div>
                <p className="secao__total">Custo total da equipe: <strong>{moeda(totalDiarias)}</strong></p>
              </section>
            )}

            {/* 5. Despesas adicionais: por último (no celular, na mesma etapa da equipe) */}
            {mostrar(3) && (
              <section className="pf-card secao">
                {!isMobile && <h2 className="secao__titulo">5. Despesas Adicionais</h2>}
                {isMobile && <h2 className="secao__titulo secao__titulo--sub">Despesas adicionais</h2>}
                {despesas.length === 0 && <p className="secao__vazio">Nenhuma despesa lançada neste dia.</p>}
                {despesas.map((d, i) => (
                  <div key={d.chave} className="linha linha--despesa">
                    <div className="pf-field linha__principal">
                      {i === 0 && <span className="pf-label">Descrição</span>}
                      <input className="pf-input" type="text" placeholder="Ex.: lavagem da calçada" aria-label="Descrição"
                        value={d.descricao} onChange={(e) => alterarDespesa(d.chave, { descricao: e.target.value })} />
                    </div>
                    <div className="pf-field linha__valor">
                      {i === 0 && <span className="pf-label">Valor (R$)</span>}
                      <CampoDinheiro id={`despesa-valor-${d.chave}`} aria-label="Valor (R$)" valor={paraCampoDinheiro(d.valor)}
                        aoMudar={(texto) => alterarDespesa(d.chave, { valor: doCampoDinheiro(texto) })} />
                    </div>
                    <button type="button" className={`linha__remover${i === 0 ? ' linha__remover--alinhado' : ''}`} aria-label="Remover despesa"
                      onClick={() => setDespesas((lista) => lista.filter((x) => x.chave !== d.chave))}>
                      <Icone nome="excluir" tamanho={17} />
                    </button>
                  </div>
                ))}
                <div className="secao__links">
                  <button type="button" className="pf-link-btn"
                    onClick={() => setDespesas((lista) => [...lista, { chave: proximaChave++, descricao: '', valor: null }])}>+ Adicionar Despesa</button>
                </div>
              </section>
            )}

            {/* Etapa 5 (só mobile): resumo */}
            {isMobile && etapa === 4 && (
              <section className="pf-card secao">
                <ul className="checklist">
                  {ETAPAS.slice(0, 4).map((e, i) => (
                    <li key={e.titulo} className={`checklist__item${etapaValida(i) ? '' : ' checklist__item--pendente'}`}>
                      <Icone nome={etapaValida(i) ? 'check' : 'alerta'} tamanho={16} />
                      <span>{e.titulo}</span>
                      <button type="button" className="pf-link-btn" onClick={() => irPara(i)}>Revisar</button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>

          {/* Resumo: coluna lateral no desktop, etapa 5 no mobile */}
          {mostrar(4) && (
            <aside className={`resumo${isMobile ? ' resumo--mobile' : ''}`}>
              <div className="pf-card resumo__card">
                <h2 className="resumo__titulo">Resumo Final</h2>
                {verTotais ? (
                <>
                <dl className="resumo__lista">
                  <div><dt>Total Dinheiro</dt><dd>{moeda(v.valorDinheiro ?? 0)}</dd></div>
                  <div><dt>Total Cartão líquido</dt><dd>{moeda(liquidoCartao)}</dd></div>
                  <div><dt>Total Pix</dt><dd>{moeda(v.valorPix ?? 0)}</dd></div>
                  <div className="neg"><dt>(−) Custo da equipe</dt><dd>− {moeda(totalDiarias)}</dd></div>
                  <div className="neg"><dt>(−) Total Despesas</dt><dd>− {moeda(totalDespesas)}</dd></div>
                </dl>
                <div className="resumo__sep" />
                <div className="resumo__saldo">
                  <span>= Saldo final</span>
                  <strong className={saldoFinal < 0 ? 'pf-money--neg' : 'pf-money--pos'}>{moeda(saldoFinal)}</strong>
                </div>
                </>
                ) : (
                  <>
                    <dl className="resumo__lista">
                      <div><dt>Custo da equipe</dt><dd>{moeda(totalDiarias)}</dd></div>
                    </dl>
                    <p className="resumo__oculto">Os totais e o saldo ficam com a gestão. Confira os valores digitados e lance a ficha.</p>
                  </>
                )}

                {/* O botão vem ANTES da fala: o balão que aparece ao tentar lançar não muda a posição do botão. */}
                {!isMobile && (
                  <button type="submit" className="pf-btn pf-btn--primary pf-btn--block resumo__acao" disabled={salvando || semUnidade} aria-busy={salvando || undefined}>
                    {salvando ? 'Salvando…' : emEdicao ? 'Salvar alterações' : 'Lançar Ficha'}
                  </button>
                )}

                {falaFicha && (
                  <div className="resumo__fala">
                    <PerdidinhoDiz humor={falaFicha.primeiro.bloqueia ? 'pensando' : 'explicando'} tamanho={40} lado="esquerda"
                      reduzirMovimento={reduzido()} anunciar={falaFicha.primeiro.anunciar !== false} texto={falaFicha.texto}
                      acao={falaFicha.primeiro.campo ? { rotulo: 'Ir para o campo', aoClicar: () => irParaCampo(falaFicha.primeiro) } : undefined} />
                  </div>
                )}
              </div>
            </aside>
          )}
        </div>

        {/* Navegação do stepper */}
        {isMobile && (
          <div className="nav-etapas">
            {etapa > 0 && (
              <button type="button" className="pf-btn pf-btn--ghost" onClick={voltar}>
                <Icone nome="voltar" tamanho={16} />
                Voltar
              </button>
            )}
            {/* `key` diferente nos dois: sem ela o React reaproveita o mesmo botão, que vira "submit" no meio do toque,
                e o "Continuar" da etapa 4 salvava a ficha sem mostrar o Resumo. */}
            {etapa < ETAPAS.length - 1 ? (
              <button key="continuar" type="button" className="pf-btn pf-btn--primary nav-etapas__principal" onClick={avancar}>
                Continuar
                <Icone nome="avancar" tamanho={16} />
              </button>
            ) : (
              <button key="lancar" type="submit" className="pf-btn pf-btn--primary nav-etapas__principal" disabled={salvando || semUnidade} aria-busy={salvando || undefined}>
                {salvando ? 'Salvando…' : emEdicao ? 'Salvar' : 'Lançar ficha'}
                {!salvando && <Icone nome="check" tamanho={16} />}
              </button>
            )}
          </div>
        )}
      </form>

      {/* Cadastro rápido de manobrista */}
      {novoManobristaAberto && (
        <Modal titulo="Novo manobrista" sujo={nmSujo && !salvandoManobrista} aoFechar={() => setNovoManobristaAberto(false)}>
          <form className="modal-form" onSubmit={salvarNovoManobrista} noValidate>
            <div className="pf-field">
              <label className="pf-label" htmlFor="nm-nome">Nome</label>
              <input id="nm-nome" type="text" {...nm.campo('nome')} />
            </div>
            <div className="pf-field">
              <label className="pf-label" htmlFor="nm-telefone">Telefone</label>
              <input id="nm-telefone" type="tel" placeholder="(11) 90000-0000" {...nm.campo('telefone', { mascara: 'telefone' })} />
              {nm.invalido('telefone') && <span className="pf-error">Telefone com DDD (10 ou 11 dígitos).</span>}
            </div>
            <div className="pf-field">
              <label className="pf-label" htmlFor="nm-cpf">CPF</label>
              <input id="nm-cpf" type="text" inputMode="numeric" placeholder="000.000.000-00" {...nm.campo('cpf', { mascara: 'cpf' })} />
              {nm.invalido('cpf') && <span className="pf-error">CPF inválido.</span>}
            </div>
            {podeCadastrarPix && (
              <>
                <label className="pf-field"><span className="pf-label">Tipo de chave Pix</span>
                  <CampoSelecao {...nm.campo('tipoPix')} className="pf-select">
                    <option value="CPF">CPF</option><option value="CNPJ">CNPJ</option><option value="TELEFONE">Telefone</option>
                    <option value="EMAIL">E-mail</option><option value="ALEATORIA">Chave aleatória</option>
                  </CampoSelecao>
                </label>
                <label className="pf-field"><span className="pf-label">Chave Pix (opcional)</span>
                  <input {...nm.campo('chavePix')} maxLength={254} autoComplete="off" spellCheck={false} />
                </label>
              </>
            )}
            <div className="modal-form__acoes">
              <button type="button" className="pf-btn pf-btn--ghost" onClick={() => setNovoManobristaAberto(false)}>Cancelar</button>
              <button type="submit" className="pf-btn pf-btn--primary" disabled={salvandoManobrista} aria-busy={salvandoManobrista || undefined}>
                {salvandoManobrista ? 'Salvando…' : 'Salvar'}
              </button>
            </div>
          </form>
        </Modal>
      )}
      {edicaoBarrada && emEdicao && (
        <Confirmar titulo="Não foi possível salvar" rotuloConfirmar="Corrigir data"
          mensagem={`${edicaoBarrada} Como proprietário, você pode corrigir a data da ficha.`}
          aoConfirmar={() => navegar(`/app/fichas?detalhe=${emEdicao.id}&corrigir=1`)}
          aoCancelar={() => setEdicaoBarrada(null)} />
      )}
    </pf-nova-ficha>
  );
}
