export type ConfigField = {
  path: (string | number)[]
  key: string
  value: string | number | boolean | null
  raw: string
  start?: number
  end?: number
}

export type ParsedConfig = {
  format: 'json' | 'ini'
  fields: ConfigField[]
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

function parseIni(source: string): ParsedConfig {
  const match = /^[ \t]*OptionSettings[ \t]*=[ \t]*\(/m.exec(source)
  if (!match) throw new Error('此 INI 暂不支持表单，请使用源码编辑；当前支持帕鲁 OptionSettings。')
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
    let value: ConfigField['value'] = raw
    if (/^(True|False)$/i.test(raw)) value = raw.toLowerCase() === 'true'
    else if (/^-?\d+(?:\.\d+)?$/.test(raw)) value = Number(raw)
    else if (raw.startsWith('"') && raw.endsWith('"')) {
      try {
        value = JSON.parse(raw) as string
      } catch {
        value = raw.slice(1, -1)
      }
    }
    return { path: [key], key, value, raw, start: valueStart, end: valueStart + raw.length }
  })
  return { format: 'ini', fields }
}

export function parseServerConfig(source: string, filename: string): ParsedConfig {
  if (/\.json$/i.test(filename) || /^[\s\uFEFF]*\{/.test(source)) {
    let document: unknown
    try {
      document = JSON.parse(source.replace(/^\uFEFF/, ''))
    } catch {
      throw new Error('JSON 格式有误，请在源码中检查。')
    }
    const fields: ConfigField[] = []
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
    return { format: 'json', fields }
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
  if (typeof value === 'boolean') raw = value ? 'True' : 'False'
  else if (typeof value === 'number') {
    const decimals = field.raw.match(/\.(\d+)$/)?.[1].length
    raw = decimals ? value.toFixed(decimals) : String(value)
  } else if (field.raw.startsWith('"')) raw = JSON.stringify(value)
  else if (field.raw.startsWith('(')) {
    if (!raw.startsWith('(') || !raw.endsWith(')')) throw new Error('列表值需要保留首尾括号。')
    splitRanges(raw, 1, raw.length - 1)
  } else if (/[\r\n,()"]/.test(raw))
    throw new Error('此字段不能包含逗号、括号、引号或换行，请使用源码编辑。')
  return source.slice(0, field.start) + raw + source.slice(field.end)
}
