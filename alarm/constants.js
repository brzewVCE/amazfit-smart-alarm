export const STORAGE_KEY_ALARMS = 'alarms'
export const STORAGE_KEY_NEXT_ID = 'nextAlarmId'

// Order matches the row of day-toggle buttons shown on the edit page.
export const WEEKDAYS = [
  { key: 'mon', label: 'M' },
  { key: 'tue', label: 'T' },
  { key: 'wed', label: 'W' },
  { key: 'thu', label: 'T' },
  { key: 'fri', label: 'F' },
  { key: 'sat', label: 'S' },
  { key: 'sun', label: 'S' },
]

// Smart-wake window choices, in minutes (5 to 30 min, step 5).
export const SMART_WINDOWS = [5, 10, 15, 20, 25, 30]
export const DEFAULT_SMART_WINDOW = 20
export const SMART_CHECK_INTERVAL_SEC = 120

// Minimum bpm rise above resting heart rate that counts as a light-sleep /
// waking signal, good enough to wake the wearer early.
export const SMART_HR_DELTA = 6

// Snooze duration choices, in minutes (5 to 30 min, step 5).
export const SNOOZE_OPTIONS = [5, 10, 15, 20, 25, 30]
// Default snooze duration, in minutes.
export const DEFAULT_SNOOZE_MINUTES = 10
export const SNOOZE_MINUTES = 10
