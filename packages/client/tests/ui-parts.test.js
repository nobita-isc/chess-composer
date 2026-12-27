import { describe, it, expect } from 'vitest'
import { badge, banner, button, emptyState, pageHead, progressBar, progressCount, statCard, tabs } from '../src/shared/ui-parts.js'

const EVIL = '<img src=x onerror=alert(1)>"'

describe('shared parts', () => {
  it('escape every text they are given', () => {
    const html = [button(EVIL, { name: EVIL, attrs: { 'data-x': EVIL } }), badge(EVIL), statCard(EVIL, EVIL, EVIL, '', EVIL), pageHead(EVIL, EVIL),
      banner('info', EVIL, EVIL), emptyState(EVIL, EVIL), progressBar(5, EVIL), progressCount(1, 2, EVIL), tabs([{ id: EVIL, label: EVIL }], '', EVIL)].join('')
    expect(html).not.toContain('<img')
    expect(html).toContain('&lt;img')
  })
  it('refuse an icon-only button without a name', () => {
    expect(() => button('', { icon: 'close' })).toThrow(/name/)
    expect(button('', { icon: 'close', name: 'Close' })).toContain('aria-label="Close"')
  })
  it('leave out attributes that are off', () => {
    const html = button('Next', { attrs: { disabled: false, 'data-a': null, hidden: true } })
    expect(html).not.toMatch(/disabled|data-a/)
    expect(html).toContain(' hidden')
  })
  it('keep a progress bar between 0 and 100', () => {
    expect(progressBar(250)).toContain('width: 100%')
    expect(progressBar(-5)).toContain('width: 0%')
    expect(progressCount(0, 0, 'solved')).toContain('width: 0%')
  })
  it('mark only the current tab', () => {
    expect(tabs([{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }], 'b').match(/aria-current/g)).toHaveLength(1)
  })
})
