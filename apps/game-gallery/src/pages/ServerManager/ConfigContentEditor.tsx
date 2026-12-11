import { memo, useMemo, useState } from 'react'
import {
  parseServerConfig,
  updateServerConfig,
  type ConfigField,
  type ParsedConfig,
} from '../../utils/serverConfig'
import styles from './index.module.scss'

const names: Record<string, string> = {
  ServerName: '服务器名称',
  ServerDescription: '服务器描述',
  AdminPassword: '管理员密码',
  ServerPassword: '服务器密码',
  PublicPort: '公开端口',
  PublicIP: '公开 IP',
  ServerPlayerMaxNum: '服务器人数上限',
  CoopPlayerMaxNum: '合作人数上限',
  Difficulty: '难度',
  DeathPenalty: '死亡惩罚',
  ExpRate: '经验倍率',
  PalCaptureRate: '帕鲁捕获倍率',
  PalSpawnNumRate: '帕鲁生成倍率',
  DayTimeSpeedRate: '白天时间流速',
  NightTimeSpeedRate: '夜晚时间流速',
  PlayerStaminaDecreaceRate: '玩家耐力消耗倍率',
  PalStaminaDecreaceRate: '帕鲁耐力消耗倍率',
  PalEggDefaultHatchingTime: '巨大帕鲁蛋孵化时间',
  WorkSpeedRate: '工作速度倍率',
  CollectionDropRate: '采集掉落倍率',
  EnemyDropItemRate: '敌人掉落倍率',
  BaseCampWorkerMaxNum: '据点工作帕鲁上限',
  BaseCampMaxNumInGuild: '公会据点上限',
  GuildPlayerMaxNum: '公会人数上限',
  BuildObjectDeteriorationDamageRate: '建筑劣化倍率',
  AutoSaveSpan: '自动保存间隔',
  bIsPvP: '启用 PvP',
  bEnableFriendlyFire: '友军伤害',
  bEnableFastTravel: '允许快速旅行',
  CrossplayPlatforms: '跨平台列表',
}

const INTERMEDIATE_NUMBER_RE = /^-?(?:\d*\.?)?$/
const COMPLETE_NUMBER_RE = /^-?(?:\d+(?:\.\d+)?|\.\d+)$/

type NumericValidation =
  | { kind: 'empty' }
  | { kind: 'intermediate' }
  | { kind: 'valid'; value: number }
  | { kind: 'unsafe'; message: string }
  | { kind: 'invalid'; message: string }

function validateNumericInput(trimmed: string): NumericValidation {
  if (!trimmed) return { kind: 'empty' }
  if (COMPLETE_NUMBER_RE.test(trimmed)) {
    const numeric = Number(trimmed)
    if (!Number.isFinite(numeric)) {
      return { kind: 'unsafe', message: '数值超出安全范围，请切换源码模式编辑。' }
    }
    const isIntegerText = !trimmed.includes('.')
    if (isIntegerText) {
      const canonical = trimmed.replace(/^\+/, '')
      if (!Number.isSafeInteger(numeric) || (numeric !== 0 && String(numeric) !== canonical)) {
        return {
          kind: 'unsafe',
          message: '整数超出安全整数范围（如 SteamID64），请切换源码模式编辑。',
        }
      }
    } else {
      const intPart = trimmed.split('.')[0]
      if (intPart && intPart !== '-' && !Number.isSafeInteger(Number(intPart))) {
        return { kind: 'unsafe', message: '数值超出安全精度范围，请切换源码模式编辑。' }
      }
    }
    return { kind: 'valid', value: numeric }
  }
  if (INTERMEDIATE_NUMBER_RE.test(trimmed)) return { kind: 'intermediate' }
  return { kind: 'invalid', message: '请输入有效数字。' }
}

function collectStringFieldIds(parsed: ParsedConfig | null): Set<string> {
  const ids = new Set<string>()
  if (!parsed) return ids
  for (const field of parsed.fields) {
    if (typeof field.value === 'string') ids.add(field.id)
  }
  return ids
}

function category(field: ConfigField, parsed: ParsedConfig) {
  if (parsed.format === 'json' || parsed.iniMode === 'standard') {
    return field.path.length > 1 ? String(field.path[0]) : '基础设置'
  }
  if (/Server|Password|Public|Port|RCON|Crossplay|Log|Save/.test(field.key)) return '服务器与连接'
  if (/BaseCamp|Guild|Build|Work/.test(field.key)) return '据点与公会'
  if (/Player|Character|ItemWeight/.test(field.key)) return '玩家'
  if (/Pal|Egg|Capture/.test(field.key)) return '帕鲁'
  return '世界与其他'
}

