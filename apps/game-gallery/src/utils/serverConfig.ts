export type ConfigField = {
  id: string
  path: (string | number)[]
  key: string
  value: string | number | boolean | null
  raw: string
  start?: number
  end?: number
}

export type ParsedConfig = {
  format: 'json' | 'ini'
  iniMode?: 'optionSettings' | 'standard'
  fields: ConfigField[]
}

function assignFieldIds(fields: Omit<ConfigField, 'id'>[]): ConfigField[] {
  const counts = new Map<string, number>()
  return fields.map((field) => {
    const base = JSON.stringify(field.path)
    const index = counts.get(base) ?? 0
    counts.set(base, index + 1)
    return { ...field, id: `${base}#${index}` }
  })
}

// Escape double quotes and immediately-preceding/trailing backslashes while leaving
// ordinary Windows path backslashes (e.g. C:\Pal\Saved) untouched.
function escapeIniDoubleQuoted(value: string): string {
  const escaped = value.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1')
  return `"${escaped}"`
}

// Exact inverse of escapeIniDoubleQuoted: unescapes quote-adjacent and trailing
// backslash runs without mangling sequences like \t, \n, or \P in Windows paths.
function unescapeIniDoubleQuoted(inner: string): string {
  return inner
    .replace(/(\\*)"/g, (_, slashes: string) => '\\'.repeat(Math.floor(slashes.length / 2)) + '"')
    .replace(/(\\+)$/, (slashes: string) => '\\'.repeat(Math.floor(slashes.length / 2)))
}

function isClosedDoubleQuoted(raw: string): boolean {
  if (raw.length < 2 || !raw.startsWith('"') || !raw.endsWith('"')) return false
  let quoted = false
  let escaped = false
  for (let i = 0; i < raw.length; i++) {
    const char = raw[i]
    if (escaped) {
      escaped = false
      continue
    }
    if (quoted && char === '\\') {
      escaped = true
      continue
    }
    if (char === '"') {
      quoted = !quoted
      if (!quoted && i !== raw.length - 1) return false
    }
  }
  return !quoted && !escaped
}

// Split only at the current nesting level; commas inside strings/tuples are data.
function splitRanges(source: string, start: number, end: number): [number, number][] {
  const ranges: [number, number][] = []
  let quoted = false
  let escaped = false
  let depth = 0
  let from = start
  for (let i = start; i < end; i++) {
    const char = source[i]
    if (escaped) {
      escaped = false
      continue
    }
    if (quoted && char === '\\') {
      escaped = true
      continue
    }
    if (char === '"') {
      quoted = !quoted
      continue
    }
    if (quoted) continue
    if (char === '(') depth++
    if (char === ')') depth--
    if (depth < 0) throw new Error('INI 括号不匹配，请在源码中检查。')
    if (char === ',' && depth === 0) {
      ranges.push([from, i])
      from = i + 1
    }
  }
  if (quoted || depth !== 0) throw new Error('配置内容不完整：引号或括号未闭合，请在源码中检查。')
  ranges.push([from, end])
  return ranges
}

function parseIniScalar(raw: string): ConfigField['value'] {
  if (/^(True|False)$/i.test(raw)) return raw.toLowerCase() === 'true'
  if (/^-?\d+(?:\.\d+)?$/.test(raw)) {
    const isInteger = !raw.includes('.')
    if (isInteger) {
      // Keep leading-zero strings (e.g. "001234") as strings.
      if (/^-?0\d+$/.test(raw)) return raw
      const num = Number(raw)
      if (Number.isSafeInteger(num) && String(num) === raw.replace(/^\+/, '')) {
        return num
      }
      // Keep unsafe 64-bit integers (e.g. SteamID64 "76561198012345678") as strings.
      return raw
    }
    const intPart = raw.split('.')[0]
    if (intPart && intPart !== '-' && !Number.isSafeInteger(Number(intPart))) {
      return raw
    }
    const num = Number(raw)
    if (Number.isFinite(num)) return num
    return raw
  }
  if (raw.startsWith('"')) {
    if (!isClosedDoubleQuoted(raw)) {
      throw new Error('配置内容不完整：引号未闭合，请在源码中检查。')
    }
    return unescapeIniDoubleQuoted(raw.slice(1, -1))
  }
  if (raw.startsWith("'")) {
    if (raw.length < 2 || !raw.endsWith("'")) {
      throw new Error('配置内容不完整：引号未闭合，请在源码中检查。')
    }
    return raw.slice(1, -1)
  }
  return raw
}

function parseStandardIni(source: string): ParsedConfig {
  const fields: Omit<ConfigField, 'id'>[] = []
  let section = ''
  let offset = 0
  const hasBom = source.startsWith('\uFEFF')
  if (hasBom) offset = 1

  while (offset <= source.length) {
    let lineEnd = source.indexOf('\n', offset)
    const hasNewline = lineEnd !== -1
    if (!hasNewline) lineEnd = source.length
    const contentEnd = lineEnd > offset && source[lineEnd - 1] === '\r' ? lineEnd - 1 : lineEnd
    const line = source.slice(offset, contentEnd)
    const trimmed = line.trim()

    if (trimmed && !trimmed.startsWith(';') && !trimmed.startsWith('#')) {
      const sectionMatch = /^[ \t]*\[([^\r\n\]]+)\][ \t]*$/.exec(line)
      if (sectionMatch) {
        section = sectionMatch[1].trim()
      } else {
        const assignment = /^([ \t]*)([A-Za-z0-9_.-]+)([ \t]*=[ \t]*)(.*)$/.exec(line)
        if (!assignment) {
          throw new Error('此 INI 暂不支持表单，请使用源码编辑。')
        }
        const key = assignment[2]
        const valueStart =
          offset + assignment[1].length + assignment[2].length + assignment[3].length
        const raw = assignment[4].trimEnd()
        const value = parseIniScalar(raw)
        fields.push({
          path: section ? [section, key] : [key],
          key,
          value,
          raw,
          start: valueStart,
          end: valueStart + raw.length,
        })
      }
    }

    if (!hasNewline) break
    offset = lineEnd + 1
  }

  if (!fields.length) {
    throw new Error('此 INI 暂不支持表单，请使用源码编辑。')
  }
  return { format: 'ini', iniMode: 'standard', fields: assignFieldIds(fields) }
}

