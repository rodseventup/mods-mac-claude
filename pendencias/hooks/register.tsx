import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Externas, Lembrete, Novo, Pendencia } from '../types'

// Painel "Pendências": agenda e lembretes do Mac (a lista "Pendências" é a caixa de
// entrada dos agentes, como a vigia de e-mails) e as pendências do Claude (memórias).
// Na faixa acima do campo: só o aviso girando. Os selos 📝/🔔 vão para a linha de cima (faixa do Monitor, via pendencias-selos-<projeto>.json).

const PAINEL = 'pendencias'

// Só trabalha na sessão que está na tela (o app só desenha a barra dela). Fora da tela, a cada
// 15 s só pede um redesenho para descobrir se voltou a aparecer, e não lê nem grava nada.
let vistoEm = 0
let sondadoEm = 0
const naTela = () => Date.now() - vistoEm < 45000
function seVisivel($: EngineInterface, tarefa: () => unknown): void {
  if (naTela()) {
    void tarefa()
    return
  }
  if (Date.now() - sondadoEm >= 15000) {
    sondadoEm = Date.now()
    $.ui.invalidate('ui.render')
  }
}
const TITULO = 'Pendências'
const LISTA = 'Pendências'
const APP = 'Monitor Agenda.app' // em bin/: lê e conclui lembretes com a permissão do macOS

const externas = atom({ plugin: 'pendencias', key: 'externas' } as const, null, { shape: 'ext-2' })
const claude = atom({ plugin: 'pendencias', key: 'claude' } as const, null, { shape: 'pend-1' })
const giro = atom({ plugin: 'pendencias', key: 'giro' } as const, 0, { shape: 'giro-1' })
// ids concluídos pelo ✓, escondidos na hora até a próxima leitura confirmar
// memória do Claude aberta no painel (clique no título)
const aberta = atom({ plugin: 'pendencias', key: 'aberta' } as const, null, { shape: 'aberta-1' })
const concluidos = atom({ plugin: 'pendencias', key: 'concluidos' } as const, [], { shape: 'ok-1' })
// Eventos da Agenda marcados com ✓ (o Calendário não tem "concluir"): somem da faixa e ficam
// riscados no painel. Guardado em arquivo para valer em todas as sessões.
// Itens novos (lembrete, evento, pendência do Claude): aviso na faixa por 5 min + ponto no selo até ver.
const novidades = atom({ plugin: 'pendencias', key: 'novidades' } as const, [], { shape: 'novos-1' })
const agendaOk = atom({ plugin: 'pendencias', key: 'agendaOk' } as const, [], { shape: 'agok-1' })
// Card "Pendências programadas": começa recolhido; clicar no título abre/fecha
// Cards com "+N" clicado: mostram a lista inteira até clicar em "mostrar menos"
const verTudo = atom({ plugin: 'pendencias', key: 'verTudo' } as const, [], { shape: 'vertudo-1' })
const progAberto = atom({ plugin: 'pendencias', key: 'progAberto' } as const, false, { shape: 'progab-1' })
// Barra do Monitor recolhida (∨) ou desligada (✕): o aviso girando e o "🆕 Novo" somem junto.
// O ponto laranja no 🔔 continua avisando do que é novo.
const semAviso = atom({ plugin: 'pendencias', key: 'semAviso' } as const, false, { shape: 'semav-1' })
async function lerJanela($: EngineInterface): Promise<void> {
  const c = await lerJson<{ ligado?: boolean; minimizado?: boolean }>($, `${await dados($)}/monitor-config.json`, {})
  const some = c.minimizado === true || c.ligado === false
  if ((await read($, semAviso)) !== some) await update($, semAviso, () => some)
}
const chaveEv = (ev: { titulo: string; inicio: string }) => `${ev.titulo}|${ev.inicio}`
// Código curto da chave para key/scope da UI (escopo de hover aceita no máximo 64 caracteres)
const curto = (texto: string) => {
  let h = 5381
  for (let i = 0; i < texto.length; i++) h = ((h * 33) ^ texto.charCodeAt(i)) >>> 0
  return h.toString(36)
}

const COR_ATRASO = '#ff9f0a'
const COR_PEND = '#d97757' // laranja do Claude (selo ✎ na faixa e setas das memórias)
const COR_NEUTRA = '#6c7a89'
const INVISIVEL = 'rgba(0,0,0,0)'
const SELO_W = 30
const SELO_H = 15
const larguraSelo = (texto: string) => Math.max(SELO_W, Math.round(texto.length * 6.2 + 14))

function seloSvg(texto: string, cor: string, w: number): string {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${SELO_H}" width="${w}" height="${SELO_H}">` +
    `<rect x="0" y="0" width="${w}" height="${SELO_H}" rx="4" fill="${cor}"/>` +
    `<text x="${w / 2}" y="${SELO_H / 2 + 3.6}" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="10" font-weight="700" fill="#ffffff">${texto}</text>` +
    `</svg>`
  )
}

// Caixa só mostra o que é para agora: atrasado, de hoje ou sem data. O que tem data
// futura fica guardado no Lembretes e entra sozinho no dia (ex.: fatura que vence 09/12).
// Vencido mostra "ontem" ou "venceu dd/mm" (em laranja); o resto, a data como veio
const vencimento = (r: Lembrete) =>
  r.atrasado && r.quando !== null && r.quando !== 'ontem' && !r.quando.startsWith('hoje') ? `venceu ${r.quando}` : (r.quando ?? '')
// Anotado por /anotar ("anotado-…") ou pelo Claude a pedido ("claude-…")
const anotado = (r: Lembrete) => r.chave.startsWith('anotado-') || r.chave.startsWith('claude-')
const paraHoje = (r: Lembrete) => r.atrasado || r.vence === null || (r.quando ?? '').startsWith('hoje')

