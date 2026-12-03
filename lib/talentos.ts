/* As árvores de talentos do documento "skill tree" do sistema. Só dados: as contas ficam em `regras.ts`.
   Talento não gasta ponto: a ficha coleta sozinha todo talento cujos requisitos ela cumpre. */

/* De onde vem cada requisito na ficha. Tenacidade, no documento, é a Vitalidade. Magma não é elemento base:
   vem do elemento criado com esse nome. */
export type ChaveRequisito =
  | 'tracao' | 'destreza' | 'vitalidade' | 'onisciencia' | 'onipotencia' | 'encanto'
  | 'leves' | 'medias' | 'pesadas' | 'fogo' | 'vento' | 'magma';

export const NOME_REQUISITO: Record<ChaveRequisito, string> = {
  tracao: 'Tração', destreza: 'Destreza', vitalidade: 'Vitalidade', onisciencia: 'Genialidade', onipotencia: 'Determinação',
  encanto: 'Encanto', leves: 'Armas Leves', medias: 'Armas Médias', pesadas: 'Armas Pesadas', fogo: 'Fogo', vento: 'Vento', magma: 'Magma',
};
const CHAVE_DO_NOME: Record<string, ChaveRequisito> = {
  ...Object.fromEntries(Object.entries(NOME_REQUISITO).map(([k, v]) => [v, k])),
  Tenacidade: 'vitalidade',
} as Record<string, ChaveRequisito>;

export interface Talento {
  id: string; nome: string; arvore: string;
  /* Na árvore com trilha, é a especialização; nas outras, só agrupa na tela. */
  caminho: string;
  requisitos: Partial<Record<ChaveRequisito, number>>;
  texto: string;
  /* Só nas árvores com trilha: o talento do mesmo caminho que precisa vir antes. */
  anterior?: string;
}
export interface Arvore {
  id: string; nome: string; cor: string; atributo: ChaveRequisito; descricao: string;
  /* "Uma habilidade ter uma trilha significa que você só pode conseguir a seguinte seguindo a ordem." */
  trilha: boolean;
  talentos: Talento[];
}

/* [nome, requisitos como no documento, texto, caminho] */
type Linha = readonly [string, string, string, string?];

function lerRequisitos(txt: string): Talento['requisitos'] {
  const r: Talento['requisitos'] = {};
  for (const parte of txt.split('+')) {
    const m = /^\s*(\d+)\s+(.+?)\s*$/.exec(parte);
    const chave = m && CHAVE_DO_NOME[m[2]!];
    if (!m || !chave) throw new Error(`Requisito inválido: ${parte}`);
    r[chave] = Number(m[1]);
  }
  return r;
}

/* Na árvore sem caminhos, o agrupamento na tela é pelos outros atributos exigidos. */
function caminhoAutomatico(requisitos: Talento['requisitos'], atributo: ChaveRequisito) {
  const outros = (Object.keys(requisitos) as ChaveRequisito[]).filter(k => k !== atributo).map(k => NOME_REQUISITO[k]);
  return outros.length ? `+ ${outros.join(' + ')}` : `Só ${NOME_REQUISITO[atributo]}`;
}

function arvore(id: string, nome: string, cor: string, atributo: ChaveRequisito, trilha: boolean, descricao: string, linhas: readonly Linha[]): Arvore {
  const talentos = linhas.map(([nomeT, req, texto, caminho], i): Talento => {
    const requisitos = lerRequisitos(req);
    return { id: `${id}-${i + 1}`, nome: nomeT, arvore: id, caminho: caminho ?? caminhoAutomatico(requisitos, atributo), requisitos, texto };
  });
  /* O anterior é o último talento do caminho num patamar menor: talentos do mesmo patamar são irmãos. */
  if (trilha) for (const t of talentos) {
    const nivel = t.requisitos[atributo] ?? 0;
    const antes = talentos.filter(o => o.caminho === t.caminho && (o.requisitos[atributo] ?? 0) < nivel);
    const maior = Math.max(...antes.map(o => o.requisitos[atributo] ?? 0));
    const anterior = antes.filter(o => (o.requisitos[atributo] ?? 0) === maior).at(-1);
    if (anterior) t.anterior = anterior.id;
  }
  return { id, nome, cor, atributo, trilha, descricao, talentos };
}

const M = 'Manipulação das Chamas', E = 'Explosão e Propulsão', T = 'Temperatura e Combustão', D = 'Domínio Ígneo';
const fogo = arvore('fogo', 'Fogo', '#ff6a3d', 'fogo', true, 'Dano, combustão, temperatura, explosões e pressão ofensiva.', [
  ['Chama Inicial', '1 Fogo', 'Ativo, 2 mana. Cria uma pequena chama na mão ou em um ponto próximo. Pode ser lançada contra um alvo próximo, causando dano leve, ou utilizada para iluminar e incendiar materiais. Dano: 1d4.', M],
  ['Estouro Ígneo', '1 Fogo', 'Ativo, 4 mana. Produz uma pequena explosão em um ponto próximo, causando dano e empurrando criaturas ou objetos próximos. Dano: 1d6.', E],
  ['Calor Concentrado', '2 Fogo', 'Ativo, 1 mana. Concentra calor em uma pequena região da mão ou de um objeto tocado, podendo causar queimaduras leves ou aquecer superfícies.', T],
  ['Manipulação Ígnea', '3 Fogo', 'Passivo. Permite controlar a direção e o formato das próprias chamas, realizando movimentos mais precisos e alterando sua trajetória durante a manifestação. Efeito: +2 em Canalização Mágica.', M],
  ['Chama Intensa', '4 Fogo', 'Passivo. Aumenta a temperatura das próprias chamas. Ataques de fogo que atingem um alvo causam dano térmico adicional. Dano térmico: 1d4.', T],
  ['Explosão Concentrada', '4 Fogo', 'Ativo, 8 mana. Concentra uma explosão em uma direção específica, aumentando seu impacto contra um alvo ou uma pequena região. Dano: 1d10.', E],
  ['Projétil Flamejante', '5 Fogo', 'Ativo, 5 mana. Dispara uma esfera de fogo em direção a um alvo, causando dano de impacto e queimadura ao atingir. Dano: 1d8 + bônus de dano mágico.', M],
  ['Propulsão Ígnea', '6 Fogo', 'Ativo, 5 mana. Produz uma explosão direcionada que impulsiona o corpo do usuário, permitindo saltar mais longe, alcançar lugares elevados ou se afastar rapidamente.', E],
  ['Propagação Ígnea', '7 Fogo', 'Passivo. Permite espalhar imediatamente as próprias chamas de uma superfície atingida para materiais inflamáveis próximos.', D],
  ['Soldador', '8 Fogo', 'Ativo, 3 mana. Concentra uma grande quantidade de calor em um ponto específico, causando dano térmico em criaturas ou enfraquecendo materiais e mecanismos.', T],
  ['Detonação Instantânea', '9 Fogo + 6 Genialidade', 'Ativo, 10 mana. Cria uma explosão diretamente em um ponto próximo escolhido pelo usuário, sem precisar lançar um projétil. Pode atingir alvos parcialmente protegidos por obstáculos, respeitando as regras normais de reação. Dano: 2d6.', E],
  ['Lâmina de Fogo', '10 Fogo', 'Ativo, 10 mana. Molda uma chama em formato de lâmina e realiza um corte vertical, explodindo o chão à sua frente. Caso acerte, deixa o alvo vulnerável. Dano: 2d8.', M],
  ['Disparo Guiado', '10 Fogo', 'Ativo, 4 mana. Permite corrigir a trajetória de disparos de chamas durante o percurso, contornando obstáculos simples ou acompanhando o movimento de um alvo. Efeito: +3 em Canalização Mágica.', M],
  ['Fogo Resistente', '10 Fogo', 'Passivo. As chamas do usuário resistem melhor à interferência de água e vento. Técnicas comuns dessas afinidades têm sua eficiência reduzida ao tentar apagar ou dispersar essas chamas, embora técnicas mágicas mais poderosas ainda possam neutralizá-las.', D],
  ['Combustão Persistente', '11 Fogo + 8 Determinação', 'Passivo. Quando um ataque de fogo causa dano diretamente a uma criatura, pode deixá-la em chamas, aumentando o dano térmico causado pela queimadura para 1d6.', T],
  ['Homem em Chamas', '11 Fogo + 8 Determinação', 'Ativo, 10 mana. Permite incendiar partes do próprio corpo ou armas, adicionando dano térmico aos ataques físicos realizados com essas partes ou equipamentos.', T],
  ['Manipulação Simultânea', '13 Fogo + 10 Genialidade', 'Passivo. Permite controlar dois feitiços de fogo independentes ao mesmo tempo, direcionando cada um separadamente. Cada manifestação exige o pagamento de seu respectivo custo de mana.', M],
  ['Circuito Flamejante', '13 Fogo + 10 Genialidade', 'Ativo, 5 mana. Cria uma parede de fogo em uma região próxima. Criaturas que atravessam as chamas recebem dano térmico. Permanece por até dois turnos ou até ser apagada.', D],
  ['Lanças do Caos', '15 Fogo + 20 Determinação', 'Ativo, 20 mana. Conjura três lanças flamejantes ao redor do usuário. Elas podem ser lançadas consecutivamente em pontos próximos. Cada lança explode em chamas, podendo atingir um alvo diferente ou concentrar seu impacto na mesma região. Dano: 2d8 por explosão.', E],
  ['Fusão Ígnea', '16 Fogo + 12 Determinação', 'Passivo. Permite produzir temperaturas capazes de derreter metais e comprometer materiais resistentes. Ataques de fogo ignoram 3 pontos de redução de dano físico de armaduras e proteções materiais, quando o calor puder afetá-las, e recebem +2 de penetração de resistência.', T],
  ['Propulsão Explosiva', '16 Fogo + 12 Destreza', 'Ativo, 6 mana. Permite realizar até três impulsos explosivos no tempo em que apenas um deveria ser possível, sendo lançado com extrema velocidade. Caso utilize a habilidade para alcançar um alvo, pode realizar um ataque físico ao chegar, recebendo +2 dados do mesmo tipo de dano do ataque e +5 de acerto.', E],
  ['Calor Infernal', '18 Fogo + 14 Determinação', 'Passivo. A temperatura das chamas do usuário aumenta consideravelmente, tornando suas queimaduras mais intensas e difíceis de suportar. Efeito: o dano térmico das chamas passa a ser 1d8, substituindo os dados anteriores de 1d4 e 1d6.', T],
  ['Domínio das Chamas', '20 Fogo + 15 Genialidade', 'Passivo. Assume o controle de uma grande quantidade de fogo em uma região próxima, podendo dividir as chamas entre diferentes alvos, alterar trajetórias e realizar ataques simultâneos. Efeito: +5 em Canalização Mágica.', M],
  ['O Próprio Sol', '23 Fogo + 18 Determinação', 'Ativo-passivo, 12 mana por turno ativo. Concentra uma quantidade extrema de calor ao redor do usuário. Todos os ataques físicos do usuário recebem 1d12 de dano adicional; todas as criaturas em um raio de 10 metros recebem 1d10 de dano passivo por turno; materiais comuns próximos podem entrar em combustão ou derreter. Exige uma ação completa para ser ativado.', T],
  ['Azul como o Céu', '25 Fogo + 20 Determinação', 'Passivo. As chamas azuis dançam com uma ferocidade silenciosa e hipnótica, irradiando um brilho ciano-profundo que desafia a escuridão mais densa, com um calor tão intenso que distorce o ar ao redor. Efeito: o dano térmico das chamas passa a ser 1d12.', T],
  ['Cataclismo Ígneo', '25 Fogo + 20 Determinação', 'Ativo, 40 mana. Produz uma incineração com o usuário como epicentro. Chamas são liberadas intensa e rapidamente, causando dano elevado a criaturas e estruturas. Pode derrubar adversários e destruir obstáculos. Área: raio de 10 a 15 metros. Dano: 5d12.', E],
]);

