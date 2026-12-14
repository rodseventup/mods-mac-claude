export type Sessao = {
  pid: number
  sid?: string
  id: string
  propria: boolean
  nome: string
  pasta: string
  status: string
  origem: string
  remoto: boolean
  ramBytes: number
}

export type App = { nome: string; ramBytes: number; processos: number; comprimido: number; cpu: number }

export type Amostra = {
  em: number
  ramTotal: number
  ramUsada: number
  ramApps: number
  ramFixa: number
  ramComprimida: number
  ramCache: number
  pressao: number
  swapTotal: number
  swapUsado: number
  discoTotal: number
  discoLivre: number
  claudeApp: number
  cpuPct: number
  nucleos: number
  carga: number
  appsCpu: App[]
  custoMs: number
  temp: { cpu: number | null; estado: string } | null
  contexto: { pct: number | null; tokens: number | null; janela: number } | null
  apps: App[]
  appsSwap: App[]
  sessoes: Sessao[]
}

declare module 'claude-code' {
  interface PluginState {
    'monitor-mac': {
      agora: Shaped<Amostra | null>
      acabou: Shaped<string[]>
      desligado: Shaped<boolean>
      minimizado: Shaped<boolean>
      inicio: Shaped<Amostra | null>
      historico: Shaped<number[]>
      erro: Shaped<string | null>
      pendSelos: Shaped<{ id: string; texto: string; icone: string; cor: string; alt: string; novo: boolean }[]>
    }
  }
}