// Ícones desenhados (no lugar dos emojis): traço cinza, fundo transparente
const COR_ICONE = '#9a9a9a'
const ICONE = {
  // envelope = veio de e-mail
  email: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 14 10" width="14" height="10"><rect x="0.75" y="0.75" width="12.5" height="8.5" rx="1.5" fill="none" stroke="${COR_ICONE}" stroke-width="1.2"/><path d="M1.2 1.4 L7 5.6 L12.8 1.4" fill="none" stroke="${COR_ICONE}" stroke-width="1.2" stroke-linejoin="round"/></svg>`,
  // círculo com visto = concluir
  ok: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="16" height="16"><circle cx="8" cy="8" r="6.6" fill="none" stroke="${COR_ICONE}" stroke-width="1.2"/><path d="M5 8.2 L7.1 10.2 L11 6" fill="none" stroke="${COR_ICONE}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  // lápis = anotado por você (/anotar) ou pelo Claude a seu pedido
  lapis: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 14 14" width="12" height="12"><path d="M2 12 L2.6 9.4 L9.6 2.4 L11.6 4.4 L4.6 11.4 Z" fill="none" stroke="${COR_ICONE}" stroke-width="1.2" stroke-linejoin="round"/><path d="M8.4 3.6 L10.4 5.6" stroke="${COR_ICONE}" stroke-width="1.2"/></svg>`,
  // seta de resposta = pedir ao Claude para responder o e-mail
  responder: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="16" height="16"><path d="M6.5 4 L2.5 8 L6.5 12" fill="none" stroke="${COR_ICONE}" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/><path d="M3 8 H9.5 C11.9 8 13.5 9.6 13.5 12" fill="none" stroke="${COR_ICONE}" stroke-width="1.3" stroke-linecap="round"/></svg>`,
  // caixa de arquivo = arquivar memória
  arquivo: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="16" height="16"><rect x="2" y="3" width="12" height="3" rx="0.8" fill="none" stroke="${COR_ICONE}" stroke-width="1.2"/><path d="M3 6 V12.5 H13 V6" fill="none" stroke="${COR_ICONE}" stroke-width="1.2" stroke-linejoin="round"/><path d="M6.5 8.6 H9.5" stroke="${COR_ICONE}" stroke-width="1.2" stroke-linecap="round"/></svg>`,
  // lixeira = apagar
  // seta para cima = adiantar para hoje
  adiantar: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="16" height="16"><circle cx="8" cy="8" r="6.6" fill="none" stroke="${COR_ICONE}" stroke-width="1.2"/><path d="M8 11.2 V5 M5.4 7.4 L8 4.8 L10.6 7.4" fill="none" stroke="${COR_ICONE}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  lixo: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="16" height="16"><path d="M3 4.5 H13 M6.5 4.5 V3 H9.5 V4.5 M4.4 4.5 L5.1 13.2 H10.9 L11.6 4.5" fill="none" stroke="${COR_ICONE}" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M7 6.8 V11 M9 6.8 V11" stroke="${COR_ICONE}" stroke-width="1.1" stroke-linecap="round"/></svg>`,
}

// Cores dos cards (uma por assunto)
const COR_CARD = { agenda: '#4a8fe7', hoje: '#20a99a', programadas: '#7a6fd6', atrasados: '#e8863a', claude: '#d97757' }
// "#rrggbb" + transparência → "rgba(r,g,b,a)"
const tinta = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1), 16)

  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`
}
// Borda de destaque: a cor do card misturada com branco
const clarear = (hex: string, f: number) => {
  const n = parseInt(hex.slice(1), 16)
  const mix = (c: number) => Math.round(c + (255 - c) * f)

  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map(c => mix(c).toString(16).padStart(2, '0')).join('')}`
}
// Ícones dos cards, desenhados na cor do card
function iconeCard(tipo: string, cor: string): string {
  const s = `fill="none" stroke="${cor}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"`
  const corpo =
    tipo === 'agenda'
      ? `<rect x="2.5" y="3.5" width="11" height="10" rx="2" ${s}/><path d="M2.5 6.8 H13.5 M5.5 2 V4.5 M10.5 2 V4.5" ${s}/>`
      : tipo === 'hoje'
        ? `<circle cx="8" cy="8" r="5.8" ${s}/><path d="M5.4 8.2 L7.2 10 L10.8 6.2" ${s}/>`
        : tipo === 'programadas'
          ? `<circle cx="8" cy="8" r="5.8" ${s}/><path d="M8 4.6 V8 L10.4 9.6" ${s}/>`
        : tipo === 'atrasados'
          ? `<path d="M8 2.2 L14 13 H2 Z" ${s}/><path d="M8 6.5 V9.3" ${s}/><circle cx="8" cy="11.2" r="0.6" fill="${cor}"/>`
          : // claude: estrela de raios
            `<path d="M8 2 V14 M2 8 H14 M3.8 3.8 L12.2 12.2 M12.2 3.8 L3.8 12.2" ${s}/>`

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" width="16" height="16">${corpo}</svg>`
}

// ---------- leitura ----------

let idSessao: string | undefined
async function sessaoId($: EngineInterface): Promise<string> {
  if (idSessao === undefined) {
    const info = await $.session.info()
    idSessao = (info.transcriptPath.split('/').pop() ?? '').replace(/\.jsonl$/, '')
  }

  return idSessao
}

// Roda o app de Lembretes e devolve a última linha JSON que ele escreveu.
// `open --stdout` ACRESCENTA ao arquivo: apaga antes e lê só a última linha.
async function rodarApp($: EngineInterface, args: string[]): Promise<unknown> {
  const saida = `/tmp/pendencias-${(await sessaoId($)) || 'x'}.json`
  await $.fs.write(saida, '')
  await $.process.run(['/usr/bin/open', '-W', '-n', '-g', '--stdout', saida, `${$.plugin.root}/bin/${APP}`, ...(args.length > 0 ? ['--args', ...args] : [])], {
    timeoutMs: 60000,
  })
  const linhas = String(await $.fs.read(saida))
    .split('\n')
    .filter(l => l.trim() !== '')

  return JSON.parse(linhas[linhas.length - 1] ?? '{}')
}

// Tarefa de relógio: se a anterior ainda não acabou, pula esta vez (nunca empilha). Com o Mac
// sobrecarregado as tarefas se acumulavam e o Claude Code desligava o mod.
const ocupadas = new Set<string>()
async function umaPorVez(nome: string, tarefa: () => Promise<void>): Promise<void> {
  if (ocupadas.has(nome)) return
  ocupadas.add(nome)
  try {
    await tarefa()
  } catch {
    // tenta de novo na próxima volta
  } finally {
    ocupadas.delete(nome)
  }
}

// Uma leitura só para todas as sessões: quem achar externas.json vencido abre o app de Lembretes
// e grava; as outras só leem o arquivo (antes cada sessão abria o app a cada minuto).
const EXTERNAS_MS = 55000
const TRAVA_EXT_MS = 70000 // mais que o limite do app (60 s)
// true = esta sessão já está em dia pelo arquivo, ou outra está lendo agora
async function usarCompartilhada($: EngineInterface): Promise<boolean> {
  const pasta = await dados($)
  const c = await lerJson<Externas | null>($, `${pasta}/externas.json`, null)
  const minha = await read($, externas)
  if (c !== null && c.em > (minha?.em ?? 0)) {
    await update($, externas, () => c)
    await lerAgendaOk($)
    if (!concluindo) await update($, concluidos, () => [])
  }
  if (c !== null && Date.now() - c.em < EXTERNAS_MS) return true
  const eu = await sessaoId($)
  const trava = await lerJson($, `${pasta}/externas.lock`, { eu: '', em: 0 })
  if (trava.eu !== eu && Date.now() - trava.em < TRAVA_EXT_MS) return true
  await $.fs.write(`${pasta}/externas.lock`, JSON.stringify({ eu, em: Date.now() }))
  // Duas sessões ao mesmo tempo: fica quem escreveu por último na trava.
  const dono = await lerJson($, `${pasta}/externas.lock`, { eu, em: 0 })

  return dono.eu !== eu
}

