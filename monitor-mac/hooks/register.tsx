import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Amostra, App, Sessao } from '../types'

// Painel lateral "Monitor": RAM, swap, disco, apps que mais usam memória e as
// sessões do Claude abertas (marcando as que estão no Remote Control).
// Tudo sai de comandos do próprio macOS (sysctl, vm_stat, df, ps) e dos
// arquivos ~/.claude/sessions/<pid>.json que cada sessão do Claude grava.

const PAINEL = 'monitor-mac'
// Cópia em memória do que a barra mostra. A barra lê daqui (sem chamar o Claude), e um valor só é
// gravado quando muda. Numa sessão muito pesada (conversa de centenas de MB, dezenas de agentes)
// cada chamada ao Claude demorava e a barra passava dos 30 s ("ran past its 30s budget").
type Barra = {
  agora?: Amostra | null
  desligado?: boolean
  minimizado?: boolean
  pendSelos?: { id: string; texto: string; icone: string; cor: string; alt: string; novo: boolean }[]
  acabou?: string[]
}
const barra: Barra = {}
const TITULO = 'Monitor'
const INTERVALO_MS = 3000
const PONTOS_HISTORICO = 60 // 60 × 3 s = últimos 3 minutos

const agora = atom({ plugin: 'monitor-mac', key: 'agora' } as const, null, {
  shape: 'amostra-7',
})
const inicio = atom({ plugin: 'monitor-mac', key: 'inicio' } as const, null, {
  shape: 'amostra-7',
})
const historico = atom({ plugin: 'monitor-mac', key: 'historico' } as const, [], {
  shape: 'historico-1',
})
// Grava no estado só quando o valor muda (cada gravação redesenha a barra de novo)
async function guardar<K extends keyof Barra>(
  $: EngineInterface,
  nome: K,
  valor: NonNullable<Barra[K]> | null,
  gravar: (v: NonNullable<Barra[K]> | null) => Promise<unknown>,
): Promise<void> {
  if (nome in barra && JSON.stringify(barra[nome]) === JSON.stringify(valor)) return
  barra[nome] = valor as Barra[K]
  await gravar(valor)
  $.ui.invalidate('ui.render') // garante o redesenho mesmo se o estado já tinha esse valor
}

// Selos 📝/🔔 do painel Pendências (ele grava o arquivo; aqui só desenhamos, na linha de cima)
const pendSelos = atom({ plugin: 'monitor-mac', key: 'pendSelos' } as const, [], { shape: 'pendselos-3' })
async function lerPendSelos($: EngineInterface): Promise<void> {
  try {
    const info = await $.session.info()
    // Um arquivo por projeto: sessões abertas em outras pastas (outra memória) não pisam no número.
    const pastaSessao = info.transcriptPath.slice(0, info.transcriptPath.lastIndexOf('/'))
    const projeto = pastaSessao.slice(pastaSessao.lastIndexOf('/') + 1)
    const arq = `${info.transcriptPath.split('/.claude/')[0] ?? ''}/Library/Application Support/Monitor Mac/pendencias-selos-${projeto}.json`
    type S = { id?: string; texto?: string; icone?: string; cor?: string; alt?: string; novo?: boolean }
    const j = JSON.parse(String(await $.fs.read(arq))) as { em?: number; selos?: S[] }
    const velho = Date.now() - (j.em ?? 0) > 10 * 60000 // painel Pendências parado: não mostra número velho
    const lista = velho
      ? []
      : (j.selos ?? []).map(x => ({ id: String(x.id ?? ''), texto: String(x.texto ?? ''), icone: String(x.icone ?? ''), cor: String(x.cor ?? '#6c7a89'), alt: String(x.alt ?? ''), novo: x.novo === true }))
    await guardar($, 'pendSelos', lista, v => update($, pendSelos, () => v ?? []))
  } catch {
    await guardar($, 'pendSelos', [], v => update($, pendSelos, () => v ?? []))
  }
}
// Botão "desligar": vale para todas as sessões (arquivo monitor-config.json)
const desligado = atom({ plugin: 'monitor-mac', key: 'desligado' } as const, false, { shape: 'desl-1' })
// Botão ∨: a barra mostra só os selos (some a linha das sessões e o aviso do mod pendencias)
const minimizado = atom({ plugin: 'monitor-mac', key: 'minimizado' } as const, false, { shape: 'mini-1' })
type Config = { ligado?: boolean; minimizado?: boolean }
const erro = atom({ plugin: 'monitor-mac', key: 'erro' } as const, null, {
  shape: 'erro-1',
})

const SCRIPT = [
  'echo @@MEM; sysctl -n hw.memsize kern.memorystatus_vm_pressure_level; vm_stat',
  'echo @@SWAP; sysctl -n vm.swapusage',
  'echo @@DISK; df -k /System/Volumes/Data 2>/dev/null | tail -1 || df -k / | tail -1',
  'echo @@PS; ps -axo pid=,ppid=,rss=,pcpu=,comm=',
  'echo @@CPU; sysctl -n hw.logicalcpu; sysctl -n vm.loadavg',
  'echo @@SELF; echo $PPID',
  'echo @@TEMP; "$TEMP_BIN" 2>/dev/null',
  'echo @@CMPRS; [ "$CMPRS" = 1 ] && top -l 1 -o cmprs -n 80 -stats pid,cmprs 2>/dev/null | tail -n +2',
  'echo @@SESS; for f in "$HOME"/.claude/sessions/*.json; do [ -f "$f" ] && cat "$f" && echo; done',
].join('\n')

type Proc = { pid: number; ppid: number; rss: number; cpu: number; comm: string }

function secoes(texto: string): Record<string, string[]> {
  const out: Record<string, string[]> = {}
  let atual = ''
  for (const linha of texto.split('\n')) {
    if (linha.startsWith('@@')) {
      atual = linha.slice(2).trim()
      out[atual] = []
    } else if (atual !== '' && linha.trim() !== '') {
      out[atual]!.push(linha)
    }
  }

  return out
}

function nomeDoApp(comm: string): string {
  const app = comm.match(/\/([^/]+?)\.app(\/|$)/)
  if (app) {
    const nome = app[1]!

    return nome === 'claude' ? 'Claude Code (sessões)' : nome
  }
  const partes = comm.split('/')

  return partes[partes.length - 1] || comm
}

// Temperatura: o binário bin/temperatura (fonte em tools/temperatura.swift) lê os
// sensores do chip sem senha e imprime uma linha JSON.
// Uso do processador pela diferença dos contadores (user+system+nice ÷ total) entre duas leituras.
let ticksAntes: number[] | null = null
function cpuPorTicks(linhas: string[]): number | null {
  try {
    const t = (JSON.parse(linhas[0] ?? '') as { ticks?: number[] | null }).ticks
    if (!Array.isArray(t) || t.length < 4) return null
    const antes = ticksAntes
    ticksAntes = t
    if (antes === null) return null
    const d = t.map((v, i) => v - (antes[i] ?? 0))
    const total = d[0]! + d[1]! + d[2]! + d[3]!
    if (total <= 0 || d.some(x => x < 0)) return null

    return ((d[0]! + d[1]! + d[3]!) / total) * 100
  } catch {
    return null
  }
}

function lerTemp(linhas: string[]): Amostra['temp'] {
  try {
    const j = JSON.parse(linhas[0] ?? '') as { cpu?: number | null; estado?: string }

    return { cpu: typeof j.cpu === 'number' ? j.cpu : null, estado: String(j.estado ?? 'nominal') }
  } catch {
    return null
  }
}

