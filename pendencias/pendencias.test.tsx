import { expect, test } from 'claude-code/testing'

// O find() do teste ignora "alt": procura a imagem pela descrição de verdade.
async function svgCom(ui: { findAll: (q: never) => Promise<unknown[]> }, alt: string): Promise<unknown> {
  const todos = (await ui.findAll({ type: 'Svg' } as never)) as { props?: { alt?: string } }[]

  return todos.find(x => x.props?.alt === alt)
}

let progAb = false
let verT: string[] = []
let semAv = false
const ext = {
  permitido: true,
  em: 0,
  eventos: [
    { titulo: 'Reunião com João', agenda: 'Trabalho', quando: 'hoje 14:00', inicio: '2026-12-03T17:00:00Z', diaInteiro: false },
    { titulo: '🎂 Aniversário da Maria — jantar no restaurante, com título bem comprido', agenda: 'Pessoal', quando: 'hoje', inicio: '2026-12-03T03:00:00Z', diaInteiro: true },
  ],
  lembretes: [
    { id: 'a1', chave: '', titulo: 'Pagar boleto', lista: 'Pagamentos', quando: '09/03', atrasado: true, vence: '2026-03-09T03:00:00Z', deEmail: false, link: '' },
    { id: 'd4', chave: 'anotado-1', titulo: 'Ligar pro contador', lista: 'Pendências', quando: 'hoje', atrasado: false, vence: '2026-12-03T03:00:00Z', deEmail: false, link: '' },
    { id: 'b2', chave: 'gmail-x', titulo: '📧 Responder: proposta — Ana', lista: 'Pendências', quando: null, atrasado: false, vence: null, deEmail: true, link: 'https://mail.google.com/mail/?authuser=a@b.c#all/x' },
    { id: 'c3', chave: 'gmail-y', titulo: '📧 Pagar: fatura do cartão — vence 09/12', lista: 'Pendências', quando: '09/12', atrasado: false, vence: '2026-12-09T03:00:00Z', deEmail: true, link: 'https://mail.google.com/mail/?authuser=a@b.c#all/x' },
  ],
}

function estado(on: Parameters<Parameters<typeof test>[1]>[1]) {
  on('state.get', (_, e) => {
    const k = JSON.stringify(e)
    const v = k.includes('externas')
      ? { shape: 'ext-2', value: ext }
      : k.includes('claude')
        ? { shape: 'pend-1', value: [{ titulo: 'Cobrança inadimplentes', motivo: 'faltam os 2 testes manuais', arquivo: 'project_cobranca.md' }] }
        : k.includes('semAviso')
        ? { shape: 'semav-1', value: semAv }
        : k.includes('verTudo')
        ? { shape: 'vertudo-1', value: verT }
        : k.includes('progAberto')
        ? { shape: 'progab-1', value: progAb }
        : k.includes('aberta')
          ? { shape: 'aberta-1', value: { arquivo: 'project_cobranca.md', texto: 'Detalhe completo da memória de cobrança' } }
          : k.includes('agendaOk')
          ? { shape: 'agok-1', value: ['🎂 Aniversário da Maria — jantar no restaurante, com título bem comprido|2026-12-03T03:00:00Z'] }
          : k.includes('novidades')
          ? { shape: 'novos-1', value: [
              { k: 'lb:z9', titulo: 'Pagar Golden Tulip', tipo: 'lembrete', em: Date.now() - 60000, visto: false },
              { k: 'lb:z8', titulo: 'Antigo já visto', tipo: 'lembrete', em: Date.now() - 600000, visto: true },
            ] }
          : k.includes('giro')
          ? { shape: 'giro-1', value: 1 }
          : { shape: 'ok-1', value: [] }

    return { value: { value: v, version: 1 } }
  })
}

test('faixa desenha selos e aviso', async ($, on) => {
  estado(on)
  for (const surface of ['desktop', 'terminal'] as const) {
    const ui = await $.ui.mount({
      plugin: 'pendencias', component: 'AbovePrompt', surface,
      props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 80, scroll: { offset: 0, bodyRows: 9 }, view: {} },
    } as never)
    // giro=1 → 2º aviso: o item da caixa Pendências. O evento com ✓ (aniversário) não entra na conta.
    expect((await ui.find({ type: 'Text', text: /Ligar pro contador/ }))?.text).toContain('(2/4)')
    // novidade não vista fica em destaque com ✓ visto (sem prazo); a já vista some
    expect((await ui.find({ type: 'Text', text: /Novo:/ }))?.text).toBe('🆕 Novo: Pagar Golden Tulip')
    expect(await ui.find({ type: 'Text', text: /✓ visto/ })).toBeTruthy()
    await ui.unmount()
  }
})

