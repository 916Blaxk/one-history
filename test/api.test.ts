/* Testes de ponta a ponta da API, contra o site compilado e um banco temporário. Rode `npm run build` antes. */
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const PORTA = 3457;
const base = `http://127.0.0.1:${PORTA}`;
let servidor: ChildProcess;

let ipSeq = 0;
function cliente() {
  let cookie = '';
  /* Cada cliente simula um endereço diferente, para os testes não baterem no limite de cadastros por IP. */
  const ip = `10.0.0.${++ipSeq}`;
  return async (metodo: string, url: string, corpo?: unknown, cabecalhos: Record<string, string> = {}) => {
    const r = await fetch(base + url, {
      method: metodo,
      headers: {
        'X-Forwarded-For': ip,
        ...(metodo !== 'GET' ? { 'Content-Type': 'application/json' } : {}),
        ...(cookie ? { Cookie: cookie } : {}),
        ...cabecalhos,
      },
      body: metodo !== 'GET' ? JSON.stringify(corpo ?? {}) : undefined,
    });
    const definido = r.headers.get('set-cookie');
    if (definido) cookie = definido.split(';')[0];
    return { status: r.status, corpo: await r.json().catch(() => null), cookieBruto: definido };
  };
}
type Cliente = ReturnType<typeof cliente>;

let seq = 0;
async function novaConta(nome = 'Pessoa') {
  const c = cliente();
  const email = `p${++seq}-${Date.now()}@exemplo.com`;
  const r = await c('POST', '/api/conta/cadastro', { nome, email, senha: 'senha-forte-1' });
  expect(r.status).toBe(201);
  return { c, email, id: r.corpo.usuario.id as string };
}
const novaFicha = async (c: Cliente, dados: object = {}) => (await c('POST', '/api/fichas', { dados })).corpo.ficha;

async function mesa() {
  const mestre = await novaConta('Mestre'), jog = await novaConta('Jogador'), intruso = await novaConta('Intruso');
  const c = (await mestre.c('POST', '/api/campanhas', { nome: 'A Queda', descricao: 'Teste' })).corpo.campanha;
  const codigo = (await mestre.c('GET', `/api/campanhas/${c.id}`)).corpo.campanha.codigo as string;
  const f = await novaFicha(jog.c, { nome: 'Kael', fadiga: 62 });
  return { mestre, jog, intruso, c, codigo, f };
}

beforeAll(async () => {
  const construido = spawnSync(process.execPath, ['-e', "process.exit(require('fs').existsSync('.next/BUILD_ID')?0:1)"]);
  if (construido.status !== 0) throw new Error('Rode `npm run build` antes dos testes.');
  servidor = spawn(process.execPath, ['scripts/servidor-teste.mjs', String(PORTA)], { stdio: 'ignore' });
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(base + '/api/conta')).status === 401) return; } catch { /* ainda subindo */ }
    await new Promise(ok => setTimeout(ok, 300));
  }
  throw new Error('O servidor de teste não subiu.');
});
afterAll(() => {
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(servidor.pid), '/T', '/F']);
  else servidor.kill();
});

describe('contas', () => {
  it('senha nunca volta na resposta', async () => {
    const { c } = await novaConta();
    expect(JSON.stringify((await c('GET', '/api/conta')).corpo)).not.toMatch(/senha/i);
  });

  it('cookie de sessão é HttpOnly e SameSite', async () => {
    const r = await cliente()('POST', '/api/conta/cadastro', { nome: 'Cookie', email: `cookie-${Date.now()}@exemplo.com`, senha: 'senha-forte-1' });
    expect(r.cookieBruto).toMatch(/HttpOnly/);
    expect(r.cookieBruto).toMatch(/SameSite=Lax/);
  });

  it('cadastro recusa e-mail repetido, senha curta e e-mail inválido', async () => {
    const { email } = await novaConta();
    const c = cliente();
    expect((await c('POST', '/api/conta/cadastro', { nome: 'Outra', email: email.toUpperCase(), senha: 'senha-forte-1' })).status).toBe(409);
    const curta = await c('POST', '/api/conta/cadastro', { nome: 'Outra', email: 'novo@exemplo.com', senha: '123' });
    expect(curta.status).toBe(400);
    expect(curta.corpo.erro).toMatch(/8 caracteres/);
    expect((await c('POST', '/api/conta/cadastro', { nome: 'Outra', email: 'sem-arroba', senha: 'senha-forte-1' })).status).toBe(400);
  });

  it('login, sair e bloqueio após muitas tentativas', async () => {
    const { email } = await novaConta();
    const c = cliente();
    expect((await c('GET', '/api/conta')).status).toBe(401);
    expect((await c('POST', '/api/conta/entrar', { email, senha: 'errada-123' })).status).toBe(401);
    expect((await c('POST', '/api/conta/entrar', { email, senha: 'senha-forte-1' })).status).toBe(200);
    expect((await c('GET', '/api/conta')).status).toBe(200);
    await c('POST', '/api/conta/sair');
    expect((await c('GET', '/api/conta')).status).toBe(401);
    for (let i = 0; i < 10; i++) await c('POST', '/api/conta/entrar', { email, senha: 'errada-123' });
    expect((await c('POST', '/api/conta/entrar', { email, senha: 'senha-forte-1' })).status).toBe(429);
  });

  it('e-mail inexistente recebe a mesma resposta que senha errada', async () => {
    const { email } = await novaConta();
    const c = cliente();
    const a = await c('POST', '/api/conta/entrar', { email, senha: 'errada-123' });
    const b = await c('POST', '/api/conta/entrar', { email: 'ninguem@exemplo.com', senha: 'errada-123' });
    expect(a.status).toBe(b.status);
    expect(a.corpo.erro).toBe(b.corpo.erro);
  });

  it('trocar a senha desconecta os outros aparelhos', async () => {
    const { c, email } = await novaConta();
    const outro = cliente();
    await outro('POST', '/api/conta/entrar', { email, senha: 'senha-forte-1' });
    expect((await c('POST', '/api/conta/senha', { atual: 'errada-000', nova: 'senha-nova-22' })).status).toBe(400);
    expect((await c('POST', '/api/conta/senha', { atual: 'senha-forte-1', nova: 'senha-nova-22' })).status).toBe(200);
    expect((await c('GET', '/api/conta')).status).toBe(200);
    expect((await outro('GET', '/api/conta')).status).toBe(401);
  });

  it('pedido de outra origem é recusado', async () => {
    const { c } = await novaConta();
    expect((await c('POST', '/api/fichas', {}, { Origin: 'https://site-malicioso.com' })).status).toBe(403);
  });

  it('excluir conta exige a senha e preserva as fichas dos jogadores', async () => {
    const { mestre, jog, c, codigo, f } = await mesa();
    await jog.c('POST', `/api/convites/${codigo}/entrar`);
    await jog.c('POST', `/api/campanhas/${c.id}/fichas`, { fichaId: f.id });
    const fichaMestre = await novaFicha(mestre.c, { nome: 'NPC' });
    expect((await mestre.c('DELETE', '/api/conta', { senha: 'errada-000' })).status).toBe(400);
    expect((await mestre.c('DELETE', '/api/conta', { senha: 'senha-forte-1' })).status).toBe(200);
    expect((await mestre.c('GET', '/api/conta')).status).toBe(401);
    expect((await jog.c('GET', `/api/campanhas/${c.id}`)).status).toBe(404);
    expect((await jog.c('GET', `/api/fichas/${f.id}`)).corpo.ficha.campanhaId).toBeNull();
    expect((await jog.c('GET', `/api/fichas/${fichaMestre.id}`)).status).toBe(404);
    expect((await cliente()('POST', '/api/conta/entrar', { email: mestre.email, senha: 'senha-forte-1' })).status).toBe(401);
  });
});

