export type Lembrete = {
  id: string
  chave: string
  titulo: string
  lista: string
  quando: string | null
  atrasado: boolean
  vence: string | null
  deEmail: boolean
  link: string
}
export type Evento = { titulo: string; agenda: string; quando: string; inicio: string; diaInteiro: boolean }
export type Externas = { permitido: boolean; lembretes: Lembrete[]; eventos: Evento[]; em: number }
export type Pendencia = { titulo: string; motivo: string; arquivo: string }
export type Novo = { k: string; titulo: string; tipo: 'lembrete' | 'evento' | 'claude'; em: number; visto: boolean }

declare module 'claude-code' {
  interface PluginState {
    pendencias: {
      externas: Shaped<Externas | null>
      claude: Shaped<Pendencia[] | null>
      giro: Shaped<number>
      concluidos: Shaped<string[]>
      agendaOk: Shaped<string[]>
      progAberto: Shaped<boolean>
      verTudo: Shaped<string[]>
      semAviso: Shaped<boolean>
      novidades: Shaped<Novo[]>
      aberta: Shaped<{ arquivo: string; texto: string } | null>
    }
  }
}
