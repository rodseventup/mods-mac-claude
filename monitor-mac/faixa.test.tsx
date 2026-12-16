import { expect, test } from 'claude-code/testing'

// O find() do teste ignora "alt": procura a imagem pela descrição de verdade.
async function svgCom(ui: { findAll: (q: never) => Promise<unknown[]> }, alt: string): Promise<unknown> {
  const todos = (await ui.findAll({ type: 'Svg' } as never)) as { props?: { alt?: string } }[]

  return todos.find(x => x.props?.alt === alt)
}

const amostra = {
  em: 0, ramTotal: 16 * 2 ** 30, ramUsada: 11 * 2 ** 30, ramApps: 0, ramFixa: 0, ramComprimida: 0, ramCache: 0,
  pressao: 1, swapTotal: 2 * 2 ** 30, swapUsado: 1.2 * 2 ** 30, discoTotal: 494e9, discoLivre: 115e9, claudeApp: 0, cpuPct: 23.4, nucleos: 10, carga: 3.9, appsCpu: [{ nome: "Claude", ramBytes: 0, processos: 3, comprimido: 0, cpu: 120 }], custoMs: 50,
  temp: { cpu: 48, estado: 'nominal' }, contexto: { pct: 34, tokens: 68000, janela: 200000 }, apps: [],
  appsSwap: [{ nome: 'Dia', ramBytes: 3e9, processos: 36, comprimido: 218 * 2 ** 20 }],
  sessoes: [
    { pid: 10, id: 'local_a', propria: true, nome: 'Atual', pasta: 'projeto', status: 'idle', origem: 'App', remoto: false, ramBytes: 1e9 },
    { pid: 11, id: 'local_b', propria: false, nome: 'Revisar relatório trimestral', pasta: 'projeto', status: 'idle', origem: 'App', remoto: false, ramBytes: 1e9 },
  ],
}

// Versão em que Svg dentro de Button já é aceito. Motor antigo: o teste roda com a seta em texto.
const versao = '2.1.345'
test('faixa desenha', async ($, on) => {
  on('session.version', () => ({ value: { version: versao } }) as never)
  on('state.get', (_, e) => {
    const k = JSON.stringify(e)
    const v = k.includes('agora') || k.includes('inicio') ? { shape: 'amostra-7', value: amostra } : k.includes('historico') ? { shape: 'historico-1', value: [] } : k.includes('acabou') ? { shape: 'acabou-1', value: ['local_a', 'local_b'] } : k.includes('pendSelos') ? { shape: 'pendselos-3', value: [{ id: 'claude', texto: '3', icone: 'lapis', cor: '#8b6fd6', alt: '3 pendências do Claude', novo: false }, { id: 'avisos', texto: '12', icone: 'sino', cor: '#ff9f0a', alt: '12 pendências (lista Pendências, atrasados e de hoje)', novo: true }] } : { shape: 'erro-1', value: null }

    return { value: { value: v, version: 1 } }
  })
  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount({
      plugin: 'monitor-mac', component: 'AbovePrompt', surface,
      props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 80, scroll: { offset: 0, bodyRows: 9 }, view: {} },
    } as never)
    const t = await ui.find({ type: 'Text', text: /Revisar rela/ })
    const selo = (await ui.find({ type: 'Svg' } as never)) as { props?: { alt?: string } } | undefined
    // agenda e pendências saíram daqui (mod "pendencias")
    expect(await ui.find({ type: 'Text', text: /Responder: proposta/ })).toBeFalsy()
    // selos de Pendências (ícone + número) na linha de cima
    if (surface === 'desktop') expect(await svgCom(ui, '12 pendências (lista Pendências, atrasados e de hoje)')).toBeTruthy()
    if (surface === 'desktop') expect(await svgCom(ui, '3 pendências do Claude')).toBeTruthy()
    else expect(await ui.find({ type: 'Text', text: /^🔔 12/ })).toBeTruthy()
    if (surface === 'desktop') expect(selo?.props?.alt).toBe('Contexto usado desta sessão: 34%')
    if (surface === 'desktop') expect(await svgCom(ui, 'Processador em uso 23%')).toBeTruthy()
    if (surface === 'desktop') {
      expect(await svgCom(ui, 'Recolher: só os selos')).toBeTruthy()
      expect(await svgCom(ui, 'Desligar o monitor')).toBeTruthy()
    } else {
      // no terminal não existe Svg: tudo tem de aparecer em texto
      expect(await ui.find({ type: 'Text', text: /^CPU 23%$/ })).toBeTruthy()
      expect(await ui.find({ type: 'Text', text: /^\s∨\s$/ })).toBeTruthy()
    }
    console.log(surface, 'texto:', t?.text ?? '(nada)')
    expect(t).toBeTruthy()
    // sessão que acabou de trabalhar e não foi aberta: nome em verde
    const nomeFim = (await ui.find({ type: 'Text', text: /^Revisar relatório trimestral$/ })) as { props?: { color?: string } } | undefined
    expect(nomeFim?.props?.color).toBe('#34c759')
    // nesta sessão: nome segue no azul de destaque, só a bolinha fica verde
    const nomeAtual = (await ui.find({ type: 'Text', text: /^Atual$/ })) as { props?: { color?: string } } | undefined
    expect(nomeAtual?.props?.color).toBeUndefined()
    const bolinhas = (await ui.findAll({ type: 'Text', text: /^● $/ } as never)) as { props?: { color?: string } }[]
    expect(bolinhas.filter(b => b.props?.color === '#34c759').length).toBe(2)
    // GB e ✕ sempre visíveis ao lado do nome (sem mouse por cima)
    expect(await ui.find({ type: 'Text', text: / – .+ GB/ })).toBeTruthy()
    expect(await ui.find({ type: 'Text', text: /✕/ })).toBeTruthy()
    await ui.unmount()
  }
})