function parseIni(source: string): ParsedConfig {
  const match = /^[ \t]*OptionSettings[ \t]*=[ \t]*\(/m.exec(source)
  if (!match) return parseStandardIni(source)
  const start = match.index + match[0].length
  let depth = 1
  let quoted = false
  let escaped = false
  let end = start
  for (; end < source.length; end++) {
    const char = source[end]
    if (escaped) {
      escaped = false
      continue
    }
    if (quoted && char === '\\') {
      escaped = true
      continue
    }
    if (char === '"') {
      quoted = !quoted
      continue
    }
    if (quoted) continue
    if (char === '(') depth++
    if (char === ')' && --depth === 0) break
  }
  if (end === source.length) throw new Error('配置内容不完整：OptionSettings 引号或括号未闭合。')
  const fields = splitRanges(source, start, end).map(([from, to]) => {
    const entry = source.slice(from, to)
    const assignment = /^(\s*)([A-Za-z0-9_]+)(\s*=\s*)/.exec(entry)
    if (!assignment) throw new Error('INI 字段格式无法识别，请使用源码检查。')
    const key = assignment[2]
    const valueStart = from + assignment[0].length
    const raw = source.slice(valueStart, to).trimEnd()
    const value = parseIniScalar(raw)
    return { path: [key], key, value, raw, start: valueStart, end: valueStart + raw.length }
  })
  return { format: 'ini', iniMode: 'optionSettings', fields: assignFieldIds(fields) }
}

export function parseServerConfig(source: string, filename: string): ParsedConfig {
  if (/\.json$/i.test(filename) || /^[\s\uFEFF]*\{/.test(source)) {
    let document: unknown
    try {
      document = JSON.parse(source.replace(/^\uFEFF/, ''))
    } catch {
      throw new Error('JSON 格式有误，请在源码中检查。')
    }
    const fields: Omit<ConfigField, 'id'>[] = []
    function visit(value: unknown, path: (string | number)[]) {
      if (value !== null && typeof value === 'object') {
        Object.entries(value).forEach(([key, child]) =>
          visit(child, [...path, Array.isArray(value) ? Number(key) : key])
        )
      } else {
        if (typeof value === 'number' && !Number.isSafeInteger(value) && Number.isInteger(value))
          throw new Error('JSON 含超出安全精度的整数，请使用源码编辑。')
        fields.push({
          path,
          key: String(path.at(-1) ?? '值'),
          value: value as ConfigField['value'],
          raw: JSON.stringify(value),
        })
      }
    }
    visit(document, [])
    return { format: 'json', fields: assignFieldIds(fields) }
  }
  return parseIni(source)
}

export function updateServerConfig(
  source: string,
  parsed: ParsedConfig,
  field: ConfigField,
  value: ConfigField['value']
): string {
  if (parsed.format === 'json') {
    let document = JSON.parse(source.replace(/^\uFEFF/, ''))
    if (!field.path.length) document = value
    else {
      let parent = document
      for (const key of field.path.slice(0, -1)) parent = parent[key]
      Object.defineProperty(parent, field.path.at(-1)!, {
        value,
        enumerable: true,
        configurable: true,
        writable: true,
      })
    }
    const indent = source.match(/\n([\t ]+)"/)?.[1] ?? '  '
    const newline = source.includes('\r\n') ? '\r\n' : '\n'
    return (
      (source.startsWith('\uFEFF') ? '\uFEFF' : '') +
      JSON.stringify(document, null, indent).replace(/\n/g, newline) +
      (/\r?\n$/.test(source) ? newline : '')
    )
  }

  let raw = String(value)
  if (typeof value === 'boolean') {
    const lowercaseStyle = field.raw === 'true' || field.raw === 'false'
    if (lowercaseStyle) raw = value ? 'true' : 'false'
    else raw = value ? 'True' : 'False'
  } else if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new Error('请输入有效数字。')
    if (Number.isInteger(value) && !Number.isSafeInteger(value)) {
      throw new Error('整数超出安全范围，请切换源码模式编辑。')
    }
    const decimals = field.raw.match(/\.(\d+)$/)?.[1].length
    raw = decimals ? value.toFixed(decimals) : String(value)
  } else {
    if (/[\r\n]/.test(raw)) throw new Error('INI 字段值不能包含换行符，请使用源码编辑。')
    if (field.raw.startsWith('"') && field.raw.endsWith('"') && field.raw.length >= 2) {
      raw = escapeIniDoubleQuoted(raw)
    } else if (field.raw.startsWith("'") && field.raw.endsWith("'") && field.raw.length >= 2) {
      if (raw.includes("'")) throw new Error('单引号字段不能包含单引号，请使用源码编辑。')
      raw = `'${raw}'`
    } else if (parsed.iniMode !== 'standard' && field.raw.startsWith('(')) {
      if (!raw.startsWith('(') || !raw.endsWith(')')) throw new Error('列表值需要保留首尾括号。')
      splitRanges(raw, 1, raw.length - 1)
    } else if (parsed.iniMode !== 'standard' && /[,()"]/.test(raw)) {
      throw new Error('此字段不能包含逗号、括号、引号或换行，请使用源码编辑。')
    } else if (parsed.iniMode === 'standard' && (raw.startsWith('"') || raw.startsWith("'"))) {
      throw new Error('无引号字段不能以引号开头，请使用源码编辑。')
    }
  }
  return source.slice(0, field.start) + raw + source.slice(field.end)
}
