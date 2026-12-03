import { acoesDeRolagem, expressaoDaRolagem, lerAcao, lerRolagem, ativarNoTeste } from '../lib/resumoFicha';
import { describe, expect, it } from 'vitest';
import * as R from '../lib/regras';
import { ARVORES, EFEITOS, TALENTO_POR_ID } from '../lib/talentos';

describe('regras do sistema', () => {
  it('vida usa vitalidade, não tração', () => {
    const f = R.normalizar({ corpo: { vitalidade: 8, tracao: 3 } });
    expect(R.vidaMax(f)).toBe(31);
  });

  /* Com 5 ou mais de Determinação, a ficha coleta Núcleo Expandido: +10 de mana em todos os testes de mana abaixo. */
  it('mana usa o multiplicador fixo, e o tier gravado em fichas antigas é ignorado', () => {
    expect(R.manaMax(R.normalizar({ mente: { onipotencia: 4 } }))).toBe(38);
    expect(R.manaMax(R.normalizar({ mente: { onipotencia: 7 } }))).toBe(54);
    expect(R.manaMax(R.normalizar({ mente: { onipotencia: 7 }, tier: 3 }))).toBe(54);
    expect(R.manaMax(R.normalizar({ mente: { onipotencia: 10 } }))).toBe(60);
  });

  it('estágios de fadiga nos limites do PDF', () => {
    expect([0, 19, 20, 59, 60, 98, 99, 100].map(p => R.estagio(p).min)).toEqual([0, 0, 20, 40, 60, 80, 99, 100]);
  });

  it('fim de cena reduz a mana total de forma permanente e acumulada', () => {
    const f = R.normalizar({ mente: { onipotencia: 7 }, fadiga: 60 });
    expect(f.manaAtual).toBe(54);
    expect(R.aplicarFimDeCena(f).perda).toBe(5);
    expect(R.manaMax(f)).toBe(49);
    expect(f.manaAtual).toBe(49);
    expect(R.aplicarFimDeCena(f).perda).toBe(4); // 10% de 49, para baixo
    expect(R.manaMax(f)).toBe(45);
  });

  it('fim de cena mantém a mana atual quando ela já está abaixo do novo total', () => {
    const f = R.normalizar({ mente: { onipotencia: 7 }, fadiga: 99, manaAtual: 10 });
    expect(R.aplicarFimDeCena(f).perda).toBe(27);
    expect(R.manaMax(f)).toBe(27);
    expect(f.manaAtual).toBe(10);
  });

  it('não perde mana abaixo de 60% nem em 100%', () => {
    expect(R.perdaDeCena(R.normalizar({ mente: { onipotencia: 7 }, fadiga: 59 }))).toBe(0);
    expect(R.perdaDeCena(R.normalizar({ mente: { onipotencia: 7 }, fadiga: 100 }))).toBe(0);
  });

  it('arma leve ataca com Destreza, pesada com Tração e média com o atributo escolhido, sempre pela perícia Combate', () => {
    const f = R.normalizar({
      corpo: { destreza: 15, tracao: 30 }, pericias: { combate: 4 }, periciasOutros: { combate: 1 },
      arsenal: [
        { id: 'adaga', nome: 'Adaga', categoria: 'leve', atributo: 'tracao', dano: '1d4' },
        { id: 'machado', nome: 'Machado', categoria: 'pesada', atributo: 'destreza', dano: '' },
        { id: 'rapieira', nome: 'Rapieira', categoria: 'media', atributo: 'destreza', dano: '1d8+2' },
        { id: 'maca', nome: '', categoria: 'media', atributo: 'tracao' },
        { id: 'adaga', nome: 'Repetida', categoria: 'xyz' },
      ],
    });
    /* O atributo guardado segue a categoria: uma ficha editada não muda a regra. */
    expect(f.arsenal.map(a => a.atributo)).toEqual(['destreza', 'tracao', 'destreza', 'tracao', 'destreza']);
    expect(f.arsenal[4]).toMatchObject({ categoria: 'leve' });
    expect(f.arsenal[4]!.id).not.toBe('adaga');
    /* O ataque traz o dano da arma, para acerto e dano saírem na mesma rolagem. */
    /* Com 30 de Tração, Força Bruta (+2) e Potência Física (+1 dado) já entram no dano. */
    expect(lerRolagem(f, 'arma.adaga')).toEqual({ rotulo: 'Ataque com Adaga', nome: 'Adaga', expressao: '2d20kh1+5', livre: false, dano: '2d4+2' });
    expect(lerRolagem(f, 'arma.machado')!.expressao).toBe('3d20kh1+5');
    expect(lerRolagem(f, 'arma.rapieira')!.expressao).toBe('2d20kh1+5');
    expect(lerRolagem(f, 'arma.maca')).toMatchObject({ rotulo: 'Ataque com Arma sem nome', expressao: '3d20kh1+5' });
    expect(lerRolagem(f, 'dano.rapieira')).toEqual({ rotulo: 'Dano de Rapieira', nome: 'Rapieira', expressao: '2d8+2+2', livre: true });
    expect(lerRolagem(f, 'dano.machado')).toBeNull();
    expect(lerRolagem(f, 'arma.nao-existe')).toBeNull();
    expect(lerRolagem(f, 'corpo.destreza')).toMatchObject({ expressao: '2d20kh1', livre: false });
  });

  it('na mesa, as armas da ficha tomam o lugar das linhas de armas leves, médias e pesadas', () => {
    const f = R.normalizar({ armas: { leves: 6 }, arsenal: [{ id: 'arco', nome: 'Arco', categoria: 'leve', dano: '1d6' }, { id: 'clava', nome: 'Clava', categoria: 'pesada' }] });
    const armas = acoesDeRolagem(f).filter(a => a.categoria === 'Armas');
    expect(armas.map(a => [a.id, a.rotulo, a.expressao])).toEqual([
      /* 6 em Armas leves coleta Ataque Relâmpago: +2 no ataque com arma leve. */
      ['arma.arco', 'Ataque com Arco', '1d20+2'], ['dano.arco', 'Dano de Arco', '1d6'], ['arma.clava', 'Ataque com Clava', '1d20'],
    ]);
    expect(acoesDeRolagem(f).some(a => a.id.startsWith('armas.'))).toBe(false);
  });

  it('quem está no máximo acompanha o novo máximo; quem está abaixo fica onde está', () => {
    const cheio = R.normalizar({ corpo: { vitalidade: 5 } });
    const [vA, mA] = [R.vidaMax(cheio), R.manaMax(cheio)];
    cheio.corpo.vitalidade = 8;
    R.acompanharMaximos(cheio, vA, mA);
    expect(cheio.vidaAtual).toBe(31);
    const ferido = R.normalizar({ corpo: { vitalidade: 5 }, vidaAtual: 10 });
    ferido.corpo.vitalidade = 8;
    R.acompanharMaximos(ferido, vA, mA);
    expect(ferido.vidaAtual).toBe(10);
  });

  it('núcleo acumula mana, gasto universal e AP dos estágios alcançados, e não dá vida nem PP', () => {
    expect(R.bonusNucleo(0)).toEqual({ mana: 0, gasto: 0, ap: 0 });
    expect(R.bonusNucleo(3)).toEqual({ mana: 7, gasto: 2, ap: 24 });
    expect(R.bonusNucleo(12)).toEqual({ mana: 108, gasto: 20, ap: 189 });
    expect(R.apTotal(R.normalizar({ nucleo: 0 }))).toBe(25);
    expect(R.apTotal(R.normalizar({ nucleo: 3, ajustes: { ap: 1 } }))).toBe(50);
    expect(R.apTotal(R.normalizar({ nucleo: 12 }))).toBe(214);
    expect(R.ppTotal(R.normalizar({ nucleo: 12 }))).toBe(20);
    expect(R.vidaMax(R.normalizar({ corpo: { vitalidade: 5 }, nucleo: 12 }))).toBe(25);
    expect(R.manaMax(R.normalizar({ mente: { onipotencia: 7 }, nucleo: 3 }))).toBe(61);
  });

  it('ficha antiga, sem núcleo nem perícias, continua com a mesma mana', () => {
    expect(R.manaMax({ mente: { onipotencia: 7 }, manaPerdida: 0 } as unknown as R.DadosFicha)).toBe(54);
    const f = R.normalizar({ mente: { onipotencia: 7 }, manaAtual: 44 });
    expect(f.nucleo).toBe(0);
    expect(Object.keys(f.pericias)).toHaveLength(58);
    expect(f.pericias.sorte).toBe(0);
    expect(f.manaAtual).toBe(44);
  });

  it('perícias somam os PP usados e o estágio do núcleo respeita o limite', () => {
    expect(R.ppGastos(R.normalizar({ pericias: { esquiva: 3, medicina: 2, inventada: 50 } }))).toBe(5);
    expect(R.normalizar({ nucleo: 99 }).nucleo).toBe(12);
  });

  it('cada 15 pontos no atributo dão 1 dado de vantagem', () => {
    const faixas: [number, number][] = [[0, 0], [14, 0], [15, 1], [29, 1], [30, 2], [999, 66]];
    for (const [pontos, vantagem] of faixas) expect(R.vantagemDaRolagem(R.normalizar({ corpo: { destreza: pontos } }), 'corpo', 'destreza')).toBe(vantagem);
    expect(expressaoDaRolagem(7)).toBe('1d20+7');
    expect(expressaoDaRolagem(0)).toBe('1d20');
    expect(expressaoDaRolagem(5, 1)).toBe('2d20kh1+5');
    expect(expressaoDaRolagem(0, 2)).toBe('3d20kh1');
  });

  it('exemplo do sistema: 15 de Destreza e 5 de Esquiva rolam com 1 de vantagem e somam 5', () => {
    const f = R.normalizar({ corpo: { destreza: 15 }, pericias: { esquiva: 5, aparar: 5, sorte: 5 } });
    expect(lerAcao(f, 'pericias.esquiva')).toMatchObject({ valor: 5, vantagem: 1 });
    /* Aparar é de Tração, e o valor do atributo não soma na perícia. */
    expect(lerAcao(f, 'pericias.aparar')).toMatchObject({ valor: 5, vantagem: 0 });
    /* Sorte não tem atributo definido. */
    expect(lerAcao(f, 'pericias.sorte')).toMatchObject({ valor: 5, vantagem: 0 });
  });

  it('Bloqueio fica em Combate, usa Tração e rola com a vantagem dela', () => {
    const combate = R.PERICIAS.find(c => c.categoria === 'Combate')!.itens.map(([k]) => k);
    expect(combate).toContain('bloqueio');
    /* Ficha antiga, sem a chave, recebe 0 sem migração. */
    expect(R.normalizar({}).pericias.bloqueio).toBe(0);
    const f = R.normalizar({ corpo: { tracao: 15 }, pericias: { bloqueio: 4 } });
    expect(lerAcao(f, 'pericias.bloqueio')).toMatchObject({ valor: 4, vantagem: 1 });
  });

  it('rolar o próprio atributo tem a vantagem dele, sem somar o valor', () => {
    const f = R.normalizar({ corpo: { destreza: 15, tracao: 7 } });
    expect(lerAcao(f, 'corpo.destreza')).toMatchObject({ valor: 0, vantagem: 1 });
    expect(lerAcao(f, 'corpo.tracao')).toMatchObject({ valor: 0, vantagem: 0 });
    expect(acoesDeRolagem(f).find(a => a.id === 'corpo.destreza')!.expressao).toBe('2d20kh1');
    expect(acoesDeRolagem(f).find(a => a.id === 'corpo.tracao')!.expressao).toBe('1d20');
  });

  it('armas e elementos têm vantagem a cada 15 e somam 1/3 do valor, para baixo', () => {
    const lava = { id: 'e1', nome: 'Lava', tipo: 'fusao', origens: ['fogo', 'terra'], valor: 31 };
    const f = R.normalizar({ corpo: { destreza: 45 }, elementos: { fogo: 15 }, armas: { leves: 4, medias: 2 }, elementosCriados: [lava] });
    expect(lerAcao(f, 'elementos.fogo')).toMatchObject({ valor: 5, vantagem: 1 });
    expect(lerAcao(f, 'armas.leves')).toMatchObject({ valor: 1, vantagem: 0 });
    expect(lerAcao(f, 'armas.medias')).toMatchObject({ valor: 0, vantagem: 0 });
    expect(lerAcao(f, 'criados.e1')).toMatchObject({ valor: 10, vantagem: 2 });
    expect(acoesDeRolagem(R.normalizar({ ...f, elementosAtivos: ['fogo'] })).find(a => a.id === 'elementos.fogo')!.expressao).toBe('2d20kh1+5');
    expect(acoesDeRolagem(f).find(a => a.id === 'criados.e1')!.expressao).toBe('3d20kh1+10');
  });

  it('toda perícia tem descrição', () => {
    for (const [, , descricao] of R.GRUPOS.pericias) expect(descricao).not.toBe('');
  });

  it('ajuste do mestre fica por cima da fórmula e a perda de cena continua valendo', () => {
    const f = R.normalizar({ corpo: { vitalidade: 5 }, mente: { onipotencia: 7 }, fadiga: 60, ajustes: { vida: 15, mana: 10, sp: 5 } });
    expect(R.vidaMax(f)).toBe(40);
    f.corpo.vitalidade = 6;
    expect(R.vidaMax(f)).toBe(42);
    expect(R.manaMax(f)).toBe(64);
    expect(R.aplicarFimDeCena(f).perda).toBe(6);
    expect(R.manaMax(f)).toBe(58);
    /* Ficha gravada antes da troca de nome: o bônus de SP vira bônus de PP. */
    expect(R.ppTotal(f)).toBe(25);
  });

  it('a ficha começa com 25 AP e 20 PP, e atributos, armas e elementos dividem os AP', () => {
    const vazia = R.normalizar({});
    expect(R.apTotal(vazia)).toBe(25);
    expect(R.ppTotal(vazia)).toBe(20);
    expect(R.apGastos(vazia)).toBe(0);
    const f = R.normalizar({
      corpo: { tracao: 2 }, mente: { encanto: 3 }, armas: { leves: 4 }, elementos: { fogo: 5 }, pericias: { esquiva: 9 },
      elementosCriados: [{ id: 'e1', nome: 'Lava', tipo: 'variacao', origens: ['fogo'], valor: 6 }],
      ajustes: { ap: 10, pp: -30 },
    });
    expect(R.apGastos(f)).toBe(20);
    expect(R.apTotal(f)).toBe(35);
    expect(R.ppTotal(f)).toBe(0);
  });

  it('toda perícia tem limite: o dela ou o geral, e os demais itens só se definido', () => {
    const f = R.normalizar({ limites: { 'pericias.aparar': 8, 'corpo.tracao': 3 }, ajustes: { limitePericia: 2 } });
    expect(R.limiteDoItem(R.normalizar({}), 'pericias', 'esquiva')).toBe(5);
    expect(R.limiteDoItem(f, 'pericias', 'esquiva')).toBe(7);
    expect(R.limiteDoItem(f, 'pericias', 'aparar')).toBe(8);
    expect(R.limiteDoItem(f, 'corpo', 'tracao')).toBe(3);
    expect(R.limiteDoItem(f, 'corpo', 'destreza')).toBeUndefined();
  });

  it('limites só guardam itens que existem, e valor vazio remove o limite', () => {
    const f = R.normalizar({ limites: { 'corpo.tracao': 3, 'corpo.inventado': 1, 'mente.encanto': null, 'armas.arco': '' } });
    expect(f.limites).toEqual({ 'corpo.tracao': 3 });
  });

  it('fusão e variação aceitam elemento criado antes delas', () => {
    const lava = { id: 'e1', nome: 'Lava', tipo: 'fusao', origens: ['fogo', 'terra'], valor: 0 };
    const obsidiana = { id: 'e2', nome: 'Obsidiana', tipo: 'fusao', origens: ['e1', 'agua'], valor: 0 };
    const criados = (lista: unknown[]) => R.normalizar({ elementosCriados: lista }).elementosCriados.map(e => e.nome);
    expect(criados([lava, obsidiana])).toEqual(['Lava', 'Obsidiana']);
    /* Sem origem anterior não há ciclo: nem a si mesmo, nem a quem vem depois. */
    expect(criados([obsidiana, lava])).toEqual(['Lava']);
    expect(criados([{ ...lava, origens: ['e1', 'fogo'] }])).toEqual([]);
    /* Quem dependia de um elemento inválido cai junto. */
    expect(criados([{ ...lava, origens: ['fogo', 'fogo'] }, obsidiana])).toEqual([]);
    expect(criados([lava, { id: 'e3', nome: 'Magma', tipo: 'variacao', origens: ['e1'] }])).toEqual(['Lava', 'Magma']);
    expect(criados([{ id: 'e3', nome: 'Magma', tipo: 'variacao', origens: ['e1'] }, lava])).toEqual(['Lava']);
    const lista = R.normalizar({ elementosCriados: [lava, obsidiana, { id: 'e3', nome: 'Magma', tipo: 'variacao', origens: ['e2'] }] }).elementosCriados;
    expect(R.basesDoElemento('e3', lista)).toEqual(['fogo', 'terra', 'agua']);
    expect(R.basesDoElemento('e2', lista)).toEqual(['fogo', 'terra', 'agua']);
    expect(R.basesDoElemento('fogo', lista)).toEqual(['fogo']);
  });

  it('a ficha mostra só os elementos adicionados ou que já têm valor', () => {
    const nomes = (o: object) => R.elementosDaFicha(R.normalizar(o)).map(([k]) => k);
    expect(nomes({})).toEqual([]);
    expect(nomes({ elementosAtivos: ['agua', 'inventado', 'agua'] })).toEqual(['agua']);
    /* Ficha antiga, sem a lista: quem tem valor continua à vista. */
    expect(nomes({ elementos: { fogo: 3 } })).toEqual(['fogo']);
  });

  it('as perícias adicionais foram distribuídas, sem perder nenhuma', () => {
    const categorias = R.PERICIAS.map(c => c.categoria);
    expect(categorias).toContain('Magia');
    expect(categorias).not.toContain('Perícias adicionais');
    const chaves = R.GRUPOS.pericias.map(([k]) => k);
    expect(new Set(chaves).size).toBe(chaves.length);
    for (const k of ['encantar', 'tecnologia', 'extracaoNucleo', 'metalurgica', 'sorte']) expect(chaves).toContain(k);
    expect(chaves).toHaveLength(58);
  });

  it('cada perícia tem o atributo da lista do sistema, menos Combate e Sorte', () => {
    const semAtributo = R.GRUPOS.pericias.map(([k]) => k).filter(k => !R.ATRIBUTO_DA_PERICIA[k]);
    expect(semAtributo).toEqual(['combate', 'sorte']);
    expect(R.ATRIBUTO_DA_PERICIA.aparar).toBe('tracao');
    expect(R.ATRIBUTO_DA_PERICIA.bloqueio).toBe('tracao');
    expect(R.ATRIBUTO_DA_PERICIA.percepcao).toBe('onisciencia');
    expect(R.ATRIBUTO_DA_PERICIA.religiao).toBe('onipotencia');
    expect(R.ATRIBUTO_DA_PERICIA.seducao).toBe('encanto');
  });

  it('o atributo escolhido na ficha troca o padrão, e escolha inválida ou igual ao padrão não é guardada', () => {
    const f = R.normalizar({ corpo: { tracao: 15 }, periciasAtributo: { esquiva: 'tracao', aparar: 'tracao', combate: 'tracao', sorte: 'inventado', inventada: 'tracao' } });
    expect(f.periciasAtributo).toEqual({ esquiva: 'tracao', combate: 'tracao' });
    expect(R.vantagemDaRolagem(f, 'pericias', 'esquiva')).toBe(1);
    expect(R.vantagemDaRolagem(f, 'pericias', 'combate')).toBe(1);
    expect(R.vantagemDaRolagem(f, 'pericias', 'sorte')).toBe(0);
  });

  it('outros soma na rolagem, mas os PP vêm do treino', () => {
    const f = R.normalizar({ pericias: { esquiva: 7 }, periciasOutros: { esquiva: 3, inventada: 9, aparar: -4 } });
    expect(f.periciasOutros).toEqual({ esquiva: 3 });
    expect(R.ppGastos(f)).toBe(7);
    expect(lerAcao(f, 'pericias.esquiva')).toMatchObject({ valor: 10, vantagem: 0 });
  });

  it('habilidades são limpas: só nome e descrição, com id único', () => {
    const { habilidades } = R.normalizar({ habilidades: [{ id: 'a', nome: 'Golpe', descricao: 'Forte.', hack: 1 }, { id: 'a', nome: 7 }, 'lixo'] });
    expect(habilidades).toHaveLength(3);
    expect(habilidades[0]).toEqual({ id: 'a', nome: 'Golpe', descricao: 'Forte.' });
    expect(new Set(habilidades.map(h => h.id)).size).toBe(3);
  });

  it('normalizar descarta campos desconhecidos e trava os limites', () => {
    const f = R.normalizar({ hack: 1, fadiga: 500, tier: 9, corpo: { tracao: -3 }, nome: 5 }) as unknown as Record<string, unknown> & { corpo: Record<string, number> };
    expect(f.hack).toBeUndefined();
    expect(f.fadiga).toBe(100);
    expect(f.tier).toBeUndefined();
    expect(f.corpo.tracao).toBe(0);
    expect(f.nome).toBe('');
  });
});