test('painel desenha', async ($, on) => {
  on('state.get', (_, e) => {
    const k = JSON.stringify(e)
    const v = k.includes('agora') || k.includes('inicio') ? { shape: 'amostra-7', value: amostra } : k.includes('historico') ? { shape: 'historico-1', value: [] } : k.includes('acabou') ? { shape: 'acabou-1', value: ['local_a', 'local_b'] } : k.includes('pendSelos') ? { shape: 'pendselos-3', value: [{ id: 'claude', texto: '3', icone: 'lapis', cor: '#8b6fd6', alt: '3 pendências do Claude', novo: false }, { id: 'avisos', texto: '12', icone: 'sino', cor: '#ff9f0a', alt: '12 pendências (lista Pendências, atrasados e de hoje)', novo: true }] } : { shape: 'erro-1', value: null }

    return { value: { value: v, version: 1 } }
  })
  const ui = await $.ui.mount({
    plugin: 'monitor-mac', component: 'Pane', requestId: 'monitor-mac', surface: 'desktop',
    props: { title: 'Monitor', isFocused: false, bodyColumns: 40, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
  } as never)
  expect(await ui.find({ type: 'Text', text: /Revisar rela/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /TOP APPS SWAP/ })).toBeTruthy()
  // mini-cards do Mac, lado a lado
  for (const k of ['TEMP', 'CPU', 'RAM', 'SWAP', 'SSD']) expect(await ui.find({ type: 'Text', text: new RegExp(`^${k}$`) })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /^23%$/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /TOP APPS CPU/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /218 MB/ })).toBeTruthy()
  await ui.unmount()
})

test('desligado: a barra vira só o botão de ligar e os selos de pendências', async ($, on) => {
  on('state.get', (_, e) => {
    const k = JSON.stringify(e)
    const v = k.includes('desligado') ? { shape: 'desl-1', value: true } : k.includes('agora') ? { shape: 'amostra-7', value: amostra } : k.includes('pendSelos') ? { shape: 'pendselos-3', value: [{ id: 'avisos', texto: '12', icone: 'sino', cor: '#ff9f0a', alt: '12 pendências', novo: false }] } : { shape: 'erro-1', value: null }

    return { value: { value: v, version: 1 } }
  })
  const faixa = await $.ui.mount({
    plugin: 'monitor-mac', component: 'AbovePrompt', surface: 'desktop',
    props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 80, scroll: { offset: 0, bodyRows: 9 }, view: {} },
  } as never)
  expect(await faixa.find({ type: 'Text', text: /^\s⏻\s$/ })).toBeTruthy()
  expect(await svgCom(faixa, '12 pendências')).toBeTruthy()
  expect(await svgCom(faixa, 'Processador em uso 23%')).toBeFalsy()
  await faixa.unmount()
  const painel = await $.ui.mount({
    plugin: 'monitor-mac', component: 'Pane', requestId: 'monitor-mac', surface: 'desktop',
    props: { title: 'Monitor', isFocused: false, bodyColumns: 40, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
  } as never)
  expect(await painel.find({ type: 'Text', text: /Monitor desligado/ })).toBeTruthy()
  await painel.unmount()
})

