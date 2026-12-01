import { useCallback, useEffect, useId, useState } from 'react';
import { CabecalhoPagina } from '../../compartilhado/CabecalhoPagina';
import { CampoSelecao } from '../../compartilhado/CampoSelecao';
import { EsqueletoLista } from '../../compartilhado/Esqueleto';
import { avisos } from '../../nucleo/estado/aviso';
import { PermissoesPerfil as Permissoes } from '../../nucleo/modelos';
import { mensagemDeErro } from '../../nucleo/servicos/api';
import { permissoesPerfilServico, textoDiasFichas } from '../../nucleo/servicos/permissoes-perfil';
import './permissoes-perfil.scss';

type Perfil = Permissoes['perfil'];

const DESCRICAO: Record<Perfil, string> = {
  Gerente: 'Confere e fecha fichas, paga manobristas e acompanha os números da operação.',
  Operador: 'Lança as fichas do dia a dia. Por padrão não vê painel nem relatórios.',
};
const PLURAL: Record<Perfil, string> = { Gerente: 'gerentes', Operador: 'operadores' };

/** Opções prontas para "Caixas passados". `valor` é o que vai no select; 'outro' abre o campo de número. */
const OPCOES_DIAS: { valor: string; rotulo: string }[] = [
  { valor: 'sem', rotulo: 'Sem limite' },
  { valor: '0', rotulo: 'Só hoje' },
  { valor: '1', rotulo: 'Hoje e ontem' },
  { valor: '7', rotulo: 'Últimos 7 dias' },
  { valor: '15', rotulo: 'Últimos 15 dias' },
  { valor: '30', rotulo: 'Últimos 30 dias' },
  { valor: 'outro', rotulo: 'Outro número de dias' },
];
const PRONTOS = new Set(['0', '1', '7', '15', '30']);

/** Valor do select a partir do que o servidor guarda. */
const valorDoSelect = (dias: number | null) => (dias === null ? 'sem' : PRONTOS.has(String(dias)) ? String(dias) : 'outro');

/** 0 a 365, inteiro. Devolve null quando o texto não vale. */
function lerDias(texto: string): number | null {
  if (!/^\d{1,3}$/.test(texto.trim())) return null;
  const n = Number(texto);
  return n >= 0 && n <= 365 ? n : null;
}

interface InterruptorProps {
  id: string;
  rotulo: string;
  ajuda?: string;
  marcado: boolean;
  travado?: boolean;
  aoMudar: (marcado: boolean) => void;
}

/** Interruptor acessível: caixa de seleção com papel "switch" e o rótulo clicável. */
function Interruptor({ id, rotulo, ajuda, marcado, travado, aoMudar }: InterruptorProps) {
  const idAjuda = `${id}-ajuda`;
  return (
    <div className={`interruptor${travado ? ' interruptor--travado' : ''}`}>
      <input id={id} type="checkbox" role="switch" className="interruptor__campo" checked={marcado} disabled={travado}
        aria-describedby={ajuda ? idAjuda : undefined} onChange={(e) => aoMudar(e.target.checked)} />
      <span className="interruptor__trilho" aria-hidden="true"><span className="interruptor__bolinha" /></span>
      <label htmlFor={id} className="interruptor__texto">{rotulo}</label>
      {ajuda && <p id={idAjuda} className="interruptor__ajuda">{ajuda}</p>}
    </div>
  );
}

interface CartaoProps {
  atual: Permissoes;
  aoSalvar: (salvo: Permissoes) => void;
}