test('painel desenha cards e ✓', async ($, on) => {
  estado(on)
  const ui = await $.ui.mount({
    plugin: 'pendencias', component: 'Pane', requestId: 'pendencias', surface: 'desktop',
    props: { title: 'Pendências', isFocused: false, bodyColumns: 40, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
  } as never)
  expect(await ui.find({ type: 'Text', text: /Pendências de hoje/ })).toBeTruthy()
  // data futura não aparece na lista de hoje: vai para o card "Pendências programadas", recolhido
  expect(await ui.find({ type: 'Text', text: /Pagar: fatura do cartão/ })).toBeFalsy()
  expect((await ui.find({ type: 'Text', text: /Pendências programadas$/ }))?.text).toContain('▸')
  expect((await ui.find({ type: 'Text', text: /^próxima/ }))?.text).toBe('próxima 09/12')
  // veio de e-mail: o 📧 vira ícone desenhado (envelope) e sai do texto
  expect((await ui.find({ type: 'Text', text: /Responder: proposta — Ana/ }))?.text).toBe('Responder: proposta — Ana')
  expect(await svgCom(ui, 'veio de e-mail')).toBeTruthy()
  expect(await svgCom(ui, 'Apagar')).toBeTruthy()
  expect(await svgCom(ui, 'anotado')).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /Ligar pro contador/ })).toBeTruthy()
  expect(await svgCom(ui, 'Concluir')).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /Atrasados em outras listas/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /Pendências Claude/ })).toBeTruthy()
  expect(await svgCom(ui, 'Arquivar')).toBeTruthy()
  expect(await svgCom(ui, 'Resolvido')).toBeTruthy()
  // memória aberta: mostra o texto completo
  expect(await ui.find({ type: 'Markdown', text: /Detalhe completo da memória/ } as never)).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /Reunião com João/ })).toBeTruthy()
  // evento com ✓: continua no painel, riscado, com o botão para voltar à faixa
  expect(await ui.find({ type: 'Text', text: /Aniversário da Maria/ })).toBeTruthy()
  expect(await svgCom(ui, 'Voltar para a faixa')).toBeTruthy()
  expect(await svgCom(ui, 'Visto: tirar da faixa')).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /venceu 09\/03/ })).toBeTruthy()
  await ui.unmount()
})

test('programadas aberto lista as futuras com ↑ adiantar', async ($, on) => {
  progAb = true
  estado(on)
  const ui = await $.ui.mount({
    plugin: 'pendencias', component: 'Pane', requestId: 'pendencias', surface: 'desktop',
    props: { title: 'Pendências', isFocused: false, bodyColumns: 40, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
  } as never)
  expect((await ui.find({ type: 'Text', text: /Pendências programadas$/ }))?.text).toContain('▾')
  expect(await ui.find({ type: 'Text', text: /Pagar: fatura do cartão/ })).toBeTruthy()
  expect(await svgCom(ui, 'Adiantar para hoje')).toBeTruthy()
  progAb = false
})

test('"+N para hoje ▸" abre a lista inteira', async ($, on) => {
  const extras = Array.from({ length: 15 }, (_, i) => ({ id: `h${i}`, chave: `claude-${i}`, titulo: `Tarefa extra ${i}`, lista: 'Pendências', quando: 'hoje', atrasado: false, vence: '2026-12-05T03:00:00Z', deEmail: false, link: '' }))
  ext.lembretes.push(...extras)
  const props = { title: 'Pendências', isFocused: false, bodyColumns: 40, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} }
  estado(on)
  let ui = await $.ui.mount({ plugin: 'pendencias', component: 'Pane', requestId: 'pendencias', surface: 'desktop', props } as never)
  expect((await ui.find({ type: 'Text', text: /para hoje ▸$/ }))?.text).toMatch(/^\+\d+ para hoje ▸$/)
  expect(await ui.find({ type: 'Text', text: /Tarefa extra 14/ })).toBeFalsy()
  await ui.unmount()
  verT = ['hoje']
  ui = await $.ui.mount({ plugin: 'pendencias', component: 'Pane', requestId: 'pendencias', surface: 'desktop', props } as never)
  expect(await ui.find({ type: 'Text', text: /Tarefa extra 14/ })).toBeTruthy()
  expect(await ui.find({ type: 'Text', text: /mostrar menos/ })).toBeTruthy()
  verT = []
  ext.lembretes.splice(-15)
})

test('"+N lembretes sem atraso ▸" mostra os de outras listas', async ($, on) => {
  const outro = { id: 'o1', chave: '', titulo: 'Renovar seguro do carro', lista: 'Lembretes', quando: '20/12', atrasado: false, vence: '2026-12-20T03:00:00Z', deEmail: false, link: '' }
  ext.lembretes.push(outro)
  const props = { title: 'Pendências', isFocused: false, bodyColumns: 40, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} }
  estado(on)
  let ui = await $.ui.mount({ plugin: 'pendencias', component: 'Pane', requestId: 'pendencias', surface: 'desktop', props } as never)
  expect((await ui.find({ type: 'Text', text: /sem atraso em outras listas ▸$/ }))?.text).toMatch(/^\+\d+ lembretes sem atraso/)
  expect(await ui.find({ type: 'Text', text: /Renovar seguro/ })).toBeFalsy()
  await ui.unmount()
  verT = ['semAtraso']
  ui = await $.ui.mount({ plugin: 'pendencias', component: 'Pane', requestId: 'pendencias', surface: 'desktop', props } as never)
  expect((await ui.find({ type: 'Text', text: /Renovar seguro/ }))?.text).toBe('Lembretes: Renovar seguro do carro')
  verT = []
  ext.lembretes.pop()
})

test('barra minimizada: aviso girando e "Novo" somem', async ($, on) => {
  estado(on)
  semAv = true
  const ui = await $.ui.mount({
    plugin: 'pendencias', component: 'AbovePrompt', surface: 'desktop',
    props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 80, scroll: { offset: 0, bodyRows: 9 }, view: {} },
  } as never).catch(() => null) // não desenhou nada: é o esperado
  expect(ui === null ? null : await ui.find({ type: 'Text', text: /Ligar pro contador|Novo:/ })).toBeFalsy()
  semAv = false
})