const CA = 'Correntes de Ar', MO = 'Mobilidade', DP = 'Defesa e Percepção', PA = 'Pressão Atmosférica';
const vento = arvore('vento', 'Vento', '#8ff0dc', 'vento', true, 'Mobilidade, velocidade, correntes de ar, pressão atmosférica, defesa e percepção.', [
  ['Rajada de Ar', '1 Vento', 'Ativo, 2 mana. Dispara uma corrente de ar contra um alvo, causando impacto e empurrando-o. Também pode movimentar objetos leves e afastar fumaça ou poeira. Dano: 1d4.', CA],
  ['Passo Leve', '1 Vento', 'Passivo. Utiliza pequenas correntes de ar para facilitar os movimentos do usuário, permitindo deslocamentos mais silenciosos e aterrissagens controladas. Efeito: +2 em testes de Acrobacia e Furtividade.', MO],
  ['Sensibilidade ao Vento', '2 Vento', 'Passivo. Permite perceber alterações nas correntes de ar próximas, identificando movimentos de criaturas e objetos que perturbem o ambiente. Efeito: +2 em Percepção.', DP],
  ['Manipulação de Correntes', '3 Vento', 'Passivo. Permite alterar a direção e a intensidade das próprias correntes de ar, realizando movimentos mais precisos e corrigindo trajetórias. Efeito: +2 em Canalização Mágica com habilidades de Vento.', CA],
  ['Impulso de Vento', '3 Vento', 'Ativo, 5 mana. Produz uma corrente de ar que impulsiona o corpo do usuário, permitindo avançar rapidamente, saltar distâncias maiores ou mudar de posição durante o combate. Efeito: deslocamento de até 2 vezes o movimento padrão.', MO],
  ['Barreira de Ar', '4 Vento', 'Ativo, 10 mana. Cria uma camada de ar comprimido à frente do usuário, funcionando como um escudo. A barreira possui 15 pontos de vida; todo dano recebido é descontado deles. Ao chegar a 0, a barreira é destruída.', DP],
  ['Lâmina de Vento', '5 Vento', 'Ativo, 10 mana. Comprime o ar em uma lâmina invisível e a lança contra um alvo, causando dano cortante à distância. Dano: 1d8.', CA],
  ['Queda Suave', '5 Vento', 'Passivo. Permite controlar as correntes de ar ao redor do próprio corpo durante quedas, reduzindo drasticamente a velocidade de descida e evitando danos causados por quedas comuns.', MO],
  ['Sufocamento', '6 Vento', 'Passivo. Cada ataque de Vento que atingir uma criatura acumula 1 ponto de Sufocamento. Ao alcançar 5 pontos, o alvo é derrubado e fica vulnerável.', PA],
  ['Corrente Cortante', '7 Vento', 'Ativo, 15 mana. Dispara uma meia-lua de ar comprimido que atravessa uma trajetória linear, atingindo todos os alvos em seu caminho. Dano: 1d12.', CA],
  ['Corrida Aerodinâmica', '7 Vento', 'Passivo. O usuário reduz a resistência do ar ao redor do próprio corpo, aumentando sua eficiência durante deslocamentos. Efeito: +2 em testes físicos relacionados à movimentação.', MO],
  ['Percepção Aerodinâmica', '8 Vento + 5 Genialidade', 'Passivo. Interpreta as perturbações do ar ao redor, identificando direção, velocidade e intensidade dos movimentos próximos, mesmo sem enxergá-los. Efeito: +3 em Percepção.', DP],
  ['Impacto Pressurizado', '9 Vento', 'Ativo, 15 mana. Concentra ar em um ponto e libera uma descarga repentina de pressão contra um alvo, causando dano e desequilibrando-o. Dano: 2d6.', PA],
  ['Compressão de Ar', '10 Vento + 8 Determinação', 'Ativo, 15 mana. Comprime o ar em uma região próxima, criando uma zona de resistência ao movimento. Criaturas dentro da região recebem desvantagem em todos os testes que envolvam deslocamento.', PA],
  ['Passo Instantâneo', '11 Vento + 8 Destreza', 'Ativo, 15 mana. Utiliza uma explosão de vento para deslocar o usuário rapidamente em uma direção escolhida. O movimento é extremamente veloz, dificultando que adversários acompanhem sua trajetória.', MO],
  ['Múltiplas Correntes', '12 Vento + 10 Genialidade', 'Passivo. Permite controlar até dois feitiços de Vento independentes simultaneamente. Cada manifestação exige o pagamento de seu custo de mana. Efeito: +3 em Canalização Mágica com habilidades de Vento.', CA],
  ['Prisão Atmosférica', '13 Vento + 10 Determinação', 'Passivo. Aprimora o Sufocamento: ao alcançar 5 pontos, além de ser derrubado e ficar vulnerável, o alvo recebe desvantagem em todos os testes físicos durante sua próxima rodada.', PA],
  ['Caminho Aéreo', '15 Vento + 12 Destreza', 'Ativo-passivo, 15 mana por turno. Utiliza correntes de ar sob os próprios pés para permanecer suspenso e se deslocar no ar, podendo mudar de direção durante o movimento.', MO],
  ['Vácuo Localizado', '16 Vento + 12 Determinação', 'Ativo-passivo, 10 mana por turno. Retira o ar de uma pequena região, criando uma zona de baixa pressão que prejudica a respiração, enfraquece chamas comuns e impede a propagação de sons. Nenhum som entra ou sai da região enquanto ativa.', PA],
  ['Redemoinho Defensivo', '18 Vento + 15 Genialidade', 'Ativo, 25 mana. Cria um redemoinho com 25 pontos de vida ao redor do usuário (ou de outra criatura, por +5 mana), desviando projéteis leves, protegendo contra ataques físicos que o vento possa repelir e dificultando a aproximação.', DP],
  ['Tempestade', '20 Vento + 15 Determinação', 'Ativo, 40 mana. Lança até seis rajadas poderosas de vento cortante, para alvos separados ou um único alvo. Área: círculo de 15 a 20 metros de raio ao redor do usuário. Dano: 1d8 por rajada.', CA],
  ['Domínio Atmosférico', '20 Vento + 15 Determinação', 'Ativo-passivo, 25 mana por turno ativo. Mantém correntes de ar ao redor do usuário: dificulta aproximação, desvia projéteis leves, +5 de redução de dano, +5 em Percepção, +5 em Reflexos e +5 em Canalização Mágica com Vento. Outras criaturas na área têm desvantagem em testes de movimentação. Exige uma ação completa para ativar.', DP],
  ['Liberdade dos Céus', '23 Vento + 18 Determinação', 'Ativo, 15 mana por turno ativo. Permite voar livremente: subir, descer, acelerar, frear e mudar de direção no ar, sem depender de superfícies ou impulsos externos.', MO],
  ['Pressão Absoluta', '25 Vento + 20 Determinação', 'Ativo, 30 mana. Com 10 pontos de Sufocamento em um alvo, libera uma pressão atmosférica absurda sobre a criatura. Dano: 4d10, causa 18% de Fadiga Mental e o alvo fica derrubado e vulnerável.', PA],
]);