function CartaoPerfil({ atual, aoSalvar }: CartaoProps) {
  const base = useId();
  const gerente = atual.perfil === 'Gerente';
  const [dias, setDias] = useState<number | null>(atual.diasFichasPassadas);
  const [outro, setOutro] = useState(valorDoSelect(atual.diasFichasPassadas) === 'outro');
  /** O erro do número livre só aparece depois que a pessoa digita ou sai do campo. */
  const [tocouOutro, setTocouOutro] = useState(false);
  const [textoOutro, setTextoOutro] = useState(atual.diasFichasPassadas === null ? '' : String(atual.diasFichasPassadas));
  const [verValores, setVerValores] = useState(atual.verValores);
  const [painel, setPainel] = useState(atual.verPainelRelatorios);
  const [pagar, setPagar] = useState(atual.pagarManobristas);
  const [editar, setEditar] = useState(atual.editarFichas);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');

  // Em "Outro número", vale o que está digitado (inválido = não dá para salvar).
  const diasEfetivos = outro ? lerDias(textoOutro) : dias;
  const diasInvalidos = outro && diasEfetivos === null;
  const valorSelect = outro ? 'outro' : valorDoSelect(dias);

  /** Qualquer limite de dias trava o painel: Dashboard e relatórios mostram o ano inteiro. */
  const limitado = outro || dias !== null;
  const painelFinal = gerente && verValores && !limitado && painel;
  const editarFinal = gerente && verValores && editar;
  const pagarFinal = gerente && pagar;
  const sujo = (outro ? diasEfetivos : dias) !== atual.diasFichasPassadas || verValores !== atual.verValores
    || painelFinal !== atual.verPainelRelatorios || pagarFinal !== atual.pagarManobristas || editarFinal !== atual.editarFichas
    || diasInvalidos;

  function escolherDias(valor: string) {
    setErro('');
    if (valor === 'outro') {
      setOutro(true);
      setTocouOutro(false);
      setTextoOutro(dias === null ? '' : String(dias));
      setPainel(false);
    } else {
      setOutro(false);
      setDias(valor === 'sem' ? null : Number(valor));
      if (valor !== 'sem') setPainel(false);
    }
  }

  async function salvar() {
    if (salvando || diasInvalidos) return;
    setSalvando(true);
    setErro('');
    try {
      const salvo = await permissoesPerfilServico.salvar(atual.perfil, {
        diasFichasPassadas: diasEfetivos, verValores,
        verPainelRelatorios: painelFinal, pagarManobristas: pagarFinal, editarFichas: editarFinal,
      });
      aoSalvar(salvo);
      avisos.sucesso(`Permissões do ${atual.perfil} salvas. Já valem para todos os ${PLURAL[atual.perfil]}.`);
    } catch (e) {
      setErro(mensagemDeErro(e, 'Não foi possível salvar as permissões.'));
    } finally {
      setSalvando(false);
    }
  }

  const idTitulo = `${base}-titulo`;
  return (
    <section className="pf-card perfil-cartao" aria-labelledby={idTitulo} data-perfil={atual.perfil}>
      <header className="perfil-cartao__topo">
        <h2 id={idTitulo} className="perfil-cartao__titulo">{atual.perfil}</h2>
        <p className="perfil-cartao__descricao">{DESCRICAO[atual.perfil]}</p>
      </header>

      <div className="pf-field">
        <label className="pf-label" htmlFor={`${base}-dias`}>Caixas passados</label>
        <CampoSelecao id={`${base}-dias`} className="pf-select" value={valorSelect} onChange={(e) => escolherDias(e.target.value)}>
          {OPCOES_DIAS.map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
        </CampoSelecao>
        {outro && (
          <div className="perfil-cartao__outro">
            <label className="pf-label" htmlFor={`${base}-outro`}>Quantos dias atrás (0 a 365)</label>
            <input id={`${base}-outro`} type="text" inputMode="numeric" autoComplete="off" value={textoOutro}
              aria-invalid={(diasInvalidos && tocouOutro) || undefined} aria-describedby={diasInvalidos && tocouOutro ? `${base}-outro-erro` : undefined}
              onBlur={() => setTocouOutro(true)}
              onChange={(e) => { setTextoOutro(e.target.value.replace(/\D/g, '').slice(0, 3)); setTocouOutro(true); setErro(''); }} />
            {diasInvalidos && tocouOutro && <span id={`${base}-outro-erro`} className="pf-error" role="alert">Informe um número de 0 a 365.</span>}
          </div>
        )}
        <p className="perfil-cartao__ajuda">
          {diasEfetivos === null && !diasInvalidos ? 'Vê as fichas de qualquer data.' : diasInvalidos ? 'Informe quantos dias.' : textoDiasFichas(diasEfetivos)}
        </p>
      </div>

      <div className="perfil-cartao__lista">
        <Interruptor id={`${base}-valores`} rotulo="Ver valores em dinheiro" marcado={verValores}
          ajuda="Faturamento, saldo e totais. As diárias dos manobristas continuam à vista."
          aoMudar={(v) => { setVerValores(v); setErro(''); if (!v) { setPainel(false); setEditar(false); } }} />
        {gerente && (
          <>
            <Interruptor id={`${base}-painel`} rotulo="Dashboard e relatórios" marcado={painelFinal} travado={!verValores || limitado}
              ajuda={limitado ? 'Dashboard e relatórios mostram o ano inteiro; para ligá-los, deixe Caixas passados em Sem limite.'
                : verValores ? 'Dashboard, Relatórios e Carros por mês.' : 'Precisa de “Ver valores em dinheiro” ligado.'}
              aoMudar={(v) => { setPainel(v); setErro(''); }} />
            <Interruptor id={`${base}-pagar`} rotulo="Pagar manobristas" marcado={pagarFinal}
              ajuda="Marcar diárias como pagas, na tela de Pagamentos e na ficha."
              aoMudar={(v) => { setPagar(v); setErro(''); }} />
            <Interruptor id={`${base}-editar`} rotulo="Editar e excluir fichas" marcado={editarFinal} travado={!verValores}
              ajuda={verValores ? 'Inclui fechar, devolver e reabrir fichas.' : 'Precisa de “Ver valores em dinheiro” ligado.'}
              aoMudar={(v) => { setEditar(v); setErro(''); }} />
          </>
        )}
      </div>

      {erro && <p className="pf-error perfil-cartao__erro" role="alert">{erro}</p>}

      <footer className="perfil-cartao__rodape">
        <p className="perfil-cartao__vale">Vale para todos os {PLURAL[atual.perfil]}, na hora.</p>
        <button type="button" className="pf-btn pf-btn--primary" disabled={salvando || !sujo || diasInvalidos} aria-busy={salvando || undefined}
          onClick={salvar}>
          {salvando ? 'Salvando…' : `Salvar ${atual.perfil}`}
        </button>
      </footer>
    </section>
  );
}

export default function PermissoesPerfil() {
  const [perfis, setPerfis] = useState<Permissoes[] | null>(null);
  const [falha, setFalha] = useState('');

  const carregar = useCallback(async () => {
    setFalha('');
    try {
      setPerfis(await permissoesPerfilServico.listar());
    } catch (e) {
      setFalha(mensagemDeErro(e, 'Não foi possível carregar as permissões.'));
    }
  }, []);
  useEffect(() => { void carregar(); }, [carregar]);

  const trocar = (salvo: Permissoes) => setPerfis((lista) => lista?.map((p) => (p.perfil === salvo.perfil ? salvo : p)) ?? null);

  return (
    <pf-permissoes-perfil>
      <div className="pf-page">
        <CabecalhoPagina titulo="Permissões por perfil"
          subtitulo="Defina o que cada perfil pode ver e fazer. O Proprietário sempre tem acesso a tudo." />
        {perfis ? (
          <div className="perfis">
            {perfis.map((p) => <CartaoPerfil key={p.perfil} atual={p} aoSalvar={trocar} />)}
          </div>
        ) : falha ? (
          <div className="pf-card perfis__falha">
            <p className="pf-error" role="alert">{falha}</p>
            <button type="button" className="pf-btn pf-btn--ghost" onClick={carregar}>Tentar de novo</button>
          </div>
        ) : (
          <EsqueletoLista linhas={4} rotulo="Carregando permissões…" />
        )}
      </div>
    </pf-permissoes-perfil>
  );
}