function analisar(texto: string, propriaId: string): Amostra {
  const s = secoes(texto)

  // Memória
  const mem = s['MEM'] ?? []
  const ramTotal = Number(mem[0] ?? 0)
  const pressao = Number(mem[1] ?? 1)
  const pagina = Number(mem.join('\n').match(/page size of (\d+) bytes/)?.[1] ?? 16384)
  const vm: Record<string, number> = {}
  for (const linha of mem.slice(2)) {
    const m = linha.match(/^"?([^":]+)"?:\s+(\d+)\.?$/)
    if (m) vm[m[1]!.trim()] = Number(m[2])
  }
  const pg = (k: string) => (vm[k] ?? 0) * pagina
  const ramApps = Math.max(0, pg('Anonymous pages') - pg('Pages purgeable'))
  const ramFixa = pg('Pages wired down')
  const ramComprimida = pg('Pages occupied by compressor')
  const ramCache = pg('File-backed pages') + pg('Pages purgeable')
  const ramUsada = Math.min(ramTotal, ramApps + ramFixa + ramComprimida)

  // Swap
  const unidade = (n: string, u: string) => Number(n) * (u === 'G' ? 2 ** 30 : u === 'K' ? 2 ** 10 : 2 ** 20)
  const sw = (s['SWAP'] ?? []).join(' ')
  const t = sw.match(/total = ([\d.]+)([KMG])/)
  const u = sw.match(/used = ([\d.]+)([KMG])/)
  const swapTotal = t ? unidade(t[1]!, t[2]!) : 0
  const swapUsado = u ? unidade(u[1]!, u[2]!) : 0

  // Disco (volume de dados do Macintosh HD)
  const df = (s['DISK'] ?? [])[0]?.trim().split(/\s+/) ?? []
  const discoTotal = Number(df[1] ?? 0) * 1024
  const discoLivre = Number(df[3] ?? 0) * 1024

  // Processos
  const procs = new Map<number, Proc>()
  const filhos = new Map<number, number[]>()
  for (const linha of s['PS'] ?? []) {
    const m = linha.trim().match(/^(\d+)\s+(\d+)\s+(\d+)\s+([\d.,]+)\s+(.*)$/)
    if (!m) continue
    const p: Proc = { pid: Number(m[1]), ppid: Number(m[2]), rss: Number(m[3]) * 1024, cpu: Number(m[4]!.replace(',', '.')) || 0, comm: m[5]! }
    procs.set(p.pid, p)
    const lista = filhos.get(p.ppid) ?? []
    lista.push(p.pid)
    filhos.set(p.ppid, lista)
  }
  const somaArvore = (raiz: number): number => {
    let total = 0
    const pilha = [raiz]
    const visto = new Set<number>()
    while (pilha.length > 0) {
      const pid = pilha.pop()!
      if (visto.has(pid)) continue
      visto.add(pid)
      total += procs.get(pid)?.rss ?? 0
      for (const f of filhos.get(pid) ?? []) pilha.push(f)
    }

    return total
  }

  // Memória comprimida + swap por processo (o macOS não separa os dois por app).
  const linhasCmprs = s['CMPRS'] ?? []
  const cmprsPid = new Map<number, number>()
  const mult: Record<string, number> = { B: 1, K: 2 ** 10, M: 2 ** 20, G: 2 ** 30 }
  for (const linha of linhasCmprs) {
    const m = linha.trim().match(/^(\d+)\s+([\d.]+)([BKMG])/)
    if (m) cmprsPid.set(Number(m[1]), Number(m[2]) * (mult[m[3]!] ?? 1))
  }

  const porApp = new Map<string, App>()
  for (const p of procs.values()) {
    const nome = nomeDoApp(p.comm)
    const a = porApp.get(nome) ?? { nome, ramBytes: 0, processos: 0, comprimido: 0, cpu: 0 }
    a.ramBytes += p.rss
    a.cpu += p.cpu
    a.processos += 1
    a.comprimido += cmprsPid.get(p.pid) ?? 0
    porApp.set(nome, a)
  }
  if (linhasCmprs.length > 0) {
    cacheComprimido = new Map([...porApp.values()].map(x => [x.nome, x.comprimido]))
  } else {
    for (const x of porApp.values()) x.comprimido = cacheComprimido.get(x.nome) ?? 0
  }
  const apps = [...porApp.values()].sort((a, b) => b.ramBytes - a.ramBytes).slice(0, 6)
  // CPU: %cpu do ps (média curta que o macOS mantém por processo; 100% = um núcleo inteiro).
  // Total do Mac = soma ÷ núcleos, de 0 a 100%, igual ao "% CPU usada" do Monitor de Atividade.
  const linCpu = s['CPU'] ?? []
  const nucleos = Math.max(1, Number(linCpu[0] ?? 1) || 1)
  const carga = Number((linCpu[1] ?? '').replace(/[{}]/g, '').trim().split(/\s+/)[0]?.replace(',', '.') ?? 0) || 0
  const somaCpu = [...procs.values()].reduce((t, p) => t + p.cpu, 0)
  const cpuPct = Math.min(100, cpuPorTicks(s['TEMP'] ?? []) ?? somaCpu / nucleos) // 1ª leitura: estimativa do ps
  const appsCpu = [...porApp.values()].filter(x => x.cpu >= 0.5).sort((a, b) => b.cpu - a.cpu).slice(0, 5)
  const appsSwap = [...porApp.values()].filter(x => x.comprimido > 0).sort((a, b) => b.comprimido - a.comprimido).slice(0, 5)

  const appClaude = [...procs.values()].find(p => p.comm === '/Applications/Claude.app/Contents/MacOS/Claude')
  const claudeApp = appClaude ? somaArvore(appClaude.pid) : 0

  // Sessões do Claude (uma linha JSON por arquivo)
  const propriaPid = Number((s['SELF'] ?? [])[0] ?? 0)
  const sessoes: Sessao[] = []
  for (const linha of s['SESS'] ?? []) {
    try {
      const j = JSON.parse(linha) as Record<string, unknown>
      const pid = Number(j['pid'])
      if (!procs.has(pid)) continue // arquivo velho de sessão que já fechou
      const cwd = String(j['cwd'] ?? '')
      const entrada = String(j['entrypoint'] ?? '')
      sessoes.push({
        pid,
        sid: String(j['sessionId'] ?? ''),
        id: String(j['hostSessionId'] ?? ''),
        propria: pid === propriaPid || (propriaId !== '' && String(j['sessionId'] ?? '') === propriaId),
        nome: String(j['name'] ?? '') || 'Sem nome',
        pasta: cwd.includes('/scratch-workspaces/') ? 'rascunho' : cwd.split('/').pop() || cwd,
        status: String(j['status'] ?? ''),
        origem: entrada === 'claude-desktop' ? 'App' : entrada === 'cli' ? 'Terminal' : entrada || '?',
        remoto: j['bridgeSessionId'] != null && j['bridgeSessionId'] !== '',
        ramBytes: somaArvore(pid),
      })
    } catch {
      // linha que não é JSON: ignora
    }
  }
  sessoes.sort((a, b) => Number(b.remoto) - Number(a.remoto) || b.ramBytes - a.ramBytes)

  return {
    em: Date.now(),
    ramTotal,
    ramUsada,
    ramApps,
    ramFixa,
    ramComprimida,
    ramCache,
    pressao,
    swapTotal,
    swapUsado,
    discoTotal,
    discoLivre,
    claudeApp,
    cpuPct,
    nucleos,
    carga,
    appsCpu,
    custoMs: 0,
    temp: lerTemp(s['TEMP'] ?? []),
    contexto: null,
    apps,
    appsSwap,
    sessoes,
  }
}

let medindo = false

// Clique no selo de contexto: compacta a conversa desta sessão (o mesmo que /compact).
async function compactar($: EngineInterface): Promise<void> {
  // Compactar resume a conversa e não tem volta: pede confirmação antes.
  let escolha = ''
  try {
    escolha = await $.ui.ask('Compactar a conversa desta sessão agora? O resumo não pode ser desfeito.', ['Compactar', 'Cancelar'])
  } catch {
    return // fechou a pergunta: não compacta
  }
  if (escolha !== 'Compactar') return
  try {
    $.ui.toast('Compactando a conversa…')
    const { skip } = await $.session.compact({})
    if (skip) $.ui.toast('A compactação foi recusada.')
    await medir($)
  } catch {
    $.ui.toast('Não dá para compactar enquanto o Claude está trabalhando: tente quando ele terminar.')
  }
}
// Memória comprimida por app, da última vez que o top rodou (no máximo 1x por minuto)
let cacheComprimido = new Map<string, number>()

