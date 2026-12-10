import { expect, test } from 'claude-code/testing'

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

test('faixa desenha', async ($, on) => {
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
    if (surface === 'desktop') expect(await ui.find({ type: 'Svg', alt: '12 pendências (lista Pendências, atrasados e de hoje)' } as never)).toBeTruthy()
    if (surface === 'desktop') expect(await ui.find({ type: 'Svg', alt: '3 pendências do Claude' } as never)).toBeTruthy()
    else expect(await ui.find({ type: 'Text', text: /^\s*12$/ })).toBeTruthy()
    if (surface === 'desktop') expect(selo?.props?.alt).toBe('Contexto usado desta sessão: 34%')
    if (surface === 'desktop') expect(await ui.find({ type: 'Svg', alt: 'Processador em uso 23%' } as never)).toBeTruthy()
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
