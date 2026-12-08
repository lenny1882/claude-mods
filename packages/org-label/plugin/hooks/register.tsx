// Labels the signed-in Claude login at the right end of the prompt's top rule.
//
// The label comes from the `labels` option, a list of key=Label pairs, the
// first key that matches this login winning in this order: account id and
// organisation id together (`<account>/<organisation>`), account id, email
// address, organisation id, email domain. A login no pair matches gets an
// automatic label: the organisation's name on a Team or Enterprise seat, the
// plan's name otherwise, and the email domain where neither is known. A
// personal plan's organisation name is generated from the email address, so
// it is never used.
//
// Placement: a BesidePrompt float with anchor "above" counts up from the row
// above the top rule, so bottom -2 lands on the rule. The text ends the
// gutter's width in from the right edge, mirroring the gutter text starts past
// on the left; the float's right is one less, as the label's trailing
// no-break space takes the last cell. A session name, when one is set, is
// drawn over it there.
import type { Register } from 'claude-code'

export type Pair = { key: string; label: string; color?: string }

export type Login = {
  accountId?: string
  organizationId?: string
  email?: string
  organizationName?: string
  organizationType?: string
}

const HEX = /^#[0-9a-f]{6}$/i

// "key=Label" or "key=Label:#rrggbb", comma-separated. A pair without "=" or
// with an empty side is skipped. Keys compare case-insensitively.
export function parseLabels(text: string): Pair[] {
  const pairs: Pair[] = []
  for (const part of text.split(',')) {
    const eq = part.indexOf('=')
    if (eq < 0) continue
    const key = part.slice(0, eq).trim().toLowerCase().replace(/^@/, '')
    let label = part.slice(eq + 1).trim()
    let color: string | undefined
    const colon = label.lastIndexOf(':')
    if (colon >= 0 && HEX.test(label.slice(colon + 1).trim())) {
      color = label.slice(colon + 1).trim()
      label = label.slice(0, colon).trim()
    }
    if (key && label) pairs.push(color ? { key, label, color } : { key, label })
  }
  return pairs
}

const PLANS: Record<string, string> = {
  claude_free: 'Free',
  claude_pro: 'Pro',
  claude_max: 'Max',
  claude_team: 'Team',
  claude_enterprise: 'Enterprise',
}

const domainOf = (email?: string) => (email?.includes('@') ? email.split('@').pop()!.toLowerCase() : undefined)

// What to draw for this login, or undefined to draw nothing.
export function chooseLabel(login: Login, pairs: Pair[], defaultColor: string): { text: string; color: string } | undefined {
  const acc = login.accountId?.toLowerCase()
  const org = login.organizationId?.toLowerCase()
  const keys = [
    acc && org ? `${acc}/${org}` : undefined,
    acc,
    login.email?.toLowerCase(),
    org,
    domainOf(login.email),
  ]
  for (const key of keys) {
    if (!key) continue
    const pair = pairs.find(p => p.key === key)
    if (pair) return { text: pair.label, color: pair.color ?? defaultColor }
  }
  const type = login.organizationType ?? ''
  const isOrgSeat = type === 'claude_team' || type === 'claude_enterprise'
  const text =
    (isOrgSeat ? login.organizationName : undefined) ?? PLANS[type] ?? domainOf(login.email)
  return text ? { text, color: defaultColor } : undefined
}

// The login record: $CLAUDE_CONFIG_DIR/.claude.json when that is set, else
// ~/.claude.json. The account id also comes from $.session.identity(), which
// knows it for a token a host handed over too.
async function readLogin($: any): Promise<Login> {
  const login: Login = {}
  try {
    const dir = await $.env.get('CLAUDE_CONFIG_DIR')
    const home = await $.env.get('HOME')
    const path = dir ? `${dir}/.claude.json` : `${home}/.claude.json`
    const a = JSON.parse(await $.fs.read(path))?.oauthAccount ?? {}
    if (typeof a.accountUuid === 'string') login.accountId = a.accountUuid
    if (typeof a.organizationUuid === 'string') login.organizationId = a.organizationUuid
    if (typeof a.emailAddress === 'string') login.email = a.emailAddress
    if (typeof a.organizationName === 'string') login.organizationName = a.organizationName
    if (typeof a.organizationType === 'string') login.organizationType = a.organizationType
  } catch {
    // No readable login record: the identity below may still name the account.
  }
  try {
    const id = await $.session.identity()
    login.accountId ??= id.accountId
    login.organizationId ??= id.organizationId
    login.email ??= id.email
    login.organizationType ??= id.organizationType
  } catch {
    // No identity: keep what the record gave.
  }
  return login
}

// A float's plain spaces let the rule show through; a no-break space is drawn,
// so the rule stops one cell short of the text on each side.
const NBSP = ' '

/**
 * The label as drawn: every space a no-break space, and one either side. A
 * float's plain spaces let the rule show through, inside the label as well
 * as at its ends, so "One iota" would read "One─iota".
 */
export const drawnLabel = (text: string): string => NBSP + text.replace(/ /g, NBSP) + NBSP

// The two-cell gutter Claude Code keeps at each side.
const GUTTER = 2

export const register: Register = (on, options) => {
  const pairs = parseLabels(String(options.labels ?? ''))
  const defaultColor = String(options.color || '#46a7dd')
  // Read once per load; a change of options reloads the module.
  let chosen: Promise<{ text: string; color: string } | undefined> | undefined

  on('ui.render', { component: 'BesidePrompt' }, async ($, e, next) => {
    chosen ??= readLogin($).then(login => chooseLabel(login, pairs, defaultColor))
    const label = await chosen
    const beneath = await next(e)
    if (!label) return beneath
    const { Box, Text } = $.ui.resolve(e)
    // `beneath` keeps what other mods (the related-items count) float here. It
    // may be the engine's own node, which refuses a parent with `width`, so it
    // sits beside the zero-width box that holds the float, under a bare Box.
    return (
      <Box>
        {beneath}
        <Box width={0}>
          <Box position="absolute" anchor="above" bottom={-2} right={GUTTER - 1}>
            <Text bold color={label.color}>
              {drawnLabel(label.text)}
            </Text>
          </Box>
        </Box>
      </Box>
    )
  })
}