const MM = 'Manipulação Magmática', EI = 'Erupção e Impacto', CV = 'Corpo Vulcânico', DV = 'Domínio Vulcânico';
const magma = arvore('magma', 'Magma', '#ff9a1f', 'magma', true, 'Destruição, transformação de materiais, resistência, erupções, combate físico e controle de terreno. Os pontos vêm do elemento criado chamado Magma.', [
  ['Magma Inicial', '3 Magma', 'Ativo, 3 mana. Produz uma pequena quantidade de magma nas mãos ou em um ponto próximo. Pode ser lançada contra um alvo, causando dano, ou usada para aquecer e derreter materiais comuns. Dano: 1d4.', MM],
  ['Crosta Protetora', '3 Magma', 'Ativo, 5 mana. Cria uma camada de rocha endurecida sobre uma parte do corpo. A camada possui 5 pontos de vida; o dano recebido pela região é descontado dela.', CV],
  ['Percepção Sísmica', '4 Magma', 'Passivo. Permite perceber vibrações transmitidas pelo solo. Efeito: +2 em Percepção para identificar movimentações através do solo.', DV],
  ['Controle Vulcânico', '5 Magma', 'Passivo. Aprimora o controle sobre as próprias manifestações de magma. Efeito: +2 em Canalização Mágica com habilidades de Magma.', MM],
  ['Projétil Magmático', '5 Magma', 'Ativo, 5 mana. Lança uma pequena esfera de magma que se rompe ao atingir uma superfície, espalhando material incandescente. Dano: 1d8.', EI],
  ['Escaldante', '7 Magma', 'Passivo. Todos os seus ataques de magma causam 1d4 de dano de queimadura.', CV],
  ['Moldagem Magmática', '9 Magma', 'Passivo. Permite alterar o formato e a consistência do magma, criando lâminas, espinhos, esferas e pequenas plataformas, e endurecer pequenas quantidades para criar objetos e ferramentas simples.', MM],
  ['Punho Magmático', '9 Magma', 'Ativo, 5 mana. Reveste um dos braços (e a arma, se tiver) com magma e desfere um golpe reforçado. Dano adicional: 1d8 de dano térmico ao ataque físico.', EI],
  ['Solo Incandescente', '10 Magma', 'Ativo, 5 mana. Transforma uma região de 5 m de raio ao seu redor em magma. Quem permanecer em contato recebe 1d4 de dano térmico por turno; a região dificulta a movimentação e pode bloquear passagens.', DV],
  ['Propulsão Vulcânica', '12 Magma', 'Ativo, 10 mana. Produz uma pequena erupção sob os pés ou atrás do corpo, impulsionando o usuário. Efeito: deslocamento de até 2 vezes o movimento padrão.', CV],
  ['Muralha Vulcânica', '12 Magma + 10 Determinação', 'Ativo, 10 mana. Ergue uma parede de rocha e magma com 20 pontos de vida, que bloqueia ataques, interrompe deslocamentos e serve de cobertura.', CV],
  ['Magma Concentrado', '13 Magma + 15 Determinação', 'Passivo. Ataques de Magma recebem +1 dado de dano, e o magma concentrado consegue comprometer materiais mais resistentes.', MM],
  ['Prisão Magmática', '14 Magma', 'Ativo, 15 mana. Rocha e magma envolvem os membros de um alvo. Preso, ele recebe 1d4 de dano térmico por turno; para escapar, teste de Tração DT 15.', DV],
  ['Armadura Vulcânica', '14 Magma', 'Ativo, 20 mana. Reveste o corpo com rocha e magma: +5 de redução de dano físico, resistência a temperaturas extremas, 1d4 de dano térmico a quem atacar corpo a corpo, 20 pontos de vida. Reduz a mobilidade enquanto ativa.', CV],
  ['Manipulação Simultânea', '14 Magma + 10 Genialidade', 'Passivo. Permite controlar até dois feitiços de Magma independentes simultaneamente, pagando o custo de cada um. Efeito: +3 em Canalização Mágica com habilidades de Magma.', MM],
  ['Punho da Erupção', '15 Magma + 10 Tração', 'Ativo, 10 mana por turno. Concentra magma em um dos braços e desfere um golpe devastador que libera uma erupção direcionada. Dano adicional: 2d8 de dano magmático ao ataque físico.', EI],
  ['Corpo de Obsidiana', '16 Magma + 12 Determinação', 'Passivo. Reduz a penalidade de movimentação da Armadura Vulcânica, permite reparar partes da armadura por 10 de mana (não se for completamente destruída) e realizar movimentos físicos com mais liberdade usando revestimentos de Magma.', CV],
  ['Engenheiro Vulcânico', '17 Magma + 12 Vitalidade', 'Passivo. Armaduras e proteções de Magma recebem +3 de redução de dano adicional, e estruturas defensivas de Magma recebem +10 pontos de vida.', CV],
  ['Domínio Vulcânico', '20 Magma + 15 Genialidade', 'Passivo. Aprimora consideravelmente o controle sobre o magma e as estruturas que produz. Efeito: +5 em Canalização Mágica com habilidades de Magma.', MM],
  ['Chuva Vulcânica', '20 Magma + 15 Determinação', 'Ativo, 40 mana. Conjura até seis grandes projéteis de magma sobre uma região, para criaturas diferentes ou um único alvo. Área: círculo de 15 metros de raio. Dano: 1d8 por projétil.', EI],
  ['Coração do Vulcão', '23 Magma + 18 Determinação', 'Ativo-passivo, 12 mana por turno ativo. Ataques físicos recebem 3d8 de dano térmico; criaturas a 3 m recebem 1d8 por turno; +5 de redução de dano físico; atacantes corpo a corpo recebem 1d8 de dano térmico; materiais próximos podem derreter.', CV],
  ['Mar de Magma', '25 Magma + 20 Determinação', 'Ativo, 30 mana. Transforma uma região de 30 m de raio em um campo de magma controlável (ondas, rios, elevações). Atingidos diretamente recebem 3d10; quem permanecer no magma recebe 2d8 de dano térmico por turno.', DV],
  ['Cataclismo Vulcânico', '25 Magma + 20 Determinação', 'Ativo, 40 mana. Provoca uma erupção devastadora sob uma região, lançando magma e rocha para cima. Dano: 5d12. Área: raio de 10 a 15 metros. Pode destruir construções e modificar permanentemente o terreno.', EI],
]);

const tracao = arvore('tracao', 'Tração', '#ff4d6d', 'tracao', false, 'Força física, potência muscular e aplicação de força. Sem trilhas: basta cumprir os requisitos.', [
  ['Força Bruta', '3 Tração', 'Seus golpes físicos corpo a corpo recebem +2 de dano.'],
  ['Agarre Firme', '3 Tração', 'Recebe +2 em testes para agarrar adversários, segurar objetos e impedir que algo seja arrancado de suas mãos.'],
  ['Base Firme', '3 Tração', 'Recebe +2 em testes para resistir a empurrões, puxões e tentativas de derrubá-lo.'],
  ['Arranque Explosivo', '3 Tração', 'Seu primeiro deslocamento em cada rodada recebe +3 metros, desde que seja em uma direção relativamente contínua.'],
  ['Capacidade de Carga', '4 Tração', 'Carrega, levanta e transporta objetos bem mais pesados que uma pessoa comum. Recebe +2 em testes de levantar, carregar ou sustentar peso.'],
  ['Golpe Carregado', '5 Tração', 'Pode gastar uma ação preparando um golpe. Seu próximo ataque corpo a corpo físico recebe +1 dado de dano. O efeito some se não for usado até o fim do seu próximo turno.'],
  ['Domínio de Agarrão', '5 Tração', 'Recebe +3 em testes para manter um adversário agarrado e impedir que ele escape.'],
  ['Impulso Brutal', '5 Tração + 5 Destreza', 'Realiza saltos com o dobro da distância normal, sem precisar de corrida.'],
  ['Corpo de Aço', '5 Tração + 3 Tenacidade', 'Armas pesadas deixam de ter vantagem contra seus Bloqueios.'],
  ['Apoio Muscular', '7 Tração + 5 Tenacidade', 'Quando participa diretamente do esforço de um aliado, concede +2 ao teste de Tração dele.'],
  ['Golpe de Ruptura', '8 Tração + 5 Armas Pesadas', 'Recebe vantagem em testes para destruir objetos, estruturas e equipamentos utilizando armas pesadas.'],
  ['Aperto Poderoso', '10 Tração', 'Enquanto agarra um adversário, pode usar uma ação ofensiva para causar dano físico desarmado sem soltar o alvo.'],
  ['Impacto Devastador', '10 Tração + 5 Destreza', 'Seus golpes carregados podem desestabilizar: ao acertar, o alvo faz um teste de Tração; se falhar, fica Desequilibrado.'],
  ['Ancoragem', '10 Tração + 10 Tenacidade', 'Uma vez por rodada, usa a reação para impedir que uma força externa o empurre, puxe ou derrube. Se a Tração do responsável for menor que a sua, ele fica Desequilibrado.'],
  ['Arremesso Potente', '10 Tração + 5 Destreza', 'Recebe +2 em testes de arremessar objetos pesados e lançamentos com força física.'],
  ['Golpe de Repercussão', '12 Tração + 8 Tenacidade', 'Ao acertar um ataque corpo a corpo, o alvo faz um teste de Tração; se falhar, é empurrado 1,5 metro.'],
  ['Investida Devastadora', '15 Tração + 5 Destreza', 'Após se deslocar ao menos 6 m em linha reta, seu próximo ataque corpo a corpo recebe +1d6 de dano. Se acertar, o alvo faz um teste de Tração; se falhar, é derrubado.'],
  ['Força Avassaladora', '15 Tração + 10 Destreza', 'Seus ataques carregados ignoram 3 pontos de redução de dano físico do alvo.'],
  ['Inabalável', '15 Tração + 10 Tenacidade', 'Se não se deslocar voluntariamente no turno, recebe 3 de redução de dano físico até o próximo. Recebe +3 para resistir a deslocamentos forçados e derrubadas; aliados adjacentes recebem +2 nesses testes.'],
  ['Limite Muscular', '15 Tração + 10 Destreza + 10 Tenacidade', 'Uma vez por cena, por 1d4 rodadas, recebe +3 de dano físico e +2 em testes de Tração. Depois fica Exausto até um descanso curto.'],
  ['Quebra-Guarda', '15 Tração + 10 Armas Pesadas', 'Quando um adversário Bloquear seu ataque com arma pesada, ele faz um teste de Tração; se falhar, sua guarda abre e o próximo Bloqueio dele sofre desvantagem.'],
  ['Domínio Físico', '15 Tração + 10 Tenacidade', 'Enquanto agarra um adversário, pode usar seu deslocamento para arrastá-lo, se ele não for muito mais pesado que você.'],
  ['Muralha Humana', '15 Tração + 15 Tenacidade', 'Quando um aliado adjacente for atingido por um ataque físico, pode usar a reação para receber o ataque no lugar dele, se alcançar a trajetória.'],
  ['Demolidor', '18 Tração + 8 Genialidade', 'Identifica pontos frágeis em estruturas e objetos. Seus ataques contra construções, portas, barreiras e objetos recebem +1d6 de dano estrutural.'],
  ['Arremesso de Combate', '18 Tração + 10 Destreza', 'Enquanto agarra um adversário, pode usar uma ação para arremessá-lo. Ele faz um teste de Tração; se falhar, é arremessado (distância pela diferença de Tração) e fica Desequilibrado.'],
  ['Aperto de Aço', '20 Tração + 10 Tenacidade', 'Adversários agarrados por você têm desvantagem para escapar e, completamente imobilizados, não podem usar reações que dependam de deslocamento.'],
  ['Ruptura de Resistência', '20 Tração + 15 Armas Pesadas', 'Seus ataques com armas pesadas ignoram 5 pontos de redução de dano físico de estruturas e objetos.'],
  ['Levantamento Extremo', '20 Tração + 10 Tenacidade', 'Levanta e sustenta pesos extraordinários. Recebe vantagem em testes de força física extrema.'],
  ['Colisão Brutal', '20 Tração + 10 Destreza', 'Ao acertar uma investida corpo a corpo, pode sacrificar parte do dano para empurrar o adversário, pela diferença de Tração.'],
  ['Punho Esmagador', '20 Tração + 15 Tenacidade', 'Ao acertar um ataque desarmado, o alvo faz um teste de Tração; se falhar, você escolhe: ele solta o que segura ou é empurrado 1,5 metro.'],
  ['Potência Física', '20 Tração', 'Todos os seus ataques físicos recebem +1 dado de dano do mesmo tipo do original. Não se aplica a ataques só de dano mágico.'],
  ['Impacto Sísmico', '22 Tração + 15 Armas Pesadas', 'Golpeia o solo e provoca um impacto ao redor: criaturas próximas fazem teste de Destreza; se falharem, ficam Desequilibradas. Objetos frágeis e estruturas próximas podem ser danificados.'],
  ['Força Incontrolável', '23 Tração + 15 Tenacidade', 'Ativo, 8 mana, uma vez por cena. Durante 1 rodada, recebe vantagem para romper contenções, escapar de agarrões e superar restrições físicas.'],
  ['Corpo de Titã', '25 Tração + 15 Tenacidade', 'Transporta pesos extremamente elevados sem as penalidades comuns de movimento ou esforço, nos limites definidos pelo mestre.'],
  ['Ruína Avassaladora', '25 Tração + 20 Armas Pesadas', 'Ativo, 10 mana, uma vez por cena. Golpe com arma pesada que recebe +2 dados de dano e pode destruir ou comprometer estruturas resistentes.'],
  ['Força Absoluta', '25 Tração + 20 Tenacidade + 15 Determinação', 'Uma vez por cena, realiza um feito físico além dos limites humanos: romper contenções extremas, mover objetos gigantescos ou superar uma oposição física extraordinária. O mestre decide a viabilidade.'],
]);

