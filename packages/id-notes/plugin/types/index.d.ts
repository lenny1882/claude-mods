export type Mark = { answer: string; notes: Record<string, string> }

declare module 'claude-code' {
  interface PluginState {
    'id-notes': { marks: Mark[] }
  }
}
