import { describe, it, expect } from 'vitest'

function shouldRevokeSessions(loginCount: number): boolean {
  return loginCount > 0
}

describe('priorSessions guard (via loginCount)', () => {
  it('returns false when loginCount=0 (first login after approval)', () => {
    expect(shouldRevokeSessions(0)).toBe(false)
  })
  it('returns true when loginCount > 0 (subsequent login)', () => {
    expect(shouldRevokeSessions(2)).toBe(true)
  })
})