const destreza = arvore('destreza', 'Destreza', '#ffe24d', 'destreza', false, 'Reflexos, velocidade, precisão, agilidade, coordenação e controle corporal.', [
  ['Controle Corporal', '1 Destreza', 'Recebe +2 em testes de Acrobacia e para evitar quedas ou deixar objetos caírem involuntariamente.'],
  ['Reação Instintiva', '2 Destreza + 2 Genialidade', 'Recebe +2 em testes de Reflexo e iniciativa.'],
  ['Mãos Precisas', '3 Destreza', 'Recebe +2 em tarefas manuais delicadas: abrir fechaduras, desarmar mecanismos, primeiros socorros e desenhar círculos mágicos.'],
  ['Passos Leves', '4 Destreza', 'Recebe +2 em Furtividade relacionada à movimentação. Não produz ruídos ao caminhar sobre superfícies comuns.'],
  ['Deslocamento Fluido', '4 Destreza', 'Recebe vantagem em testes de Furtividade que envolvam interagir silenciosamente com objetos.'],
  ['Postura de Combate', '5 Destreza', 'Recebe +2 em testes para evitar ser flanqueado ou perder o equilíbrio em combate corpo a corpo.'],
  ['Manejo Ágil', '5 Destreza + 5 Armas Leves', 'Sacar ou guardar uma arma leve passa a ser uma ação livre.'],
  ['Movimento Ágil', '6 Destreza', 'Aumenta seu deslocamento em 1,5 metro.'],
  ['Esquiva Precisa', '7 Destreza + 2 Genialidade', 'Armas leves deixam de ter vantagem contra suas Esquivas.'],
  ['Equilíbrio Dinâmico', '8 Destreza', 'Levantar-se após uma queda não consome deslocamento, e não sofre penalidades por lutar em superfícies instáveis.'],
  ['Acrobacia Defensiva', '8 Destreza + 2 Genialidade', 'Após uma Esquiva bem-sucedida, pode terminar o movimento em uma posição vantajosa, como atrás de cobertura ou em superfície elevada acessível.'],
  ['Estocada Precisa', '8 Destreza + 5 Armas Leves', 'Com arma leve, se acertar, pode reduzir o dano para que a próxima reação defensiva do alvo receba -2.'],
  ['Finta Corporal', '9 Destreza + 5 Genialidade', 'Uma vez por turno, faz um movimento enganoso contra um adversário corpo a corpo. Ele faz um teste de Genialidade; se falhar, tem desvantagem na próxima reação contra seu ataque.'],
  ['Mira Estável', '10 Destreza + 3 Genialidade', 'Se não se moveu no turno, ignora desvantagens em ataques à distância causadas só pela velocidade ou distância do alvo.'],
  ['Coordenação Manual', '11 Destreza', 'Manipula objetos de forma independente com as duas mãos. Recebe vantagem em tarefas de movimentos simultâneos e coordenados.'],
  ['Passo de Combate', '12 Destreza', 'Uma vez por turno, após acertar um ataque corpo a corpo, pode se deslocar 1,5 m sem provocar reação do alvo.'],
  ['Dança das Lâminas', '12 Destreza + 5 Armas Leves', 'Seus ataques com armas leves causam um dado adicional de dano do mesmo tipo (uma adaga de 1d6 passa a 2d6).'],
  ['Reflexos Condicionados', '13 Destreza + 2 Genialidade', 'Uma vez por rodada, após uma Esquiva bem-sucedida, ajusta sua posição em até 1,5 m sem consumir deslocamento.'],
  ['Mira em Movimento', '14 Destreza + 3 Genialidade', 'Ataques à distância após movimentação não sofrem penalidades causadas só pelo deslocamento.'],
  ['Passos Adaptáveis', '15 Destreza', 'Atravessa terrenos levemente difíceis sem penalidades de deslocamento.'],
  ['Ponto Cego', '15 Destreza + 10 Genialidade + 5 Armas Leves', 'Com arma leve, em vez de receber vantagem, atinge pontos de difícil proteção, contornando certas proteções ou defesas conforme a situação.'],
  ['Ataque Oportunista', '16 Destreza + 5 Genialidade', 'Quando um adversário falha na reação contra sua Finta Corporal, seu próximo ataque contra ele recebe +2 de precisão.'],
  ['Resposta Imediata', '16 Destreza + 2 Genialidade', 'Após uma Esquiva bem-sucedida, seu próximo ataque contra o mesmo adversário recebe vantagem até o fim do seu próximo turno.'],
  ['Ponto Vulnerável', '17 Destreza + 5 Genialidade', 'Após observar um adversário por uma rodada, seu primeiro ataque à distância que o acertar em cada rodada causa +1d6 de dano.'],
  ['Ambidestria', '18 Destreza + 3 Genialidade', 'Sacar, guardar ou trocar dois objetos ao mesmo tempo é uma única ação livre. Não dá benefícios de combate com duas armas.'],
  ['Controle Milimétrico', '18 Destreza + 8 Genialidade', 'Recebe vantagem em testes de precisão extrema, como acertar pequenos objetos, mecanismos ou partes de equipamentos.'],
  ['Quebra de Ritmo', '19 Destreza + 5 Genialidade', 'Quando um inimigo erra um ataque corpo a corpo contra você, recebe +2 no próximo ataque corpo a corpo contra ele até o fim do seu próximo turno.'],
  ['Impulso Acrobático', '20 Destreza', 'Dobra a distância dos seus saltos, sem precisar de corrida.'],
  ['Precisão Mortal', '20 Destreza + 15 Armas Leves + 10 Genialidade', 'Com arma leve, pode sacrificar parte do dano para atingir uma região vulnerável, podendo causar sangramento, dificultar movimentos ou comprometer o combate do alvo.'],
  ['Precisão Cirúrgica', '21 Destreza + 5 Genialidade', 'Ao acertar, pode sacrificar todo o dano para uma ação de precisão (desarmar, cortar uma corda, atingir um mecanismo) ou mirar nos olhos: o alvo faz teste de Reflexo e, se falhar, fica cego até o fim do próximo turno.'],
  ['Leitura de Movimento', '22 Destreza + 8 Genialidade', 'Após observar uma técnica de um adversário, recebe +2 em reações contra ela pelo resto da cena.'],
  ['Dança de Guerra', '23 Destreza + 15 Genialidade', 'Uma vez por cena, por três rodadas, após acertar um ataque corpo a corpo pode se deslocar até 3 m sem provocar reação do alvo e recebe +2 na próxima reação contra ele (uma vez por turno).'],
  ['Mobilidade Avançada', '24 Destreza + 8 Determinação', 'Ativo, 5 mana. Durante o deslocamento, atravessa espaços ocupados por inimigos e corre sobre superfícies verticais. Deve terminar em uma superfície que o sustente.'],
  ['Tiro Perfeito', '25 Destreza + 15 Genialidade', 'Uma vez por cena, um ataque à distância ignora coberturas parciais e reduz em 5 a proteção física do alvo. Ainda precisa acertar a rolagem.'],
  ['Sincronia Perfeita', '25 Destreza + 10 Determinação + 10 Genialidade', 'Efeito ainda não definido no documento.'],
]);

