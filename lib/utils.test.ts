import { AuditStatus, AuditUserType } from '@/types/enums';
import { describe, it, expect } from 'vitest'
import { cn, formatStatusOneWord } from './utils'

describe('lib/utils', () => {
  describe('cn', () => {
    it('should merge tailwind classes', () => {
      expect(cn('px-2', 'py-2')).toBe('px-2 py-2')
      expect(cn('px-2', 'px-4')).toBe('px-4')
    })

    it('should handle conditional classes', () => {
      expect(cn('px-2', true && 'py-2', false && 'm-2')).toBe('px-2 py-2')
    })
  })

  describe('formatStatusOneWord', () => {
    it('should format status correctly', () => {
      expect(formatStatusOneWord('COMPLETED')).toBe('COMPLETED')
      expect(formatStatusOneWord('IN_PROGRESS')).toBe('IN')
      expect(formatStatusOneWord('pending_review')).toBe(AuditStatus.PENDING)
    })

    it('should handle null/undefined/empty', () => {
      expect(formatStatusOneWord(null)).toBe('UNKNOWN')
      expect(formatStatusOneWord(undefined)).toBe('UNKNOWN')
      expect(formatStatusOneWord('')).toBe('UNKNOWN')
      expect(formatStatusOneWord('', 'FALLBACK')).toBe('FALLBACK')
    })
  })
})
