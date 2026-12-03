/* Fica fora de lib/tema.ts porque o layout, que roda no servidor, só pode importar texto puro:
   uma constante vinda de um módulo 'use client' chegaria ao servidor como referência, não como texto.
   Roda antes da página pintar: sem ele, quem escolheu outro tema veria o padrão piscar. */
export const CHAVE_TEMA = 'oh-tema';
/* Tema próprio de uma ficha, guardado com o id dela. Vale só na página dessa ficha. */
export const CHAVE_TEMA_FICHA = 'oh-tema-ficha:';
export const IDS_TEMA = ['vinho', 'pervinca', 'berinjela', 'lilas', 'roxo', 'grafite', 'dourado'] as const;
export const ehTema = (v: unknown): v is typeof IDS_TEMA[number] => (IDS_TEMA as readonly unknown[]).includes(v);
/* Um tema salvo que saiu da lista é ignorado, e a página fica no padrão do layout. */
export const SCRIPT_TEMA = `try{var v=${JSON.stringify(IDS_TEMA)},t=localStorage.getItem('${CHAVE_TEMA}'),m=location.pathname.match(/^\\/fichas\\/([^/]+)/),f=m&&localStorage.getItem('${CHAVE_TEMA_FICHA}'+m[1]);if(v.indexOf(f)>=0)t=f;if(v.indexOf(t)>=0)document.documentElement.dataset.tema=t}catch(e){}`;