test('∨ recolhe: só os selos; ∧ abre de novo; guarda para as outras sessões', async ($, on) => {
  on('session.version', () => ({ value: { version: versao } }) as never)
  const gravado = new Map<string, string>()
  on('state.get', (_, e, next) => {
    const k = JSON.stringify(e)
    if (k.includes('minimizado') || k.includes('desligado')) return next(e) // estes mudam de verdade
    const v = k.includes('agora') || k.includes('inicio') ? { shape: 'amostra-7', value: amostra } : k.includes('historico') ? { shape: 'historico-1', value: [] } : k.includes('pendSelos') ? { shape: 'pendselos-3', value: [{ id: 'avisos', texto: '12', icone: 'sino', cor: '#ff9f0a', alt: '12 pendências', novo: false }] } : { shape: 'erro-1', value: null }

    return { value: { value: v, version: 1 } }
  })
  on('session.info', () => ({ value: { transcriptPath: '/Users/x/.claude/projects/p/minha-sessao.jsonl' } }) as never)
  on('fs.read', (_, e) => {
    const t = gravado.get(e.path.split('/').pop() ?? '')
    if (t === undefined) throw new Error('não existe')
    return { value: t } as never
  })
  on('fs.write', (_, e) => {
    gravado.set(e.path.split('/').pop() ?? '', String((e as { text?: string }).text ?? ''))
    return { value: undefined } as never
  })
  const ui = await $.ui.mount({
    plugin: 'monitor-mac', component: 'AbovePrompt', surface: 'desktop',
    props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 80, scroll: { offset: 0, bodyRows: 9 }, view: {} },
  } as never)
  const sessoes = () => ui.find({ type: 'Text', text: / – .+ GB/ })
  expect(await sessoes()).toBeTruthy()
  await ui.press({ key: 'minimizar-monitor' } as never)
  expect(await sessoes()).toBeFalsy()
  expect(await svgCom(ui, 'Processador em uso 23%')).toBeTruthy()
  expect(await svgCom(ui, '12 pendências')).toBeTruthy()
  expect(await svgCom(ui, 'Abrir a barra')).toBeTruthy()
  expect(JSON.parse(gravado.get('monitor-config.json') ?? '{}').minimizado).toBe(true)
  // ∧ abre de volta
  await ui.press({ key: 'minimizar-monitor' } as never)
  expect(await sessoes()).toBeTruthy()
  expect(JSON.parse(gravado.get('monitor-config.json') ?? '{}').minimizado).toBe(false)
  await ui.press({ key: 'minimizar-monitor' } as never)
  await ui.press({ key: 'desligar-monitor' } as never)
  expect(await svgCom(ui, 'Processador em uso 23%')).toBeFalsy()
  expect(await svgCom(ui, 'Ligar o monitor')).toBeTruthy()
  // desligar não perde o "minimizado": ao religar volta como estava
  expect(JSON.parse(gravado.get('monitor-config.json') ?? '{}')).toEqual({ minimizado: true, ligado: false })
  await ui.unmount()
})

test('motor antigo: a barra aparece com a seta em texto', async ($, on) => {
  on('session.version', () => ({ value: { version: '2.1.327' } }) as never)
  on('state.get', (_, e) => {
    const k = JSON.stringify(e)

    return { value: { value: k.includes('agora') ? { shape: 'amostra-7', value: amostra } : { shape: 'erro-1', value: null }, version: 1 } }
  })
  const ui = await $.ui.mount({
    plugin: 'monitor-mac', component: 'AbovePrompt', surface: 'desktop',
    props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 80, scroll: { offset: 0, bodyRows: 9 }, view: {} },
  } as never)
  expect(await svgCom(ui, 'Processador em uso 23%')).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /^\s∨\s$/ })).toBeTruthy()
  await ui.unmount()
})