describe('habilidades (magias da ficha)', () => {
  it('guardam os campos da ficha de habilidade, cortados no tamanho, e descartam crítico e multiplicador', () => {
    const m = R.normalizar({ magias: [{
      id: 'h1', nome: 'Lança de fogo', elemento: 'fogo', custo: 6, dano: '3d6+2', alcance: '30 m', area: 'Linha de 10 m',
      alvo: 'Uma criatura', duracao: 'Instantânea', efeito: 'Queima por 2 turnos', resistencia: 'Reflexos reduz à metade',
      pericias: 'Canalização mágica', critico: '19-20', multiplicador: '×3', descricao: 'Uma lança de chamas.', extra: 'some',
    }] }).magias[0]!;
    expect(m).toEqual({
      id: 'h1', nome: 'Lança de fogo', elemento: 'fogo', custo: 6, dano: '3d6+2', alcance: '30 m', area: 'Linha de 10 m',
      alvo: 'Uma criatura', duracao: 'Instantânea', efeito: 'Queima por 2 turnos', resistencia: 'Reflexos reduz à metade',
      pericias: 'Canalização mágica', descricao: 'Uma lança de chamas.',
    });
    expect(R.normalizar({ magias: [{ id: 'h2', pericias: 'x'.repeat(500) }] }).magias[0]!.pericias.length).toBeLessThan(500);
  });

  it('habilidades de antes destes campos abrem com eles vazios', () => {
    const m = R.normalizar({ magias: [{ id: 'h1', nome: 'Faísca', dano: '1d6' }] }).magias[0]!;
    expect(m).toMatchObject({ area: '', alvo: '', efeito: '', resistencia: '', pericias: '' });
  });
});

