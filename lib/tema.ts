'use client';
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import useSWR from 'swr';
import { toast } from 'sonner';
import { api, buscar, mensagem } from './cliente';
import { CHAVE_SOM } from './sons';
import { CHAVE_TEMA, CHAVE_TEMA_FICHA, IDS_TEMA } from './temaScript';

/* Preferências só de aparência: não mudam nada no jogo. O som fica só no navegador;
   os temas ficam também na conta (useTemasDaConta), para valerem em qualquer aparelho. */

export type Tema = typeof IDS_TEMA[number];
export const TEMAS: { id: Tema; nome: string; desc: string; cores: [string, string] }[] = [
  { id: 'vinho', nome: 'Vinho', desc: 'Bordô e creme', cores: ['#6A2931', '#E7D8C3'] },
  { id: 'pervinca', nome: 'Pervinca', desc: 'Azul de inverno', cores: ['#6D7CB0', '#CED8F2'] },
  { id: 'berinjela', nome: 'Berinjela', desc: 'Ameixa escura', cores: ['#4F2E52', '#AD97B0'] },
  { id: 'lilas', nome: 'Lilás', desc: 'Lavanda e rosa', cores: ['#8D73A8', '#EBCED6'] },
  { id: 'roxo', nome: 'Roxo', desc: 'Ametista', cores: ['#6E3482', '#E7DBEF'] },
  { id: 'grafite', nome: 'Grafite', desc: 'Amarelo elétrico', cores: ['#3F4247', '#F8DD1B'] },
  { id: 'dourado', nome: 'Dourado', desc: 'Ouro velho', cores: ['#8A6A3A', '#F9E7B7'] },
];
export const TEMA_PADRAO: Tema = 'roxo';
const IDS = TEMAS.map(t => t.id);

/* A ficha aberta que tem tema próprio possível (só a da segunda personalidade e seu par).
   Fora dela, vale o tema geral do navegador. */
let fichaComTema: string | null = null;

const ouvintes = new Set<() => void>();
function avisar() { for (const o of ouvintes) o(); }
function assinar(o: () => void) {
  ouvintes.add(o);
  /* Outra aba trocou o tema: esta acompanha. */
  const aoArmazenar = (e: StorageEvent) => {
    const deTema = e.key === CHAVE_TEMA || !!e.key?.startsWith(CHAVE_TEMA_FICHA);
    if (deTema) aplicarTema(temaAtual());
    if (deTema || e.key === CHAVE_SOM) o();
  };
  window.addEventListener('storage', aoArmazenar);
  return () => { ouvintes.delete(o); window.removeEventListener('storage', aoArmazenar); };
}

function ler<T extends string>(chave: string, validos: T[], padrao: T): T {
  try {
    const v = localStorage.getItem(chave) as T | null;
    return v && validos.includes(v) ? v : padrao;
  } catch { return padrao; }
}
function gravar(chave: string, valor: string | null) {
  try {
    if (valor === null) localStorage.removeItem(chave);
    else localStorage.setItem(chave, valor);
  } catch { /* Navegador sem armazenamento: vale só nesta visita. */ }
}

function temaGeral(): Tema { return ler(CHAVE_TEMA, IDS, TEMA_PADRAO); }
function temaDaFicha(id: string): Tema | null {
  const t = ler<Tema | ''>(CHAVE_TEMA_FICHA + id, IDS, '');
  return t || null;
}
function temaAtual(): Tema { return (fichaComTema && temaDaFicha(fichaComTema)) || temaGeral(); }

function aplicarTema(t: Tema, animar = false) {
  const raiz = document.documentElement;
  if (raiz.dataset.tema === t) return;
  /* A troca de cor anima por um instante; fora dela, nada fica com transição de cor pendurada. */
  if (animar) {
    raiz.classList.add('trocando-tema');
    window.setTimeout(() => raiz.classList.remove('trocando-tema'), 450);
  }
  raiz.dataset.tema = t;
  const cor = getComputedStyle(raiz).getPropertyValue('--bg').trim();
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', cor || '#0b0e1a');
}

/* `proprio`: a ficha aberta tem tema só dela, e o seletor grava nela em vez de no tema geral. */
export function useTema(): { tema: Tema; escolher: (t: Tema) => void; daFicha: boolean; proprio: boolean; usarGeral: () => void } {
  const tema = useSyncExternalStore(assinar, temaAtual, () => TEMA_PADRAO);
  const proprio = useSyncExternalStore(assinar, () => !!fichaComTema && !!temaDaFicha(fichaComTema), () => false);
  const daFicha = useSyncExternalStore(assinar, () => !!fichaComTema, () => false);
  return {
    tema, daFicha, proprio,
    escolher: (t: Tema) => {
      gravar(fichaComTema ? CHAVE_TEMA_FICHA + fichaComTema : CHAVE_TEMA, t);
      void salvarNaConta(t, fichaComTema);
      aplicarTema(t, true);
      avisar();
    },
    usarGeral: () => {
      if (!fichaComTema) return;
      gravar(CHAVE_TEMA_FICHA + fichaComTema, null);
      void salvarNaConta(null, fichaComTema);
      aplicarTema(temaGeral(), true);
      avisar();
    },
  };
}

