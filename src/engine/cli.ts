// Keep the educational command surface explicit: unsupported flags must never
// be silently dropped, especially on a mutation such as "delete --all".
export class CliError extends Error {}

const shortFlags: Record<string, string> = {
  '-A': 'all-namespaces',
  '-n': 'namespace',
  '-o': 'output',
  '-l': 'selector',
  '-h': 'help',
}
const switches = new Set(['all-namespaces', 'no-headers', 'show-labels', 'all', 'help', 'current'])

export function parse(tokens: string[]) {
  const args: string[] = []
  const flags = new Map<string, string>()
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]
    if (!token.startsWith('-')) {
      args.push(token)
      continue
    }
    const equals = token.indexOf('=')
    const key = equals < 0 ? token : token.slice(0, equals)
    const name = key.startsWith('--') ? key.slice(2) : shortFlags[key]
    if (!name) throw new CliError(`unknown flag: ${key}`)
    const value = equals >= 0 ? token.slice(equals + 1) : switches.has(name) ? 'true' : tokens[++i]
    if (!value || value.startsWith('-')) throw new CliError(`flag needs an argument: ${key}`)
    if (switches.has(name) && value !== 'true') throw new CliError(`unsupported value for ${key}: ${value}`)
    flags.set(name, value)
  }
  return {
    args,
    flags,
    allow(...valid: string[]) {
      for (const name of flags.keys()) {
        if (name !== 'namespace' && !valid.includes(name)) throw new CliError(`unsupported flag: --${name}`)
      }
    },
  }
}

const kinds = {
  node: ['nodes', 'no'],
  pod: ['pods', 'po'],
  deployment: ['deployments', 'deploy'],
  replicaset: ['replicasets', 'rs'],
  service: ['services', 'svc'],
  namespace: ['namespaces', 'ns'],
  event: ['events', 'ev'],
  all: [] as string[],
}

export type Kind = keyof typeof kinds

export function kindOf(arg = ''): Kind {
  const word = arg.toLowerCase().replace(/\.apps$/, '')
  for (const [kind, aliases] of Object.entries(kinds)) {
    if (word === kind || aliases.includes(word)) return kind as Kind
  }
  throw new CliError(arg ? `unsupported resource type "${arg}"` : 'specify a resource type')
}

export function labels(option?: string): Record<string, string> {
  if (!option) return {}
  return Object.fromEntries(
    option.split(',').map((pair) => {
      if (!/^[\w./-]+=[\w.-]+$/.test(pair)) throw new CliError('use key=value[,key=value] for labels')
      return pair.split('=')
    }),
  )
}

export function numberFlag(name: string, value: string | undefined, min: number, max: number) {
  if (!value || !/^\d+$/.test(value) || +value < min || +value > max) {
    throw new CliError(`--${name} must be an integer from ${min} to ${max}`)
  }
  return +value
}

export function age(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000))
  if (s < 60) return s + 's'
  if (s < 3600) return Math.floor(s / 60) + 'm' + (s % 60 ? (s % 60) + 's' : '')
  if (s < 86400) return Math.floor(s / 3600) + 'h'
  return Math.floor(s / 86400) + 'd'
}

export function table(headers: string[], rows: (number | string)[][], hideHeaders = false) {
  const lines = [headers, ...rows]
  const widths = headers.map((_, i) => Math.max(...lines.map((row) => String(row[i]).length)))
  return lines
    .slice(hideHeaders ? 1 : 0)
    .map((row) =>
      row
        .map((v, i) => String(v).padEnd(widths[i]))
        .join('   ')
        .trimEnd(),
    )
    .join('\n')
}