const vitalidade = arvore('vitalidade', 'Vitalidade', '#7dff9b', 'vitalidade', false, 'Suportar danos, resistir ao desgaste físico e continuar lutando no limite. Sem trilhas: basta cumprir os requisitos.', [
  ['Fôlego Prolongado', '1 Vitalidade', 'Recebe +2 em testes de resistência respiratória, prender a respiração e suportar atividades físicas prolongadas.'],
  ['Tolerância à Dor', '2 Vitalidade', 'Recebe +2 para resistir a efeitos de dor intensa. Ferimentos têm efeito normal, mas a dor não o faz desistir de uma ação.'],
  ['Constituição Robusta', '3 Vitalidade', 'Recebe +2 em testes para resistir a doenças, infecções e enfermidades comuns.'],
  ['Recuperação de Fôlego', '3 Vitalidade', 'Após uma atividade física exaustiva, recupera o fôlego em metade do tempo habitual.'],
  ['Marcha Incansável', '4 Vitalidade', 'Recebe +2 para resistir à exaustão de caminhadas, corridas e viagens prolongadas.'],
  ['Resistência a Impactos', '4 Vitalidade', 'Recebe +2 para resistir a consequências físicas de quedas, colisões e pancadas.'],
  ['Sangue Frio', '5 Vitalidade + 3 Determinação', 'Recebe +2 para resistir a efeitos físicos que provoquem pânico, tremores ou perda de controle corporal.'],
  ['Resistência a Toxinas', '5 Vitalidade + 5 Genialidade', 'Recebe +2 para resistir a venenos, toxinas e substâncias químicas prejudiciais.'],
  ['Adaptação Ambiental', '6 Vitalidade', 'Suporta temperaturas moderadamente altas ou baixas por mais tempo antes de sofrer consequências físicas.'],
  ['Dor Familiar', '7 Vitalidade + 5 Determinação', 'Não sofre penalidades causadas só pela dor em combate, se o ferimento não impedir fisicamente a ação.'],
  ['Recuperação Acelerada', '8 Vitalidade + 5 Genialidade', 'Ao receber tratamento médico ou usar recursos de recuperação, recebe +1 dado na recuperação de vida.'],
  ['Resistência Muscular', '8 Vitalidade + 5 Tração', 'Recebe +2 para resistir a lesões musculares, distensões e consequências de esforço excessivo.'],
  ['Último Esforço', '9 Vitalidade + 5 Determinação', 'Uma vez por cena, quando sofrer um efeito que o incapacitaria, faz um teste de Vitalidade; com sucesso, permanece consciente e realiza uma última ação antes do efeito.'],
  ['Pele Endurecida', '10 Vitalidade', 'Recebe 1 ponto de redução de dano físico permanente.'],
  ['Resistência à Exaustão', '10 Vitalidade + 5 Tração', 'Reduz pela metade o tempo para se recuperar da exaustão física comum.'],
  ['Regeneração Vital', '12 Vitalidade + 8 Determinação', 'Ativo, 5 mana, uma vez por cena. Recupera 1d6 pontos de vida. Não regenera membros nem ferimentos extremamente graves.'],
  ['Corpo Resiliente', '12 Vitalidade + 8 Tração', 'Recebe +3 para resistir a empurrões, derrubadas e deslocamentos forçados.'],
  ['Adaptação Térmica', '13 Vitalidade + 5 Genialidade', 'Permanece em ambientes de calor ou frio intensos por períodos bem maiores antes de sofrer consequências.'],
  ['Resistência Sobrenatural', '15 Vitalidade + 10 Determinação', 'Recebe +2 para resistir a efeitos sobrenaturais sobre o organismo, como doenças paranormais, deterioração corporal e alterações físicas forçadas.'],
  ['Persistência Absoluta', '15 Vitalidade + 10 Determinação', 'Enquanto consciente, não sofre penalidades só pela gravidade dos ferimentos. Não impede incapacitação, perda de membros ou impossibilidade física.'],
  ['Resistência Aprimorada', '15 Vitalidade + 10 Tração', 'Recebe mais 2 pontos de redução de dano físico permanente.'],
  ['Recuperação Profunda', '15 Vitalidade + 10 Genialidade', 'Em um descanso longo, recupera vida adicional equivalente a 1 dado de recuperação.'],
  ['Resistência a Condições Extremas', '17 Vitalidade + 10 Genialidade', 'Recebe vantagem para resistir a condições ambientais extremas: falta de oxigênio, pressão elevada, frio ou calor intensos prolongados.'],
  ['Corpo Inquebrável', '18 Vitalidade + 10 Tração', 'Recebe +3 para resistir a fraturas, lesões graves e danos de impactos físicos.'],
  ['Adrenalina Vital', '18 Vitalidade + 10 Determinação', 'Ativo, 8 mana, uma vez por cena. Por 2 rodadas, ignora penalidades físicas de ferimentos, exaustão e dor. Não recupera vida nem impede incapacitação.'],
  ['Imunidade Desenvolvida', '20 Vitalidade + 10 Genialidade', 'Recebe vantagem para resistir a venenos, doenças, infecções e toxinas naturais. Efeitos sobrenaturais ainda o afetam normalmente.'],
  ['Regeneração Avançada', '20 Vitalidade + 15 Determinação', 'Ativo, 10 mana, uma vez por cena. Recupera 2d6 pontos de vida e pode encerrar um sangramento ou outra condição física debilitante não sobrenatural.'],
  ['Resistência Inabalável', '20 Vitalidade + 15 Tração', 'Recebe 3 pontos adicionais de redução de dano físico enquanto estiver consciente.'],
  ['Sobrevivente Nato', '20 Vitalidade + 15 Genialidade', 'Recebe vantagem em testes de sobrevivência: encontrar recursos, suportar longos períodos sem alimentação e identificar condições perigosas.'],
  ['Além da Dor', '22 Vitalidade + 15 Determinação', 'Uma vez por cena, por 2 rodadas, ignora os efeitos debilitantes de ferimentos. Não impede a morte nem recupera partes perdidas.'],
  ['Regeneração Extraordinária', '22 Vitalidade + 15 Determinação + 10 Genialidade', 'Ativo, 15 mana, uma vez por cena. Recupera 3d6 pontos de vida e pode estabilizar ferimentos extremamente graves. Não regenera membros nem elimina efeitos sobrenaturais persistentes.'],
  ['Corpo Adaptado', '23 Vitalidade + 15 Genialidade', 'Após sobreviver a uma exposição significativa a uma condição ambiental, recebe +2 para resistir a ela pelo resto da cena. Não dá imunidade a condições fatais.'],
  ['Resistência Absoluta', '25 Vitalidade + 15 Tração + 15 Determinação', 'Recebe 5 pontos adicionais de redução de dano físico permanente.'],
  ['Sobrevivência Impossível', '25 Vitalidade + 20 Determinação', 'Uma vez por cena, quando um ataque ou efeito o mataria imediatamente, permanece vivo com 1 ponto de vida.'],
  ['Evolução Biológica', '25 Vitalidade + 20 Genialidade + 15 Determinação', 'Escolha uma especialização permanente: Regeneração (recuperação natural de vida duplicada), Resistência (+2 de redução de dano físico) ou Adaptação (vantagem contra doenças, venenos e condições extremas).'],
]);

