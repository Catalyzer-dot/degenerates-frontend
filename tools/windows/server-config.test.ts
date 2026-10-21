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

test('INI rejects incomplete quotes/tuples and invalid tuple edits', () => {
  assert.throws(() => parseServerConfig(ini.slice(0, -8), 'settings.ini'))
  assert.throws(() => parseServerConfig('OptionSettings=(PublicIP="111.228.12', 'settings.ini'))
  const parsed = parseServerConfig(ini, 'settings.ini')
  assert.throws(() => updateServerConfig(ini, parsed, parsed.fields[2], '(Steam,(Xbox)'))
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
