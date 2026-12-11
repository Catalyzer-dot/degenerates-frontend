import assert from 'node:assert/strict'
import test from 'node:test'
import {
  formatSignedMoney,
  getBeijingDateString,
  isAfterClose,
  isBeijingWeekday,
  isTodayDate,
  isTradeMinute,
  toNumber,
} from '../src/utils/format.ts'

test('getBeijingDateString and isTodayDate always follow Asia/Shanghai across UTC day boundaries', () => {
  // 2026-05-01T16:30:00Z is already 2026-05-02 00:30 in Asia/Shanghai (UTC+8)
  const crossDayUtc = new Date('2026-05-01T16:30:00Z')
  assert.equal(getBeijingDateString(crossDayUtc), '2026-05-02')
  assert.equal(isTodayDate('2026-05-02 10:15', crossDayUtc), true)
  assert.equal(isTodayDate('2026-05-01 15:00', crossDayUtc), false)

  // 2026-05-01T15:59:59Z is still 2026-05-01 23:59:59 in Asia/Shanghai
  const beforeBeijingMidnight = new Date('2026-05-01T15:59:59Z')
  assert.equal(getBeijingDateString(beforeBeijingMidnight), '2026-05-01')
  assert.equal(isTodayDate('2026-05-01 15:00', beforeBeijingMidnight), true)
  assert.equal(isTodayDate('2026-05-02', beforeBeijingMidnight), false)
  assert.equal(isTodayDate(null, beforeBeijingMidnight), false)
  assert.equal(isTodayDate('', beforeBeijingMidnight), false)
})

test('isBeijingWeekday, isTradeMinute, and isAfterClose use Asia/Shanghai clock', () => {
  // 2026-05-03T16:30:00Z = Monday 2026-05-04 00:30 CST (Sunday in UTC)
  const mondayEarlyCst = new Date('2026-05-03T16:30:00Z')
  assert.equal(isBeijingWeekday(mondayEarlyCst), true)
  assert.equal(isTradeMinute(mondayEarlyCst), false)
  assert.equal(isAfterClose(mondayEarlyCst), false)

  // 2026-05-04T02:00:00Z = Monday 2026-05-04 10:00 CST (in morning session)
  const mondayMorningCst = new Date('2026-05-04T02:00:00Z')
  assert.equal(isTradeMinute(mondayMorningCst), true)
  assert.equal(isAfterClose(mondayMorningCst), false)

  // 2026-05-04T04:00:00Z = Monday 2026-05-04 12:00 CST (lunch break)
  const mondayLunchCst = new Date('2026-05-04T04:00:00Z')
  assert.equal(isTradeMinute(mondayLunchCst), false)
  assert.equal(isAfterClose(mondayLunchCst), false)

  // 2026-05-04T07:05:00Z = Monday 2026-05-04 15:05 CST (after close)
  const mondayAfterCloseCst = new Date('2026-05-04T07:05:00Z')
  assert.equal(isTradeMinute(mondayAfterCloseCst), false)
  assert.equal(isAfterClose(mondayAfterCloseCst), true)

  // 2026-05-01T16:30:00Z = Saturday 2026-05-02 00:30 CST (Friday in UTC)
  const saturdayCst = new Date('2026-05-01T16:30:00Z')
  assert.equal(isBeijingWeekday(saturdayCst), false)
  assert.equal(isTradeMinute(saturdayCst), false)
  assert.equal(isAfterClose(saturdayCst), false)
})

test('formatSignedMoney formats positive, negative, zero, and null values cleanly', () => {
  assert.equal(formatSignedMoney(1234.5), '+1,234.50')
  assert.equal(formatSignedMoney(-42.1), '-42.10')
  assert.equal(formatSignedMoney(0), '0.00')
  assert.equal(formatSignedMoney(null), '—')
  assert.equal(formatSignedMoney(undefined), '—')
})

test('toNumber trims input and rejects whitespace-only or non-finite values', () => {
  assert.equal(toNumber(' 1.2345 '), 1.2345)
  assert.equal(toNumber('0'), 0)
  assert.equal(toNumber('   '), null)
  assert.equal(toNumber(''), null)
  assert.equal(toNumber('NaN'), null)
  assert.equal(toNumber(null), null)
  assert.equal(toNumber(undefined), null)
})