// Contexto usado DESTA sessão (o mesmo número da linha de status); a chamada simples não custa nada.
async function lerContexto($: EngineInterface): Promise<Amostra['contexto']> {
  try {
    const { context } = await $.session.usage()

    return { pct: typeof context.percent === 'number' ? context.percent : null, tokens: context.tokens ?? null, janela: context.window }
  } catch {
    return null
  }
}
let propriaId: string | undefined

// Id desta sessão (o nome do arquivo da conversa), para nunca oferecer "liberar" nela.
async function idProprio($: EngineInterface): Promise<string> {
  if (propriaId === undefined) {
    const info = await $.session.info()
    propriaId = (info.transcriptPath.split('/').pop() ?? '').replace(/\.jsonl$/, '')
  }

  return propriaId
}

// ---------- Sessão que acabou de trabalhar e você ainda não abriu ----------
// Arquivo comum a todas as sessões (sessoes-acabou.json): id da sessão → quando acabou.
// Marca quando uma sessão passa de "trabalhando" para "parada". Desmarca quando você clica
// nela, quando ela volta a trabalhar ou a esperar você, e quando você escreve nela.
const COR_ACABOU = '#34c759'
const acabou = atom({ plugin: 'monitor-mac', key: 'acabou' } as const, [], { shape: 'acabou-1' })
const statusAntes = new Map<string, string>()
let minhaHostId = ''
async function arqAcabou($: EngineInterface): Promise<string> {
  const info = await $.session.info()

  return `${info.transcriptPath.split('/.claude/')[0] ?? ''}/Library/Application Support/Monitor Mac/sessoes-acabou.json`
}
async function lerAcabou($: EngineInterface): Promise<Record<string, number>> {
  try {
    return JSON.parse(String(await $.fs.read(await arqAcabou($)))) as Record<string, number>
  } catch {
    return {}
  }
}
async function publicarAcabou($: EngineInterface, j: Record<string, number>): Promise<void> {
  const ids = Object.keys(j).sort()
  await guardar($, 'acabou', ids, v => update($, acabou, () => v ?? []))
}
async function marcarAcabou($: EngineInterface, sessoes: Sessao[]): Promise<void> {
  try {
    const j = await lerAcabou($)
    let mudou = false
    const vivas = new Set(sessoes.map(x => x.id))
    for (const k of Object.keys(j)) {
      if (!vivas.has(k)) {
        delete j[k]
        mudou = true
      }
    }
    for (const x of sessoes) {
      if (x.id === '') continue
      if (x.propria) minhaHostId = x.id
      const agoraSt = estado(x.status)
      const antes = statusAntes.get(x.id)
      statusAntes.set(x.id, x.status)
      if (!agoraSt.parada) {
        if (x.id in j) {
          delete j[x.id]
          mudou = true
        }
      } else if (antes !== undefined && !estado(antes).parada && !estado(antes).espera && !(x.id in j)) {
        j[x.id] = Date.now()
        mudou = true
      }
    }
    if (mudou) await $.fs.write(await arqAcabou($), JSON.stringify(j))
    await publicarAcabou($, j)
  } catch {
    // só um enfeite: sem ele a barra continua igual
  }
}
async function desmarcarAcabou($: EngineInterface, id: string): Promise<void> {
  if (id === '') return
  try {
    const j = await lerAcabou($)
    if (id in j) {
      delete j[id]
      await $.fs.write(await arqAcabou($), JSON.stringify(j))
    }
    await publicarAcabou($, j)
  } catch {
    // ignora
  }
}

// ---------- Uma medição só para todas as sessões ----------
// Antes cada sessão rodava ps/top/vm_stat a cada 3 s: com muitas abertas o Mac afogava, as tarefas
// empilhavam e o Claude Code desligava o mod ("ran past its 30s budget", "crashed the hooks worker").
// Agora a primeira sessão que achar a medição vencida mede e grava medicao.json; as outras só leem.
type Medicao = { em: number; a: Amostra; ticks: number[] | null; cmprs: Record<string, number>; cmprsEm: number }
const TRAVA_MS = 20000 // medição que passou disso travou ou a sessão fechou: outra assume
const CMPRS_MS = 60000 // top (swap por app) é o comando mais pesado: no máximo 1x por minuto

// Mac sobrecarregado (carga por núcleo alta) → mede menos vezes, para não piorar.
// Muitas sessões abertas também espaçam: cada medição nova redesenha a barra de todas.
export function intervaloPara(carga: number, nucleos: number, sessoes = 0): number {
  const porNucleo = carga / Math.max(1, nucleos)

  return porNucleo >= 5 ? 30000 : porNucleo >= 2 || sessoes > 8 ? 10000 : sessoes > 4 ? 6000 : INTERVALO_MS
}

// Tarefa de relógio: se a anterior ainda não acabou, pula esta vez (nunca empilha).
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

let pastaComum = ''
async function pastaDados($: EngineInterface): Promise<string> {
  if (pastaComum === '') {
    const info = await $.session.info()
    pastaComum = `${info.transcriptPath.split('/.claude/')[0] ?? ''}/Library/Application Support/Monitor Mac`
  }

  return pastaComum
}
async function lerArquivo<T>($: EngineInterface, caminho: string): Promise<T | null> {
  try {
    return JSON.parse(String(await $.fs.read(caminho))) as T
  } catch {
    return null
  }
}

let meuPid = 0
let temErro = false
let contextoGuardado: Amostra['contexto'] = null
let contextoEm = 0
let pausaAte = 0 // Claude lento: espera antes de medir de novo
let ultimaEm = 0 // medição já mostrada nesta sessão

async function medirDeFato($: EngineInterface, pasta: string, antes: Medicao | null): Promise<Medicao> {
  const comeco = Date.now()
  const recente = antes !== null && comeco - antes.em < 120000
  // Continua de onde a última sessão parou: contadores do processador e swap por app.
  ticksAntes = recente ? antes.ticks : null
  if (antes !== null) cacheComprimido = new Map(Object.entries(antes.cmprs))
  const comSwap = (antes?.a.swapUsado ?? 0) >= 50 * 2 ** 20
  const pedirCmprs = comSwap && comeco - (antes?.cmprsEm ?? 0) >= CMPRS_MS
  const r = await $.process.run(['/bin/sh', '-c', SCRIPT], {
    timeoutMs: 15000,
    env: { TEMP_BIN: `${$.plugin.root}/bin/temperatura`, CMPRS: pedirCmprs ? '1' : '0' },
  })
  const a = { ...analisar(r.stdout, await idProprio($)), custoMs: Date.now() - comeco }
  if (a.ramTotal === 0) throw new Error('medição vazia')
  const m: Medicao = {
    em: a.em,
    a,
    ticks: ticksAntes,
    cmprs: Object.fromEntries(cacheComprimido),
    cmprsEm: pedirCmprs ? comeco : (antes?.cmprsEm ?? 0),
  }
  await $.fs.write(`${pasta}/medicao.json`, JSON.stringify(m))

  return m
}