/* Liga o tema próprio enquanto a ficha está aberta; ao sair dela, o site volta ao tema geral.
   `null` garante o tema geral, caso o script do layout tenha aplicado o de uma ficha que perdeu o recurso. */
export function useTemaDaFicha(id: string | null) {
  useEffect(() => {
    fichaComTema = id;
    aplicarTema(temaAtual(), true);
    avisar();
    return () => {
      if (fichaComTema !== id) return;
      fichaComTema = null;
      aplicarTema(temaGeral(), true);
      avisar();
    };
  }, [id]);
}

/* A conta guarda os temas para acompanhar a pessoa entre aparelhos; o navegador fica com uma cópia,
   que o script do layout lê antes de pintar. */
interface TemasConta { geral: string | null; fichas: Record<string, string> }
let gravando = 0;
let aoGravarNaConta: ((t: TemasConta) => void) | null = null;
async function salvarNaConta(tema: Tema | null, fichaId: string | null) {
  gravando++;
  try {
    const r = await api<{ temas: TemasConta }>('PATCH', '/api/conta/tema', { tema, fichaId });
    aoGravarNaConta?.(r.temas);
  } catch (e) {
    toast.error(mensagem(e));
  } finally { gravando--; }
}

/* Copia para o navegador o que está na conta. Se a conta nunca escolheu, ela recebe o que este navegador tinha. */
export function useTemasDaConta() {
  const { data, mutate } = useSWR<{ temas: TemasConta | null }>('/api/conta/temas', buscar, { shouldRetryOnError: false });
  useEffect(() => {
    aoGravarNaConta = temas => void mutate({ temas }, { revalidate: false });
    return () => { aoGravarNaConta = null; };
  }, [mutate]);
  useEffect(() => {
    if (!data || gravando) return;
    const t = data.temas;
    if (!t) {
      void (async () => {
        try { if (localStorage.getItem(CHAVE_TEMA)) await salvarNaConta(temaGeral(), null); } catch { /* Sem armazenamento: nada a enviar. */ }
        for (const chave of chavesDeFicha()) {
          const id = chave.slice(CHAVE_TEMA_FICHA.length), tema = temaDaFicha(id);
          if (tema) await salvarNaConta(tema, id);
        }
      })();
      return;
    }
    gravar(CHAVE_TEMA, t.geral);
    for (const chave of chavesDeFicha()) if (!(chave.slice(CHAVE_TEMA_FICHA.length) in t.fichas)) gravar(chave, null);
    for (const [id, tema] of Object.entries(t.fichas)) gravar(CHAVE_TEMA_FICHA + id, tema);
    aplicarTema(temaAtual(), true);
    avisar();
  }, [data]);
}
function chavesDeFicha() {
  try { return Object.keys(localStorage).filter(k => k.startsWith(CHAVE_TEMA_FICHA)); } catch { return []; }
}

/* Os sons das rolagens são preferência deste navegador: quem joga em silêncio desliga uma vez e pronto. */
export function useSomRolagens(): [boolean, (ligado: boolean) => void] {
  const som = useSyncExternalStore(assinar, () => ler(CHAVE_SOM, ['sim', 'nao'], 'sim'), () => 'sim') === 'sim';
  return [som, (ligado: boolean) => { gravar(CHAVE_SOM, ligado ? 'sim' : 'nao'); avisar(); }];
}

/* O ícone dos dados fica na conta, no servidor: é ele que garante que ninguém pegue o ícone de outra pessoa.
   `meu` vazio é o d20 do tema, que todos podem usar. */
/* `exclusivos`: os ícones de uma conta só que esta conta pode escolher. Os outros exclusivos nem aparecem. */
export interface EstilosDado { meu: string | null; ocupados: string[]; exclusivos?: string[] }
export function useEstiloDado() {
  const { data, mutate } = useSWR<EstilosDado>('/api/conta/estilos-dado', buscar, { shouldRetryOnError: false });
  const escolher = useCallback(async (estilo: string | null) => {
    const antes = data;
    if (antes) void mutate({ ...antes, meu: estilo }, { revalidate: false });
    try {
      await api('PATCH', '/api/conta/estilo-dado', { estilo });
    } catch (e) {
      /* Alguém pegou o ícone antes: volta ao anterior e busca a lista nova, com ele marcado como ocupado. */
      if (antes) void mutate(antes, { revalidate: false });
      toast.error(mensagem(e));
    }
    void mutate();
  }, [data, mutate]);
  return { meu: data?.meu ?? null, ocupados: data?.ocupados ?? [], exclusivos: data?.exclusivos ?? [], carregado: !!data, escolher, atualizar: mutate };
}
