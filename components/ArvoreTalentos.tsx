'use client';
import { useMemo, useState, type KeyboardEvent } from 'react';
import { X } from 'lucide-react';
import * as R from '@/lib/regras';
import type { Ativacao } from '@/lib/resumoFicha';
import { ARVORES, EFEITOS_POR_ID, NOME_REQUISITO, TALENTO_POR_ID, TALENTOS, descreverEfeito, type Arvore, type ChaveRequisito, type Talento } from '@/lib/talentos';

type BaseFicha = Parameters<typeof R.talentosDaFicha>[0];

const NOME_PERICIA = new Map(R.GRUPOS.pericias.map(([k, rotulo]) => [k as string, rotulo as string]));
/* Diz se o bônus já entra sozinho nas rolagens, ou se depende da cena e fica com a mesa. */
function Aplicacao({ t }: { t: Talento }) {
  const efeitos = EFEITOS_POR_ID.get(t.id);
  if (!efeitos) return <p className="talento-aplicacao">Situacional: aplique na cena, quando valer.</p>;
  return <p className="talento-aplicacao automatico">Já soma na ficha: {efeitos.map(e => descreverEfeito(e, k => NOME_PERICIA.get(k) ?? k)).join('; ')}.</p>;
}

const RAIO = 26, PASSO_X = 78, PASSO_Y = 86, MARGEM_ESQ = 70, MARGEM_TOPO = 64, ENTRE_COLUNAS = 34;
const HEXAGONO = Array.from({ length: 6 }, (_, i) => {
  const a = (Math.PI / 3) * i - Math.PI / 2;
  return `${(RAIO * Math.cos(a)).toFixed(1)},${(RAIO * Math.sin(a)).toFixed(1)}`;
}).join(' ');

interface No { t: Talento; x: number; y: number }

/* Linhas são patamares de requisito do atributo da árvore; colunas são os caminhos. Talentos do mesmo patamar
   e caminho ficam lado a lado, para a linha do anterior não atravessar um irmão. */
function desenhar(a: Arvore) {
  const nivel = (t: Talento) => t.requisitos[a.atributo] ?? 0;
  const patamares = [...new Set(a.talentos.map(nivel))].sort((x, y) => x - y);
  const caminhos = [...new Set(a.talentos.map(t => t.caminho))];
  if (!a.trilha) caminhos.sort((x, y) => Math.min(...a.talentos.filter(t => t.caminho === x).map(nivel)) - Math.min(...a.talentos.filter(t => t.caminho === y).map(nivel)));
  const nos: No[] = [], colunas: { nome: string; x: number }[] = [];
  let x = MARGEM_ESQ;
  for (const caminho of caminhos) {
    const daColuna = a.talentos.filter(t => t.caminho === caminho);
    const largura = Math.max(...patamares.map(p => daColuna.filter(t => nivel(t) === p).length));
    const centro = x + ((largura - 1) * PASSO_X) / 2 + RAIO;
    colunas.push({ nome: caminho, x: centro });
    for (const p of patamares) {
      const irmaos = daColuna.filter(t => nivel(t) === p);
      irmaos.forEach((t, i) => nos.push({ t, x: centro + (i - (irmaos.length - 1) / 2) * PASSO_X, y: MARGEM_TOPO + RAIO + patamares.indexOf(p) * PASSO_Y }));
    }
    x += largura * PASSO_X + ENTRE_COLUNAS;
  }
  const porId = new Map(nos.map(n => [n.t.id, n]));
  /* Com trilha, a linha é a ordem obrigatória. Sem trilha, só liga o caminho na tela, sem exigir nada. */
  const linhas: { de: No; para: No; trilha: boolean }[] = [];
  for (const n of nos) {
    if (a.trilha) { if (n.t.anterior) linhas.push({ de: porId.get(n.t.anterior)!, para: n, trilha: true }); continue; }
    const antes = nos.filter(o => o.t.caminho === n.t.caminho && o.y < n.y);
    const maisPerto = antes.filter(o => o.y === Math.max(...antes.map(b => b.y)));
    const de = maisPerto.sort((p, q) => Math.abs(p.x - n.x) - Math.abs(q.x - n.x))[0];
    if (de) linhas.push({ de, para: n, trilha: false });
  }
  return { nos, linhas, colunas, patamares, largura: x - ENTRE_COLUNAS + 24, altura: MARGEM_TOPO + RAIO * 2 + (patamares.length - 1) * PASSO_Y + 24 };
}