describe('perícia da habilidade', () => {
  it('acha a primeira perícia do sistema no texto livre, sem acento nem maiúscula', () => {
    expect(R.periciaDaHabilidade('Canalização mágica')).toBe('canalizacaoMagica');
    expect(R.periciaDaHabilidade('canalizacao magica, Combate')).toBe('canalizacaoMagica');
    expect(R.periciaDaHabilidade('Voar / combate')).toBe('combate');
    expect(R.periciaDaHabilidade('nada disso')).toBeNull();
    expect(R.periciaDaHabilidade('')).toBeNull();
  });
});

describe('árvores de talentos', () => {
  const nomes = (f: R.DadosFicha) => f.talentos.map(id => TALENTO_POR_ID.get(id)!.nome);

  it('3 de Tração coleta os talentos de 3 sem gastar pontos', () => {
    const f = R.normalizar({ corpo: { tracao: 3 } });
    expect(nomes(f)).toEqual(['Força Bruta', 'Agarre Firme', 'Base Firme', 'Arranque Explosivo']);
    expect(R.apGastos(f)).toBe(3);
  });

  it('o talento sai da ficha quando o atributo cai abaixo do requisito', () => {
    expect(R.normalizar({ corpo: { tracao: 2 } }).talentos).toEqual([]);
  });

  it('o talento enviado pelo cliente é ignorado: só vale o que os atributos cumprem', () => {
    expect(R.normalizar({ talentos: ['tracao-36'] }).talentos).toEqual([]);
  });

  it('na árvore com trilha, o talento exige o anterior do caminho', () => {
    /* Propulsão Explosiva (16 Fogo + 12 Destreza) vem depois de Lanças do Caos, que pede 20 de Determinação, e ela vem depois de Detonação Instantânea, que pede 6 de Genialidade. */
    const sem = R.normalizar({ elementos: { fogo: 16 }, corpo: { destreza: 12 } });
    expect(nomes(sem)).not.toContain('Propulsão Explosiva');
    const com = R.normalizar({ elementos: { fogo: 16 }, corpo: { destreza: 12 }, mente: { onipotencia: 20, onisciencia: 6 } });
    expect(nomes(com)).toContain('Lanças do Caos');
    expect(nomes(com)).toContain('Propulsão Explosiva');
  });

  it('Magma usa o elemento criado com esse nome', () => {
    const f = R.normalizar({ elementosCriados: [{ id: 'mg', nome: 'Magma', tipo: 'fusao', origens: ['fogo', 'terra'], valor: 3 }] });
    expect(nomes(f)).toEqual(['Magma Inicial', 'Crosta Protetora']);
  });

  it('todo anterior existe, é do mesmo caminho e vem antes na lista', () => {
    for (const a of ARVORES) a.talentos.forEach((t, i) => {
      if (!t.anterior) return;
      const j = a.talentos.findIndex(o => o.id === t.anterior);
      expect(j).toBeGreaterThanOrEqual(0);
      expect(j).toBeLessThan(i);
      expect(a.talentos[j]!.caminho).toBe(t.caminho);
    });
  });
});