async function medir($: EngineInterface, forcar = false): Promise<void> {
  if (medindo || (!forcar && Date.now() < pausaAte)) return
  medindo = true
  const comecoCiclo = Date.now()
  try {
    const pasta = await pastaDados($)
    const config = await lerArquivo<Config>($, `${pasta}/monitor-config.json`)
    const off = config?.ligado === false
    const mini = config?.minimizado === true
    await guardar($, 'desligado', off, v => update($, desligado, () => v === true))
    await guardar($, 'minimizado', mini, v => update($, minimizado, () => v === true))
    if (off) return // desligado pelo botão: não mede nada em nenhuma sessão
    const arqTrava = `${pasta}/medicao.lock`
    const eu = await idProprio($)
    let m = await lerArquivo<Medicao>($, `${pasta}/medicao.json`)
    const agoraMs = Date.now()
    const venceu = m === null || agoraMs - m.em >= intervaloPara(m.a.carga, m.a.nucleos, m.a.sessoes.length) - 500
    if (forcar || venceu) {
      const trava = await lerArquivo<{ eu: string; em: number }>($, arqTrava)
      const livre = trava === null || trava.eu === eu || agoraMs - trava.em >= TRAVA_MS
      if (forcar || livre) {
        await $.fs.write(arqTrava, JSON.stringify({ eu, em: agoraMs }))
        // Duas sessões ao mesmo tempo: fica quem escreveu por último na trava.
        const dono = await lerArquivo<{ eu: string }>($, arqTrava)
        if (forcar || dono === null || dono.eu === eu) {
          try {
            m = await medirDeFato($, pasta, m)
          } finally {
            await $.fs.write(arqTrava, JSON.stringify({ eu: '', em: 0 }))
          }
        }
      }
    }
    if (m === null || m.em === ultimaEm) return // nada novo: não redesenha
    ultimaEm = m.em
    const lida = m.a
    const a: Amostra = {
      ...lida,
      sessoes: lida.sessoes.map(x => ({ ...x, propria: x.pid === meuPid || (eu !== '' && x.sid === eu) })),
      contexto: await (async () => {
        if (Date.now() - contextoEm >= 15000) {
          contextoGuardado = await lerContexto($)
          contextoEm = Date.now()
        }
        return contextoGuardado
      })(),
    }
    void umaPorVez('acabou', () => marcarAcabou($, a.sessoes))
    await guardar($, 'agora', a, v => update($, agora, () => v))
    if ((await read($, inicio)) === null) await update($, inicio, atual => atual ?? a)
    await update($, historico, lista => [...lista, a.ramTotal > 0 ? (a.ramUsada / a.ramTotal) * 100 : 0].slice(-PONTOS_HISTORICO))
    if (temErro) {
      temErro = false
      await update($, erro, () => null)
    }
  } catch (falha) {
    temErro = true
    await update($, erro, () => String(falha instanceof Error ? falha.message : falha))
  } finally {
    // Uma volta inteira passou de 5 s: o Claude desta sessão está sobrecarregado. Espera 4× isso.
    const gasto = Date.now() - comecoCiclo
    pausaAte = gasto > 5000 ? Date.now() + Math.min(120000, gasto * 4) : 0
    medindo = false
  }
}

// Encerra o processo de uma sessão PARADA (não arquiva: a conversa fica e o app
// retoma quando a sessão é aberta de novo). Confere o status na hora do clique.
async function liberar($: EngineInterface, pid: number): Promise<void> {
  if (!Number.isInteger(pid) || pid <= 1) return
  const arq = `"$HOME/.claude/sessions/${pid}.json"`
  await $.process.run(['/bin/sh', '-c', `grep -q '"status":"idle"' ${arq} && kill -TERM ${pid}`])
  await $.clock.sleep(2500)
  await medir($, true)
}

// ---------- formatação ----------

const virgula = (n: number, casas = 1) => n.toFixed(casas).replace('.', ',')
const gb = (bytes: number) => virgula(bytes / 2 ** 30) // RAM: como o Monitor de Atividade
const gbDisco = (bytes: number) => virgula(bytes / 1e9, 0) // disco: como o Finder
const ram = (bytes: number) => (bytes >= 2 ** 30 ? `${gb(bytes)} GB` : `${Math.round(bytes / 2 ** 20)} MB`)
const pct = (parte: number, total: number) => (total > 0 ? Math.round((parte / total) * 100) : 0)
const hora = (ms: number, segundos = true) => {
  const d = new Date(ms)
  const p = (n: number) => String(n).padStart(2, '0')

  return `${p(d.getHours())}:${p(d.getMinutes())}${segundos ? `:${p(d.getSeconds())}` : ''}`
}
const delta = (bytes: number, disco = false) => {
  const limite = disco ? 0.1e9 : 50 * 2 ** 20
  if (Math.abs(bytes) < limite) return '='
  const txt = disco ? `${gbDisco(Math.abs(bytes))} GB` : ram(Math.abs(bytes))

  return `${bytes > 0 ? '+' : '−'}${txt}`
}

// Cores fixas: o Svg é desenhado como imagem e não lê o tema.
// Uma escala só para tudo: a cor diz o RISCO (0 = tranquilo, 1 = crítico),
// indo aos poucos de verde → amarelo → laranja → vermelho.
const corRisco = (r: number) => {
  const x = Math.min(1, Math.max(0, r))

  return `hsl(${Math.round(120 * (1 - x))}, 62%, 52%)`
}
// Sessões: laranja forte = esperando você (pergunta, permissão); azul = trabalhando; cinza = parada.
const COR_ESPERA = '#ff9f0a'
// Cor do Claude (card das sessões), igual ao card "Pendências Claude"
const COR_CLAUDE = '#d97757'
const tinta = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1), 16)

  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`
}
const clarear = (hex: string, f: number) => {
  const n = parseInt(hex.slice(1), 16)
  const mix = (c: number) => Math.round(c + (255 - c) * f)

  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map(c => mix(c).toString(16).padStart(2, '0')).join('')}`
}
// Azul da sessão atual em desenho (o Svg não lê o tema).
const AZUL_SESSAO = '#5b8def'
// Tamanho da janela de contexto: 400K, 1KK (1 milhão), 2KK…
const tamanhoJanela = (tokens: number) =>
  tokens >= 1e6 ? `${virgula(tokens / 1e6, tokens % 1e6 === 0 ? 0 : 1)}KK` : `${Math.round(tokens / 1000)}K`
// Cor que some (o app aceita rgba(); a palavra 'transparent' ele ignora).
const INVISIVEL = 'rgba(0,0,0,0)'
const estado = (status: string) => {
  const s = status.toLowerCase()
  const espera = s.includes('wait') || s.includes('input') || s.includes('permission') || s.includes('ask')
  const ocupada = !espera && (s === 'busy' || s.includes('run') || s.includes('work'))

  return { espera, parada: !espera && !ocupada, cor: espera ? COR_ESPERA : ocupada ? 'suggestion' : '#8a8a8a' }
}
const DESTAQUE = 'suggestion' // cor dos números: só a barra mostra o risco
const rampa = (v: number, de: number, ate: number) => (v <= de ? 0 : v >= ate ? 1 : (v - de) / (ate - de))
// Onde cada medida começa a ser risco e onde vira crítica:
const riscoRam = (pctRam: number, pressao: number) => Math.max(rampa(pctRam, 60, 95), pressao >= 4 ? 1 : pressao >= 2 ? 0.6 : 0)
// Chip: tranquilo até 65 °C, crítico perto de 100 °C; o aviso térmico do macOS eleva o risco.
const riscoTemp = (c: number, estado: string) =>
  Math.max(rampa(c, 65, 100), estado === 'critical' ? 1 : estado === 'serious' ? 0.8 : estado === 'fair' ? 0.5 : 0)
const estadoTemp = (e: string) => (e === 'critical' ? 'crítico' : e === 'serious' ? 'quente' : e === 'fair' ? 'aquecendo' : '')
const riscoDisco = (pctDisco: number) => rampa(pctDisco, 70, 95)
// CPU: tranquilo até 50% do Mac, crítico perto de 95%
const riscoCpu = (pctCpu: number) => rampa(pctCpu, 50, 95)
const riscoSwap = (bytes: number) => rampa(bytes / 2 ** 30, 0, 4)
const palavraRisco = (r: number) => (r >= 0.85 ? 'crítico' : r >= 0.5 ? 'atenção' : r > 0 ? 'ok' : 'tranquilo')
const pressaoTexto = (n: number) =>
  n >= 4 ? { txt: 'crítica', cor: 'error' } : n >= 2 ? { txt: 'atenção', cor: 'warning' } : { txt: 'normal', cor: 'success' }

const BARRA_W = 2000
const BARRA_H = 4

