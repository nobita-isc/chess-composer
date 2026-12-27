/** Failed logins are counted per username and address, per address, and per username. */
import { beforeEach, describe, expect, it } from 'vitest'
import { createLoginAttempts } from '../src/auth/login-attempts.js'

const MINUTE = 60_000
let clock, attempts
beforeEach(() => { clock = 0; attempts = createLoginAttempts({ now: () => clock }) })
const blocked = (username, address) => attempts.start({ username, address }).retryAfter !== undefined
const fail = (times, username, address, browser) => {
  for (let i = 0; i < times; i++) {
    const attempt = attempts.start({ username, address, browser })
    expect(attempt.retryAfter).toBeUndefined()
    attempt.failed()
  }
}

describe('limits', () => {
  it('stop the 11th failure for one username from one address, not other people there', () => {
    fail(10, 'mai', '1.1.1.1')
    expect(blocked('mai', '1.1.1.1')).toBe(true)
    expect(blocked(' MAI ', '1.1.1.1')).toBe(true)
    fail(1, 'an', '1.1.1.1')
    fail(1, 'mai', '2.2.2.2')
  })

  it('stop the 101st failure from one address over all usernames', () => {
    for (let i = 0; i < 100; i++) fail(1, `user${i}`, '1.1.1.1')
    expect(blocked('another', '1.1.1.1')).toBe(true)
    fail(1, 'another', '2.2.2.2')
  })

  it('stop the 101st failure for one username over all addresses', () => {
    for (let i = 0; i < 100; i++) fail(1, 'mai', `1.1.1.${i}`)
    expect(blocked('mai', '9.9.9.9')).toBe(true)
  })

  it('are not moved by refused attempts and end 15 minutes after the first failure', () => {
    fail(9, 'mai', '1.1.1.1')
    clock = 14 * MINUTE
    fail(1, 'mai', '1.1.1.1')
    expect(attempts.start({ username: 'mai', address: '1.1.1.1' }).retryAfter).toBe(60)
    clock = 15 * MINUTE
    fail(10, 'mai', '1.1.1.1')
  })
})

describe('a successful login', () => {
  it('is not counted and clears the counter of that username and address', () => {
    fail(9, 'mai', '1.1.1.1')
    attempts.start({ username: 'mai', address: '1.1.1.1' }).succeeded()
    fail(10, 'mai', '1.1.1.1')
    expect(blocked('mai', '1.1.1.1')).toBe(true)
  })

  it('does not clear the counter of the address', () => {
    for (let i = 0; i < 99; i++) fail(1, `user${i}`, '1.1.1.1')
    for (let i = 0; i < 5; i++) attempts.start({ username: 'own-account', address: '1.1.1.1' }).succeeded()
    fail(1, 'mai', '1.1.1.1')
    expect(blocked('mai', '1.1.1.1')).toBe(true)
  })

  it('of many people from one address passes, one after the other', () => {
    for (let i = 0; i < 300; i++) {
      const attempt = attempts.start({ username: `user${i}`, address: '1.1.1.1' })
      expect(attempt.retryAfter).toBeUndefined()
      attempt.succeeded()
    }
  })

  it('leaves the counter of the username as it was', () => {
    for (let i = 0; i < 99; i++) fail(1, 'mai', `1.1.1.${i}`)
    attempts.start({ username: 'mai', address: '2.2.2.2' }).succeeded()
    fail(1, 'mai', '3.3.3.3')
    expect(blocked('mai', '4.4.4.4')).toBe(true)
  })
})

describe('attempts at the same moment', () => {
  it('cannot get past a limit', () => {
    const running = Array.from({ length: 30 }, () => attempts.start({ username: 'mai', address: '1.1.1.1' })).filter((attempt) => !attempt.retryAfter)
    expect(running).toHaveLength(10)
    running.forEach((attempt) => attempt.failed())
    expect(attempts.start({ username: 'mai', address: '1.1.1.1' }).retryAfter).toBe(900)
  })

  it('make a class wait for seconds, not for 15 minutes, when no password was wrong', () => {
    for (let i = 0; i < 80; i++) fail(1, `typo${i}`, '1.1.1.1')
    const pupils = Array.from({ length: 30 }, (_, i) => attempts.start({ username: `user${i}`, address: '1.1.1.1' }))
    const waiting = pupils.filter((attempt) => attempt.retryAfter)
    expect(waiting.map((attempt) => attempt.retryAfter)).toEqual(Array(10).fill(5))
    pupils.filter((attempt) => attempt.succeeded).forEach((attempt) => attempt.succeeded())
    fail(1, 'user29', '1.1.1.1')
  })
})

it('does not count refused attempts: one address cannot use up the limit of a username', () => {
  fail(10, 'mai', '1.1.1.1')
  for (let i = 0; i < 200; i++) expect(blocked('mai', '1.1.1.1')).toBe(true)
  fail(10, 'mai', '2.2.2.2')
  fail(1, 'an', '1.1.1.1')
})

describe('taking an attempt back', () => {
  const begin = () => attempts.start({ username: 'mai', address: '1.1.1.1' })

  it('gives no free tries, in whatever order parallel attempts end', () => {
    const [a, b, c] = [begin(), begin(), begin()]
    a.succeeded()
    fail(5, 'mai', '1.1.1.1')
    b.cancelled(); b.cancelled(); c.failed(); c.cancelled()
    fail(5, 'mai', '1.1.1.1')
    expect(blocked('mai', '1.1.1.1')).toBe(true)
  })

  it('does not touch the counter of a later quarter of an hour', () => {
    const late = begin()
    clock = 15 * MINUTE
    fail(10, 'mai', '1.1.1.1')
    late.succeeded()
    expect(blocked('mai', '1.1.1.1')).toBe(true)
  })

  it('after an error leaves earlier failures counted', () => {
    fail(9, 'mai', '1.1.1.1')
    begin().cancelled()
    fail(1, 'mai', '1.1.1.1')
    expect(blocked('mai', '1.1.1.1')).toBe(true)
  })
})

it('a known browser has a counter of its own', () => {
  fail(10, 'mai', '1.1.1.1')
  fail(10, 'mai', '1.1.1.1', 'b1')
  expect(attempts.start({ username: 'mai', address: '1.1.1.1', browser: 'b1' }).retryAfter).toBe(900)
  fail(10, 'mai', '2.2.2.2')
})

it('many known browsers together have a limit too, which strangers do not fill', () => {
  for (let i = 0; i < 100; i++) fail(1, 'mai', `1.1.1.${i}`)
  for (let i = 0; i < 10; i++) fail(10, 'mai', '1.1.1.1', `b${i}`)
  expect(attempts.start({ username: 'mai', address: '1.1.1.1', browser: 'another' }).retryAfter).toBe(900)
})

describe('memory', () => {
  it('is bounded, and a flood of new names does not reset a counter that blocks', () => {
    fail(10, 'mai', '1.1.1.1')
    for (let i = 0; i < 10_050; i++) attempts.start({ username: `user${i}`, address: `address${i}` })
    expect(attempts.size()).toBe(30_000)
    expect(blocked('mai', '1.1.1.1')).toBe(true)
  })

  it('makes room by removing ended counters', () => {
    for (let i = 0; i < 10_000; i++) attempts.start({ username: `user${i}`, address: `address${i}` })
    clock = 15 * MINUTE
    fail(1, 'mai', '1.1.1.1')
    expect(attempts.size()).toBe(3)
  })
})