// Por último: estes testes medem de verdade e deixam a medição na memória do mod.
// Uma medição só para todas as sessões: conta quantas vezes o script de medição roda de verdade.
const CASOS: [string, { medicaoHa: number | null; travaHa: number | null; ligado: boolean; carga?: number }, number][] = [
  ['outra sessão mediu há 1 s: só lê o arquivo', { medicaoHa: 1000, travaHa: null, ligado: true }, 0],
  ['medição vencida: esta sessão mede', { medicaoHa: 60000, travaHa: null, ligado: true }, 1],
  ['nunca mediu: esta sessão mede', { medicaoHa: null, travaHa: null, ligado: true }, 1],
  ['vencida, mas outra sessão está medindo agora: espera', { medicaoHa: 60000, travaHa: 1000, ligado: true }, 0],
  ['trava velha (a sessão fechou no meio): assume', { medicaoHa: 60000, travaHa: 30000, ligado: true }, 1],
  ['Mac sobrecarregado: medição de 15 s ainda vale', { medicaoHa: 15000, travaHa: null, ligado: true, carga: 80 }, 0],
  ['desligado pelo botão: não mede', { medicaoHa: null, travaHa: null, ligado: false }, 0],
]
for (const [nome, c, esperado] of CASOS) {
  test(`medição compartilhada — ${nome}`, async ($, on) => {
    let medicoes = 0
    const arquivos = new Map<string, string>()
    arquivos.set('monitor-config.json', JSON.stringify({ ligado: c.ligado }))
    if (c.medicaoHa !== null) {
      const em = Date.now() - c.medicaoHa
      arquivos.set('medicao.json', JSON.stringify({ em, a: { ...amostra, em, carga: c.carga ?? 3.9 }, ticks: null, cmprs: {}, cmprsEm: 0 }))
    }
    if (c.travaHa !== null) arquivos.set('medicao.lock', JSON.stringify({ eu: 'outra-sessao', em: Date.now() - c.travaHa }))
    const nomeArq = (p: string) => p.split('/').pop() ?? ''
    on('fs.read', (_, e) => {
      const t = arquivos.get(nomeArq(e.path))
      if (t === undefined) throw new Error('não existe')
      return { value: t } as never
    })
    on('fs.write', (_, e) => {
      arquivos.set(nomeArq(e.path), String((e as { text?: string }).text ?? ''))
      return { value: undefined } as never
    })
    on('session.info', () => ({ value: { transcriptPath: '/Users/x/.claude/projects/p/minha-sessao.jsonl' } }) as never)
    on('process.run', (_, e) => {
      const cmd = e.argv.join(' ')
      if (cmd.includes('@@MEM')) medicoes += 1
      return { value: { exitCode: 0, stdout: '@@MEM\n17179869184\n1\n@@PS\n1 0 100 0.1 /sbin/launchd\n', stderr: '' } } as never
    })
    const ui = await $.ui.mount({
      plugin: 'monitor-mac', component: 'Pane', requestId: 'monitor-mac', surface: 'desktop',
      props: { title: 'Monitor', isFocused: false, bodyColumns: 40, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
    } as never)
    await ui.press({ key: 'medir' } as never)
    expect(medicoes).toBe(esperado)
    // sem erro na tela: o zero é porque decidiu não medir, não porque quebrou
    expect(await ui.find({ type: 'Text', text: /no implementation|erro|Error/i })).toBeFalsy()
    expect(await ui.find({ type: 'Text', text: c.ligado ? (c.medicaoHa === null || esperado === 1 ? /CPU/ : /Revisar relatório/) : /Monitor desligado/ })).toBeTruthy()
    if (esperado === 1) expect(JSON.parse(arquivos.get('medicao.json') ?? '{}').a.ramTotal).toBe(17179869184)
    await ui.unmount()
  })
}

// Sessão pesada: cada chamada ao Claude demora. Depois de medir uma vez, a barra tem de desenhar
// sem pedir nada a ele, lendo a cópia em memória.
test('sessão lenta: a barra desenha sem chamar o Claude', { timeoutMs: 40000 }, async ($, on) => {
  const arquivos = new Map<string, string>([['monitor-config.json', '{}']])
  const nomeArq = (p: string) => p.split('/').pop() ?? ''
  on('fs.read', (_, e) => {
    const t = arquivos.get(nomeArq(e.path))
    if (t === undefined) throw new Error('não existe')
    return { value: t } as never
  })
  on('fs.write', (_, e) => {
    arquivos.set(nomeArq(e.path), String((e as { text?: string }).text ?? ''))
    return { value: undefined } as never
  })
  on('session.info', () => ({ value: { transcriptPath: '/Users/x/.claude/projects/p/minha-sessao.jsonl' } }) as never)
  on('session.version', () => ({ value: { version: '2.1.345' } }) as never)
  on('process.run', () => ({ value: { exitCode: 0, stdout: '@@MEM\n17179869184\n1\n@@PS\n1 0 100 0.1 /sbin/launchd\n', stderr: '' } }) as never)
  let lento = false
  let chamadas = 0
  on('state.get', async (_, e, next) => {
    if (lento) {
      chamadas += 1
      await new Promise(r => setTimeout(r, 2000)) // 2 s por chamada, como numa sessão sobrecarregada
    }
    return next(e)
  })
  const painel = await $.ui.mount({
    plugin: 'monitor-mac', component: 'Pane', requestId: 'monitor-mac', surface: 'desktop',
    props: { title: 'Monitor', isFocused: false, bodyColumns: 40, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
  } as never)
  await painel.press({ key: 'medir' } as never)
  await painel.unmount()
  lento = true
  const inicio = Date.now()
  const ui = await $.ui.mount({
    plugin: 'monitor-mac', component: 'AbovePrompt', surface: 'desktop',
    props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 80, scroll: { offset: 0, bodyRows: 9 }, view: {} },
  } as never)
  const ms = Date.now() - inicio
  expect(await svgCom(ui, 'RAM em uso 0,0 GB') ?? (await ui.find({ type: 'Text', text: /RAM/ }))).toBeTruthy()
  console.log('barra em', ms, 'ms com', chamadas, 'chamadas ao Claude')
  expect(chamadas).toBe(0)
  expect(ms).toBeLessThan(1500)
  await ui.unmount()
})