const encanto = arvore('encanto', 'Encanto', '#ff8de0', 'encanto', false, 'Manipulação, influência, presença, provocação e expressão da mana.', [
  ['Manipulador', '2 Encanto', 'Passivo. Recebe +2 em testes de Manipulação.'],
  ['Voz Ressonante', '4 Encanto + 3 Determinação', 'Ativo, 3 mana. Uma frase com ressonância sobrenatural: quem ouve volta a atenção para você. Escolha Atenção, Alerta (voz projetada muito longe) ou Interrupção (interrompe falas e concentração). Não controla pensamentos.'],
  ['Cara de Inocente', '5 Encanto', 'Passivo. Recebe +2 em Manipulação para esconder envolvimento em situações suspeitas, se não houver provas conclusivas.'],
  ['Isca', '6 Encanto', 'Ativo, 1 ação. Provoca um adversário: ele faz um teste de Determinação e, se falhar, tende a atacar você no próximo ataque, se isso não for perigo extremo para ele.'],
  ['Mentira Descarada', '8 Encanto + 5 Genialidade', 'Passivo. Recebe +3 em Manipulação para mentir, disfarçar informações ou sustentar uma falsa identidade.'],
  ['Presença Marcante', '9 Encanto', 'Passivo. Atrai naturalmente a atenção ao entrar em um ambiente. Recebe +2 em Persuasão para causar boa primeira impressão.'],
  ['Grito de Guerra', '10 Encanto + 5 Determinação', 'Ativo, 5 mana. Aliados que ouvirem recebem +2 no próximo teste ofensivo ou defensivo até o fim da próxima rodada.'],
  ['Mudança de Assunto', '11 Encanto', 'Ativo, 1 interação. Os interlocutores fazem um teste de Genialidade; se falharem, perdem o foco e passam ao novo assunto, se for plausível.'],
  ['Deboche', '12 Encanto', 'Ativo, 1 ação. O alvo faz um teste de Determinação; se falhar, tem desvantagem no próximo ataque que fizer.'],
  ['Voz Ecoante', '14 Encanto + 8 Determinação', 'Ativo, 4 mana. Deixa um fragmento de mana numa frase; até o fim da próxima rodada, pode fazê-lo repetir a frase com sua voz, mesmo em outro lugar.'],
  ['Presença Aterradora', '15 Encanto + 10 Determinação', 'Ativo, 6 mana. Criaturas próximas fazem um teste de Determinação; se falharem, ficam Amedrontadas por uma rodada.'],
  ['Falsa Vulnerabilidade', '16 Encanto + 5 Destreza', 'Ativo, 1 ação. Simula uma abertura. O adversário faz um teste de Genialidade; se falhar, você recebe vantagem no próximo ataque contra ele.'],
  ['Negociador Nato', '17 Encanto + 10 Genialidade', 'Passivo. Recebe +3 em Persuasão e percebe oportunidades de negociação que passariam despercebidas.'],
  ['Atuação Perfeita', '18 Encanto + 10 Genialidade', 'Passivo. Recebe +3 em Atuação e disfarce comportamental, e imita maneirismos de quem observou com cuidado.'],
  ['Manipulação de Expectativas', '19 Encanto + 10 Genialidade', 'Ativo, 1 interação. O alvo faz um teste de Genialidade; se falhar, acredita na intenção falsa e você recebe vantagem na próxima ação para surpreendê-lo.'],
  ['Foco Absoluto', '20 Encanto + 12 Determinação', 'Ativo, 7 mana. A criatura faz um teste de Determinação; se falhar, não consegue ignorar você por uma rodada. Ainda pode se defender.'],
  ['Ameaça Silenciosa', '21 Encanto + 10 Determinação', 'Ativo, 5 mana. A criatura faz um teste de Determinação; se falhar, fica intimidada por uma rodada, hesitando em confrontá-lo.'],
  ['Voz Dominante', '22 Encanto + 15 Determinação', 'Ativo, 8 mana. A criatura faz um teste de Determinação; se falhar, executa uma ordem de uma palavra ("Pare", "Solte", "Ajoelhe", "Fuja"). Nada claramente suicida.'],
  ['Ímpeto Inspirador', '23 Encanto + 15 Determinação', 'Ativo, 8 mana. Um aliado repete imediatamente um teste de resistência mental que acabou de falhar. Uma vez por teste.'],
  ['Rei do Palco', '25 Encanto + 20 Determinação', 'Ativo, 10 mana, uma vez por cena. Por uma rodada, criaturas próximas que falharem em Determinação têm dificuldade para ignorar suas ações e palavras.'],
]);

const determinacao = arvore('determinacao', 'Determinação', '#b48cff', 'onipotencia', false, 'Armazenar, liberar e sustentar mana: o potencial energético do personagem.', [
  ['Núcleo Expandido', '5 Determinação', 'Passivo. Aumenta a capacidade máxima de mana em 10 pontos.'],
  ['Descarga Concentrada', '5 Determinação', 'Ativo. Concentra mana adicional numa conjuração, aumentando a potência do feitiço em +1 dado do mesmo tipo ou equivalente.'],
  ['Fortificação Corporal', '5 Determinação', 'Ativo. Envolve o corpo com mana: +2 em testes físicos e +2 em resistência física enquanto ativa.'],
  ['Fortificação de Equipamento', '8 Determinação', 'Ativo. Arma: +2 em ataque e +2 de dano. Equipamento defensivo: +2 em defesa e +2 de redução de dano quando a defesa funciona. Um equipamento por vez.'],
  ['Explosão de Mana', '10 Determinação', 'Ativo, 10 mana. Onda de pressão mágica que empurra todas as criaturas próximas. Pode ser combinada com feitiços.'],
  ['Circulação de Combate', '10 Determinação + 10 Genialidade', 'Passivo. Recupera mana igual a Genialidade ÷ 3 (para baixo) por rodada, sem usar mana nessa rodada.'],
  ['Reserva Desenvolvida', '16 Determinação', 'Passivo. Aumenta a capacidade máxima de mana em 20 pontos.'],
  ['Conjuração Adaptável', '15 Determinação + 15 Genialidade', 'Passivo. Adapta uma propriedade do feitiço ao conjurar (formato, direção, distribuição ou alcance), se for compatível com o original.'],
  ['Fortificação Avançada', '18 Determinação', 'Fortificação Corporal passa a dar +7 em testes físicos e resistência física; Fortificação de Equipamento passa a dar +7 nos testes e +7 de dano para armas.'],
  ['Liberação Avassaladora', '18 Determinação', 'Ativo. Multiplica o custo do feitiço (até três vezes) para multiplicar seus dados de dano: 10 mana e 1d8 viram 20 e 2d8 ou 30 e 3d8.'],
  ['Núcleo Excepcional', '20 Determinação', 'Passivo. Aumenta a capacidade máxima de mana em 30 pontos.'],
  ['Convergência Mágica', '20 Determinação + 20 Genialidade', 'Ativo. Combina dois feitiços compatíveis numa conjuração. Custa a soma dos custos, podendo aumentar pela complexidade.'],
  ['Fortificação Simultânea', '22 Determinação', 'Permite manter a Fortificação Corporal e a de Equipamento ao mesmo tempo.'],
]);

const genialidade = arvore('genialidade', 'Genialidade', '#6fc3ff', 'onisciencia', false, 'Compreender, analisar, controlar e desenvolver técnicas mágicas: o domínio técnico sobre a mana.', [
  ['Percepção Mágica', '3 Genialidade', 'Passivo. Percebe mana nas proximidades, sua direção, e distingue fontes mágicas de naturais.'],
  ['Controle Preciso', '5 Genialidade', 'Passivo. Manipula a mana com precisão, formando pequenos fios, estruturas e concentrações de energia.'],
  ['Meditação Eficiente', '6 Genialidade', 'Passivo. Recuperar toda a reserva meditando passa de cerca de 4 horas para 3 horas.'],
  ['Economia Energética', '8 Genialidade', 'Passivo. Reduz em 10% o custo de mana dos feitiços (arredondado para cima, mínimo 1).'],
  ['Leitura Arcana', '10 Genialidade', 'Passivo. Observando uma técnica, identifica afinidade, finalidade, funcionamento geral e pontos fracos. Técnicas complexas podem exigir testes.'],
  ['Ocultação de Fluxo', '12 Genialidade', 'Ativo. Esconde a presença mágica, dificulta a identificação da afinidade e disfarça a intensidade da reserva.'],
  ['Passo Explosivo', '10 Genialidade + 12 Determinação + 10 Tração + 10 Vitalidade', 'Ativo. Pequenas explosões de mana no corpo criam impulsos sucessivos em alta velocidade, podendo mudar de direção entre eles. O uso excessivo pode causar lesões; quanto mais impulsos, maior o risco.'],
  ['Conjuração Econômica', '15 Genialidade', 'Passivo. Reduz em 20% o custo de um feitiço estudado e dominado. Não acumula com Economia Energética: vale o maior desconto.'],
  ['Dissipação Técnica', '20 Genialidade + 20 Determinação', 'Ativo. Interfere na estrutura de um feitiço em formação, podendo interromper ou enfraquecer conjurações inimigas que compreenda.'],
  ['Criação de Técnicas', '20 Genialidade + 15 Determinação', 'Permite criar feitiços próprios, com experimentação, treino e aprovação do mestre.'],
  ['Fluxo Paralelo', '20 Genialidade + 20 Determinação', 'Passivo. Recupera Genialidade ÷ 5 (para baixo) de mana por rodada, mesmo usando mana na mesma rodada.'],
]);