const ativarComTecla = (fn: () => void) => (ev: KeyboardEvent) => {
  if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); fn(); }
};

export default function ArvoreTalentos({ f }: { f: BaseFicha }) {
  const [arvoreId, setArvoreId] = useState(ARVORES[0]!.id);
  const [aberto, setAberto] = useState<string | null>(null);
  const coletados = useMemo(() => R.talentosDaFicha(f), [f]);
  const a = ARVORES.find(o => o.id === arvoreId)!;
  const d = useMemo(() => desenhar(a), [a]);
  const noAberto = d.nos.find(n => n.t.id === aberto);
  const daArvore = a.talentos.filter(t => coletados.has(t.id)).length;

  return (
    <div className="arvore-talentos">
      <div className="arvore-cab">
        <p className="grupo-desc">Talentos não gastam pontos: quando a ficha cumpre os requisitos, o talento é coletado e fica registrado na aba Talentos.</p>
        <span className="arvore-total">{coletados.size} de {TALENTOS.length} coletados</span>
      </div>
      <div className="arvore-escolha" role="tablist" aria-label="Árvores de talentos">
        {ARVORES.map(o => {
          const n = o.talentos.filter(t => coletados.has(t.id)).length;
          return (
            <button type="button" role="tab" key={o.id} aria-selected={o.id === arvoreId} style={{ '--cor-arvore': o.cor } as React.CSSProperties}
              onClick={() => { setArvoreId(o.id); setAberto(null); }}>
              {o.nome} <small>{n}/{o.talentos.length}</small>
            </button>
          );
        })}
      </div>
      <p className="grupo-desc">{a.descricao}{a.trilha && ' Árvore com trilha: em cada caminho, um talento só vem depois do anterior.'} <strong>{daArvore} de {a.talentos.length}</strong> nesta árvore.</p>
      {/* O quadro fica fora da área que rola: assim aparece inteiro, mesmo com o hexágono na borda. */}
      <div className="arvore-quadro" style={{ '--cor-arvore': a.cor } as React.CSSProperties}>
      <div className="arvore-palco">
        <div className="arvore-mapa" style={{ width: d.largura, height: d.altura }}>
          <svg width={d.largura} height={d.altura} role="group" aria-label={`Árvore de ${a.nome}`}>
            {d.patamares.map((p, i) => (
              <text key={p} className="arvore-patamar" x={14} y={MARGEM_TOPO + RAIO + i * PASSO_Y + 5}>{p}</text>
            ))}
            {d.colunas.map(c => <text key={c.nome} className="arvore-coluna" x={c.x} y={26} textAnchor="middle">{c.nome}</text>)}
            {d.linhas.map(({ de, para, trilha }) => (
              <line key={`${de.t.id}-${para.t.id}`} x1={de.x} y1={de.y} x2={para.x} y2={para.y}
                className={`arvore-ligacao${coletados.has(de.t.id) && coletados.has(para.t.id) ? ' acesa' : ''}${trilha ? '' : ' livre'}`} />
            ))}
            {d.nos.map(({ t, x, y }) => {
              const tem = coletados.has(t.id);
              return (
                <g key={t.id} transform={`translate(${x} ${y})`} className={`arvore-no${tem ? ' coletado' : ''}${aberto === t.id ? ' aberto' : ''}`}
                  role="button" tabIndex={0} aria-pressed={aberto === t.id} aria-label={`${t.nome}, ${tem ? 'coletado' : 'bloqueado'}`}
                  onClick={() => setAberto(v => (v === t.id ? null : t.id))} onKeyDown={ativarComTecla(() => setAberto(v => (v === t.id ? null : t.id)))}>
                  <title>{t.nome}</title>
                  <polygon points={HEXAGONO} />
                  {tem && <path className="arvore-visto" d="M -10 1 L -3 8 L 11 -7" />}
                </g>
              );
            })}
          </svg>
        </div>
      </div>
      {noAberto && <Detalhe t={noAberto.t} f={f} coletados={coletados} aoFechar={() => setAberto(null)} />}
      </div>
    </div>
  );
}

