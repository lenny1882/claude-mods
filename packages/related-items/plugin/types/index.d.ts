// One item a reply held back, by its F-number. `same` is the older number a
// re-offer was folded into: its state is that item's.
export type ItemState = 'open' | 'picked' | 'dropped'
export type Item = { n: number; text: string; state: ItemState; same?: number; why?: string }
// Every item of the session, keyed by its number as a string.
export type Items = Record<string, Item>

declare module 'claude-code' {
  interface PluginState {
    'related-items': {
      items: Items
      // Whether the items were rebuilt from the transcript for this session.
      rebuilt: boolean
      // The numbers the last reply offered: the next prompt is told only
      // those still open.
      last: number[]
    }
  }
}