let lendo = false
// compartilhar = leitura de rotina (aceita a de outra sessão). Sem ele, lê na hora: usado depois
// de concluir, apagar, adiantar ou anotar.
async function lerExternas($: EngineInterface, compartilhar = false): Promise<void> {
  if (lendo) return
  lendo = true
  let comTrava = false
  try {
    if (compartilhar) {
      if (await usarCompartilhada($)) return
      comTrava = true
    }
    const comeco = Date.now()
    const j = (await rodarApp($, [])) as {
      permissao?: { lembretes?: boolean; agenda?: boolean }
      lembretes?: {
        id?: string
        chave?: string
        titulo?: string
        lista?: string
        quando?: string
        atrasado?: boolean
        vence?: string
        deEmail?: boolean
        link?: string
      }[]
      eventos?: { titulo?: string; agenda?: string; quando?: string; inicio?: string; diaInteiro?: boolean }[]
    }
    const lembretes: Lembrete[] = (j.lembretes ?? []).map(r => {
      const titulo = String(r.titulo ?? '')

      return {
        id: String(r.id ?? ''),
        chave: String(r.chave ?? ''),
        // 📧 = veio de e-mail (os criados antes da regra do emoji ganham aqui)
        titulo: r.deEmail === true && !titulo.startsWith('📧') ? `📧 ${titulo}` : titulo,
        lista: String(r.lista ?? ''),
        quando: r.quando ?? null,
        atrasado: r.atrasado === true,
        vence: r.vence ?? null,
        deEmail: r.deEmail === true,
        link: String(r.link ?? ''),
      }
    })
    // atrasados (mais recentes primeiro), depois com data (mais próximos), depois sem data
    lembretes.sort((x, y) => {
      if (x.atrasado !== y.atrasado) return x.atrasado ? -1 : 1
      if ((x.vence === null) !== (y.vence === null)) return x.vence === null ? 1 : -1
      if (x.vence !== null && y.vence !== null) return x.atrasado ? y.vence.localeCompare(x.vence) : x.vence.localeCompare(y.vence)

      return 0
    })
    const ext: Externas = {
      permitido: j.permissao?.lembretes === true || j.permissao?.agenda === true,
      lembretes,
      eventos: (j.eventos ?? []).map(ev => ({
        titulo: String(ev.titulo ?? ''),
        agenda: String(ev.agenda ?? ''),
        quando: String(ev.quando ?? ''),
        inicio: String(ev.inicio ?? ''),
        diaInteiro: ev.diaInteiro === true,
      })),
      em: comeco,
    }
    await update($, externas, () => ext)
    await $.fs.write(`${await dados($)}/externas.json`, JSON.stringify(ext))
    await lerAgendaOk($)
    // Criados por pedido dele (/anotar, "anota aí") não são novidade: ele já sabe.
    await checarNovos($, 'ext', [
      ...lembretes.filter(r => !anotado(r)).map(r => ({ k: `lb:${r.id}`, titulo: r.titulo, tipo: 'lembrete' as const })),
      ...ext.eventos.map(ev => ({ k: `ev:${chaveEv(ev)}`, titulo: `📅 ${ev.quando} · ${ev.titulo}`, tipo: 'evento' as const })),
    ])
    // A leitura nova já mostra a verdade: some o que foi concluído, e um lembrete que
    // se repete volta com a próxima data (mesmo id) — por isso não escondemos mais nada.
    if (!concluindo) await update($, concluidos, () => [])
  } catch {
    // mantém a última leitura boa
  } finally {
    if (comTrava) {
      try {
        await $.fs.write(`${await dados($)}/externas.lock`, JSON.stringify({ eu: '', em: 0 }))
      } catch {
        // a trava vence sozinha
      }
    }
    lendo = false
  }
}

