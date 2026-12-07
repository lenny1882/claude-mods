// Times by id, in milliseconds since the epoch: a prompt or reply row's uuid,
// or a tool call's tool_use_id. Recorded as rows arrive and calls run; rows
// loaded by --resume are read from the transcript instead.
export type Times = Record<string, number>

declare module 'claude-code' {
  interface PluginState {
    'hover-time': {
      // When each row was stored, and when each tool call started.
      times: Times
      // When each tool call ended.
      ends: Times
      // When the session started (0 until it has), for the startup notices.
      started: number
    }
  }
}
