// When each row of the conversation was stored, by the row's uuid, in
// milliseconds since the epoch. Recorded as rows arrive; rows loaded by
// --resume are read from the transcript instead.
export type Times = Record<string, number>

declare module 'claude-code' {
  interface PluginState {
    'hover-time': { times: Times }
  }
}
