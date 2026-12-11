import assert from 'node:assert/strict'
import test from 'node:test'
import {
  parseServerConfig,
  updateServerConfig,
} from '../../apps/game-gallery/src/utils/serverConfig.ts'

const ini =
  '[/Script/Pal.PalGameWorldSettings]\r\nOptionSettings=(ExpRate=1.000000,ServerName="Old, Six",CrossplayPlatforms=(Steam,Xbox,PS5,Mac),bIsPvP=False,Unknown="keep")\r\n'

test('INI preserves surrounding bytes, nested tuples and precision when editing a field', () => {
  const parsed = parseServerConfig(ini, 'PalWorldSettings.ini')
  assert.equal(parsed.fields.length, 5)
  assert.equal(parsed.fields[2].value, '(Steam,Xbox,PS5,Mac)')
  assert.equal(
    updateServerConfig(ini, parsed, parsed.fields[0], 2),
    ini.replace('ExpRate=1.000000', 'ExpRate=2.000000')
  )
  const changed = updateServerConfig(ini, parsed, parsed.fields[1], 'New, "Name"')
  assert.equal(parseServerConfig(changed, 'settings.ini').fields[1].value, 'New, "Name"')
  assert.ok(updateServerConfig(ini, parsed, parsed.fields[3], true).includes('bIsPvP=True'))
})

test('OptionSettings preserves Windows backslash paths without double escaping', () => {
  const source =
    '[/Script/Pal.PalGameWorldSettings]\r\nOptionSettings=(SavePath="C:\\Pal\\Saved",TempPath="C:\\temp\\new\\logs",RawDir=D:\\Servers\\Pal,ServerName="Alpha",Rate=1.50,bEnabled=False)\r\n'
  const parsed = parseServerConfig(source, 'PalWorldSettings.ini')

  const savePath = parsed.fields.find((f) => f.key === 'SavePath')!
  const tempPath = parsed.fields.find((f) => f.key === 'TempPath')!
  const rawDir = parsed.fields.find((f) => f.key === 'RawDir')!
  assert.equal(savePath.value, 'C:\\Pal\\Saved')
  assert.equal(tempPath.value, 'C:\\temp\\new\\logs')
  assert.equal(rawDir.value, 'D:\\Servers\\Pal')

  // Editing a quoted Windows path must not double-escape backslashes.
  const updatedQuoted = updateServerConfig(source, parsed, savePath, 'C:\\Pal\\Saved\\World1')
  assert.ok(updatedQuoted.includes('SavePath="C:\\Pal\\Saved\\World1"'))
  assert.ok(!updatedQuoted.includes('SavePath="C:\\\\Pal'))
  assert.equal(
    parseServerConfig(updatedQuoted, 'PalWorldSettings.ini').fields[0].value,
    'C:\\Pal\\Saved\\World1'
  )

  // Editing an unquoted Windows path must keep it unquoted and single-backslash.
  const updatedUnquoted = updateServerConfig(source, parsed, rawDir, 'E:\\Games\\PalServer')
  assert.ok(updatedUnquoted.includes('RawDir=E:\\Games\\PalServer,'))
  assert.equal(
    parseServerConfig(updatedUnquoted, 'PalWorldSettings.ini').fields[2].value,
    'E:\\Games\\PalServer'
  )

  // Special characters: trailing backslash, embedded quotes, commas, parentheses, and UNC paths.
  const specialValues = [
    'C:\\Pal\\Saved\\',
    '\\\\fileserver\\share\\Pal',
    'Server "A, (B)" \\ Path',
    'say \\"hello\\"',
  ]
  for (const special of specialValues) {
    const serialized = updateServerConfig(source, parsed, parsed.fields[3], special)
    const reparsed = parseServerConfig(serialized, 'PalWorldSettings.ini')
    assert.equal(reparsed.fields[3].value, special)
  }

  // Negative numbers, decimal precision, and booleans inside OptionSettings.
  const rateField = parsed.fields.find((f) => f.key === 'Rate')!
  const rateUpdated = updateServerConfig(source, parsed, rateField, -0.25)
  assert.ok(rateUpdated.includes('Rate=-0.25,'))
  assert.equal(parseServerConfig(rateUpdated, 'PalWorldSettings.ini').fields[4].value, -0.25)

  const boolField = parsed.fields.find((f) => f.key === 'bEnabled')!
  const boolUpdated = updateServerConfig(source, parsed, boolField, true)
  assert.ok(boolUpdated.includes('bEnabled=True)'))
  assert.equal(parseServerConfig(boolUpdated, 'PalWorldSettings.ini').fields[5].value, true)
})