// /anotar <texto> [hoje|amanhã|dd/mm|dd/mm/aaaa]: cria na lista Pendências, direto,
// sem passar pelo Claude. Sem data → hoje (para aparecer já na lista de hoje).
const DATA_NO_FIM = /\s+(hoje|amanh[ãa]|\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)$/i
async function anotar($: EngineInterface, args: string): Promise<string> {
  let texto = args.trim()
  if (texto === '') return 'Use: /anotar <o que fazer> [hoje | amanhã | dd/mm]'
  let vence = 'hoje'
  const m = texto.match(DATA_NO_FIM)
  if (m) {
    vence = m[1]!
    texto = texto.slice(0, m.index).trim()
  }
  const limpo = texto.replace(/["`$\\]/g, '').slice(0, 120)
  const res = (await rodarApp($, ['--adicionar', limpo, '--chave', `anotado-${Date.now()}`, '--vence', vence])) as {
    ok?: boolean
    criado?: boolean
    erro?: string
  }
  void lerExternas($)

  return res.ok === true && res.criado === true ? `Anotado em Pendências: "${limpo}" (${vence}).` : `Não consegui anotar: ${res.erro ?? 'erro desconhecido'}.`
}

// Ferramenta que o Claude chama sozinho quando a pessoa pede, em português normal, para
// anotar/lembrar algo ("anota aí: ligar pro contador amanhã"). Mesmo efeito do /anotar.
const FERRAMENTA_ANOTAR = 'anotar_pendencia'
const DATA_OK = /^(hoje|amanh[ãa]|\d{1,2}\/\d{1,2}(\/\d{2,4})?|\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?)$/i
async function anotarPelaFerramenta($: EngineInterface, input: Record<string, unknown>): Promise<string> {
  const titulo = String(input['titulo'] ?? '').replace(/["`$\\\n]/g, '').trim().slice(0, 120)
  if (titulo === '') return 'Faltou o que anotar (titulo).'
  const v = String(input['vence'] ?? 'hoje').trim()
  const vence = DATA_OK.test(v) ? v : 'hoje'
  const res = (await rodarApp($, ['--adicionar', titulo, '--chave', `claude-${Date.now()}`, '--vence', vence])) as {
    ok?: boolean
    criado?: boolean
    erro?: string
  }
  void lerExternas($)

  return res.ok === true && res.criado === true
    ? `Anotado na lista Pendências do app Lembretes: "${titulo}" (vence: ${vence}).`
    : `Não consegui anotar: ${res.erro ?? 'erro desconhecido'}. Talvez falte a permissão de Lembretes (Ajustes do Sistema › Privacidade e Segurança › Lembretes).`
}

// Pasta comum a todas as sessões (novidades, selos, eventos marcados).
let pastaDados: string | undefined
async function dados($: EngineInterface): Promise<string> {
  if (pastaDados === undefined) {
    const info = await $.session.info()
    const home = info.transcriptPath.split('/.claude/')[0] ?? ''
    pastaDados = `${home}/Library/Application Support/Monitor Mac`
  }

  return pastaDados
}

async function lerJson<T>($: EngineInterface, caminho: string, padrao: T): Promise<T> {
  try {
    return JSON.parse(String(await $.fs.read(caminho))) as T
  } catch {
    return padrao
  }
}

// Botão lixeira: apaga o lembrete do app Lembretes (sincroniza pelo iCloud).
async function apagar($: EngineInterface, r: Lembrete): Promise<void> {
  if (r.id === '') return
  concluindo += 1
  await update($, concluidos, lista => [...lista, r.id])
  try {
    const res = (await rodarApp($, ['--apagar-id', r.id])) as { ok?: boolean }
    if (res.ok !== true) {
      await update($, concluidos, lista => lista.filter(id => id !== r.id))
      $.ui.toast('Não consegui apagar esse lembrete.')
    }
  } catch {
    await update($, concluidos, lista => lista.filter(id => id !== r.id))
  } finally {
    concluindo -= 1
  }
  await lerExternas($)
}

// Botão ✓: conclui o lembrete (sincroniza com o iPhone pelo iCloud).
let concluindo = 0
async function concluir($: EngineInterface, r: Lembrete): Promise<void> {
  if (r.id === '') return
  concluindo += 1
  await update($, concluidos, lista => [...lista, r.id])
  try {
    const res = (await rodarApp($, ['--concluir-id', r.id])) as { ok?: boolean }
    if (res.ok !== true) {
      await update($, concluidos, lista => lista.filter(id => id !== r.id))
      $.ui.toast('Não consegui concluir esse lembrete.')
    }
  } catch {
    await update($, concluidos, lista => lista.filter(id => id !== r.id))
  } finally {
    concluindo -= 1
  }
  await lerExternas($)
}

// Botão ↑: traz um lembrete programado para hoje (muda a data no Lembretes; sincroniza com o iPhone).
async function adiantar($: EngineInterface, r: Lembrete): Promise<void> {
  if (r.id === '') return
  try {
    const res = (await rodarApp($, ['--vence-id', r.id, '--vence', 'hoje'])) as { ok?: boolean }
    if (res.ok !== true) $.ui.toast('Não consegui trazer esse lembrete para hoje.')
  } catch {
    $.ui.toast('Não consegui trazer esse lembrete para hoje.')
  }
  await lerExternas($)
}

// Pendências do Claude: linhas do MEMORY.md deste projeto (só memórias de projeto)
// cujo resumo diz que algo falta, não foi commitado, está inativo ou aberto.
const SINAL_PENDENTE = /falta|faltam|agendad|n[ãa]o commitado|pendente|nada executado|inativo|n[ãa]o corrigido|aberto em prod/i

async function lerClaude($: EngineInterface): Promise<void> {
  try {
    const info = await $.session.info()
    const pasta = info.transcriptPath.slice(0, info.transcriptPath.lastIndexOf('/'))
    const texto = await $.fs.read(`${pasta}/memory/MEMORY.md`)
    const lista: Pendencia[] = []
    for (const linha of String(texto).split('\n')) {
      const m = linha.trim().match(/^- \[(.+?)\]\((.+?)\)\s*[—-]\s*(.*)$/)
      if (!m || !m[2]!.startsWith('project_') || !SINAL_PENDENTE.test(m[3]!) || /✅ resolvido/i.test(m[3]!)) continue
      const trechos = m[3]!.split(/;\s*/)
      const motivo = (trechos.find(x => SINAL_PENDENTE.test(x)) ?? m[3]!).trim()
      lista.push({ titulo: m[1]!, motivo, arquivo: m[2]! })
    }
    await update($, claude, () => lista)
    const projeto = await projetoSessao($)
    await checarNovos($, `cla:${projeto}`, lista.map(x => ({ k: `cla:${projeto}:${x.arquivo}`, titulo: `✎ ${x.titulo}`, tipo: 'claude' as const })))
  } catch {
    await update($, claude, () => null)
  }
}

// ---------- Pendências do Claude: botões ----------
async function pastaMemoria($: EngineInterface): Promise<string> {
  const info = await $.session.info()

  return `${info.transcriptPath.slice(0, info.transcriptPath.lastIndexOf('/'))}/memory`
}

const hojeDdMm = () => {
  const d = new Date()

  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`
}

// ✓ Resolvido: marca a linha do índice ("✅ resolvido dd/mm") e anota no fim da memória.
// O resumo antigo fica, para o Claude saber o que foi feito.
async function resolverMemoria($: EngineInterface, x: Pendencia): Promise<void> {
  try {
    const pasta = await pastaMemoria($)
    const indice = String(await $.fs.read(`${pasta}/MEMORY.md`))
    const novo = indice
      .split('\n')
      .map(l => (l.includes(`](${x.arquivo})`) && !l.includes('✅ resolvido') ? l.replace(/\)\s*[—-]\s*/, `) — ✅ resolvido ${hojeDdMm()} (painel) · `) : l))
      .join('\n')
    await $.fs.write(`${pasta}/MEMORY.md`, novo)
    const corpo = String(await $.fs.read(`${pasta}/${x.arquivo}`))
    await $.fs.write(`${pasta}/${x.arquivo}`, `${corpo.trimEnd()}\n\n✅ Resolvido em ${hojeDdMm()} — marcado no painel Pendências.\n`)
  } catch {
    $.ui.toast('Não consegui marcar essa memória como resolvida.')
  }
  await lerClaude($)
}

// 🗄 Arquivar: tira do índice (o Claude para de carregar) e move o arquivo para memory/arquivo/.
// Reversível: o arquivo continua lá, e memory/arquivo/ARQUIVO.md lista o que saiu e quando.
async function arquivarMemoria($: EngineInterface, x: Pendencia): Promise<void> {
  try {
    const pasta = await pastaMemoria($)
    const indice = String(await $.fs.read(`${pasta}/MEMORY.md`))
    const linhas = indice.split('\n')
    const linha = linhas.find(l => l.includes(`](${x.arquivo})`)) ?? ''
    await $.process.run(['/bin/mkdir', '-p', `${pasta}/arquivo`])
    const mv = await $.process.run(['/bin/mv', '-n', `${pasta}/${x.arquivo}`, `${pasta}/arquivo/${x.arquivo}`])
    if (mv.exitCode !== 0) throw new Error(mv.stderr)
    await $.fs.write(`${pasta}/MEMORY.md`, linhas.filter(l => !l.includes(`](${x.arquivo})`)).join('\n'))
    let registro = ''
    try {
      registro = String(await $.fs.read(`${pasta}/arquivo/ARQUIVO.md`))
    } catch {
      registro = '# Memórias arquivadas pelo painel Pendências\nPara voltar: mover o arquivo de volta para memory/ e recolocar a linha no MEMORY.md.\n'
    }
    await $.fs.write(`${pasta}/arquivo/ARQUIVO.md`, `${registro.trimEnd()}\n- ${hojeDdMm()}: ${linha.replace(/^-\s*/, '')}\n`)
  } catch {
    $.ui.toast('Não consegui arquivar essa memória.')
  }
  await lerClaude($)
}

// Clique no título: abre/fecha o texto completo da memória (sem o cabeçalho técnico)
async function alternarMemoria($: EngineInterface, x: Pendencia): Promise<void> {
  const atual = await read($, aberta)
  if (atual?.arquivo === x.arquivo) {
    await update($, aberta, () => null)
    return
  }
  try {
    const bruto = String(await $.fs.read(`${await pastaMemoria($)}/${x.arquivo}`))
    const texto = bruto.replace(/^---\n[\s\S]*?\n---\n/, '').trim()
    await update($, aberta, () => ({ arquivo: x.arquivo, texto }))
  } catch {
    $.ui.toast('Não consegui abrir essa memória.')
  }
}

// ↩ Conversar: escreve no campo de mensagem; a pessoa completa (fazer, testar, ajustar…).
async function conversarMemoria($: EngineInterface, x: Pendencia): Promise<void> {
  const texto = `Sobre a pendência "${x.titulo}" (memória ${x.arquivo}, pendente: ${x.motivo}): `
  const res = await $.prompt.fill({ text: texto, mode: 'replace' })
  if (!res.isFilled) $.ui.toast('Não consegui escrever no campo de mensagem agora.')
}

// ---------- Novidades: o que apareceu desde a última olhada ----------
// Arquivo comum a todas as sessões (novidades.json): "base" guarda tudo que já foi visto
// alguma vez (chave → última vez), "fontes" as que já foram semeadas (a 1ª leitura de cada
// fonte não avisa nada, senão tudo viraria novo), "itens" os avisos.
type Novidades = { fontes: string[]; base: Record<string, number>; itens: Novo[] }
type Atual = { k: string; titulo: string; tipo: Novo['tipo'] }

async function projetoSessao($: EngineInterface): Promise<string> {
  const info = await $.session.info()
  const pasta = info.transcriptPath.slice(0, info.transcriptPath.lastIndexOf('/'))

  return pasta.slice(pasta.lastIndexOf('/') + 1)
}

async function checarNovos($: EngineInterface, fonte: string, atuais: Atual[]): Promise<void> {
  try {
    const arq = `${await dados($)}/novidades.json`
    const j = await lerJson<Novidades>($, arq, { fontes: [], base: {}, itens: [] })
    const agora = Date.now()
    const semear = !j.fontes.includes(fonte)
    let mudou = semear
    for (const a of atuais) {
      if (!semear && !(a.k in j.base) && !j.itens.some(x => x.k === a.k)) j.itens.push({ ...a, em: agora, visto: false })
      // a data só serve para a limpeza de 14 dias: basta renovar de 6 em 6 horas
      if (agora - (j.base[a.k] ?? 0) > 6 * 3600000) {
        j.base[a.k] = agora
        mudou = true
      }
    }
    if (!mudou) {
      await update($, novidades, () => j.itens)
      return
    }
    if (semear) j.fontes.push(fonte)
    // limpa: chave sumida há 14 dias, aviso visto há 1 dia, no máximo 50 avisos
    for (const [k, t] of Object.entries(j.base)) if (agora - t > 14 * 86400000) delete j.base[k]
    j.itens = j.itens.filter(x => !(x.visto && agora - x.em > 86400000)).slice(-50)
    await $.fs.write(arq, JSON.stringify(j))
    await update($, novidades, () => j.itens)
  } catch {
    // sem aviso desta vez
  }
}

// Relê o arquivo (outra sessão pode ter marcado como visto)
async function sincNovos($: EngineInterface): Promise<Novo[]> {
  const j = await lerJson<Novidades | null>($, `${await dados($)}/novidades.json`, null)
  const itens = j?.itens ?? []
  await update($, novidades, () => itens)

  return itens
}

async function marcarNovosVistos($: EngineInterface): Promise<void> {
  const arq = `${await dados($)}/novidades.json`
  const j = await lerJson<Novidades | null>($, arq, null)
  if (j === null || !j.itens.some(x => !x.visto)) return
  j.itens = j.itens.map(x => ({ ...x, visto: true }))
  await $.fs.write(arq, JSON.stringify(j))
  await update($, novidades, () => j.itens)
}

// Visíveis = sem os que acabaram de ser concluídos no ✓
// Selos 📝 (pendências do Claude) e 🔔 (caixa + atrasados + de hoje): quem desenha é a faixa
// do Monitor, na linha de cima. Aqui só gravamos os números num arquivo que ela lê.
type Selo = { id: string; texto: string; icone: 'lapis' | 'sino'; cor: string; alt: string; novo: boolean }
async function calcularSelos($: EngineInterface): Promise<Selo[]> {
  const ext = await visiveis($)
  const cla = await read($, claude)
  const caixa = ext?.lembretes.filter(r => r.lista === LISTA && paraHoje(r)) ?? []
  const atrasados = ext?.lembretes.filter(r => r.atrasado && r.lista !== LISTA) ?? []
  const deHoje = ext?.lembretes.filter(r => !r.atrasado && r.lista !== LISTA && (r.quando ?? '').startsWith('hoje')) ?? []
  const nAvisos = caixa.length + atrasados.length + deHoje.length
  const naoVistos = (await sincNovos($)).filter(x => !x.visto)
  const novoClaude = naoVistos.some(x => x.tipo === 'claude')
  const novoAviso = naoVistos.some(x => x.tipo !== 'claude')
  const selos: Selo[] = []
  if (cla !== null && cla.length > 0) selos.push({ id: 'claude', texto: String(cla.length), icone: 'lapis', cor: COR_PEND, alt: `${cla.length} pendências do Claude${novoClaude ? ' (tem nova)' : ''}`, novo: novoClaude })
  if (nAvisos > 0) {
    selos.push({
      id: 'avisos',
      texto: String(nAvisos),
      icone: 'sino',
      cor: atrasados.length > 0 || caixa.some(r => r.atrasado) ? COR_ATRASO : COR_NEUTRA,
      alt: `${nAvisos} pendências (lista Pendências, atrasados e de hoje)${novoAviso ? ' (tem novidade)' : ''}`,
      novo: novoAviso,
    })
  }

  return selos
}

let ultimoSelos = ''
let ultimoSelosEm = 0
async function gravarSelos($: EngineInterface): Promise<void> {
  if ((await read($, externas)) === null && (await read($, claude)) === null) return // ainda lendo
  const selos = await calcularSelos($)
  const txt = JSON.stringify(selos)
  // regrava se mudou ou a cada ~1 min (o Monitor ignora arquivo com mais de 10 min)
  if (txt === ultimoSelos && Date.now() - ultimoSelosEm < 60000) return
  ultimoSelos = txt
  ultimoSelosEm = Date.now()
  // Um arquivo por projeto (a pasta do projeto em ~/.claude/projects): cada sessão tem a sua
  // memória, e um arquivo só fazia o lápis piscar entre sessões de pastas diferentes.
  await $.fs.write(`${await dados($)}/pendencias-selos-${await projetoSessao($)}.json`, JSON.stringify({ em: Date.now(), selos }))
}

async function lerAgendaOk($: EngineInterface): Promise<void> {
  const lista = await lerJson<string[]>($, `${await dados($)}/agenda-ok.json`, [])
  await update($, agendaOk, () => lista)
}

async function marcarEvento($: EngineInterface, chave: string): Promise<void> {
  const arq = `${await dados($)}/agenda-ok.json`
  const atual = new Set(await lerJson<string[]>($, arq, []))
  if (atual.has(chave)) atual.delete(chave)
  else atual.add(chave)
  // só guarda eventos dos últimos 3 dias em diante (a chave termina com a data ISO do início)
  const limite = Date.now() - 3 * 86400000
  const lista = [...atual].filter(k => {
    const t = Date.parse(k.slice(k.lastIndexOf('|') + 1))
    return Number.isNaN(t) || t >= limite
  })
  await $.fs.write(arq, JSON.stringify(lista))
  await update($, agendaOk, () => lista)
}

async function visiveis($: EngineInterface): Promise<Externas | null> {
  const ext = await read($, externas)
  if (ext === null) return null
  const feitos = new Set(await read($, concluidos))

  return { ...ext, lembretes: ext.lembretes.filter(r => !feitos.has(r.id)) }
}

// O que a faixa mostra, calculado FORA do desenho (a cada 3 s, só na sessão que está na tela).
// O desenho só lê daqui: numa sessão muito pesada cada chamada ao Claude demorava e o desenho
// passava dos 30 s. Quando o resultado muda, pede o redesenho.
type Faixa = { some: boolean; giros: string[]; novos: Novo[]; n: number }
let faixaPend: Faixa | null = null
async function montarFaixa($: EngineInterface): Promise<Faixa> {
  const some = (await read($, semAviso)) === true
  const ext = await visiveis($)
  const okAgenda = new Set(await read($, agendaOk))

  const caixa = ext?.lembretes.filter(r => r.lista === LISTA && paraHoje(r)) ?? []
  const atrasados = ext?.lembretes.filter(r => r.atrasado && r.lista !== LISTA) ?? []
  const deHoje = ext?.lembretes.filter(r => !r.atrasado && r.lista !== LISTA && (r.quando ?? '').startsWith('hoje')) ?? []


  const giros = [
    ...(ext?.eventos ?? []).filter(ev => !okAgenda.has(chaveEv(ev))).map(ev => `📅 ${ev.quando} · ${ev.titulo}`),
    ...caixa.map(r => `${r.titulo.replace(/^📧\s*/, '✉ ')}${r.quando !== null ? ` · ${r.quando}` : ''}`),
    ...atrasados.map(r => `🔔 atrasado ${r.quando ?? ''} · ${r.titulo}`),
    ...deHoje.map(r => `🔔 ${r.quando ?? 'hoje'} · ${r.titulo}`),
  ]
  // Novidades ainda não vistas: linha própria, em destaque, até clicar ✓ visto ou abrir o painel.
  const novos = (await read($, novidades)).filter(x => !x.visto)
  return { some, giros, novos, n: await read($, giro) }
}
async function atualizarFaixa($: EngineInterface): Promise<void> {
  const nova = await montarFaixa($)
  const mudou = JSON.stringify(nova) !== JSON.stringify(faixaPend)
  faixaPend = nova
  if (mudou) $.ui.invalidate('ui.render')
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'pendencias', description: 'Abre o painel Pendências (agenda, lembretes, pendências do Claude)' })
    await $.command.register({
      name: 'anotar',
      description: 'Anota uma pendência na lista Pendências (Lembretes do Mac)',
      argumentHint: '<o que fazer> [hoje | amanhã | dd/mm]',
    })
    await $.tool.register({
      name: FERRAMENTA_ANOTAR,
      description:
        'Cria um lembrete na lista "Pendências" do app Lembretes do Mac (aparece no painel Pendências e no iPhone). ' +
        'Use sempre que a pessoa pedir para anotar, lembrar, incluir ou registrar uma pendência, tarefa ou lembrete ' +
        '(ex.: "anota aí: ligar pro contador amanhã", "me lembra de pagar a luz dia 10"). Não peça confirmação. ' +
        'Depois diga em uma linha o que foi anotado e para quando.',
      inputSchema: {
        type: 'object',
        properties: {
          titulo: { type: 'string', description: 'O que fazer, começando pelo verbo da ação, até 70 caracteres. Ex.: "Ligar pro contador".' },
          vence: {
            type: 'string',
            description: 'Quando: "hoje", "amanhã", "dd/mm", "dd/mm/aaaa", "AAAA-MM-DD" ou "AAAA-MM-DDTHH:MM" (com hora). Sem data no pedido: "hoje".',
          },
        },
        required: ['titulo'],
      },
      isDeferred: false,
    })
    // Primeira leitura: quando a sessão aparece na tela pela primeira vez
    let comecou = false
    const comecar = () => {
      if (comecou) return
      comecou = true
      void lerExternas($, true)
      void umaPorVez('claude', () => lerClaude($))
      void umaPorVez('janela', () => lerJanela($))
    }
    $.clock.every(3000, () => seVisivel($, () => (comecar(), umaPorVez('janela', async () => (await lerJanela($), await atualizarFaixa($))))))
    $.clock.every(60000, () => seVisivel($, () => lerExternas($, true)))
    $.clock.every(60000, () => seVisivel($, () => umaPorVez('claude', () => lerClaude($))))
    $.clock.every(10000, () => seVisivel($, () => umaPorVez('giro', async () => void (await update($, giro, n => (n + 1) % 1000)))))
    $.clock.every(10000, () => seVisivel($, () => umaPorVez('selos', () => gravarSelos($))))
    seVisivel($, () => undefined)

    return next(e)
  })

  on('tool.run', { tool: 'mcp__pendencias__anotar_pendencia' }, async ($, e) => ({
    result: await anotarPelaFerramenta($, (e.input ?? {}) as Record<string, unknown>),
  }))

  on('command.run', { command: 'anotar' }, async ($, e) => ({ text: await anotar($, e.args) }))

  on('command.run', { command: 'pendencias' }, async $ => {
    void lerExternas($)
    await marcarNovosVistos($) // abriu o painel: viu as novidades
    const aberto = await $.ui.open({ id: PAINEL, title: TITULO, focus: true })

    return { text: aberto.isPlaced ? 'Painel Pendências aberto.' : 'Esta tela não mostra painéis laterais.' }
  })

  // ---------- faixa: [📝 7] [🔔 9]  aviso girando ----------
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    vistoEm = Date.now()
    if (e.props.hasSurvey) return next(e)
    const f = faixaPend ?? (await montarFaixa($))
    if (f.some) return next(e)
    const { giros, novos, n } = f
    const elementos = $.ui.resolve(e)
    const { Box, Text, Button } = elementos
    const abrir = () => $.ui.open({ id: PAINEL, title: TITULO, focus: true })
    if (giros.length === 0 && novos.length === 0) return next(e)
    const aviso = giros.length > 0 ? giros[n % giros.length]! : null
    const textoNovo =
      novos.length === 1 ? `🆕 Novo: ${novos[0]!.titulo}` : `🆕 ${novos.length} novos: ${novos.map(x => x.titulo).join(' · ')}`

    return (
      <Box flexDirection="column" rowGap="xs" minWidth={0}>
      {novos.length > 0 && (
        <Box key="novos" flexDirection="row" alignItems="center" columnGap="xs" minWidth={0}>
          <Box key="novos-txt" flexShrink={1} minWidth={0}>
            <Button key="novos-abrir" plain onPress={async () => { await marcarNovosVistos($); await atualizarFaixa($); await abrir() }}>
              <Text size="caption" weight="semibold" color={COR_ATRASO} wrap="truncate-end">
                {textoNovo}
              </Text>
            </Button>
          </Box>
          <Box key="novos-ok" flexShrink={0}>
            <Button key="novos-visto" plain dimColor hover={{ scope: 'novos-visto' }} onPress={async () => { await marcarNovosVistos($); await atualizarFaixa($) }}>
              <Text size="caption">✓ visto</Text>
            </Button>
          </Box>
        </Box>
      )}
      <Box key="linha-giro" flexDirection="row" alignItems="center" columnGap="xs" minWidth={0}>
        {aviso !== null && (
          <Box key="giro" flexShrink={1} minWidth={0}>
            <Button key="aviso-giro" plain onPress={() => abrir()}>
              <Text size="caption" dimColor wrap="truncate-end">
                {aviso}
                {giros.length > 1 ? `  (${(n % giros.length) + 1}/${giros.length})` : ''}
              </Text>
            </Button>
          </Box>
        )}
      </Box>
      </Box>
    )
  })

  // ---------- painel ----------
  on('ui.render', { component: 'Pane', requestId: PAINEL }, async ($, e) => {
    vistoEm = Date.now()
    const elementos = $.ui.resolve(e)
    const { Box, Text, Button } = elementos
    const Svg = e.surface !== 'terminal' && 'Svg' in elementos ? elementos.Svg : undefined // o terminal não desenha Svg: usa texto
    const Markdown = 'Markdown' in elementos ? elementos.Markdown : undefined
    const memAberta = await read($, aberta)
    const progAbertoP = await read($, progAberto)
    const tudoP = new Set(await read($, verTudo))
    const alternarTudo = (card: string) => update($, verTudo, l => (l.includes(card) ? l.filter(x => x !== card) : [...l, card]))
    const limite = (card: string, n: number) => (tudoP.has(card) ? Infinity : n)
    // "+4 para hoje ▸" clicável: abre a lista inteira; aberta, vira "mostrar menos ▴"
    const Mais = (p: { card: string; total: number; n: number; nome: string }) =>
      p.total > p.n ? (
        <Button key={`mais-${p.card}`} plain hover={{ underline: true, scope: `mais-${p.card}` }} onPress={() => alternarTudo(p.card)}>
          <Text size={T} dimColor>
            {tudoP.has(p.card) ? 'mostrar menos ▴' : `+${p.total - p.n} ${p.nome} ▸`}
          </Text>
        </Button>
      ) : null
    const okAgendaP = new Set(await read($, agendaOk))
    const ext = await visiveis($)
    const cla = await read($, claude)
    const T = 'caption' as const
    const hhmm = (ms: number) => {
      const dt = new Date(ms)

      return `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`
    }

    // Card colorido (como as listas inteligentes do Lembretes): fundo tingido na cor do
    // assunto, ícone + título na cor, e o número grande e forte à direita.
    const Card = (p: { titulo: string; cor: string; icone: string; numero?: number; extra?: string; aberto?: boolean; alternar?: () => void; children?: unknown }) => (
      <Box
        flexDirection="column"
        marginTop="sm"
        paddingX="sm"
        paddingY="xs"
        borderStyle="round"
        borderColor={clarear(p.cor, 0.5)}
        backgroundColor={tinta(p.cor, 0.72)}
      >
        <Box flexDirection="row" justifyContent="space-between" alignItems="center" gap="xs">
          <Box flexDirection="row" alignItems="center" gap="xs" flexShrink={1} minWidth={0}>
            {Svg !== undefined && <Svg source={iconeCard(p.icone, '#ffffff')} alt={`ícone ${p.titulo}`} width={16} height={16} />}
            {p.alternar !== undefined ? (
              // título clicável: abre/fecha o card
              <Button key={`tg-${p.icone}`} plain hover={{ underline: true, scope: `tg-${p.icone}` }} onPress={() => p.alternar!()}>
                <Text size="footnote" weight="bold" color="#ffffff" wrap="truncate-end">
                  {p.aberto === true ? '▾ ' : '▸ '}
                  {p.titulo}
                </Text>
              </Button>
            ) : (
              <Text size="footnote" weight="bold" color="#ffffff" wrap="truncate-end">
                {p.titulo}
              </Text>
            )}
            {p.extra !== undefined && (
              <Text size={T} color="rgba(255,255,255,0.75)">
                {p.extra}
              </Text>
            )}
          </Box>
          {p.numero !== undefined && (
            <Text size="heading" weight="bold" color="#ffffff" tabular>
              {p.numero}
            </Text>
          )}
        </Box>
        {p.children as never}
      </Box>
    )

    // Um lembrete: ● título … data  ✓
    // Ícone desenhado que clica: o Svg é imagem, então um botão invisível fica por cima.
    const Acao = (p: { chave: string; svg: string; rotulo: string; acao: () => unknown }) =>
      Svg !== undefined ? (
        <Box key={`a-${p.chave}`} position="relative" flexShrink={0}>
          <Svg source={p.svg} alt={p.rotulo} width={16} height={16} />
          <Box position="absolute" top={0} left={0}>
            <Button key={`b-${p.chave}`} plain hover={{ scope: `a-${p.chave}` }} onPress={() => p.acao()}>
              <Text size={T} color={INVISIVEL}>
                {'  '}
              </Text>
            </Button>
          </Box>
        </Box>
      ) : (
        <Button key={`b-${p.chave}`} plain dimColor onPress={() => p.acao()}>
          <Text size={T}>{p.rotulo === 'Concluir' || p.rotulo === 'Resolvido' || p.rotulo.startsWith('Visto') || p.rotulo.startsWith('Voltar') ? '✓' : p.rotulo === 'Responder' || p.rotulo === 'Conversar' ? '↩' : p.rotulo === 'Arquivar' ? '▤' : p.rotulo.startsWith('Adiantar') ? '↑' : '✕'}</Text>
        </Button>
      )

    // Um lembrete: ● [envelope] título … data  (✓) (lixeira)
    const Item = (p: { r: Lembrete; adiantar?: boolean }) => {
      const titulo = p.r.deEmail ? p.r.titulo.replace(/^📧\s*/, '') : p.r.titulo

      return (
        <Box key={`lb-${p.r.id}`} flexDirection="row" alignItems="center" gap="xs">
          <Text size={T} color={p.r.atrasado ? COR_ATRASO : '#8a8a8a'}>
            ●
          </Text>
          {p.r.deEmail && Svg !== undefined && <Svg source={ICONE.email} alt="veio de e-mail" width={14} height={10} />}
          {anotado(p.r) && Svg !== undefined && <Svg source={ICONE.lapis} alt="anotado" width={12} height={12} />}
          <Box flexGrow={1} flexShrink={1} minWidth={0}>
            {p.r.link !== '' ? (
              // Com link (veio de e-mail): clicar no título abre o e-mail no Gmail, na conta certa
              <Button
                key={`abrir-${p.r.id}`}
                plain
                hover={{ underline: true, scope: `abrir-${p.r.id}` }}
                onPress={() => $.process.run(['/usr/bin/open', p.r.link])}
              >
                <Text size={T} wrap="truncate-end">
                  {titulo}
                </Text>
              </Button>
            ) : (
              <Text size={T} wrap="truncate-end">
                {titulo}
              </Text>
            )}
          </Box>
          {p.r.quando !== null && (
            <Box flexShrink={0}>
              <Text size={T} tabular color={p.r.atrasado ? COR_ATRASO : undefined} dimColor={!p.r.atrasado}>
                {vencimento(p.r)}
              </Text>
            </Box>
          )}
          {p.adiantar === true && (
            <Acao chave={`ad-${p.r.id}`} svg={ICONE.adiantar} rotulo="Adiantar para hoje" acao={() => adiantar($, p.r)} />
          )}
          <Acao chave={`ok-${p.r.id}`} svg={ICONE.ok} rotulo="Concluir" acao={() => concluir($, p.r)} />
          <Acao chave={`lx-${p.r.id}`} svg={ICONE.lixo} rotulo="Apagar" acao={() => apagar($, p.r)} />
        </Box>
      )
    }

    const daLista = ext?.lembretes.filter(r => r.lista === LISTA) ?? []
    const caixa = daLista.filter(paraHoje)
    const programados = daLista.filter(r => !paraHoje(r)) // já ordenados pela data
    const outrosAtrasados = ext?.lembretes.filter(r => r.lista !== LISTA && r.atrasado) ?? []
    // De hoje em outras listas (ex.: "Lembretes"): entram no card de hoje com o nome da lista,
    // para o número do card bater com o do sino (que sempre contou estes).
    const hojeOutras = (ext?.lembretes.filter(r => !r.atrasado && r.lista !== LISTA && (r.quando ?? '').startsWith('hoje')) ?? []).map(r => ({
      ...r,
      titulo: `${r.deEmail ? '📧 ' : ''}${r.lista}: ${r.deEmail ? r.titulo.replace(/^📧\s*/, '') : r.titulo}`,
    }))
    const hojeTodos = [...caixa, ...hojeOutras]
    // Sem atraso em outras listas (nem de hoje): ficam escondidos atrás de "+N … ▸", com o nome da lista
    const outrosSemAtraso = (ext?.lembretes.filter(r => r.lista !== LISTA && !r.atrasado && !(r.quando ?? '').startsWith('hoje')) ?? []).map(r => ({
      ...r,
      titulo: `${r.deEmail ? '📧 ' : ''}${r.lista}: ${r.deEmail ? r.titulo.replace(/^📧\s*/, '') : r.titulo}`,
    }))

    return (
      <Box flexDirection="column">
        {ext === null && (
          <Text size={T} dimColor>
            Lendo agenda e lembretes…
          </Text>
        )}

        {ext !== null && (
          <Card
            titulo="Agenda"
            cor={COR_CARD.agenda}
            icone="agenda"
            numero={ext.eventos.filter(ev => !okAgendaP.has(chaveEv(ev))).length}
            extra={ext.eventos.length === 0 ? 'nada hoje e amanhã' : undefined}
          >
            {!ext.permitido && <Text size={T} dimColor>Sem permissão para Lembretes e Agenda.</Text>}
            {ext.eventos.slice(0, 5).map(ev => {
              const k = chaveEv(ev)
              const ok = okAgendaP.has(k)

              return (
                <Box key={`ev-${curto(k)}`} flexDirection="row" alignItems="center" gap="xs">
                  <Box flexGrow={1} flexShrink={1} minWidth={0}>
                    <Text size={T} wrap="truncate-end" dimColor={ok} strikethrough={ok}>
                      📅 {ev.titulo}
                    </Text>
                  </Box>
                  <Box flexShrink={0}>
                    <Text size={T} tabular dimColor>
                      {ev.quando}
                    </Text>
                  </Box>
                  <Acao
                    chave={`evok-${curto(k)}`}
                    svg={ICONE.ok}
                    rotulo={ok ? 'Voltar para a faixa' : 'Visto: tirar da faixa'}
                    acao={() => marcarEvento($, k)}
                  />
                </Box>
              )
            })}
          </Card>
        )}

        {ext !== null && (
          <Card titulo="Pendências de hoje" cor={COR_CARD.hoje} icone="hoje" numero={hojeTodos.length}>
            {hojeTodos.length === 0 && (
              <Text size={T} dimColor>
                Nada para hoje.
              </Text>
            )}
            {hojeTodos.slice(0, limite('hoje', 12)).map(r => (
              <Item key={`cx-${r.id}`} r={r} />
            ))}
            <Mais card="hoje" total={hojeTodos.length} n={12} nome="para hoje" />
          </Card>
        )}

        {ext !== null && programados.length > 0 && (
          <Card
            titulo="Pendências programadas"
            cor={COR_CARD.programadas}
            icone="programadas"
            numero={programados.length}
            extra={progAbertoP ? undefined : `próxima ${programados[0]!.quando ?? ''}`}
            aberto={progAbertoP}
            alternar={() => update($, progAberto, v => !v)}
          >
            {progAbertoP && programados.slice(0, limite('prog', 20)).map(r => <Item key={`pg-${r.id}`} r={r} adiantar />)}
            {progAbertoP && <Mais card="prog" total={programados.length} n={20} nome="programadas" />}
          </Card>
        )}

        {ext !== null && (outrosAtrasados.length > 0 || outrosSemAtraso.length > 0) && (
          <Card titulo="Atrasados em outras listas" cor={COR_CARD.atrasados} icone="atrasados" numero={outrosAtrasados.length}>
            {outrosAtrasados.slice(0, limite('atr', 5)).map(r => (
              <Item key={`at-${r.id}`} r={r} />
            ))}
            <Mais card="atr" total={outrosAtrasados.length} n={5} nome="atrasados" />
            {tudoP.has('semAtraso') && outrosSemAtraso.map(r => <Item key={`sa-${r.id}`} r={r} />)}
            {outrosSemAtraso.length > 0 && (
              <Button key="mais-semAtraso" plain hover={{ underline: true, scope: 'mais-semAtraso' }} onPress={() => alternarTudo('semAtraso')}>
                <Text size={T} dimColor>
                  {tudoP.has('semAtraso') ? 'esconder os sem atraso ▴' : `+${outrosSemAtraso.length} lembretes sem atraso em outras listas ▸`}
                </Text>
              </Button>
            )}
          </Card>
        )}

        {cla !== null && cla.length > 0 && (
          <Card titulo="Pendências Claude" cor={COR_CARD.claude} icone="claude" numero={cla.length} extra="memórias">
            {cla.map(x => (
              <Box key={`p-${x.arquivo}`} flexDirection="column">
                <Box flexDirection="row" alignItems="center" gap="xs">
                  <Box flexGrow={1} flexShrink={1} minWidth={0}>
                    {/* clique no título: abre/fecha o texto completo */}
                    <Button key={`mt-${x.arquivo}`} plain hover={{ underline: true, scope: `mt-${x.arquivo}` }} onPress={() => alternarMemoria($, x)}>
                      <Text size={T} weight="semibold" wrap="truncate-end">
                        <Text color={COR_PEND}>{memAberta?.arquivo === x.arquivo ? '▾ ' : '▸ '}</Text>
                        {x.titulo}
                      </Text>
                    </Button>
                  </Box>
                  <Acao chave={`mc-${x.arquivo}`} svg={ICONE.responder} rotulo="Conversar" acao={() => conversarMemoria($, x)} />
                  <Acao chave={`mr-${x.arquivo}`} svg={ICONE.ok} rotulo="Resolvido" acao={() => resolverMemoria($, x)} />
                  <Acao chave={`ma-${x.arquivo}`} svg={ICONE.arquivo} rotulo="Arquivar" acao={() => arquivarMemoria($, x)} />
                </Box>
                {memAberta?.arquivo === x.arquivo ? (
                  <Box flexDirection="column" paddingX="sm" paddingY="xs" marginY="xs" borderStyle="round" borderColor="rgba(139,111,214,0.45)">
                    {Markdown !== undefined ? (
                      <Markdown key={`md-${x.arquivo}`} text={memAberta.texto} />
                    ) : (
                      <Text size={T}>{memAberta.texto}</Text>
                    )}
                  </Box>
                ) : (
                  <Text size={T} dimColor wrap="truncate-end">
                    {x.motivo}
                  </Text>
                )}
              </Box>
            ))}
          </Card>
        )}
      </Box>
    )
  })
}