const SELO_W = 30
const SELO_H = 15
// Seminegrito (600): ~5% mais estreito que o negrito, e a faixa cabe numa linha só.
const LETRA_W = 5.9
const larguraSelo = (texto: string) => Math.max(SELO_W, Math.round(texto.length * LETRA_W + 10))

function seloSvg(texto: string, cor: string, w = SELO_W): string {
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${SELO_H}" width="${w}" height="${SELO_H}">` +
    `<rect x="0" y="0" width="${w}" height="${SELO_H}" rx="4" fill="${cor}"/>` +
    `<text x="${w / 2}" y="${SELO_H / 2 + 3.6}" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="10" font-weight="600" fill="#ffffff">${texto}</text>` +
    `</svg>`
  )
}

// Selo com ícone desenhado (branco) + número: lápis = pendências do Claude, sino = lembretes
const ICONE_SELO: Record<string, string> = {
  lapis:
    '<path d="M4.5 12 L5 9.8 L10.6 4.2 L12.3 5.9 L6.7 11.5 Z" fill="none" stroke="#fff" stroke-width="1.3" stroke-linejoin="round"/>' +
    '<path d="M9.6 5.2 L11.3 6.9" stroke="#fff" stroke-width="1.3"/>',
  sino:
    '<path d="M5 10.6 H12 L11 9.3 V7 A2.5 2.5 0 0 0 6 7 V9.3 Z" fill="#fff"/>' +
    '<circle cx="8.5" cy="11.9" r="1" fill="#fff"/><rect x="8" y="3" width="1" height="1.6" rx="0.5" fill="#fff"/>',
}
const larguraSeloIcone = (numero: string) => Math.round(17 + numero.length * LETRA_W + 5)
// novo = ponto laranja no canto: chegou algo que ele ainda não viu (some ao abrir o painel ou dar ✓).
function seloIconeSvg(icone: string, numero: string, cor: string, novo = false): string {
  const w = larguraSeloIcone(numero)

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${SELO_H}" width="${w}" height="${SELO_H}">` +
    `<rect x="0" y="0" width="${w}" height="${SELO_H}" rx="4" fill="${cor}"/>` +
    `<g transform="translate(0 -0.5)">${ICONE_SELO[icone] ?? ''}</g>` +
    (novo ? `<circle cx="${w - 3.5}" cy="3.5" r="2.6" fill="#ff9f0a" stroke="#ffffff" stroke-width="0.8"/>` : '') +
    `<text x="${17 + (numero.length * LETRA_W) / 2}" y="${SELO_H / 2 + 3.6}" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, sans-serif" font-size="10" font-weight="600" fill="#ffffff">${numero}</text>` +
    `</svg>`
  )
}

function barraSvg(valor: number, cor: string): string {
  const v = Math.min(100, Math.max(0, valor))

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${BARRA_W} ${BARRA_H}" width="${BARRA_W}" height="${BARRA_H}" preserveAspectRatio="none">` +
    `<rect x="0" y="0" width="${BARRA_W}" height="${BARRA_H}" fill="#888" fill-opacity="0.25"/>` +
    `<rect x="0" y="0" width="${(v / 100) * BARRA_W}" height="${BARRA_H}" fill="${cor}"/>` +
    `</svg>`
  )
}

// Liga ou desliga a medição em todas as sessões (as outras percebem em até 3 s).
async function ligarTodas($: EngineInterface, sim: boolean): Promise<void> {
  const arq = `${await pastaDados($)}/monitor-config.json`
  await $.fs.write(arq, JSON.stringify({ ...(await lerArquivo<Config>($, arq)), ligado: sim }))
  await guardar($, 'desligado', !sim, v => update($, desligado, () => v === true))
  if (sim) await medir($)
}
// Minimiza ou restaura a barra em todas as sessões. Continua medindo.
async function minimizarTodas($: EngineInterface, sim: boolean): Promise<void> {
  const arq = `${await pastaDados($)}/monitor-config.json`
  await $.fs.write(arq, JSON.stringify({ ...(await lerArquivo<Config>($, arq)), minimizado: sim }))
  await guardar($, 'minimizado', sim, v => update($, minimizado, () => v === true))
}

// Svg dentro de Button só é aceito a partir do Claude Code 2.1.345 (2.1.327 recusa e a barra inteira some).
let comDesenho: boolean | undefined
async function botaoComDesenho($: EngineInterface): Promise<boolean> {
  if (comDesenho === undefined) {
    try {
      const m = (await $.session.version()).version.match(/(\d+)\.(\d+)\.(\d+)/)
      const [a = 0, b = 0, c = 0] = (m?.slice(1) ?? []).map(Number)
      comDesenho = a > 2 || (a === 2 && (b > 1 || (b === 1 && c >= 345)))
    } catch {
      comDesenho = false
    }
  }

  return comDesenho
}
// Círculo com a seta fina (um ">" deitado; para baixo recolhe, para cima abre) ou o ×, no centro.
const ICONE_JANELA = {
  recolher: { d: 'M5.8 7.6 L9 10.8 L12.2 7.6', texto: '∨', alt: 'Recolher: só os selos' },
  abrir: { d: 'M5.8 10.4 L9 7.2 L12.2 10.4', texto: '∧', alt: 'Abrir a barra' },
  ligar: { d: 'M9 5 V8.6 M6.6 6.4 A3.9 3.9 0 1 0 11.4 6.4', texto: '⏻', alt: 'Ligar o monitor' },
  fechar: { d: 'M6.2 6.2 L11.8 11.8 M11.8 6.2 L6.2 11.8', texto: '×', alt: 'Desligar o monitor' },
} as const
const iconeJanelaSvg = (qual: keyof typeof ICONE_JANELA) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 18 18" width="18" height="18"><circle cx="9" cy="9" r="8.5" fill="#8a8a8a" fill-opacity="0.22"/><path d="${ICONE_JANELA[qual].d}" fill="none" stroke="#a8a8a8" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`

// Só trabalha na sessão que está na tela. Teste de 16/12: o app só desenha a barra da sessão que
// você está vendo; numa sessão em segundo plano (ou aberta por outra sessão) nada é desenhado.
// Então: desenhou há pouco = está na tela. Fora da tela, a cada 15 s só pergunta "estou visível?"
// (pede um redesenho, que custa nada se não estiver) e não mede nem lê arquivo nenhum.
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

let ligado = false
/** Começa a mostrar a barra nesta sessão (uma vez só). Nunca abre o painel. */
function ligar($: EngineInterface): void {
  if (ligado) {
    vistoEm = Date.now()
    void medir($)
    return
  }
  ligado = true
  let comecou = false
  // Começa de verdade na primeira vez que a sessão aparece na tela
  const primeiraVez = async () => {
    if (comecou) return
    comecou = true
    await umaPorVez('pid', async () => {
      const r = await $.process.run(['/bin/sh', '-c', 'echo $PPID'], { timeoutMs: 10000 })
      meuPid = Number(r.stdout.trim()) || 0
    })
    void lerPendSelos($)
    void lerAcabou($).then(j => publicarAcabou($, j))
  }
  $.clock.every(INTERVALO_MS, () => seVisivel($, async () => (await primeiraVez(), await medir($))))
  $.clock.every(10000, () => seVisivel($, () => umaPorVez('selos', () => lerPendSelos($))))
  seVisivel($, () => undefined) // primeira pergunta "estou na tela?" já agora
}

