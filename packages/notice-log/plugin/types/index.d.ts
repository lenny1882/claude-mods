// What a notice row carries in `data`: its text's key, and the hook that
// printed it.
export type NoticeData = { noticeKey?: string; hook?: string }

// The row this mod adds for each SessionStart notice, drawn at its own
// `ui.render` address.
declare module 'claude-code' {
  interface PluginComponents {
    'notice-log': {
      notice: { text: string; data?: NoticeData }
    }
  }
}
