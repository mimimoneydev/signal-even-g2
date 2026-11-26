import type { Variant } from './types.js'

export function parseVariant(text: string): Variant {
  const value = text.toLowerCase().trim()
  if (!value) return 'default'
  if (/\b(no|nope|decline|can't|cannot)\b/.test(value)) return 'no'
  if (/\b(tomorrow|monday|tuesday|wednesday|thursday|friday|next week)\b/.test(value)) return 'tomorrow'
  if (/\b(later|busy|hold|shortly|in a bit)\b/.test(value)) return 'later'
  if (/\b(yes|yeah|yep|sure|okay|ok|works|agree|approved)\b/.test(value)) return 'yes'
  return 'default'
}