function Detalhe({ t, f, coletados, aoFechar }: { t: Talento; f: BaseFicha; coletados: ReadonlySet<string>; aoFechar: () => void }) {
  const tem = coletados.has(t.id);
  const anterior = t.anterior ? TALENTO_POR_ID.get(t.anterior) : undefined;
  return (
    <div className="arvore-detalhe" role="dialog" aria-label={t.nome} onKeyDown={ev => { if (ev.key === 'Escape') aoFechar(); }}>
      <div className="arvore-detalhe-topo">
        <h3>{t.nome}</h3>
        <button type="button" className="btn-icone" aria-label="Fechar" onClick={aoFechar}><X size={16} aria-hidden="true" /></button>
      </div>
      <p className={tem ? 'arvore-estado coletado' : 'arvore-estado'}>{tem ? 'Coletado' : 'Bloqueado'}</p>
      <ul className="arvore-requisitos">
        {(Object.entries(t.requisitos) as [ChaveRequisito, number][]).map(([k, v]) => {
          const atual = R.valorDoRequisito(f, k);
          return <li key={k} className={atual >= v ? 'ok' : ''}>{v} {NOME_REQUISITO[k]} <span>(tem {atual})</span></li>;
        })}
        {anterior && <li className={coletados.has(anterior.id) ? 'ok' : ''}>Talento anterior: {anterior.nome}</li>}
      </ul>
      <p className="arvore-texto">{t.texto}</p>
      <Aplicacao t={t} />
    </div>
  );
}

const CAMPOS_ATIVAR = [['soma', 'Bônus no teste', 99], ['vantagem', 'Vantagem', 3], ['danoDados', 'Dados de dano', 5], ['danoSoma', 'Bônus de dano', 99]] as const;
/* O texto do talento diz o bônus: o jogador preenche e confirma. A mana ele desconta na própria ficha. */
export function Ativar({ t, aoAtivar }: { t: Pick<Talento, 'id' | 'nome'>; aoAtivar: (a: Ativacao & { nome: string }) => void }) {
  const [v, setV] = useState({ soma: 0, vantagem: 0, danoDados: 0, danoSoma: 0 });
  return (
    <div className="magia-campos">
      {CAMPOS_ATIVAR.map(([k, rotulo, max]) => (
        <div className="campo" key={k}>
          <label className="rotulo" htmlFor={`at-${t.id}-${k}`}>{rotulo}</label>
          <input id={`at-${t.id}-${k}`} type="number" min={0} max={max} value={v[k]} onChange={ev => setV({ ...v, [k]: R.inteiro(ev.target.value, 0, max) })} />
        </div>
      ))}
      <button type="button" className="btn" onClick={() => aoAtivar({ talento: t.id, nome: t.nome, ...v })}>Ativar</button>
    </div>
  );
}

/* Na aba Talentos: o registro do que a ficha já coletou nas árvores, por árvore. */
export function TalentosColetados({ f, aoAtivar }: { f: BaseFicha; aoAtivar: (a: Ativacao & { nome: string }) => void }) {
  const coletados = useMemo(() => R.talentosDaFicha(f), [f]);
  const [abertos, setAbertos] = useState<ReadonlySet<string>>(new Set());
  const grupos = ARVORES.map(a => ({ a, lista: a.talentos.filter(t => coletados.has(t.id)) })).filter(g => g.lista.length);
  return (
    <div className="talentos-coletados">
      <div className="cab-grupo"><h2 className="titulo-grupo">Talentos das árvores ({coletados.size})</h2></div>
      {grupos.length === 0 && <p className="apagado">Nenhum talento coletado ainda. Eles chegam sozinhos quando a ficha cumpre os requisitos.</p>}
      {grupos.map(({ a, lista }) => (
        <div key={a.id} className="talentos-grupo" style={{ '--cor-arvore': a.cor } as React.CSSProperties}>
          <h3 className="subtitulo-grupo">{a.nome}</h3>
          <ul className="lista-magias">
            {lista.map(t => {
              const aberto = abertos.has(t.id);
              return (
                <li className="magia" key={t.id}>
                  <div className="magia-topo habilidade-topo">
                    <button type="button" className="magia-nome" aria-expanded={aberto}
                      onClick={() => setAbertos(s => { const n = new Set(s); if (!n.delete(t.id)) n.add(t.id); return n; })}>{t.nome}</button>
                  </div>
                  {aberto && <div className="magia-corpo"><p className="magia-descricao">{t.texto}</p><Aplicacao t={t} />{!EFEITOS_POR_ID.has(t.id) && <Ativar t={t} aoAtivar={aoAtivar} />}</div>}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}