describe('efeitos dos talentos', () => {
  const arma = (categoria: R.CategoriaArma, dano: string): R.Arma => ({ id: 'a1', nome: 'Arma', categoria, atributo: 'destreza', dano, descricao: '' });

  it('cada efeito aponta para o talento com o nome certo', () => {
    for (const [id, nome] of EFEITOS) expect(TALENTO_POR_ID.get(id)?.nome, id).toBe(nome);
  });

  it('Controle Corporal soma +2 na rolagem de Acrobacia', () => {
    const sem = R.normalizar({ pericias: { acrobacia: 3 } });
    const com = R.normalizar({ corpo: { destreza: 1 }, pericias: { acrobacia: 3 } });
    expect(R.somaDaRolagem(sem, 'pericias', 'acrobacia')).toBe(3);
    expect(R.somaDaRolagem(com, 'pericias', 'acrobacia')).toBe(5);
    expect(lerRolagem(com, 'pericias.acrobacia')?.expressao).toBe('1d20+5');
    /* O bônus não gasta PP: só o treino conta. */
    expect(R.ppGastos(com)).toBe(3);
  });

  it('o bônus some junto com o talento', () => {
    expect(R.somaDaRolagem(R.normalizar({ corpo: { destreza: 0 } }), 'pericias', 'acrobacia')).toBe(0);
  });

  it('vantagem de talento rola mais um d20', () => {
    const f = R.normalizar({ corpo: { vitalidade: 20 }, mente: { onisciencia: 15 } });
    expect(R.vantagemDaRolagem(f, 'pericias', 'sobrevivencia')).toBe(2);
  });

  it('ataque e dano das armas levam os talentos da categoria', () => {
    const f = R.normalizar({ corpo: { destreza: 12, tracao: 3 }, armas: { leves: 5 } });
    expect(R.ataqueDaArma(f, arma('leve', '1d6')).valor).toBe(2);
    expect(R.ataqueDaArma(f, arma('media', '1d6')).valor).toBe(0);
    /* Dança das Lâminas dá um dado à arma leve; Força Bruta, +2 em toda arma. */
    expect(R.danoDaArma(f, arma('leve', '1d6'))).toBe('2d6+2');
    expect(R.danoDaArma(f, arma('media', '1d8+1'))).toBe('1d8+1+2');
    expect(R.danoDaArma(f, arma('leve', ''))).toBe('');
    /* Força Bruta é só corpo a corpo: arma de arremesso fica sem o +2, e a marca sobrevive à gravação. */
    expect(R.danoDaArma(f, { ...arma('leve', '1d6'), arremesso: true })).toBe('2d6');
    expect(R.normalizar({ arsenal: [{ ...arma('leve', '1d6'), arremesso: true }] }).arsenal[0]!.arremesso).toBe(true);
    const d = R.normalizar({ ...f, arsenal: [arma('leve', '1d6')] });
    expect(lerRolagem(d, 'dano.a1')?.expressao).toBe('2d6+2');
    expect(lerRolagem(d, 'arma.a1')?.dano).toBe('2d6+2');
  });

  it('Núcleo Expandido aumenta a mana máxima', () => {
    expect(R.manaMax(R.normalizar({ mente: { onipotencia: 4 } }))).toBe(38);
    expect(R.manaMax(R.normalizar({ mente: { onipotencia: 5 } }))).toBe(50);
  });

  it('Economia Energética tira 10% do custo, no mínimo 1', () => {
    const f = R.normalizar({ mente: { onisciencia: 8 } });
    expect(R.custoMagia(f, { custo: 5 })).toBe(4);
    expect(R.custoMagia(f, { custo: 25 })).toBe(22);
    expect(R.custoMagia(R.normalizar({}), { custo: 25 })).toBe(25);
  });

  it('a Canalização de Magma só vale na habilidade de Magma', () => {
    const magma = { id: 'mg', nome: 'Magma', tipo: 'fusao', origens: ['fogo', 'terra'], valor: 5 };
    const base = { id: 'm1', nome: 'Bola', custo: 3, dano: '1d4', pericias: 'Canalização mágica' };
    const f = R.normalizar({ elementosCriados: [magma], magias: [{ ...base, elemento: 'mg' }, { ...base, id: 'm2', elemento: 'fogo' }] });
    expect(R.acertoDaHabilidade(f, f.magias[0]!)?.valor).toBe(2);
    expect(R.acertoDaHabilidade(f, f.magias[1]!)?.valor).toBe(0);
    expect(R.somaDaRolagem(f, 'pericias', 'canalizacaoMagica')).toBe(0);
  });

  it('redução de dano e iniciativa vêm dos talentos', () => {
    expect(R.reducaoDeDano(R.normalizar({ corpo: { vitalidade: 10 } }))).toBe(1);
    expect(R.bonusDeIniciativa(R.normalizar({ corpo: { destreza: 2 }, mente: { onisciencia: 2 } }))).toBe(2);
  });
});

describe('talento ativado', () => {
  const a = { talento: 'x', soma: 2, vantagem: 1, danoDados: 1, danoSoma: 3 };
  it('soma no teste e no dano da próxima rolagem', () => {
    expect(ativarNoTeste('1d20', a)).toBe('2d20kh1+2');
    expect(ativarNoTeste('2d20kh1+5', a)).toBe('3d20kh1+7');
    expect(R.somarNoDano('1d8+1', a.danoDados, a.danoSoma)).toBe('2d8+1+3');
  });
});