export const register: Register = on => {
  // Você escreveu nesta sessão ou abriu esta sessão: ela não está mais "acabou e não vista".
  on('prompt.submit', async ($, e, next) => {
    void desmarcarAcabou($, minhaHostId)

    return next(e)
  })
  on('session.attach', async ($, e, next) => {
    void desmarcarAcabou($, minhaHostId)

    return next(e)
  })

  on('session.start', async ($, e, next) => {
    // A barra aparece sozinha; o painel lateral só abre no clique em um selo ou com /monitor.
    await $.command.register({ name: 'monitor', description: 'Abre o painel Monitor (RAM, swap, disco, sessões)' })
    ligar($)

    return next(e)
  })

  on('command.run', { command: 'monitor' }, async $ => {
    await ligarTodas($, true)
    const aberto = await $.ui.open({ id: PAINEL, title: TITULO, focus: true })

    return { text: aberto.isPlaced ? 'Painel Monitor aberto.' : 'Esta tela não mostra painéis laterais.' }
  })

  // Faixa acima do campo de digitar: selos (temperatura, RAM, disco) na cor do
  // risco e as sessões do Claude como atalhos — clique troca de sessão.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    vistoEm = Date.now()
    if (e.props.hasSurvey) return next(e)
    const off = (barra.desligado ?? (await read($, desligado))) === true
    const mini = (barra.minimizado ?? (await read($, minimizado))) === true
    const a = barra.agora !== undefined ? barra.agora : await read($, agora)
    if (a === null && !off) return next(e)
    const elementos = $.ui.resolve(e)
    const { Box, Text, Button } = elementos
    const Svg = e.surface !== 'terminal' && 'Svg' in elementos ? elementos.Svg : undefined // o terminal não desenha Svg: usa texto
    // com a medição já em memória, o que ainda não chegou conta como vazio (chega em segundos)
    const viva = barra.agora !== undefined
    const pend = barra.pendSelos ?? (viva ? [] : await read($, pendSelos))
    const blocoPend =
      pend.length > 0 ? (
        <Box key="pendencias" flexDirection="row" alignItems="center" columnGap="xs">
          <Text dimColor>│</Text>
          {pend.map(s =>
            Svg !== undefined ? (
              <Box key={`selo-p-${s.id}`} position="relative">
                <Svg source={seloIconeSvg(s.icone, s.texto, s.cor, s.novo)} alt={s.alt} width={larguraSeloIcone(s.texto)} height={SELO_H} />
                <Box position="absolute" top={0} left={0}>
                  <Button key={`btn-p-${s.id}`} plain hover={{ scope: `selo-p-${s.id}` }} onPress={() => $.command.run({ command: 'pendencias' } as never)}>
                    {/* espaços invisíveis do tamanho do ícone + número: o clique pega o selo inteiro,
                        não só o ícone (antes clicar no número não fazia nada) */}
                    <Text size="caption" weight="bold" color={INVISIVEL}>
                      {`${'\u00a0'.repeat(6)}${s.texto}`}
                    </Text>
                  </Button>
                </Box>
              </Box>
            ) : (
              <Text key={`selo-p-${s.id}`} color={s.cor}>
                {s.icone === 'lapis' ? '✎' : '🔔'} {s.texto}{s.novo ? ' •' : ''}
              </Text>
            ),
          )}
        </Box>
      ) : null
    // App: o botão É o círculo desenhado. Com Svg dentro, o app tira a altura e as margens próprias do
    // botão, e a área do clique fica do tamanho do círculo. Motor antigo recusa isso: lá vai em texto.
    const circulo = Svg !== undefined && (await botaoComDesenho($))
    const BotaoJanela = (p: { chave: string; icone: keyof typeof ICONE_JANELA; acao: () => unknown }) => {
      const ic = ICONE_JANELA[p.icone]

      return circulo && Svg !== undefined ? (
        <Button key={p.chave} plain label={ic.alt} onPress={() => p.acao()}>
          <Svg source={iconeJanelaSvg(p.icone)} alt={ic.alt} width={18} height={18} />
        </Button>
      ) : (
        <Button key={p.chave} plain dimColor hover={{ scope: p.chave }} onPress={() => p.acao()}>
          <Text size="footnote">{`\u00a0${ic.texto}\u00a0`}</Text>
        </Button>
      )
    }
    if (off || a === null) {
      return (
        <Box flexDirection="row" alignItems="center" columnGap="xs">
          <BotaoJanela chave="ligar-monitor" icone="ligar" acao={() => ligarTodas($, true)} />
          {blocoPend}
        </Box>
      )
    }
    const ramPct = pct(a.ramUsada, a.ramTotal)
    const discoPct = pct(a.discoTotal - a.discoLivre, a.discoTotal)
    const temp = a.temp !== null && a.temp.cpu !== null ? { cpu: a.temp.cpu, estado: a.temp.estado } : null

    const selos: { id: string; texto: string; risco: number; w: number; alt: string; cor?: string; acao: () => unknown }[] = []
    const abrirPainel = () => $.ui.open({ id: PAINEL, title: TITULO, focus: true })
    // Primeiro selo: contexto usado desta sessão, sempre no azul da sessão.
    if (a.contexto !== null && a.contexto.pct !== null) {
      const pctCtx = Math.round(a.contexto.pct)
      const tCtx = `${tamanhoJanela(a.contexto.janela)} ${pctCtx}%`
      selos.push({
        id: 'ctx',
        acao: () => compactar($),
        texto: tCtx,
        risco: 0,
        w: larguraSelo(tCtx),
        alt: `Contexto usado desta sessão: ${pctCtx}%`,
        cor: pctCtx >= 80 ? COR_ESPERA : AZUL_SESSAO, // laranja: perto de o Claude resumir a conversa
      })
    }
    if (temp !== null) {
      selos.push({
        id: 'temp',
        acao: abrirPainel,
        texto: `${Math.round(temp.cpu)}°`,
        risco: riscoTemp(temp.cpu, temp.estado),
        w: SELO_W,
        alt: `Temperatura ${Math.round(temp.cpu)} graus`,
      })
    }
    if (typeof a.cpuPct === 'number') {
      const tCpu = `CPU ${Math.round(a.cpuPct)}%`
      selos.push({ id: 'cpu', acao: abrirPainel, texto: tCpu, risco: riscoCpu(a.cpuPct), w: larguraSelo(tCpu), alt: `Processador em uso ${Math.round(a.cpuPct)}%` })
    }
    const tRam = `RAM ${gb(a.ramUsada)} GB`
    const tDisco = `SSD ${gbDisco(a.discoLivre)} GB`
    selos.push({ id: 'ram', acao: abrirPainel, texto: tRam, risco: riscoRam(ramPct, a.pressao), w: larguraSelo(tRam), alt: `RAM em uso ${gb(a.ramUsada)} GB` })
    // Swap só aparece quando o Mac está usando (o macOS cria e cresce o swap sozinho, por isso GB e não %).
    if (a.swapUsado >= 50 * 2 ** 20) {
      const tSwp = `SWP ${gb(a.swapUsado)} GB`
      selos.push({ id: 'swp', acao: abrirPainel, texto: tSwp, risco: riscoSwap(a.swapUsado), w: larguraSelo(tSwp), alt: `Swap em uso ${gb(a.swapUsado)} GB` })
    }
    selos.push({ id: 'ssd', acao: abrirPainel, texto: tDisco, risco: riscoDisco(discoPct), w: larguraSelo(tDisco), alt: `SSD livre ${gbDisco(a.discoLivre)} GB` })
    // Pendências do Claude (das memórias): roxo, para não confundir com risco.
    // Ordem: a sessão atual sempre primeiro; as outras na ordem em que foram abertas
    // (fixa, para nada trocar de lugar embaixo do mouse).
    const fimSet = new Set(barra.acabou ?? (viva ? [] : await read($, acabou)))
    const outras = [...a.sessoes].sort((x, y) => Number(y.propria) - Number(x.propria) || x.pid - y.pid)

    return (
      <Box flexDirection="column" rowGap="xs">
        {/* Linha 1: selos à esquerda (quebram de linha se faltar espaço); ∨ e ✕ no canto direito */}
        <Box flexDirection="row" justifyContent="space-between" alignItems="flex-start" columnGap="sm">
        <Box flexDirection="row" alignItems="center" flexWrap="wrap" columnGap="xs" rowGap="xs" flexGrow={1} flexShrink={1} minWidth={0}>
          {selos.map(s =>
            Svg !== undefined ? (
              // O selo é desenho (não clica); um botão invisível por cima recebe o clique.
              <Box key={`selo-${s.id}`} position="relative">
                <Svg source={seloSvg(s.texto, s.cor ?? corRisco(s.risco), s.w)} alt={s.alt} width={s.w} height={SELO_H} />
                <Box position="absolute" top={0} left={0}>
                  <Button key={`btn-${s.id}`} plain hover={{ scope: `selo-${s.id}` }} onPress={() => s.acao()}>
                    <Text size="caption" weight="bold" color={INVISIVEL}>
                      {s.texto}
                    </Text>
                  </Button>
                </Box>
              </Box>
            ) : (
              <Text key={`selo-${s.id}`} color={s.cor ?? corRisco(s.risco)}>
                {s.texto}
              </Text>
            ),
          )}
          {/* Pendências: 📝 do Claude e 🔔 lembretes — clique abre o painel Pendências */}
          {blocoPend}
        </Box>
          {/* ∨ recolhe (ficam só os selos), ∧ abre de novo e ✕ desliga em todas as sessões (a barra vira só ⏻). */}
          <Box key="janela" flexDirection="row" alignItems="center" columnGap="xs" flexShrink={0}>
            <BotaoJanela chave="minimizar-monitor" icone={mini ? 'abrir' : 'recolher'} acao={() => minimizarTodas($, !mini)} />
            <BotaoJanela chave="desligar-monitor" icone="fechar" acao={() => ligarTodas($, false)} />
          </Box>
        </Box>
        {/* Linha 2: sessões abertas, juntinhas e alinhadas à esquerda:
            "● Nome – 1,2 GB ✕". Tudo sempre visível (sem mouse por cima). */}
        {!mini && outras.length > 0 && (
          <Box flexDirection="row" alignItems="center" flexWrap="wrap" columnGap="sm" rowGap="xs">
            {outras.map(x => {
              const st = estado(x.status)
              // acabou: nas outras sessões, bolinha e nome verdes; nesta, só a bolinha (o nome segue azul)
              const acabouAqui = fimSet.has(x.id) && st.parada
              const fim = acabouAqui && !x.propria
              const irParaSessao = async () => {
                if (x.id === '') return
                await desmarcarAcabou($, x.id)
                if (!x.propria) await $.process.run(['open', `claude://code/continue?session=${x.id}`])
              }

              return (
                <Box key={`chip-${x.pid}`} flexDirection="row" alignItems="center" gap={0} flexShrink={1} minWidth={0}>
                  {/* Uma frase só, num botão só: "● 📡 Nome – 1,4 GB". Corta com … só
                      quando a sessão não cabe sozinha na linha. */}
                  <Box key={`nome-${x.pid}`} flexShrink={1} minWidth={0}>
                    <Button key={`faixa-${x.pid}`} plain onPress={irParaSessao}>
                      <Text size="caption" wrap="truncate-end">
                        <Text color={acabouAqui ? COR_ACABOU : st.cor}>●{' '}</Text>
                        <Text
                          color={st.espera ? COR_ESPERA : fim ? COR_ACABOU : undefined}
                          weight={st.espera || fim || x.propria ? 'semibold' : 'regular'}
                          dimColor={st.parada && !x.propria && !fim}
                        >
                          {x.remoto ? '📡 ' : ''}
                          {x.nome}
                        </Text>
                        <Text tabular dimColor>{` – ${gb(x.ramBytes)} GB`}</Text>
                      </Text>
                    </Button>
                  </Box>
                  {/* ✕ colado: só em sessão parada e nunca nesta (fechar a ativa derrubaria o trabalho) */}
                  {st.parada && !x.propria && (
                    <Button key={`faixa-x-${x.pid}`} plain onPress={() => liberar($, x.pid)}>
                      <Text size="caption" dimColor>
                        {' ✕'}
                      </Text>
                    </Button>
                  )}
                </Box>
              )
            })}
          </Box>
        )}
      </Box>
    )
  })

  on('ui.render', { component: 'Pane', requestId: PAINEL }, async ($, e) => {
    vistoEm = Date.now()
    const elementos = $.ui.resolve(e)
    const { Box, Text, Button } = elementos
    const Svg = e.surface !== 'terminal' && 'Svg' in elementos ? elementos.Svg : undefined // o terminal não desenha Svg: usa texto

    const a = await read($, agora)
    const base = await read($, inicio)
    const falha = await read($, erro)

    // Tudo em fonte pequena (caption): quem usa zoom alto ganha espaço por linha.
    const T = 'caption' as const

    // Linha: rótulo à esquerda (corta com …), valor à direita (nunca quebra).
    const Linha = (p: { rotulo: string; valor: string; cor?: string; forte?: boolean; dim?: boolean; ponto?: string }) => (
      <Box flexDirection="row" justifyContent="space-between" alignItems="center" gap="xs">
        <Box flexShrink={1} minWidth={0}>
          <Text size={T} weight={p.forte ? 'semibold' : 'regular'} dimColor={p.dim} wrap="truncate-end">
            {p.ponto !== undefined && <Text color={p.ponto}>● </Text>}
            {p.rotulo}
          </Text>
        </Box>
        <Box flexShrink={0}>
          <Text size={T} tabular color={p.cor} dimColor={p.dim} weight={p.forte ? 'semibold' : 'regular'}>
            {p.valor}
          </Text>
        </Box>
      </Box>
    )

    // Barra fina (4 px) no app; em texto onde não há Svg.
    const Barra = (p: { valor: number; risco: number; rotulo: string }) =>
      Svg !== undefined ? (
        <Svg source={barraSvg(p.valor, corRisco(p.risco))} alt={`${p.rotulo}: ${p.valor}%, ${palavraRisco(p.risco)}`} height={BARRA_H} />
      ) : (
        <Text color={corRisco(p.risco)}>
          {'█'.repeat(Math.round(p.valor / 5))}
          <Text dimColor>{'░'.repeat(20 - Math.round(p.valor / 5))}</Text>
        </Text>
      )

    // Card: fundo cinza um pouco diferente, cantos arredondados, sem margem lateral.
    // cor: card colorido (fundo forte, borda clara, título branco) — hoje só o do Claude
    const Card = (p: { titulo: string; extra?: string; corExtra?: string; selo?: unknown; direita?: unknown; cor?: string; children?: unknown }) => (
      <Box
        flexDirection="column"
        gap={0}
        marginTop="sm"
        paddingX="sm"
        paddingY="xs"
        borderStyle="round"
        borderColor={p.cor !== undefined ? clarear(p.cor, 0.5) : 'rgba(128,128,128,0.22)'}
        backgroundColor={p.cor !== undefined ? tinta(p.cor, 0.72) : 'rgba(128,128,128,0.10)'}
      >
        <Box flexDirection="row" justifyContent="space-between" alignItems="center" gap="xs">
          <Box flexDirection="row" alignItems="center" gap="xs">
            <Text size={T} weight="bold" dimColor={p.cor === undefined} color={p.cor !== undefined ? '#ffffff' : undefined}>
              {p.titulo.toUpperCase()}
            </Text>
            {p.selo as never}
          </Box>
          {p.direita as never}
          {p.extra !== undefined && (
            <Text
              size={T}
              dimColor={p.corExtra === undefined}
              color={p.corExtra}
              weight={p.corExtra !== undefined ? 'semibold' : 'regular'}
            >
              {p.extra}
            </Text>
          )}
        </Box>
        {p.children as never}
      </Box>
    )

    if ((await read($, desligado)) === true) {
      return (
        <Box flexDirection="column" gap="sm">
          <Text dimColor size={T}>
            Monitor desligado em todas as sessões: não mede nada.
          </Text>
          <Button key="ligar-painel" label="⏻ Ligar monitor" onPress={() => ligarTodas($, true)} />
        </Box>
      )
    }

    if (a === null) {
      return (
        <Box flexDirection="column" gap="sm">
          <Text dimColor size={T}>
            {falha ?? 'Medindo…'}
          </Text>
          <Button key="medir" label="Medir agora" onPress={() => medir($)} />
        </Box>
      )
    }

    const ramPct = pct(a.ramUsada, a.ramTotal)
    const discoPct = pct(a.discoTotal - a.discoLivre, a.discoTotal)
    const swapPct = pct(a.swapUsado, a.swapTotal)
    const pr = pressaoTexto(a.pressao)
    const rRam = riscoRam(ramPct, a.pressao)
    const rDisco = riscoDisco(discoPct)
    const rSwap = riscoSwap(a.swapUsado)
    const remotas = a.sessoes.filter(x => x.remoto).length
    const fimPainel = new Set(await read($, acabou))
    const esperando = a.sessoes.filter(x => estado(x.status).espera).length

    return (
      <Box flexDirection="column">
        <Box flexDirection="row" justifyContent="space-between" alignItems="center" gap="xs">
          <Box flexShrink={1} minWidth={0}>
            <Text dimColor size={T} wrap="truncate-end">
              Ao vivo {hora(a.em)}
              {falha !== null ? ` · erro: ${falha}` : ''}
            </Text>
          </Box>
          <Button key="desligar-painel" plain dimColor hover={{ underline: true, scope: 'desligar-painel' }} onPress={() => ligarTodas($, false)}>
            <Text size={T}>⏻ desligar</Text>
          </Button>
        </Box>

        {/* Sistema */}
        <Card
          titulo="Mac"
          direita={
            base !== null ? (
              <Box flexDirection="row" alignItems="center" gap="xs">
                <Text size={T} dimColor tabular>
                  {hora(base.em, false)}
                </Text>
                <Button
                  key="zerar"
                  label="zerar"
                  plain
                  dimColor
                  onPress={async () => {
                    const atual = await read($, agora)
                    await update($, inicio, () => atual)
                  }}
                />
              </Box>
            ) : undefined
          }
        >
          {/* Mini-cards lado a lado: rótulo, valor na cor do risco e barrinha */}
          <Box flexDirection="row" gap="xs" marginTop="xs">
            {[
              ...(a.temp !== null && a.temp.cpu !== null
                ? [{ k: 'TEMP', v: `${Math.round(a.temp.cpu)}°`, pct: Math.min(100, a.temp.cpu), r: riscoTemp(a.temp.cpu, a.temp.estado), alt: 'Temperatura do chip' }]
                : []),
              ...(typeof a.cpuPct === 'number'
                ? [{ k: 'CPU', v: `${Math.round(a.cpuPct)}%`, pct: a.cpuPct, r: riscoCpu(a.cpuPct), alt: 'Processador em uso' }]
                : []),
              { k: 'RAM', v: `${gb(a.ramUsada)} GB`, pct: ramPct, r: rRam, alt: 'RAM em uso' },
              { k: 'SWAP', v: a.swapTotal > 0 ? `${gb(a.swapUsado)} GB` : '0', pct: swapPct, r: rSwap, alt: 'Swap em uso' },
              { k: 'SSD', v: `${gbDisco(a.discoLivre)} GB`, pct: discoPct, r: rDisco, alt: 'SSD ocupado' },
            ].map(m => (
              <Box
                key={`mini-${m.k}`}
                flexDirection="column"
                flexGrow={1}
                flexShrink={1}
                minWidth={0}
                paddingX="xs"
                paddingY="xs"
                borderStyle="round"
                borderColor="rgba(128,128,128,0.25)"
                backgroundColor="rgba(128,128,128,0.10)"
              >
                <Text size={T} dimColor wrap="truncate-end">
                  {m.k}
                </Text>
                <Text size={T} weight="bold" tabular color={corRisco(m.r)} wrap="truncate-end">
                  {m.v}
                </Text>
                <Barra valor={m.pct} risco={m.r} rotulo={m.alt} />
              </Box>
            ))}
          </Box>
          <Text size={T} dimColor wrap="truncate-end">
            pressão <Text color={pr.cor}>{pr.txt}</Text>
            {a.temp !== null && estadoTemp(a.temp.estado) !== '' ? ` · chip ${estadoTemp(a.temp.estado)}` : ''}
            {typeof a.nucleos === 'number' ? ` · ${a.nucleos} núcleos · carga ${String(Math.round(a.carga * 10) / 10).replace('.', ',')}` : ''}
            {' · SSD livre'}
          </Text>
        </Card>

        {/* Apps */}
        {a.swapUsado >= 50 * 2 ** 20 && a.appsSwap.length > 0 ? (
          // Com swap: quem mais tem memória comprimida/no swap; número pequeno antes da RAM.
          <Card titulo="Top apps swap" extra="swap · RAM">
            {a.appsSwap.map(x => (
              <Box key={`w${x.nome}`} flexDirection="row" alignItems="center" gap="xs">
                <Box flexGrow={1} flexShrink={1} minWidth={0}>
                  <Text size={T} wrap="truncate-end">
                    {x.nome.replace(' (sessões)', '')}
                  </Text>
                </Box>
                <Box flexShrink={0}>
                  <Text size="caption" tabular color={corRisco(riscoSwap(x.comprimido))}>
                    {ram(x.comprimido)}
                  </Text>
                </Box>
                <Box flexShrink={0}>
                  <Text size={T} tabular>
                    {ram(x.ramBytes)}
                  </Text>
                </Box>
              </Box>
            ))}
          </Card>
        ) : (
          <Card titulo="Top apps RAM" extra="aprox.">
            {a.apps.slice(0, 5).map(x => (
              <Linha key={`a${x.nome}`} rotulo={x.nome.replace(' (sessões)', '')} valor={ram(x.ramBytes)} />
            ))}
          </Card>
        )}

        {(a.appsCpu ?? []).length > 0 && (
          <Card titulo="Top apps CPU" extra="100% = 1 núcleo">
            {a.appsCpu.map(x => (
              <Linha key={`c${x.nome}`} rotulo={x.nome.replace(' (sessões)', '')} valor={`${Math.round(x.cpu)}%`} />
            ))}
          </Card>
        )}

        {/* Sessões do Claude */}
        <Card
          cor={COR_CLAUDE}
          titulo={`Claude · ${a.sessoes.length} sessões`}
          extra={esperando > 0 ? `${esperando} esperando você` : remotas > 0 ? `📡 ${remotas} remoto` : undefined}
          corExtra={esperando > 0 ? COR_ESPERA : undefined}
        >
          {a.sessoes.length === 0 && (
            <Text dimColor size={T}>
              Nenhuma sessão aberta.
            </Text>
          )}
          {a.sessoes.map(x => {
            const st = estado(x.status)
            const acabouAqui = fimPainel.has(x.id) && st.parada
            const fim = acabouAqui && !x.propria

            return (
              <Box key={`s${x.pid}`} flexDirection="row" alignItems="center" gap="xs">
                <Box flexGrow={1} flexShrink={1} minWidth={0}>
                  <Button
                    key={`abrir-${x.pid}`}
                    plain
                    hover={{ underline: true }}
                    onPress={async () => {
                      if (x.id === '') return
                      await desmarcarAcabou($, x.id)
                      if (!x.propria) await $.process.run(['open', `claude://code/continue?session=${x.id}`])
                    }}
                  >
                    <Text size={T} color={acabouAqui ? COR_ACABOU : st.cor}>
                      ●{' '}
                    </Text>
                    <Text
                      size={T}
                      color={st.espera ? COR_ESPERA : fim ? COR_ACABOU : undefined}
                      weight={st.espera || fim || x.propria ? 'semibold' : 'regular'}
                      dimColor={st.parada && !x.propria && !fim}
                    >
                      {x.remoto ? '📡 ' : ''}
                      {x.nome}
                    </Text>
                  </Button>
                </Box>
                {st.parada && !x.propria && (
                  <Box flexShrink={0}>
                    <Button key={`liberar-${x.pid}`} label="✕" plain dimColor onPress={() => liberar($, x.pid)} />
                  </Box>
                )}
                <Box flexShrink={0}>
                  <Text size={T} tabular dimColor={st.parada && !x.propria}>
                    {ram(x.ramBytes)}
                  </Text>
                </Box>
              </Box>
            )
          })}
          <Linha rotulo="App Claude inteiro" valor={ram(a.claudeApp)} dim />
        </Card>

      </Box>
    )
  })
}