const leves = arvore('leves', 'Armas Leves', '#dff3ff', 'leves', false, 'Velocidade, precisão, mobilidade e pressão constante. Adagas, punhais, facas, rapieiras leves e armas de arremesso.', [
  ['Ataque Relâmpago', '3 Armas Leves', 'Passivo. Recebe +2 em testes de acerto com ataques simples de armas leves.'],
  ['Golpe Preciso', '3 Armas Leves + 3 Destreza', 'Ativo, 3 mana. Recebe +2 no acerto. Se acertar, causa +1 dado de dano do mesmo tipo da arma.'],
  ['Passo Cortante', '3 Armas Leves + 3 Destreza', 'Passivo. Após um ataque simples com arma leve, pode se deslocar 5 m sem provocar reação do alvo. Uma vez por turno.'],
  ['Arremesso Treinado', '3 Armas Leves + 3 Destreza', 'Passivo. Recebe +2 em testes de acerto com armas leves arremessadas.'],
  ['Sequência Predatória', '5 Armas Leves + 5 Destreza', 'Passivo. Uma vez por turno, após acertar, o próximo ataque contra o mesmo alvo recebe +2 de acerto, acumulando até +8. Errar desfaz a sequência.'],
  ['Abertura Exposta', '5 Armas Leves + 5 Genialidade', 'Ativo, 3 mana. Ao atacar, pode abrir mão de metade do dano para criar um ponto vulnerável no inimigo.'],
  ['Dança Fantasma', '5 Armas Leves + 8 Destreza', 'Ativo, 4 mana. Desloca-se até metade do movimento sem provocar reações de inimigos ao alcance. Não atravessa obstáculos sólidos.'],
  ['Chuva de Lâminas', '5 Armas Leves + 8 Destreza', 'Ativo, 5 mana. Arremessa até três armas leves preparadas, com um teste de acerto para cada.'],
  ['Dança das Lâminas', '10 Armas Leves + 10 Destreza', 'Ativo, 5 mana. Dois ataques rápidos contra o mesmo alvo, cada um com seu teste; o segundo sofre -2.'],
  ['Corte Cirúrgico', '10 Armas Leves + 10 Destreza', 'Passivo. Direciona ataques a regiões específicas quando houver abertura plausível; o mestre decide o efeito. Não garante acerto, mas o dano é maximizado.'],
  ['Ângulo Cego', '10 Armas Leves + 10 Destreza + 5 Genialidade', 'Passivo. Contra um inimigo ocupado enfrentando outro personagem corpo a corpo, recebe +5 no acerto, se ele não estiver preparado para você.'],
  ['Trajetória Impossível', '10 Armas Leves + 10 Genialidade + 8 Destreza', 'Passivo. Arremessos com trajetórias incomuns, usando superfícies e ângulos para contornar obstáculos simples.'],
  ['Execução em Cadeia', '15 Armas Leves + 15 Destreza + 10 Genialidade', 'Passivo. Uma vez por rodada, ao eliminar um inimigo com arma leve, faz um ataque simples contra outro ao alcance sem gastar ação.'],
  ['Ponto Fatal', '15 Armas Leves + 15 Genialidade + 10 Destreza', 'Ativo, 8 mana. Contra um alvo com ponto vulnerável, se acertar, causa +2 dados de dano e recebe +5 de acerto.'],
  ['Fantasma do Campo de Batalha', '15 Armas Leves + 15 Destreza + 10 Determinação', 'Ativo, 8 mana, uma vez por cena. Por uma rodada, seus deslocamentos não provocam reações e você atravessa espaços ocupados por criaturas. Não termina dentro de um espaço ocupado.'],
  ['Arsenal Fantasma', '15 Armas Leves + 15 Genialidade + 10 Determinação', 'Ativo, 10 mana. Por uma rodada, armas leves arremessadas voltam à sua mão, se não estiverem presas, destruídas ou impedidas.'],
  ['Lâminas Retornáveis', '8 Armas Leves + 8 Genialidade', 'Passivo. Um fio de mana faz as adagas arremessadas voltarem à mão, se não estiverem presas, destruídas ou impedidas.', 'Adagas'],
  ['Corte Duplo', '10 Armas Leves + 10 Destreza', 'Passivo. Com duas adagas, faz um ataque combinado; se ambos acertarem, o segundo causa +1 dado de dano.', 'Adagas'],
  ['Arremesso em Sequência', '8 Armas Leves + 10 Destreza', 'Passivo. Arremessa duas facas na mesma ação, um teste para cada; o segundo recebe -2.', 'Facas de arremesso'],
  ['Trajetória Calculada', '10 Armas Leves + 10 Genialidade', 'Passivo. Arremessos com trajetórias indiretas, usando superfícies e ângulos para atingir adversários atrás de obstáculos.', 'Facas de arremesso'],
  ['Alvo Fácil', '8 Armas Leves + 8 Destreza', 'Passivo. Recebe +2 no acerto de estocadas direcionadas com rapieira. Se o alvo estiver Exposto, a estocada causa +1 dado de dano.', 'Rapieira'],
  ['Ponta Implacável', '10 Armas Leves + 10 Genialidade', 'Passivo. Ao acertar uma estocada com rapieira, pode sacrificar 1 dado de dano para ignorar 5 pontos de redução de dano físico.', 'Rapieira'],
]);

const medias = arvore('medias', 'Armas Médias', '#fff1b8', 'medias', false, 'Técnica, precisão, domínio espacial e respostas perfeitas. Espadas, katanas, lanças, bastões e clavas.', [
  ['Domínio da Arma', '3 Armas Médias', 'Passivo. Recebe +2 em testes de acerto com ataques simples de armas médias.'],
  ['Controle de Alcance', '3 Armas Médias + 3 Determinação', 'Passivo. Recebe +2 em percepção contra inimigos próximos, sempre atento ao seu alcance.'],
  ['Bloqueio Treinado', '3 Armas Médias + 3 Tração', 'Passivo. Recebe +2 em testes de Bloqueio com armas médias.'],
  ['Golpe Carregado', '3 Armas Médias + 5 Tração', 'Ativo, 3 mana. Gasta uma ação preparando: o próximo ataque até o fim do seu próximo turno causa +1 dado de dano.'],
  ['Golpe Técnico', '5 Armas Médias + 5 Destreza', 'Passivo. Uma vez por turno, antes de rolar, reduz o dano pela metade para receber +5 no acerto.'],
  ['Aparar', '5 Armas Médias + 5 Destreza', 'Passivo. Desbloqueia a reação Aparar com armas médias, com +2.'],
  ['Ataque Direcionado', '8 Armas Médias + 8 Genialidade', 'Passivo. Mira uma parte do corpo ou equipamento; se acertar, aplica um efeito coerente (desarmar, danificar, dificultar movimento), a critério do mestre.'],
  ['Domínio Simples', '8 Armas Médias + 8 Determinação + 5 Genialidade', 'Ativo, 5 mana por rodada. Parado, cria uma área de percepção do alcance da arma. Quando um inimigo entra, usa a reação para um corte com vantagem e +1 dado de dano, uma vez por rodada. Mover-se encerra.'],
  ['Corte de Ruptura', '8 Armas Médias + 10 Tração', 'Passivo. Ao acertar quem está bloqueando, disputa Tração; se vencer, rompe o bloqueio e o alvo fica Desequilibrado.'],
  ['Território Ameaçado', '10 Armas Médias + 10 Genialidade + 8 Destreza', 'Passivo. O Domínio Simples ganha +3 m de área e percebe melhor movimentos rápidos e aproximações.'],
  ['Contra-Aparada', '10 Armas Médias + 10 Destreza', 'Passivo. Uma vez por rodada, após Aparar com sucesso, contra-ataca com acerto garantido e dano normal.'],
  ['Leitura de Combate', '12 Armas Médias + 12 Genialidade', 'Passivo. Após observar um adversário por uma rodada, recebe +2 nas reações contra o próximo padrão de ataque que ele repetir na cena.'],
  ['Corte Dimensional', '15 Armas Médias + 15 Determinação + 10 Genialidade', 'Ativo, 10 mana. Projeta um corte de energia até 7 m além do alcance, com +1 dado de dano, atingindo alvos na trajetória e atravessando obstáculos sólidos.'],
  ['Domínio Implacável', '15 Armas Médias + 15 Determinação + 10 Genialidade', 'Passivo. O corte do Domínio Simples também deixa o alvo Exposto até o início do próximo turno dele.'],
  ['Defesa Adaptativa', '15 Armas Médias + 15 Destreza + 10 Tração', 'Passivo. Após Bloquear ou Aparar com sucesso, desloca-se até 5 m sem provocar reação do atacante. Uma vez por rodada.'],
  ['Corte do Vazio', '20 Armas Médias + 15 Determinação + 15 Genialidade', 'Ativo, 12 mana, uma vez por cena. Corte com vantagem que ignora até 5 de redução de dano físico e, se acertar, causa +2 dados de dano.'],
  ['Lâmina Defensiva', '8 Armas Médias + 8 Destreza', 'Passivo. Recebe +2 em testes de Aparar com espadas.', 'Espadas'],
  ['Corte Cruzado', '10 Armas Médias + 10 Destreza', 'Passivo. Uma vez por turno, muda a trajetória de um ataque com espada; se acertar, o alvo recebe -2 na reação contra você.', 'Espadas'],
  ['Defesa com Haste', '8 Armas Médias + 8 Tração', 'Passivo. Recebe +2 em Bloqueio com lanças contra ataques corpo a corpo.', 'Lanças'],
  ['Perfuração Direcionada', '10 Armas Médias + 10 Genialidade', 'Passivo. Um ataque perfurante contra uma abertura na defesa ignora 3 pontos de redução de dano físico.', 'Lanças'],
  ['Saque Relâmpago', '8 Armas Médias + 10 Destreza', 'Passivo. Uma vez por combate, saca a katana e ataca na mesma ação.', 'Katanas'],
  ['Corte Contínuo', '10 Armas Médias + 12 Destreza', 'Passivo. Um golpe de katana que tire 1/3 da vida de um inimigo pode arrancar um membro ou deixar uma lesão, a critério do mestre.', 'Katanas'],
]);