describe('fichas', () => {
  it('ficha de outra pessoa não pode ser lida, editada, apagada nem rolada', async () => {
    const a = await novaConta('Ana'), b = await novaConta('Bia');
    const f = await novaFicha(a.c, { nome: 'Secreta' });
    expect((await b.c('GET', `/api/fichas/${f.id}`)).status).toBe(404);
    expect((await b.c('PATCH', `/api/fichas/${f.id}`, { nome: 'Hack' })).status).toBe(404);
    expect((await b.c('DELETE', `/api/fichas/${f.id}`)).status).toBe(404);
    expect((await b.c('POST', `/api/fichas/${f.id}/rolar`, { lados: 20 })).status).toBe(404);
    expect((await a.c('GET', `/api/fichas/${f.id}`)).corpo.ficha.nome).toBe('Secreta');
  });

  it('PATCH não muda dono nem campanha, trava as regras e mescla só o que veio', async () => {
    const a = await novaConta();
    const f = await novaFicha(a.c, { corpo: { tracao: 4 } });
    const { ficha } = (await a.c('PATCH', `/api/fichas/${f.id}`, { donoId: 'outro', campanhaId: 'x', vidaAtual: 9999, fadiga: 500, corpo: { vitalidade: 2 } })).corpo;
    expect(ficha.donoId).toBe(a.id);
    expect(ficha.campanhaId).toBeNull();
    expect(ficha.vidaAtual).toBe(19);
    expect(ficha.fadiga).toBe(100);
    expect(ficha.corpo.tracao).toBe(4);
  });

  it('duas edições simultâneas em campos diferentes não se apagam', async () => {
    const a = await novaConta();
    const f = await novaFicha(a.c);
    await Promise.all([
      a.c('PATCH', `/api/fichas/${f.id}`, { nome: 'Novo nome' }),
      a.c('PATCH', `/api/fichas/${f.id}`, { fadiga: 40 }),
      a.c('PATCH', `/api/fichas/${f.id}`, { raca: 'Humana' }),
    ]);
    const { ficha } = (await a.c('GET', `/api/fichas/${f.id}`)).corpo;
    expect([ficha.nome, ficha.fadiga, ficha.raca]).toEqual(['Novo nome', 40, 'Humana']);
  });

  it('foto com conteúdo que não é imagem é recusada; foto válida só abre para quem tem acesso', async () => {
    const a = await novaConta(), b = await novaConta();
    const f = await novaFicha(a.c);
    expect((await a.c('PATCH', `/api/fichas/${f.id}`, { foto: 'data:text/html;base64,PHNjcmlwdD4=' })).status).toBe(400);
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
    const { ficha } = (await a.c('PATCH', `/api/fichas/${f.id}`, { foto: png })).corpo;
    expect(ficha.fotoV).toBeGreaterThan(0);
    expect(JSON.stringify(ficha)).not.toContain('base64');
    expect((await a.c('GET', `/api/fichas/${f.id}/foto`)).status).toBe(200);
    expect((await b.c('GET', `/api/fichas/${f.id}/foto`)).status).toBe(404);
  });

  it('encerrar cena reduz a mana total na ficha e registra', async () => {
    const a = await novaConta();
    const f = await novaFicha(a.c, { mente: { onipotencia: 7 }, fadiga: 80 });
    const { ficha } = (await a.c('POST', `/api/fichas/${f.id}/encerrar-cena`)).corpo;
    expect(ficha.manaPerdida).toBe(10); // 20% de 54 (44 + 10 de Núcleo Expandido), para baixo
    expect(ficha.registro[0].txt).toMatch(/−10 de mana total/);
    const relida = (await a.c('GET', `/api/fichas/${f.id}`)).corpo.ficha;
    expect(relida.manaPerdida).toBe(10);
  });
});

