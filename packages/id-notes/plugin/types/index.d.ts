// One reply's marks: a note per id, and which of the ids the reply (or the
// one before) already explained. A mark stored before \`explained\` existed has
// none, so every id in it is drawn as bare.
export type Mark = { answer: string; notes: Record<string, string>; explained?: string[] }

declare module 'claude-code' {
  interface PluginState {
    'id-notes': { marks: Mark[] }
  }
}