test('Standard INI edits Windows paths, quoted/unquoted strings, numbers and booleans losslessly', () => {
  const source = [
    '; Server config',
    '[Server]',
    'SaveDir=C:\\Pal\\Saved',
    'BackupDir="C:\\Pal\\Backups\\new"',
    "Label='Main Server'",
    'MaxPlayers=32',
    'Multiplier=1.25',
    'AllowPvP=false',
    'UseWhitelist=True',
    '',
  ].join('\r\n')

  let current = source
  let parsed = parseServerConfig(current, 'server.ini')
  assert.equal(parsed.format, 'ini')
  assert.equal(parsed.iniMode, 'standard')
  assert.equal(parsed.fields.length, 7)
  assert.deepEqual(parsed.fields[0].path, ['Server', 'SaveDir'])
  assert.equal(parsed.fields[0].value, 'C:\\Pal\\Saved')
  assert.equal(parsed.fields[1].value, 'C:\\Pal\\Backups\\new')
  assert.equal(parsed.fields[2].value, 'Main Server')

  // Unquoted Windows path stays unquoted and single-backslash.
  current = updateServerConfig(current, parsed, parsed.fields[0], 'D:\\Pal\\World\\Saved')
  assert.ok(current.includes('SaveDir=D:\\Pal\\World\\Saved\r\n'))
  parsed = parseServerConfig(current, 'server.ini')
  assert.equal(parsed.fields[0].value, 'D:\\Pal\\World\\Saved')

  // Double-quoted Windows path stays double-quoted without double escaping.
  current = updateServerConfig(current, parsed, parsed.fields[1], 'D:\\temp\\next\\backup')
  assert.ok(current.includes('BackupDir="D:\\temp\\next\\backup"\r\n'))
  assert.ok(!current.includes('\\\\temp'))
  parsed = parseServerConfig(current, 'server.ini')
  assert.equal(parsed.fields[1].value, 'D:\\temp\\next\\backup')

  // Single-quoted string stays single-quoted.
  current = updateServerConfig(current, parsed, parsed.fields[2], 'C:\\Single\\Path')
  assert.ok(current.includes("Label='C:\\Single\\Path'\r\n"))
  parsed = parseServerConfig(current, 'server.ini')
  assert.equal(parsed.fields[2].value, 'C:\\Single\\Path')

  // Numeric & boolean edits preserve integer/decimal precision and boolean casing.
  current = updateServerConfig(current, parsed, parsed.fields[3], 64)
  parsed = parseServerConfig(current, 'server.ini')
  current = updateServerConfig(current, parsed, parsed.fields[4], -2.5)
  parsed = parseServerConfig(current, 'server.ini')
  current = updateServerConfig(current, parsed, parsed.fields[5], true)
  parsed = parseServerConfig(current, 'server.ini')
  current = updateServerConfig(current, parsed, parsed.fields[6], false)
  parsed = parseServerConfig(current, 'server.ini')

  assert.ok(current.startsWith('; Server config\r\n[Server]\r\n'))
  assert.ok(current.includes('MaxPlayers=64\r\n'))
  assert.ok(current.includes('Multiplier=-2.50\r\n'))
  assert.ok(current.includes('AllowPvP=true\r\n'))
  assert.ok(current.includes('UseWhitelist=False\r\n'))
  assert.equal(parsed.fields[3].value, 64)
  assert.equal(parsed.fields[4].value, -2.5)
  assert.equal(parsed.fields[5].value, true)
  assert.equal(parsed.fields[6].value, false)
})

test('INI rejects incomplete quotes/tuples, newlines and invalid tuple edits', () => {
  assert.throws(() => parseServerConfig(ini.slice(0, -8), 'settings.ini'))
  assert.throws(() => parseServerConfig('OptionSettings=(PublicIP="111.228.12', 'settings.ini'))
  assert.throws(() => parseServerConfig('[Server]\nName="unclosed', 'server.ini'))
  const parsed = parseServerConfig(ini, 'settings.ini')
  assert.throws(() => updateServerConfig(ini, parsed, parsed.fields[2], '(Steam,(Xbox)'))
  assert.throws(() => updateServerConfig(ini, parsed, parsed.fields[1], 'line1\nline2'))
})

test('JSON edits nested fields and array entries while retaining null and empty containers', () => {
  const source =
    '{"server":{"name":"hello","enabled":false},"ports":[8211,8212],"empty":{},"nil":null}'
  let parsed = parseServerConfig(source, 'config.json')
  const enabled = parsed.fields.find((field) => field.key === 'enabled')!
  let changed = updateServerConfig(source, parsed, enabled, true)
  parsed = parseServerConfig(changed, 'config.json')
  changed = updateServerConfig(
    changed,
    parsed,
    parsed.fields.find((field) => field.path[0] === 'ports' && field.path[1] === 0)!,
    9000
  )
  assert.deepEqual(JSON.parse(changed), {
    server: { name: 'hello', enabled: true },
    ports: [9000, 8212],
    empty: {},
    nil: null,
  })
})

test('JSON rejects invalid data and unsafe integers; supports root arrays and primitives', () => {
  assert.throws(() => parseServerConfig('{bad', 'config.json'))
  assert.throws(() => parseServerConfig('{"id":9007199254740993}', 'config.json'))
  const source = '[true,{"name":"a"}]'
  const parsed = parseServerConfig(source, 'config.json')
  assert.deepEqual(JSON.parse(updateServerConfig(source, parsed, parsed.fields[0], false)), [
    false,
    { name: 'a' },
  ])
  const primitive = parseServerConfig('"hello"', 'config.json')
  assert.equal(
    JSON.parse(updateServerConfig('"hello"', primitive, primitive.fields[0], 'world')),
    'world'
  )
})