describe('campanhas', () => {
  it('fluxo completo: criar, entrar pelo código, adicionar ficha', async () => {
    const { mestre, jog, c, codigo, f } = await mesa();
    expect(codigo).toMatch(/^[A-Z2-9]{8}$/);
    const previa = await jog.c('GET', `/api/convites/${codigo.toLowerCase()}`);
    expect(previa.corpo.campanha.nome).toBe('A Queda');
    expect(previa.corpo.jaParticipa).toBe(false);
    expect((await jog.c('POST', `/api/convites/${codigo}/entrar`)).status).toBe(200);
    await jog.c('POST', `/api/convites/${codigo}/entrar`); // entrar duas vezes não duplica
    expect((await jog.c('POST', `/api/campanhas/${c.id}/fichas`, { fichaId: f.id })).status).toBe(200);
    const visao = (await mestre.c('GET', `/api/campanhas/${c.id}`)).corpo;
    expect(visao.membros).toHaveLength(2);
    expect(visao.fichas[0].nome).toBe('Kael');
    const listas = (await jog.c('GET', '/api/campanhas')).corpo;
    expect(listas.jogador).toHaveLength(1);
    expect(listas.mestre).toHaveLength(0);
  });

  it('campanha é invisível para quem não participa e o código fica só com o mestre', async () => {
    const { jog, intruso, c, codigo } = await mesa();
    expect((await intruso.c('GET', `/api/campanhas/${c.id}`)).status).toBe(404);
    expect((await intruso.c('POST', `/api/campanhas/${c.id}/rolar`, { lados: 20 })).status).toBe(404);
    await jog.c('POST', `/api/convites/${codigo}/entrar`);
    expect((await jog.c('GET', `/api/campanhas/${c.id}`)).corpo.campanha.codigo).toBeUndefined();
    expect((await jog.c('POST', `/api/campanhas/${c.id}/codigo`)).status).toBe(403);
    expect((await jog.c('DELETE', `/api/campanhas/${c.id}`)).status).toBe(403);
  });

  it('ficha do mestre é privada para os jogadores até ele tornar pública', async () => {
    const { mestre, jog, c, codigo, f: doJogador } = await mesa();
    await jog.c('POST', `/api/convites/${codigo}/entrar`);
    await jog.c('POST', `/api/campanhas/${c.id}/fichas`, { fichaId: doJogador.id });
    /* Um arquivo importado não pode já vir público. */
    const npc = (await mestre.c('POST', '/api/fichas', { dados: { nome: 'Vilão', raca: 'Lich', publica: true } })).corpo.ficha;
    expect(npc.publica).toBe(false);
    await mestre.c('POST', `/api/campanhas/${c.id}/fichas`, { fichaId: npc.id });
    await mestre.c('PATCH', `/api/fichas/${npc.id}`, { foto: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==' });
    const foto = `/api/fichas/${npc.id}/foto`;

    const verJogador = async () => (await jog.c('GET', `/api/campanhas/${c.id}`)).corpo.fichas;
    expect((await verJogador()).map((x: { nome: string }) => x.nome)).toEqual(['Kael']);
    expect((await jog.c('GET', '/api/campanhas')).corpo.jogador[0].fichas).toBe(1);
    expect((await jog.c('GET', foto)).status).toBe(404);
    expect((await jog.c('GET', `/api/fichas/${npc.id}`)).status).toBe(404);
    expect((await jog.c('PATCH', `/api/fichas/${npc.id}`, { publica: true })).status).toBe(404);

    const doMestre = (await mestre.c('GET', `/api/campanhas/${c.id}`)).corpo.fichas;
    expect(doMestre.find((x: { id: string }) => x.id === npc.id).privada).toBe(true);
    expect(doMestre.find((x: { id: string }) => x.id === doJogador.id).privada).toBeUndefined();
    expect((await mestre.c('GET', '/api/campanhas')).corpo.mestre[0].fichas).toBe(2);
    expect((await mestre.c('GET', foto)).status).toBe(200);

    /* A rolagem aparece para a mesa toda: não pode entregar nome, foto nem id. */
    const privada = (await mestre.c('POST', `/api/fichas/${npc.id}/rolar`, { atributo: 'corpo.destreza' })).corpo.rolagem;
    expect(privada).toMatchObject({ autor: 'Mestre', fichaId: null, fotoV: 0 });
    const noChat = (await jog.c('GET', `/api/campanhas/${c.id}/chat`)).corpo.mensagens.at(-1);
    expect(noChat).toMatchObject({ autor: 'Mestre', fichaId: null, fotoV: 0 });

    /* Jogador não torna a própria ficha privada nem pública: o campo é ignorado. */
    expect((await jog.c('PATCH', `/api/fichas/${doJogador.id}`, { publica: true })).corpo.ficha.publica).toBe(false);

    expect((await mestre.c('PATCH', `/api/fichas/${npc.id}`, { publica: true })).corpo.ficha.publica).toBe(true);
    const publica = (await verJogador()).find((x: { id: string }) => x.id === npc.id);
    expect(publica).toMatchObject({ nome: 'Vilão', raca: 'Lich', completo: false });
    for (const campo of ['fadiga', 'vidaAtual', 'manaAtual', 'vidaMax', 'manaMax', 'privada']) expect(publica[campo]).toBeUndefined();
    expect((await jog.c('GET', '/api/campanhas')).corpo.jogador[0].fichas).toBe(2);
    expect((await jog.c('GET', foto)).status).toBe(200);
    expect((await jog.c('GET', `/api/fichas/${npc.id}`)).status).toBe(404);
    const comNome = (await mestre.c('POST', `/api/fichas/${npc.id}/rolar`, { atributo: 'corpo.destreza' })).corpo.rolagem;
    expect(comNome).toMatchObject({ autor: 'Vilão', fichaId: npc.id });

    await mestre.c('PATCH', `/api/fichas/${npc.id}`, { publica: false });
    expect((await verJogador()).map((x: { nome: string }) => x.nome)).toEqual(['Kael']);
    expect((await jog.c('GET', foto)).status).toBe(404);
  });

  it('dono e mestre mudam a fadiga e encerram a cena, e quem é de fora não', async () => {
    const { mestre, jog, intruso, c, codigo, f } = await mesa();
    expect((await jog.c('PATCH', `/api/fichas/${f.id}`, { fadiga: 30 })).corpo.ficha.fadiga).toBe(30);
    await jog.c('POST', `/api/convites/${codigo}/entrar`);
    await jog.c('POST', `/api/campanhas/${c.id}/fichas`, { fichaId: f.id });
    expect((await jog.c('PATCH', `/api/fichas/${f.id}`, { fadiga: 0 })).corpo.ficha.fadiga).toBe(0);
    expect((await mestre.c('PATCH', `/api/fichas/${f.id}`, { fadiga: 80 })).corpo.ficha.fadiga).toBe(80);
    const encerrar = (quem: typeof jog.c) => quem('POST', `/api/fichas/${f.id}/encerrar-cena`);
    expect((await encerrar(jog.c)).status).toBe(200);
    expect((await encerrar(mestre.c)).status).toBe(200);
    expect((await encerrar(intruso.c)).status).toBe(404);
    expect((await intruso.c('PATCH', `/api/fichas/${f.id}`, { fadiga: 1 })).status).toBe(404);
  });

  it('a fadiga volta ao valor da campanha quando a ficha retorna', async () => {
    const { mestre, jog, c, codigo, f } = await mesa();
    const url = `/api/fichas/${f.id}`;
    const entrar = () => jog.c('POST', `/api/campanhas/${c.id}/fichas`, { fichaId: f.id });
    const fadiga = async () => (await jog.c('GET', url)).corpo.ficha.fadiga;

    /* Primeira entrada: não há valor guardado, a ficha chega como está. */
    await jog.c('POST', `/api/convites/${codigo}/entrar`);
    await entrar();
    expect(await fadiga()).toBe(62);
    await mestre.c('PATCH', url, { fadiga: 80 });

    /* Retirar: fora da campanha o dono muda à vontade, mas o valor não volta com ele. */
    await jog.c('DELETE', `/api/campanhas/${c.id}/fichas/${f.id}`);
    expect((await jog.c('PATCH', url, { fadiga: 0 })).corpo.ficha.fadiga).toBe(0);
    await entrar();
    const voltou = (await jog.c('GET', url)).corpo.ficha;
    expect(voltou.fadiga).toBe(80);
    expect(voltou.registro[0].txt).toContain('fadiga restaurada para 80%');
    expect(voltou.fadigasCampanha).toBeUndefined();

    /* Repetir o pedido com a ficha já na campanha não desfaz o que o mestre mudou depois. */
    await mestre.c('PATCH', url, { fadiga: 90 });
    await entrar();
    expect(await fadiga()).toBe(90);

    /* Sair da campanha leva as fichas, e a regra é a mesma. */
    await jog.c('DELETE', `/api/campanhas/${c.id}/membros/${jog.id}`);
    await jog.c('PATCH', url, { fadiga: 5 });
    await jog.c('POST', `/api/convites/${codigo}/entrar`);
    await entrar();
    expect(await fadiga()).toBe(90);

    /* Em outra campanha, baixar antes de entrar também não adianta: vale a fadiga da última saída. */
    await jog.c('DELETE', `/api/campanhas/${c.id}/fichas/${f.id}`);
    await jog.c('PATCH', url, { fadiga: 15 });
    const outra = (await jog.c('POST', '/api/campanhas', { nome: 'Outra', descricao: '' })).corpo.campanha;
    await jog.c('POST', `/api/campanhas/${outra.id}/fichas`, { fichaId: f.id });
    expect(await fadiga()).toBe(90);
    expect((await jog.c('GET', url)).corpo.ficha.registro[0].txt).toContain('saiu da anterior: 90%');

    /* O mestre de lá pode corrigir, e o valor corrigido é o que segue. Subir por conta própria também vale. */
    await jog.c('PATCH', url, { fadiga: 10 });
    await jog.c('DELETE', `/api/campanhas/${outra.id}/fichas/${f.id}`);
    const terceira = (await jog.c('POST', '/api/campanhas', { nome: 'Terceira', descricao: '' })).corpo.campanha;
    await jog.c('PATCH', url, { fadiga: 40 });
    await jog.c('POST', `/api/campanhas/${terceira.id}/fichas`, { fichaId: f.id });
    expect(await fadiga()).toBe(40);

    /* Ficha nova, que nunca esteve em campanha, entra como está. */
    const nova = await novaFicha(jog.c, { nome: 'Nova', fadiga: 5 });
    const quarta = (await jog.c('POST', '/api/campanhas', { nome: 'Quarta', descricao: '' })).corpo.campanha;
    await jog.c('POST', `/api/campanhas/${quarta.id}/fichas`, { fichaId: nova.id });
    expect((await jog.c('GET', `/api/fichas/${nova.id}`)).corpo.ficha.fadiga).toBe(5);
  });

  it('o original da foto só vai para quem edita a ficha, e sai junto com ela', async () => {
    const { mestre, jog, intruso, c, codigo, f } = await mesa();
    const FOTO = 'data:image/webp;base64,AAAA', ORIGINAL = 'data:image/webp;base64,BBBB';
    const url = `/api/fichas/${f.id}`, rota = `${url}/foto-original`;
    await jog.c('POST', `/api/convites/${codigo}/entrar`);
    await jog.c('POST', `/api/campanhas/${c.id}/fichas`, { fichaId: f.id });
    expect((await jog.c('GET', rota)).status).toBe(404);

    await jog.c('PATCH', url, { foto: FOTO, fotoOriginal: ORIGINAL, fotoAjuste: { zoom: 2, x: -10, y: -20 } });
    expect((await jog.c('GET', rota)).corpo).toEqual({ foto: ORIGINAL, ajuste: { zoom: 2, x: -10, y: -20 } });
    expect((await mestre.c('GET', rota)).corpo.foto).toBe(ORIGINAL);
    expect((await intruso.c('GET', rota)).status).toBe(404);
    /* O mestre troca a foto do jogador, por exemplo numa transformação. */
    const TRANSFORMADO = 'data:image/webp;base64,CCCC';
    expect((await mestre.c('PATCH', url, { foto: TRANSFORMADO })).status).toBe(200);
    expect((await jog.c('GET', rota)).corpo.foto).toBe(TRANSFORMADO);
    await jog.c('PATCH', url, { foto: FOTO, fotoOriginal: ORIGINAL, fotoAjuste: { zoom: 2, x: -10, y: -20 } });
    /* Fora da rota própria, o original não pesa nas respostas da ficha. */
    const ficha = (await jog.c('GET', url)).corpo.ficha;
    expect(ficha.fotoOriginal).toBeUndefined();

    /* Foto sem original parte dela mesma, e entrada ruim não passa. */
    await jog.c('PATCH', url, { foto: FOTO });
    expect((await jog.c('GET', rota)).corpo).toEqual({ foto: FOTO, ajuste: null });
    await jog.c('PATCH', url, { foto: FOTO, fotoOriginal: 'javascript:alert(1)', fotoAjuste: { zoom: 'x' } });
    expect((await jog.c('GET', rota)).corpo).toEqual({ foto: FOTO, ajuste: null });
    await jog.c('PATCH', url, { foto: FOTO, fotoOriginal: ORIGINAL, fotoAjuste: { zoom: 2, x: 0, y: 0 } });
    await jog.c('PATCH', url, { foto: '' });
    expect((await jog.c('GET', rota)).status).toBe(404);
  });

  it('elemento criado: variação ou fusão, com rolagem, limite e magia própria', async () => {
    const { mestre, jog, c, codigo, f } = await mesa();
    await jog.c('POST', `/api/convites/${codigo}/entrar`);
    await jog.c('POST', `/api/campanhas/${c.id}/fichas`, { fichaId: f.id });
    const criar = (elementosCriados: unknown[]) => jog.c('PATCH', `/api/fichas/${f.id}`, { elementosCriados });
    const lava = { id: 'e1', nome: 'Lava', tipo: 'fusao', origens: ['fogo', 'terra'], valor: 3 };
    const gelo = { id: 'e2', nome: 'Gelo', tipo: 'variacao', origens: ['agua'], valor: 2 };
    const salvos = (await criar([lava, gelo, { id: 'ruim', nome: 'Sem origem', tipo: 'fusao', origens: ['fogo', 'fogo'] }, { id: 'a.b', nome: 'Com ponto', tipo: 'variacao', origens: ['vento'] }])).corpo.ficha;
    expect(salvos.elementosCriados).toEqual([lava, gelo]);

    const rolagem = (await jog.c('POST', `/api/fichas/${f.id}/rolar`, { atributo: 'criados.e1' })).corpo.rolagem;
    expect(rolagem.rotulo).toBe('Lava');
    /* Lava tem 3 pontos, e elemento soma 1/3 do valor. */
    expect(rolagem.det).toMatch(/^d20 \(\d+\) \+ 1$/);
    expect((await jog.c('POST', `/api/fichas/${f.id}/rolar`, { atributo: 'criados.nao-existe' })).status).toBe(400);
    expect((await jog.c('GET', `/api/fichas/${f.id}/resumo`)).corpo.acoes.some((a: { id: string; rotulo: string }) => a.id === 'criados.e2' && a.rotulo === 'Gelo')).toBe(true);

    /* O limite fica guardado para o aviso na tela, sem cortar o valor. */
    expect((await mestre.c('PATCH', `/api/fichas/${f.id}`, { limites: { 'criados.e1': 4 } })).corpo.ficha.limites).toEqual({ 'criados.e1': 4 });
    expect((await criar([{ ...lava, valor: 50 }, gelo])).corpo.ficha.elementosCriados[0].valor).toBe(50);

    /* A magia guarda o dano e pode usar o elemento criado. Sem o elemento, ela não fica apontando para o nada. */
    const magia = { id: 'm1', nome: 'Erupção', elemento: 'e1', custo: 5, dano: '2d6+3', alcance: '', duracao: '', descricao: '' };
    const comMagia = (await jog.c('PATCH', `/api/fichas/${f.id}`, { magias: [magia] })).corpo.ficha;
    expect(comMagia.magias[0]).toMatchObject({ elemento: 'e1', dano: '2d6+3' });
    expect((await jog.c('GET', `/api/fichas/${f.id}/resumo`)).corpo.magias[0].dano).toBe('2d6+3');
    expect((await criar([gelo])).corpo.ficha.magias[0].elemento).toBe('');
  });

  it('mestre edita a ficha do jogador; colega não vê vida nem fadiga; mestre não apaga', async () => {
    const { mestre, jog, c, codigo, f } = await mesa();
    const colega = await novaConta('Colega');
    await jog.c('POST', `/api/convites/${codigo}/entrar`);
    await colega.c('POST', `/api/convites/${codigo}/entrar`);
    await jog.c('POST', `/api/campanhas/${c.id}/fichas`, { fichaId: f.id });
    expect((await mestre.c('PATCH', `/api/fichas/${f.id}`, { vidaAtual: 5 })).corpo.ficha.vidaAtual).toBe(5);
    expect((await mestre.c('GET', `/api/campanhas/${c.id}`)).corpo.fichas[0].fadiga).toBe(62);
    const doColega = (await colega.c('GET', `/api/campanhas/${c.id}`)).corpo.fichas[0];
    expect(doColega.nome).toBe('Kael');
    for (const campo of ['fadiga', 'vidaAtual', 'manaAtual', 'vidaMax', 'manaMax']) expect(doColega[campo]).toBeUndefined();
    expect((await colega.c('GET', `/api/fichas/${f.id}`)).status).toBe(404);
    expect((await jog.c('GET', `/api/campanhas/${c.id}`)).corpo.fichas[0].fadiga).toBe(62);
    expect((await mestre.c('DELETE', `/api/fichas/${f.id}`)).status).toBe(403);
  });

  it('ficha não entra em duas campanhas nem o mestre adiciona ficha alheia', async () => {
    const { mestre, jog, c, codigo, f } = await mesa();
    await jog.c('POST', `/api/convites/${codigo}/entrar`);
    await jog.c('POST', `/api/campanhas/${c.id}/fichas`, { fichaId: f.id });
    const outra = (await jog.c('POST', '/api/campanhas', { nome: 'Outra mesa' })).corpo.campanha;
    expect((await jog.c('POST', `/api/campanhas/${outra.id}/fichas`, { fichaId: f.id })).status).toBe(409);
    const alheia = await novaFicha(jog.c, { nome: 'Alheia' });
    expect((await mestre.c('POST', `/api/campanhas/${c.id}/fichas`, { fichaId: alheia.id })).status).toBe(404);
  });

  it('remover jogador tira a ficha da campanha e corta o acesso do mestre a ela', async () => {
    const { mestre, jog, intruso, c, codigo, f } = await mesa();
    await jog.c('POST', `/api/convites/${codigo}/entrar`);
    await jog.c('POST', `/api/campanhas/${c.id}/fichas`, { fichaId: f.id });
    expect((await intruso.c('DELETE', `/api/campanhas/${c.id}/membros/${jog.id}`)).status).toBe(404);
    expect((await mestre.c('DELETE', `/api/campanhas/${c.id}/membros/${mestre.id}`)).status).toBe(400);
    expect((await mestre.c('DELETE', `/api/campanhas/${c.id}/membros/${jog.id}`)).status).toBe(200);
    expect((await jog.c('GET', `/api/campanhas/${c.id}`)).status).toBe(404);
    expect((await mestre.c('GET', `/api/fichas/${f.id}`)).status).toBe(404);
    expect((await jog.c('GET', `/api/fichas/${f.id}`)).corpo.ficha.campanhaId).toBeNull();
  });

  it('jogador sai sozinho e leva a ficha; excluir campanha preserva as fichas', async () => {
    const { mestre, jog, c, codigo, f } = await mesa();
    await jog.c('POST', `/api/convites/${codigo}/entrar`);
    await jog.c('POST', `/api/campanhas/${c.id}/fichas`, { fichaId: f.id });
    expect((await jog.c('DELETE', `/api/campanhas/${c.id}/membros/${jog.id}`)).status).toBe(200);
    expect((await jog.c('GET', `/api/fichas/${f.id}`)).corpo.ficha.campanhaId).toBeNull();
    await jog.c('POST', `/api/convites/${codigo}/entrar`);
    await jog.c('POST', `/api/campanhas/${c.id}/fichas`, { fichaId: f.id });
    expect((await mestre.c('DELETE', `/api/campanhas/${c.id}`)).status).toBe(200);
    expect((await jog.c('GET', `/api/fichas/${f.id}`)).corpo.ficha.campanhaId).toBeNull();
  });

  it('gerar código novo invalida o antigo', async () => {
    const { mestre, intruso, c, codigo } = await mesa();
    const novo = (await mestre.c('POST', `/api/campanhas/${c.id}/codigo`)).corpo.codigo;
    expect(novo).not.toBe(codigo);
    expect((await intruso.c('POST', `/api/convites/${codigo}/entrar`)).status).toBe(404);
    expect((await intruso.c('POST', `/api/convites/${novo}/entrar`)).status).toBe(200);
  });

  it('rolagem de atributo não soma o valor, não aceita bônus do navegador e aparece no registro', async () => {
    const { mestre, jog, c, codigo } = await mesa();
    await jog.c('POST', `/api/convites/${codigo}/entrar`);
    const f = await novaFicha(jog.c, { nome: 'Rola', corpo: { destreza: 7 } });
    await jog.c('POST', `/api/campanhas/${c.id}/fichas`, { fichaId: f.id });
    const r = (await jog.c('POST', `/api/fichas/${f.id}/rolar`, { atributo: 'corpo.destreza', lados: 100, bonus: 500 })).corpo.rolagem;
    expect(r.total).toBeGreaterThanOrEqual(1);
    expect(r.total).toBeLessThanOrEqual(20);
    expect(r.rotulo).toBe('Destreza');
    expect(r.det).toMatch(/^d20 \(\d+\)$/);
    const { mensagens } = (await mestre.c('GET', `/api/campanhas/${c.id}/chat`)).corpo;
    expect(mensagens[0].autor).toBe('Rola');
    expect(mensagens[0].total).toBe(r.total);
    expect(mensagens[0].minha).toBe(false);
    expect((await jog.c('POST', `/api/fichas/${f.id}/rolar`, { lados: 7 })).status).toBe(400);
    expect((await jog.c('POST', `/api/fichas/${f.id}/rolar`, { atributo: 'constructor.x' })).status).toBe(400);
  });

  it('dono e mestre mudam o núcleo; perícias são salvas e entram na rolagem', async () => {
    const { mestre, jog, c, codigo } = await mesa();
    await jog.c('POST', `/api/convites/${codigo}/entrar`);
    const f = await novaFicha(jog.c, { nome: 'Núcleo', mente: { onipotencia: 7 } });
    expect(f.nucleo).toBe(0);
    expect(f.pericias.esquiva).toBe(0);
    expect((await jog.c('PATCH', `/api/fichas/${f.id}`, { nucleo: 1 })).corpo.ficha.nucleo).toBe(1);
    await jog.c('POST', `/api/campanhas/${c.id}/fichas`, { fichaId: f.id });
    expect((await jog.c('PATCH', `/api/fichas/${f.id}`, { nucleo: 2 })).corpo.ficha.nucleo).toBe(2);

    const doMestre = (await mestre.c('PATCH', `/api/fichas/${f.id}`, { nucleo: 3, manaAtual: 51 })).corpo.ficha;
    expect(doMestre.nucleo).toBe(3);
    expect(doMestre.manaAtual).toBe(51);
    const salva = (await jog.c('PATCH', `/api/fichas/${f.id}`, { pericias: { esquiva: 4 } })).corpo.ficha;
    expect(salva.nucleo).toBe(3);
    expect(salva.pericias.esquiva).toBe(4);
    expect(salva.pericias.medicina).toBe(0);
    const r = (await jog.c('POST', `/api/fichas/${f.id}/rolar`, { atributo: 'pericias.esquiva' })).corpo.rolagem;
    expect(r.rotulo).toBe('Esquiva');
    expect(r.det).toMatch(/^d20 \(\d+\) \+ 4$/);
  });

  it('dono e mestre editam bônus e limites, e nenhum número bloqueia a edição', async () => {
    const { mestre, jog, c, codigo, f } = await mesa();
    await jog.c('POST', `/api/convites/${codigo}/entrar`);
    await jog.c('POST', `/api/campanhas/${c.id}/fichas`, { fichaId: f.id });

    const doDono = (await jog.c('PATCH', `/api/fichas/${f.id}`, { ajustes: { pp: 5 }, limites: { 'corpo.tracao': 3 } })).corpo.ficha;
    expect(doDono.ajustes).toEqual({ vida: 0, mana: 0, ap: 0, pp: 5, limitePericia: 0 });
    expect(doDono.limites).toEqual({ 'corpo.tracao': 3 });

    const doMestre = (await mestre.c('PATCH', `/api/fichas/${f.id}`, { ajustes: { vida: 10, ap: 2, limitePericia: 1 } })).corpo.ficha;
    expect(doMestre.ajustes).toEqual({ vida: 10, mana: 0, ap: 2, pp: 5, limitePericia: 1 });

    /* Passar do limite e dos totais só gera aviso na tela: o valor é salvo. */
    const acima = (await jog.c('PATCH', `/api/fichas/${f.id}`, { corpo: { tracao: 9 }, pericias: { esquiva: 50 } })).corpo.ficha;
    expect(acima.corpo.tracao).toBe(9);
    expect(acima.pericias.esquiva).toBe(50);

    const retirou = (await jog.c('PATCH', `/api/fichas/${f.id}`, { limites: { 'corpo.tracao': null } })).corpo.ficha;
    expect(retirou.limites).toEqual({});
  });

  it('ficha criada ou importada mantém os valores, mas não se torna pública', async () => {
    const { c } = await novaConta('Importa');
    const f = await novaFicha(c, { nucleo: 3, ajustes: { mana: 500, pp: 500 }, limites: { 'corpo.tracao': 1 }, pericias: { esquiva: 90 }, publica: true });
    expect(f.nucleo).toBe(3);
    expect(f.ajustes).toMatchObject({ mana: 500, pp: 500 });
    expect(f.limites).toEqual({ 'corpo.tracao': 1 });
    expect(f.pericias.esquiva).toBe(90);
    expect(f.publica).toBe(false);
  });

  it('o jogador não muda se a ficha é pública: isso continua sendo do mestre', async () => {
    const { c } = await novaConta('Solo');
    const f = await novaFicha(c);
    expect((await c('PATCH', `/api/fichas/${f.id}`, { publica: true })).corpo.ficha.publica).toBe(false);
  });

  it('perícia rola com treino e outros, e o servidor lê os dois da ficha', async () => {
    const { c } = await novaConta('Rolador');
    const f = await novaFicha(c);
    const salva = (await c('PATCH', `/api/fichas/${f.id}`, { pericias: { esquiva: 7 }, periciasOutros: { esquiva: 3 } })).corpo.ficha;
    expect(salva.periciasOutros).toEqual({ esquiva: 3 });
    const { rolagem } = (await c('POST', `/api/fichas/${f.id}/rolar`, { atributo: 'pericias.esquiva', bonus: 500 })).corpo;
    expect(rolagem.det).toMatch(/^d20 \(\d+\) \+ 10$/);
  });

  it('talento ativado soma na rolagem e aparece no nome; talento que a ficha não tem é recusado', async () => {
    const { c } = await novaConta('Ativador');
    const f = await novaFicha(c, { corpo: { tracao: 5 } });
    const url = `/api/fichas/${f.id}/rolar`;
    const ativado = { talento: 'tracao-2', soma: 3, vantagem: 1 };
    const { rolagem } = (await c('POST', url, { atributo: 'pericias.esquiva', ativado })).corpo;
    expect(rolagem.det).toMatch(/^2d20, fica o maior \(\d+, \d+\) \+ 3$/);
    expect(rolagem.rotulo).toMatch(/^Esquiva \+ /);
    expect((await c('POST', url, { atributo: 'pericias.esquiva', ativado: { talento: 'tracao-31', soma: 3 } })).status).toBe(400);
  });

  it('com 15 de Destreza, Esquiva rola 2 d20, fica o maior e soma só a perícia', async () => {
    const { c } = await novaConta('Vantagem');
    const f = await novaFicha(c, { corpo: { destreza: 15 } });
    await c('PATCH', `/api/fichas/${f.id}`, { pericias: { esquiva: 5 } });
    const { rolagem } = (await c('POST', `/api/fichas/${f.id}/rolar`, { atributo: 'pericias.esquiva' })).corpo;
    const [, a, b] = rolagem.det.match(/^2d20, fica o maior \((\d+), (\d+)\) \+ 5$/);
    expect(rolagem.total).toBe(Math.max(Number(a), Number(b)) + 5);
  });

  it('o jogador muda a vida máxima, e o cálculo continua somando', async () => {
    const { jog, c, codigo, f } = await mesa();
    await jog.c('POST', `/api/convites/${codigo}/entrar`);
    await jog.c('POST', `/api/campanhas/${c.id}/fichas`, { fichaId: f.id });
    const url = `/api/fichas/${f.id}`;
    /* 15 + vitalidade 0 × 2, e mais 25 de ajuste. */
    const ajustada = (await jog.c('PATCH', url, { ajustes: { vida: 25 } })).corpo.ficha;
    expect(ajustada.ajustes.vida).toBe(25);
    const comVitalidade = (await jog.c('PATCH', url, { corpo: { vitalidade: 5 } })).corpo.ficha;
    expect(comVitalidade.ajustes.vida).toBe(25);
    expect(comVitalidade.corpo.vitalidade).toBe(5);
    /* A vida atual para no novo máximo: 15 + 5 × 2 + 25 = 50. */
    expect((await jog.c('PATCH', url, { vidaAtual: 9999 })).corpo.ficha.vidaAtual).toBe(50);
  });
});

describe('magias', () => {
  it('são salvas pelo PATCH, limpas pelo servidor, e o colega não as vê', async () => {
    const { jog, intruso, c, codigo, f } = await mesa();
    const magias = [{ id: 'a1', nome: 'Faísca', elemento: 'fogo', custo: 5, alcance: '9 m', duracao: 'Instantânea', descricao: 'Uma faísca.', extra: 'some' }];
    const salva = (await jog.c('PATCH', `/api/fichas/${f.id}`, { magias })).corpo.ficha;
    expect(salva.magias).toHaveLength(1);
    expect(salva.magias[0].nome).toBe('Faísca');
    expect(salva.magias[0].extra).toBeUndefined();
    await intruso.c('POST', `/api/convites/${codigo}/entrar`);
    await jog.c('POST', `/api/convites/${codigo}/entrar`);
    await jog.c('POST', `/api/campanhas/${c.id}/fichas`, { fichaId: f.id });
    expect(JSON.stringify((await intruso.c('GET', `/api/campanhas/${c.id}`)).corpo)).not.toContain('Faísca');
  });

  it('conjurar rola o dano guardado da magia no chat de dados', async () => {
    const a = await novaConta('Maga');
    const f = await novaFicha(a.c, { nome: 'Lia' });
    const magias = [
      { id: 'bola', nome: 'Bola de fogo', custo: 3, dano: '2d6+3' },
      { id: 'luz', nome: 'Luz', custo: 1, dano: '' },
      { id: 'torta', nome: 'Torta', custo: 1, dano: 'muito' },
    ];
    await a.c('PATCH', `/api/fichas/${f.id}`, { magias });
    /* O navegador manda só o id: um dano enviado junto é ignorado. */
    const r = (await a.c('POST', `/api/fichas/${f.id}/rolar`, { magia: 'bola', dano: '100d100' })).corpo.rolagem;
    expect(r.rotulo).toBe('Bola de fogo');
    expect(r.total).toBeGreaterThanOrEqual(5);
    expect(r.total).toBeLessThanOrEqual(15);
    expect(r.det).toMatch(/^2d6 \(\d, \d\) \+ 3$/);
    const chat = (await a.c('GET', `/api/fichas/${f.id}/chat`)).corpo;
    expect(chat.mensagens.map((m: { id: string }) => m.id)).toEqual([r.id]);
    expect((await a.c('POST', `/api/fichas/${f.id}/rolar`, { magia: 'luz' })).status).toBe(400);
    expect((await a.c('POST', `/api/fichas/${f.id}/rolar`, { magia: 'torta' })).status).toBe(400);
    expect((await a.c('POST', `/api/fichas/${f.id}/rolar`, { magia: 'nao-existe' })).status).toBe(400);
    /* Sem perícia, conjurar rola só o dano, como antes. */
    expect(r.dano).toBeNull();
  });

  it('com perícia na habilidade, conjurar rola o acerto pela perícia e o dano juntos', async () => {
    const a = await novaConta('Maga');
    const f = await novaFicha(a.c, { nome: 'Lia' });
    const magias = [
      { id: 'braco', nome: 'Braço de sangue', custo: 2, dano: '2d6', pericias: 'canalizacao magica, Combate' },
      { id: 'escudo', nome: 'Escudo', custo: 1, dano: '', pericias: 'Combate' },
    ];
    await a.c('PATCH', `/api/fichas/${f.id}`, { magias, pericias: { canalizacaoMagica: 4 } });
    const r = (await a.c('POST', `/api/fichas/${f.id}/rolar`, { magia: 'braco' })).corpo.rolagem;
    expect(r.rotulo).toBe('Braço de sangue');
    /* A primeira perícia do campo que existe no sistema, sem ligar para acento e maiúscula. */
    expect(r.det).toMatch(/^d20 \(\d+\) \+ 4$/);
    expect(r.dano.det).toMatch(/^2d6 \(\d, \d\)$/);
    /* Só perícia, sem dano: rola só o acerto. */
    const so = (await a.c('POST', `/api/fichas/${f.id}/rolar`, { magia: 'escudo' })).corpo.rolagem;
    expect(so.det).toMatch(/^d20 \(\d+\)$/);
    expect(so.dano).toBeNull();
  });
});

describe('armas', () => {
  it('a arma ataca pela perícia Combate com o atributo da categoria e rola o dano guardado', async () => {
    const a = await novaConta('Guerreira');
    const f = await novaFicha(a.c, { nome: 'Bia' });
    const arsenal = [
      { id: 'espada', nome: 'Espada', categoria: 'pesada', atributo: 'destreza', dano: '1d8+2' },
      { id: 'pau', nome: 'Pau', categoria: 'leve', dano: 'muito' },
    ];
    const salvo = (await a.c('PATCH', `/api/fichas/${f.id}`, { arsenal, corpo: { tracao: 15 }, pericias: { combate: 3 } })).corpo.ficha;
    expect(salvo.arsenal[0]).toMatchObject({ nome: 'Espada', atributo: 'tracao' });
    const ataque = (await a.c('POST', `/api/fichas/${f.id}/rolar`, { atributo: 'arma.espada' })).corpo.rolagem;
    expect(ataque.rotulo).toBe('Ataque com Espada');
    expect(ataque.det).toMatch(/^2d20, fica o maior \(\d+, \d+\) \+ 3$/);
    /* O ataque já traz o dano: acerto à esquerda, dano à direita, numa rolagem só.
       15 de Tração coleta Força Bruta: o +2 dela soma no +2 da arma. */
    expect(ataque.dano.det).toMatch(/^1d8 \(\d\) \+ 4$/);
    expect(ataque.dano.total).toBeGreaterThanOrEqual(5);
    expect(ataque.dano.total).toBeLessThanOrEqual(12);
    const noChat = (await a.c('GET', `/api/fichas/${f.id}/chat`)).corpo.mensagens.find((m: { id: string }) => m.id === ataque.id);
    expect(noChat.dano).toEqual(ataque.dano);
    /* Dano digitado errado não deixa o ataque sair pela metade. */
    expect((await a.c('POST', `/api/fichas/${f.id}/rolar`, { atributo: 'arma.pau' })).status).toBe(400);
    const dano = (await a.c('POST', `/api/fichas/${f.id}/rolar`, { atributo: 'dano.espada' })).corpo.rolagem;
    expect(dano.rotulo).toBe('Dano de Espada');
    expect(dano.det).toMatch(/^1d8 \(\d\) \+ 4$/);
    expect((await a.c('POST', `/api/fichas/${f.id}/rolar`, { atributo: 'dano.pau' })).status).toBe(400);
    expect((await a.c('POST', `/api/fichas/${f.id}/rolar`, { atributo: 'arma.nao-existe' })).status).toBe(400);
    const resumo = (await a.c('GET', `/api/fichas/${f.id}/resumo`)).corpo;
    expect(resumo.acoes.filter((x: { categoria: string }) => x.categoria === 'Armas').map((x: { id: string }) => x.id)).toEqual(['arma.espada', 'dano.espada', 'arma.pau', 'dano.pau']);
  });
});

describe('talentos', () => {
  it('o +2 de Controle Corporal sai na rolagem de Acrobacia feita no servidor', async () => {
    const a = await novaConta('Acrobata');
    const f = await novaFicha(a.c, { pericias: { acrobacia: 3 } });
    const sem = (await a.c('POST', `/api/fichas/${f.id}/rolar`, { atributo: 'pericias.acrobacia' })).corpo.rolagem;
    expect(sem.det).toMatch(/^d20 \(\d+\) \+ 3$/);
    await a.c('PATCH', `/api/fichas/${f.id}`, { corpo: { destreza: 1 } });
    const com = (await a.c('POST', `/api/fichas/${f.id}/rolar`, { atributo: 'pericias.acrobacia' })).corpo.rolagem;
    expect(com.det).toMatch(/^d20 \(\d+\) \+ 5$/);
  });
});

describe('resumo da ficha', () => {
  it('o dono e o mestre leem; o colega e quem está fora não leem', async () => {
    const { mestre, jog, intruso, c, codigo } = await mesa();
    const colega = await novaConta('Colega');
    await jog.c('POST', `/api/convites/${codigo}/entrar`);
    await colega.c('POST', `/api/convites/${codigo}/entrar`);
    const f = await novaFicha(jog.c, { nome: 'Rael', corpo: { vitalidade: 5, destreza: 7 } });
    await jog.c('POST', `/api/campanhas/${c.id}/fichas`, { fichaId: f.id });
    const r = await jog.c('GET', `/api/fichas/${f.id}/resumo`);
    expect(r.status).toBe(200);
    expect(r.corpo.nome).toBe('Rael');
    expect(r.corpo.recursos[0]).toEqual({ id: 'vida', rotulo: 'Vida', atual: 25, max: 25 });
    /* Sem elemento adicionado, os cinco elementos base não viram rolagem. Sem arma no arsenal, nenhuma arma vira. */
    expect(r.corpo.acoes).toHaveLength(64);
    expect(r.corpo.acoes.find((a: { id: string }) => a.id === 'corpo.destreza').expressao).toBe('1d20');
    expect((await mestre.c('GET', `/api/fichas/${f.id}/resumo`)).status).toBe(200);
    expect((await colega.c('GET', `/api/fichas/${f.id}/resumo`)).status).toBe(404);
    expect((await intruso.c('GET', `/api/fichas/${f.id}/resumo`)).status).toBe(404);
  });

  it('a integração antiga saiu do site', async () => {
    const { c } = await novaConta('Sem chaves');
    const f = await novaFicha(c);
    expect((await c('POST', `/api/fichas/${f.id}/chaves`, { rotulo: 'x' })).status).toBe(404);
    expect((await c('GET', `/api/integracao/fichas/${f.id}/resumo`)).status).toBe(404);
    expect((await fetch(`${base}/embutido/fichas/${f.id}`)).status).toBe(404);
  });

  it('nenhuma página entra em iframe', async () => {
    for (const caminho of ['/entrar', '/fichas', '/api/conta']) {
      const politica = (await fetch(base + caminho, { redirect: 'manual' })).headers.get('content-security-policy');
      expect(politica, caminho).toContain("frame-ancestors 'none'");
    }
  });
});

describe('chat de dados', () => {
  it('rolagem de ficha fora de campanha fica salva e só o dono vê', async () => {
    const a = await novaConta('Ana'), b = await novaConta('Bia');
    const f = await novaFicha(a.c, { nome: 'Solo' });
    const r = (await a.c('POST', `/api/fichas/${f.id}/rolar`, { lados: 20, bonus: 2 })).corpo.rolagem;
    const chat = (await a.c('GET', `/api/fichas/${f.id}/chat`)).corpo;
    expect(chat.mensagens.map((m: { id: string }) => m.id)).toEqual([r.id]);
    expect(chat.mensagens[0].minha).toBe(true);
    expect((await b.c('GET', `/api/fichas/${f.id}/chat`)).status).toBe(404);
    expect((await cliente()('GET', `/api/fichas/${f.id}/chat`)).status).toBe(401);
  });

  it('o chat da campanha é de todos os membros e fechado para quem está fora', async () => {
    const { mestre, jog, intruso, c, codigo, f } = await mesa();
    await jog.c('POST', `/api/convites/${codigo}/entrar`);
    await jog.c('POST', `/api/campanhas/${c.id}/fichas`, { fichaId: f.id });
    await jog.c('POST', `/api/fichas/${f.id}/rolar`, { lados: 20 });
    await mestre.c('POST', `/api/campanhas/${c.id}/rolar`, { lados: 6, bonus: 1 });
    const visao = (await jog.c('GET', `/api/campanhas/${c.id}/chat`)).corpo.mensagens;
    expect(visao.map((m: { autor: string; minha: boolean }) => [m.autor, m.minha])).toEqual([['Kael', true], ['Mestre', false]]);
    const doMestre = (await mestre.c('GET', `/api/campanhas/${c.id}/chat`)).corpo.mensagens;
    expect(doMestre.map((m: { minha: boolean }) => m.minha)).toEqual([false, true]);
    expect(JSON.stringify(doMestre)).not.toContain('usuarioId');
    expect((await intruso.c('GET', `/api/campanhas/${c.id}/chat`)).status).toBe(404);
    /* Depois de removido, o jogador perde o chat. */
    await mestre.c('DELETE', `/api/campanhas/${c.id}/membros/${jog.id}`);
    expect((await jog.c('GET', `/api/campanhas/${c.id}/chat`)).status).toBe(404);
  });

  it('o banner da conta aparece nas rolagens para quem vê o chat, e só para quem vê', async () => {
    const { mestre, jog, intruso, c, codigo, f } = await mesa();
    await jog.c('POST', `/api/convites/${codigo}/entrar`);
    await jog.c('POST', `/api/campanhas/${c.id}/fichas`, { fichaId: f.id });
    expect((await jog.c('GET', '/api/conta')).corpo.usuario.bannerV).toBe(0);
    expect((await jog.c('POST', '/api/conta/banner', { banner: 'data:text/html;base64,PHNjcmlwdD4=' })).status).toBe(400);
    expect((await jog.c('POST', '/api/conta/banner', {})).status).toBe(400);
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
    const salvo = (await jog.c('POST', '/api/conta/banner', { banner: png })).corpo.usuario;
    expect(salvo.bannerV).toBeGreaterThan(0);
    expect((await jog.c('GET', '/api/conta')).corpo.usuario.bannerV).toBe(salvo.bannerV);
    expect((await jog.c('GET', '/api/conta/banner')).status).toBe(200);

    const r = (await jog.c('POST', `/api/fichas/${f.id}/rolar`, { lados: 20 })).corpo.rolagem;
    expect(r.bannerV).toBe(salvo.bannerV);
    await mestre.c('POST', `/api/campanhas/${c.id}/rolar`, { lados: 6 });
    const visao = (await mestre.c('GET', `/api/campanhas/${c.id}/chat`)).corpo.mensagens;
    expect(visao.map((m: { bannerV: number }) => m.bannerV)).toEqual([salvo.bannerV, 0]);
    expect(JSON.stringify(visao)).not.toContain('base64');
    expect((await mestre.c('GET', `/api/rolagens/${r.id}/banner`)).status).toBe(200);
    expect((await intruso.c('GET', `/api/rolagens/${r.id}/banner`)).status).toBe(404);
    expect((await mestre.c('GET', `/api/rolagens/${visao[1].id}/banner`)).status).toBe(404);

    /* Remover tira o banner de todas as rolagens, inclusive das antigas. */
    expect((await jog.c('DELETE', '/api/conta/banner')).corpo.usuario.bannerV).toBe(0);
    const depois = (await mestre.c('GET', `/api/campanhas/${c.id}/chat`)).corpo.mensagens;
    expect(depois[0].bannerV).toBe(0);
    expect((await mestre.c('GET', `/api/rolagens/${r.id}/banner`)).status).toBe(404);
  });

  it('o banner de uma rolagem solo só abre para o dono', async () => {
    const a = await novaConta(), b = await novaConta();
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
    await a.c('POST', '/api/conta/banner', { banner: png });
    const f = await novaFicha(a.c);
    const r = (await a.c('POST', `/api/fichas/${f.id}/rolar`, { lados: 20 })).corpo.rolagem;
    expect((await a.c('GET', `/api/rolagens/${r.id}/banner`)).status).toBe(200);
    expect((await b.c('GET', `/api/rolagens/${r.id}/banner`)).status).toBe(404);
  });

  it('rolagem sem bônus no pedido soma 0, e não o mínimo', async () => {
    const { c } = await novaConta();
    const f = await novaFicha(c);
    const r = (await c('POST', `/api/fichas/${f.id}/rolar`, { lados: 6 })).corpo.rolagem;
    expect(r.total).toBeGreaterThanOrEqual(1);
    expect(r.total).toBeLessThanOrEqual(6);
  });

  it('cada ícone de dado tem um dono só, e todos veem o ícone de quem rolou', async () => {
    const { mestre, jog, c, codigo, f } = await mesa();
    await jog.c('POST', `/api/convites/${codigo}/entrar`);
    await jog.c('POST', `/api/campanhas/${c.id}/fichas`, { fichaId: f.id });
    expect((await jog.c('GET', '/api/conta')).corpo.usuario.estiloDado).toBeNull();
    expect((await jog.c('PATCH', '/api/conta/estilo-dado', { estilo: 'nao-existe' })).status).toBe(400);
    expect((await jog.c('PATCH', '/api/conta/estilo-dado', { estilo: 'diabo' })).corpo.usuario.estiloDado).toBe('diabo');
    /* Escolher de novo o próprio ícone não é conflito. */
    expect((await jog.c('PATCH', '/api/conta/estilo-dado', { estilo: 'diabo' })).status).toBe(200);
    const recusado = await mestre.c('PATCH', '/api/conta/estilo-dado', { estilo: 'diabo' });
    expect(recusado.status).toBe(409);
    expect(recusado.corpo.erro).toMatch(/outra pessoa/);
    const lista = (await mestre.c('GET', '/api/conta/estilos-dado')).corpo;
    expect(lista).toEqual({ meu: null, ocupados: expect.arrayContaining(['diabo']), exclusivos: [] });
    expect(JSON.stringify(lista)).not.toContain(jog.id);
    expect((await jog.c('GET', '/api/conta/estilos-dado')).corpo.ocupados).not.toContain('diabo');

    const r = (await jog.c('POST', `/api/fichas/${f.id}/rolar`, { lados: 20 })).corpo.rolagem;
    expect(r.estilo).toBe('diabo');
    await mestre.c('POST', `/api/campanhas/${c.id}/rolar`, { lados: 6 });
    const visao = (await mestre.c('GET', `/api/campanhas/${c.id}/chat`)).corpo.mensagens;
    expect(visao.map((m: { estilo: string | null }) => m.estilo)).toEqual(['diabo', null]);

    /* Quem larga o ícone o libera para os outros. */
    expect((await jog.c('PATCH', '/api/conta/estilo-dado', { estilo: null })).corpo.usuario.estiloDado).toBeNull();
    expect((await mestre.c('PATCH', '/api/conta/estilo-dado', { estilo: 'diabo' })).status).toBe(200);
  });

  it('o ícone exclusivo só pode ser escolhido pela conta dona, e a rolagem diz se é de combate', async () => {
    const outra = await novaConta();
    /* O servidor recusa, mesmo pedindo direto pela API: esconder na tela não basta. */
    const recusado = await outra.c('PATCH', '/api/conta/estilo-dado', { estilo: 'engrenagem' });
    expect(recusado.status).toBe(403);
    expect(recusado.corpo.erro).toMatch(/exclusivo/);
    expect((await outra.c('GET', '/api/conta/estilos-dado')).corpo.exclusivos).toEqual([]);

    const dono = cliente();
    /* O e-mail vale sem diferença de maiúsculas. */
    expect((await dono('POST', '/api/conta/cadastro', { nome: 'Dono', email: 'CaioBlackStar@gmail.com', senha: 'senha-forte-1' })).status).toBe(201);
    expect((await dono('GET', '/api/conta/estilos-dado')).corpo.exclusivos).toEqual(['engrenagem']);
    expect((await dono('PATCH', '/api/conta/estilo-dado', { estilo: 'engrenagem' })).corpo.usuario.estiloDado).toBe('engrenagem');

    const f = await novaFicha(dono);
    const esquiva = (await dono('POST', `/api/fichas/${f.id}/rolar`, { atributo: 'pericias.esquiva' })).corpo.rolagem;
    expect(esquiva).toMatchObject({ estilo: 'engrenagem', combate: true });
    expect((await dono('POST', `/api/fichas/${f.id}/rolar`, { atributo: 'pericias.historia' })).corpo.rolagem.combate).toBe(false);
    /* O dado puro do chat também conta. */
    expect((await dono('POST', `/api/fichas/${f.id}/rolar`, { lados: 20 })).corpo.rolagem.combate).toBe(true);
    /* A marca fica gravada: o histórico mostra o raio no dado também depois de recarregar. */
    const chat = (await dono('GET', `/api/fichas/${f.id}/chat`)).corpo.mensagens;
    expect(chat.map((m: { combate: boolean }) => m.combate)).toEqual([true, false, true]);
  });

  it('temas: a conta guarda o geral e o de cada ficha, e só aceita tema da lista e ficha acessível', async () => {
    const { c } = await novaConta('Temas'), outro = await novaConta('Outro');
    expect((await c('GET', '/api/conta/temas')).corpo.temas).toBeNull();
    const f = await novaFicha(c, { nome: 'Luz' }), alheia = await novaFicha(outro.c, { nome: 'Sombra' });
    expect((await c('PATCH', '/api/conta/tema', { tema: 'vinho' })).status).toBe(200);
    expect((await c('PATCH', '/api/conta/tema', { tema: 'pervinca', fichaId: f.id })).status).toBe(200);
    expect((await c('GET', '/api/conta/temas')).corpo.temas).toEqual({ geral: 'vinho', fichas: { [f.id]: 'pervinca' } });
    /* Tema antigo, que saiu da lista, e ficha de outra conta são recusados. */
    expect((await c('PATCH', '/api/conta/tema', { tema: 'laranja' })).status).toBe(400);
    expect((await c('PATCH', '/api/conta/tema', { tema: 'vinho', fichaId: alheia.id })).status).toBe(404);
    /* Apagar a ficha tira o tema dela na próxima gravação; null volta ao tema geral. */
    await c('DELETE', `/api/fichas/${f.id}`);
    const g = await novaFicha(c, { nome: 'Outra' });
    await c('PATCH', '/api/conta/tema', { tema: 'dourado', fichaId: g.id });
    expect((await c('GET', '/api/conta/temas')).corpo.temas).toEqual({ geral: 'vinho', fichas: { [g.id]: 'dourado' } });
    await c('PATCH', '/api/conta/tema', { tema: null, fichaId: g.id });
    expect((await c('GET', '/api/conta/temas')).corpo.temas).toEqual({ geral: 'vinho', fichas: {} });
  });

  it('dualidade: o primeiro clique clona a ficha, e alternar troca as duas na campanha, só para a conta dona e o mestre', async () => {
    const { mestre, jog, c, codigo } = await mesa();
    await jog.c('POST', `/api/convites/${codigo}/entrar`);
    /* Outra conta não vê o recurso nem consegue criar a segunda personalidade. */
    const fj = await novaFicha(jog.c, { nome: 'Comum' });
    expect((await jog.c('GET', `/api/fichas/${fj.id}`)).corpo.ficha.contexto.dualidade).toBeUndefined();
    expect((await jog.c('POST', `/api/fichas/${fj.id}/dualidade/alternar`)).status).toBe(404);

    /* A conta dona já foi criada no teste do ícone exclusivo. */
    const dono = cliente();
    expect((await dono('POST', '/api/conta/entrar', { email: 'caioblackstar@gmail.com', senha: 'senha-forte-1' })).status).toBe(200);
    expect((await dono('POST', `/api/convites/${codigo}/entrar`)).status).toBe(200);
    const a = await novaFicha(dono, { nome: 'Luz', pericias: { bloqueio: 3 } });
    await dono('POST', `/api/campanhas/${c.id}/fichas`, { fichaId: a.id });
    expect((await dono('GET', `/api/fichas/${a.id}`)).corpo.ficha.contexto.dualidade).toEqual({ outra: null });
    /* Antes de existir a segunda, o mestre nem vê o botão e não pode criá-la. */
    expect((await mestre.c('GET', `/api/fichas/${a.id}`)).corpo.ficha.contexto.dualidade).toBeUndefined();
    expect((await mestre.c('POST', `/api/fichas/${a.id}/dualidade/alternar`)).status).toBe(404);

    const nomes = async () => (await jog.c('GET', `/api/campanhas/${c.id}`)).corpo.fichas.map((f: { id: string }) => f.id);
    const { id: bId } = (await dono('POST', `/api/fichas/${a.id}/dualidade/alternar`)).corpo;
    expect(bId).not.toBe(a.id);
    const b = (await dono('GET', `/api/fichas/${bId}`)).corpo.ficha;
    expect(b).toMatchObject({ nome: 'Luz', campanhaId: c.id, pericias: { bloqueio: 3 } });
    expect(b.contexto.dualidade.outra.id).toBe(a.id);
    expect(await nomes()).toContain(bId);
    expect(await nomes()).not.toContain(a.id);

    /* A cópia é editada à parte. */
    await dono('PATCH', `/api/fichas/${bId}`, { nome: 'Sombra' });
    expect((await dono('GET', `/api/fichas/${a.id}`)).corpo.ficha.nome).toBe('Luz');

    /* O mestre vê e alterna; o colega de mesa não. Alternar de novo não cria outra cópia. */
    expect((await mestre.c('GET', `/api/fichas/${bId}`)).corpo.ficha.contexto.dualidade).toEqual({ outra: { id: a.id, nome: 'Luz' } });
    expect((await jog.c('POST', `/api/fichas/${bId}/dualidade/alternar`)).status).toBe(404);
    expect((await mestre.c('POST', `/api/fichas/${bId}/dualidade/alternar`)).corpo).toEqual({ id: a.id });
    expect(await nomes()).toContain(a.id);
    expect(await nomes()).not.toContain(bId);
    expect((await dono('POST', `/api/fichas/${a.id}/dualidade/alternar`)).corpo).toEqual({ id: bId });

    /* Apagar uma desfaz a ligação, e o próximo clique cria uma cópia nova. */
    await dono('DELETE', `/api/campanhas/${c.id}/fichas/${bId}`);
    await dono('DELETE', `/api/fichas/${bId}`);
    expect((await dono('GET', `/api/fichas/${a.id}`)).corpo.ficha.contexto.dualidade).toEqual({ outra: null });
  });

  it('histórico da ficha e da campanha não se misturam quando a ficha muda de lugar', async () => {
    const { jog, c, codigo, f } = await mesa();
    await jog.c('POST', `/api/convites/${codigo}/entrar`);
    await jog.c('POST', `/api/fichas/${f.id}/rolar`, { lados: 4 });
    await jog.c('POST', `/api/campanhas/${c.id}/fichas`, { fichaId: f.id });
    await jog.c('POST', `/api/fichas/${f.id}/rolar`, { lados: 8 });
    const daMesa = (await jog.c('GET', `/api/campanhas/${c.id}/chat`)).corpo.mensagens;
    expect(daMesa).toHaveLength(1);
    expect(daMesa[0].det).toMatch(/^d8 /);
    const soDela = (await jog.c('GET', `/api/fichas/${f.id}/chat`)).corpo.mensagens;
    expect(soDela).toHaveLength(1);
    expect(soDela[0].det).toMatch(/^d4 /);
  });

  it('entrega 50 por vez, em ordem, pagina sem repetir e guarda só as 500 mais recentes', async () => {
    const a = await novaConta();
    const f = await novaFicha(a.c, { nome: 'Muitas' });
    const criadas: string[] = [];
    for (let i = 0; i < 505; i++) criadas.push((await a.c('POST', `/api/fichas/${f.id}/rolar`, { lados: 20 })).corpo.rolagem.id);

    const url = `/api/fichas/${f.id}/chat`;
    const lidas: { id: string; em: number }[] = [];
    let pagina = (await a.c('GET', url)).corpo;
    expect(pagina.mensagens).toHaveLength(50);
    expect(pagina.temMais).toBe(true);
    lidas.unshift(...pagina.mensagens);
    while (pagina.temMais) {
      pagina = (await a.c('GET', `${url}?antes=${lidas[0].em}_${lidas[0].id}`)).corpo;
      lidas.unshift(...pagina.mensagens);
    }
    expect(lidas).toHaveLength(500);
    expect(new Set(lidas.map(m => m.id)).size).toBe(500);
    expect(lidas.every((m, i) => i === 0 || lidas[i - 1].em <= m.em)).toBe(true);
    /* As 500 mais recentes, exatamente. */
    expect(new Set(lidas.map(m => m.id))).toEqual(new Set(criadas.slice(5)));
    expect((await a.c('GET', `${url}?antes=lixo`)).status).toBe(400);
  }, 90000);

  it('apagar a ficha leva o histórico só dela, mas não o que já foi para a mesa', async () => {
    const { mestre, jog, c, codigo, f } = await mesa();
    await jog.c('POST', `/api/convites/${codigo}/entrar`);
    await jog.c('POST', `/api/campanhas/${c.id}/fichas`, { fichaId: f.id });
    await jog.c('POST', `/api/fichas/${f.id}/rolar`, { lados: 20 });
    expect((await jog.c('DELETE', `/api/fichas/${f.id}`)).status).toBe(200);
    const log = (await mestre.c('GET', `/api/campanhas/${c.id}/chat`)).corpo.mensagens;
    expect(log).toHaveLength(1);
    expect(log[0].autor).toBe('Kael');
    expect(log[0].fotoV).toBe(0);
  });

  it('excluir a conta apaga o nome da pessoa do histórico da mesa', async () => {
    const { mestre, jog, c, codigo } = await mesa();
    await jog.c('POST', `/api/convites/${codigo}/entrar`);
    await jog.c('POST', `/api/campanhas/${c.id}/rolar`, { lados: 20 });
    expect((await mestre.c('GET', `/api/campanhas/${c.id}/chat`)).corpo.mensagens[0].autor).toBe('Jogador');
    expect((await jog.c('DELETE', '/api/conta', { senha: 'senha-forte-1' })).status).toBe(200);
    const log = (await mestre.c('GET', `/api/campanhas/${c.id}/chat`)).corpo.mensagens;
    expect(log[0].autor).toBe('Conta removida');
    expect(log[0].minha).toBe(false);
  });
});