export const ConfigContentEditor = memo(function ConfigContentEditor({
  filename,
  value,
  onChange,
}: {
  filename: string
  value: string
  onChange: (value: string) => void
}) {
  const { parsed, parseError } = useMemo(() => {
    try {
      return { parsed: parseServerConfig(value, filename), parseError: '' }
    } catch (cause) {
      return {
        parsed: null as ParsedConfig | null,
        parseError: cause instanceof Error ? cause.message : '无法解析配置',
      }
    }
  }, [value, filename])

  const [mode, setMode] = useState<'form' | 'source'>(() => (parsed ? 'form' : 'source'))
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  const [revealed, setRevealed] = useState<Record<string, boolean>>({})
  const [numberDrafts, setNumberDrafts] = useState<Record<string, string>>({})
  const [lockedStringIds, setLockedStringIds] = useState<Set<string>>(() =>
    collectStringFieldIds(parsed)
  )

  const groups = useMemo(() => {
    const map = new Map<string, ConfigField[]>()
    if (!parsed) return map
    const needle = query.trim().toLowerCase()
    parsed.fields.forEach((field) => {
      if (
        needle &&
        !`${names[field.key] ?? ''} ${field.path.join(' / ')}`.toLowerCase().includes(needle)
      )
        return
      const group = category(field, parsed)
      const list = map.get(group)
      if (list) list.push(field)
      else map.set(group, [field])
    })
    return map
  }, [parsed, query])

  function update(field: ConfigField, next: ConfigField['value']) {
    if (!parsed) return
    try {
      const source = updateServerConfig(value, parsed, field, next)
      parseServerConfig(source, filename)
      onChange(source)
      setError('')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '无法修改字段')
    }
  }

  function clearNumberDraft(id: string) {
    setNumberDrafts((current) => {
      if (!(id in current)) return current
      const next = { ...current }
      delete next[id]
      return next
    })
  }

  function handleNumberChange(id: string, field: ConfigField, raw: string) {
    setNumberDrafts((current) => ({ ...current, [id]: raw }))
    const check = validateNumericInput(raw.trim())
    if (check.kind === 'valid') {
      update(field, check.value)
    } else if (check.kind === 'empty' || check.kind === 'intermediate') {
      setError('')
    } else {
      setError(check.message)
    }
  }

  function handleNumberBlur(id: string, field: ConfigField) {
    const draft = numberDrafts[id]
    if (draft === undefined) return
    const check = validateNumericInput(draft.trim())
    if (check.kind === 'valid') {
      if (check.value !== field.value) update(field, check.value)
      else setError('')
      clearNumberDraft(id)
      return
    }
    clearNumberDraft(id)
    if (check.kind === 'unsafe') setError(check.message)
    else setError('')
  }

  return (
    <>
      <div className={styles.configModeTabs}>
        <button
          type="button"
          aria-pressed={mode === 'form'}
          disabled={!parsed}
          onClick={() => {
            setNumberDrafts({})
            setLockedStringIds(collectStringFieldIds(parsed))
            setMode('form')
          }}
        >
          友好表单
        </button>
        <button
          type="button"
          aria-pressed={mode === 'source'}
          onClick={() => {
            setNumberDrafts({})
            setMode('source')
          }}
        >
          源码
        </button>
      </div>
      {(error || parseError) && (
        <p role="status" className={styles.hint}>
          {error || parseError}
        </p>
      )}
      {mode === 'form' && parsed ? (
        <>
          <input
            className={styles.configSearch}
            aria-label="搜索配置项"
            placeholder="搜索中文名称或配置键…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <div className={styles.configGroups}>
            {[...groups].map(([group, fields]) => (
              <fieldset key={group}>
                <legend>{group}</legend>
                <div className={styles.configFields}>
                  {fields.map((field) => {
                    const id = field.id
                    const secret = /password|token|secret|apiKey/i.test(field.key)
                    const isLockedString = lockedStringIds.has(id)
                    const isBoolean = !isLockedString && typeof field.value === 'boolean'
                    const isNull = !isLockedString && field.value === null
                    const isNumber = !isLockedString && typeof field.value === 'number'
                    const textValue = typeof field.value === 'string' ? field.value : field.raw
                    return (
                      <div key={id} className={styles.configField}>
                        <label>
                          <span>{names[field.key] ?? field.key}</span>
                          <small>{field.path.join(' / ') || '根值'}</small>
                          {isBoolean ? (
                            <span>
                              <input
                                type="checkbox"
                                checked={field.value as boolean}
                                onChange={(event) => update(field, event.target.checked)}
                              />
                              {field.value ? '开启' : '关闭'}
                            </span>
                          ) : isNull ? (
                            <span>未设置（null，可在源码中修改）</span>
                          ) : isNumber ? (
                            <input
                              type={secret && !revealed[id] ? 'password' : 'text'}
                              inputMode="decimal"
                              value={numberDrafts[id] ?? String(field.value)}
                              onChange={(event) =>
                                handleNumberChange(id, field, event.target.value)
                              }
                              onBlur={() => handleNumberBlur(id, field)}
                            />
                          ) : (
                            <input
                              type={secret && !revealed[id] ? 'password' : 'text'}
                              value={textValue}
                              onChange={(event) => update(field, event.target.value)}
                            />
                          )}
                        </label>
                        {secret && (
                          <button
                            type="button"
                            className={styles.secondary}
                            onClick={() =>
                              setRevealed((current) => ({ ...current, [id]: !current[id] }))
                            }
                          >
                            {revealed[id] ? '隐藏' : '显示'}
                          </button>
                        )}
                      </div>
                    )
                  })}
                </div>
              </fieldset>
            ))}
            {!groups.size && <p>没有匹配的配置项，空对象或数组可在源码中编辑。</p>}
          </div>
        </>
      ) : (
        <textarea
          aria-label="配置源码"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          spellCheck={false}
        />
      )}
      <p className={styles.hint}>
        表单与源码实时同步。修改后点击“保存配置”；运行中的服务通常需要重启才能生效。
      </p>
    </>
  )
})