const pesadas = arvore('pesadas', 'Armas Pesadas', '#ffb48a', 'pesadas', false, 'Força, impacto, destruição de defesas e controle de área. Espadões, martelos, machados e lanças de grande porte.', [
  ['Golpe Poderoso', '3 Armas Pesadas + 3 Tração', 'Passivo. Recebe +2 de dano em ataques simples com armas pesadas.'],
  ['Pressão Pesada', '3 Armas Pesadas + 5 Tração', 'Passivo. Adversários que bloquearem seus ataques com armas pesadas geram vantagem no seu ataque.'],
  ['Preparação de Golpe', '3 Armas Pesadas + 3 Destreza', 'Passivo. Recebe +2 em testes para manter a preparação de um ataque pesado e não ser interrompido por deslocamentos leves.'],
  ['Impacto Brutal', '5 Armas Pesadas + 8 Tração', 'Passivo. Ao acertar corpo a corpo, pode empurrar o alvo 5 m; ele resiste com Tração.'],
  ['Rompedor de Guarda', '5 Armas Pesadas + 10 Tração', 'Passivo. Quando bloqueiam seu ataque, disputa Tração; se vencer, o adversário fica vulnerável.'],
  ['Carga Poderosa', '5 Armas Pesadas + 8 Tração', 'Ativo, 3 mana. Prepara um ataque por uma rodada: o próximo causa +1 dado de dano.'],
  ['Varredura', '5 Armas Pesadas + 5 Tração', 'Ativo, 4 mana. Ataque horizontal contra todos os adversários a até 3 m; cada um reage separadamente.'],
  ['Força Esmagadora', '10 Armas Pesadas + 10 Tração', 'Passivo. Ataques com armas pesadas ignoram 3 pontos de redução de dano físico.'],
  ['Destruidor de Escudos', '10 Armas Pesadas + 10 Tração + 5 Genialidade', 'Passivo. Ataques contra escudos, armaduras e equipamentos defensivos ignoram 5 de redução de dano estrutural.'],
  ['Golpe Demolidor', '10 Armas Pesadas + 10 Tração + 5 Vitalidade', 'Passivo. Ataques preparados ignoram 5 de redução de dano físico e podem comprometer estruturas resistentes.'],
  ['Impacto Sísmico', '10 Armas Pesadas + 10 Tração + 8 Vitalidade', 'Ativo, 6 mana. Golpeia o chão: criaturas na área fazem teste de Destreza e, se falharem, ficam Desequilibradas.'],
  ['Golpe Apocalíptico', '15 Armas Pesadas + 15 Tração + 10 Determinação', 'Ativo, 10 mana, uma vez por cena. Se acertar, +2 dados de dano e pode destruir estruturas resistentes. Exige preparação e deixa você vulnerável até o próximo turno.'],
  ['Ruptura Absoluta', '15 Armas Pesadas + 15 Tração + 10 Genialidade', 'Ativo, 8 mana. Contra defesa ou estrutura, +2 dados de dano e pode destruir proteções comuns. Contra criaturas, dano normal, mas compromete equipamentos.'],
  ['Colapso', '15 Armas Pesadas + 15 Tração + 10 Vitalidade', 'Ativo, 10 mana, uma vez por cena. Prepara por uma rodada; se acertar, +3 dados de dano e o alvo, se falhar em Tração, fica Desequilibrado e cai. Na preparação, não se move e tem desvantagem em reações.'],
  ['Devastação', '15 Armas Pesadas + 15 Tração + 15 Determinação', 'Ativo, 12 mana, uma vez por cena. Golpe amplo contra todos a até 7 m à frente; quem falhar a reação é empurrado 3 m. Estruturas recebem dano aumentado.'],
  ['Destruidor', '8 Armas Pesadas + 8 Tração', 'Passivo. Recebe +1 dado de dano contra adversários que estejam Bloqueando.', 'Espadões'],
  ['Corte Sedento', '10 Armas Pesadas + 10 Destreza', 'Passivo. Recebe vantagem ao atacar mais de um alvo de uma vez.', 'Espadões'],
  ['Impacto Concentrado', '8 Armas Pesadas + 10 Tração', 'Passivo. Ataques com martelos ignoram 3 de redução de dano de escudos e armaduras.', 'Martelos'],
  ['Abalo', '10 Armas Pesadas + 10 Vitalidade', 'Passivo. Ao acertar com martelo, criaturas adjacentes ao alvo fazem teste de Vitalidade e, se falharem, ficam Desequilibradas.', 'Martelos'],
  ['Corte Profundo', '8 Armas Pesadas + 8 Tração', 'Passivo. Ataques com machados pesados causam +1 dado de dano contra alvos sem proteção rígida.', 'Machados pesados'],
  ['Ruptura', '10 Armas Pesadas + 10 Genialidade', 'Passivo. Direciona ataques contra equipamentos defensivos, causando +1 dado de dano estrutural.', 'Machados pesados'],
]);

export const ARVORES: readonly Arvore[] = [tracao, destreza, vitalidade, genialidade, determinacao, encanto, leves, medias, pesadas, fogo, vento, magma];
export const TALENTOS: readonly Talento[] = ARVORES.flatMap(a => a.talentos);
export const TALENTO_POR_ID: ReadonlyMap<string, Talento> = new Map(TALENTOS.map(t => [t.id, t]));

/* O que o talento muda de fato nas rolagens e na ficha. Só entra aqui o bônus que vale sempre, ou no uso principal
   da perícia. O que depende da cena (contra quem, com que arma na mão, depois de qual ação) fica no texto, para a mesa aplicar.
   `canalizacao` vale só na habilidade do elemento; o dano vale em toda arma, ou só na categoria indicada. */
export type CategoriaDoEfeito = 'leve' | 'media' | 'pesada';
export type Efeito =
  | { tipo: 'pericia'; chave: string; soma?: number; vantagem?: number }
  | { tipo: 'canalizacao'; elemento: 'vento' | 'magma'; soma: number }
  | { tipo: 'ataque'; categoria: CategoriaDoEfeito; soma: number }
  | { tipo: 'dano'; categoria?: CategoriaDoEfeito; corpoACorpo?: true; soma?: number; dados?: number }
  | { tipo: 'mana'; soma: number }
  | { tipo: 'reducaoDano'; soma: number }
  | { tipo: 'iniciativa'; soma: number }
  | { tipo: 'economiaMana' };

const pericia = (chave: string, soma: number): Efeito => ({ tipo: 'pericia', chave, soma });
/* O documento fala em Manipulação e Persuasão, que não são perícias do sistema: valem Enganação e Negociação. */
const MOVIMENTO = ['acrobacia', 'escalada', 'natacao', 'corrida', 'equilibrio'];

/* [id, nome conferido no teste, efeitos]. O nome evita que uma linha nova numa árvore desloque o efeito para outro talento. */
export const EFEITOS: readonly (readonly [string, string, readonly Efeito[]])[] = [
  ['tracao-1', 'Força Bruta', [{ tipo: 'dano', corpoACorpo: true, soma: 2 }]],
  ['tracao-31', 'Potência Física', [{ tipo: 'dano', dados: 1 }]],
  ['destreza-1', 'Controle Corporal', [pericia('acrobacia', 2)]],
  ['destreza-2', 'Reação Instintiva', [{ tipo: 'iniciativa', soma: 2 }]],
  ['destreza-4', 'Passos Leves', [pericia('furtividade', 2)]],
  ['destreza-17', 'Dança das Lâminas', [{ tipo: 'dano', categoria: 'leve', dados: 1 }]],
  ['vitalidade-14', 'Pele Endurecida', [{ tipo: 'reducaoDano', soma: 1 }]],
  ['vitalidade-21', 'Resistência Aprimorada', [{ tipo: 'reducaoDano', soma: 2 }]],
  ['vitalidade-28', 'Resistência Inabalável', [{ tipo: 'reducaoDano', soma: 3 }]],
  ['vitalidade-29', 'Sobrevivente Nato', [{ tipo: 'pericia', chave: 'sobrevivencia', vantagem: 1 }]],
  ['vitalidade-33', 'Resistência Absoluta', [{ tipo: 'reducaoDano', soma: 5 }]],
  ['genialidade-4', 'Economia Energética', [{ tipo: 'economiaMana' }]],
  ['determinacao-1', 'Núcleo Expandido', [{ tipo: 'mana', soma: 10 }]],
  ['determinacao-7', 'Reserva Desenvolvida', [{ tipo: 'mana', soma: 20 }]],
  ['determinacao-11', 'Núcleo Excepcional', [{ tipo: 'mana', soma: 30 }]],
  ['encanto-1', 'Manipulador', [pericia('enganacao', 2)]],
  ['encanto-5', 'Mentira Descarada', [pericia('enganacao', 3)]],
  ['encanto-13', 'Negociador Nato', [pericia('negociacao', 3)]],
  ['encanto-14', 'Atuação Perfeita', [pericia('atuacao', 3)]],
  ['leves-1', 'Ataque Relâmpago', [{ tipo: 'ataque', categoria: 'leve', soma: 2 }]],
  ['medias-1', 'Domínio da Arma', [{ tipo: 'ataque', categoria: 'media', soma: 2 }]],
  ['pesadas-1', 'Golpe Poderoso', [{ tipo: 'dano', categoria: 'pesada', soma: 2 }]],
  ['fogo-4', 'Manipulação Ígnea', [pericia('canalizacaoMagica', 2)]],
  ['fogo-23', 'Domínio das Chamas', [pericia('canalizacaoMagica', 5)]],
  ['vento-2', 'Passo Leve', [pericia('acrobacia', 2), pericia('furtividade', 2)]],
  ['vento-3', 'Sensibilidade ao Vento', [pericia('percepcao', 2)]],
  ['vento-4', 'Manipulação de Correntes', [{ tipo: 'canalizacao', elemento: 'vento', soma: 2 }]],
  ['vento-11', 'Corrida Aerodinâmica', MOVIMENTO.map(k => pericia(k, 2))],
  ['vento-12', 'Percepção Aerodinâmica', [pericia('percepcao', 3)]],
  ['vento-16', 'Múltiplas Correntes', [{ tipo: 'canalizacao', elemento: 'vento', soma: 3 }]],
  ['magma-4', 'Controle Vulcânico', [{ tipo: 'canalizacao', elemento: 'magma', soma: 2 }]],
  ['magma-15', 'Manipulação Simultânea', [{ tipo: 'canalizacao', elemento: 'magma', soma: 3 }]],
  ['magma-19', 'Domínio Vulcânico', [{ tipo: 'canalizacao', elemento: 'magma', soma: 5 }]],
];
export const EFEITOS_POR_ID: ReadonlyMap<string, readonly Efeito[]> = new Map(EFEITOS.map(([id, , e]) => [id, e]));

const NOME_CATEGORIA: Record<CategoriaDoEfeito, string> = { leve: 'armas leves', media: 'armas médias', pesada: 'armas pesadas' };
/* Texto curto para a tela: diz o que a ficha já soma sozinha. `nomePericia` vem de quem chama, para não importar `regras.ts`. */
export function descreverEfeito(e: Efeito, nomePericia: (chave: string) => string): string {
  switch (e.tipo) {
    case 'pericia': return [e.soma && `+${e.soma}`, e.vantagem && `+${e.vantagem} de vantagem`].filter(Boolean).join(' e ') + ` em ${nomePericia(e.chave)}`;
    case 'canalizacao': return `+${e.soma} em Canalização mágica nas habilidades de ${e.elemento === 'vento' ? 'Vento' : 'Magma'}`;
    case 'ataque': return `+${e.soma} no ataque com ${NOME_CATEGORIA[e.categoria]}`;
    case 'dano': return [e.soma && `+${e.soma}`, e.dados && `+${e.dados} dado`].filter(Boolean).join(' e ') + ` no dano ${e.categoria ? `de ${NOME_CATEGORIA[e.categoria]}` : e.corpoACorpo ? 'corpo a corpo' : 'das armas'}`;
    case 'mana': return `+${e.soma} de mana máxima`;
    case 'reducaoDano': return `+${e.soma} de redução de dano físico`;
    case 'iniciativa': return `+${e.soma} na iniciativa`;
    case 'economiaMana': return '10% a menos no custo das habilidades (no mínimo 1 de desconto)';
  }
}
