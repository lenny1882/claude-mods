// The colour registry kept in the mod's `$.store` under `registry`: for each
// colour held, the folder that holds it and the sessions in that folder, by
// session id, each with its pid (0 when it could not be found).
export type Registry = Record<string, { dir: string; sessions: Record<string, number> }>

// What the status rows draw from besides `$.session`: the folder's colour, the
// git branch, the GSD position, the main loop's effort, the five-hour samples
// and the climb rate worked out from them, and the update badge.
export type View = {
  colour?: string | null
  branch?: string
  gsd?: string
  effort?: string
  samples?: [number, number][]
  burn?: string
  badge?: string
  // The colour this session last put the prompt bar on.
  barColour?: string | null
  // A colour to put the bar on when the next turn ends: one a swap claimed,
  // or one whose /color failed.
  pendingColour?: string | null
  // Whether the shell build's samples for this session have been merged in.
  seeded?: boolean
}

declare module 'claude-code' {
  interface PluginState {
    'session-colour': {
      view: View
    }
  }
}
