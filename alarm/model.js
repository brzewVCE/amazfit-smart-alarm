/**
 * @typedef {Object} CaptchaConfig
 * @property {string} type - 'none' | 'zombie' | custom
 * @property {number} [steps] - target steps to walk (for zombie challenge)
 * @property {number} [timeoutSec] - grace period before fallback alarm rings
 */

/**
 * @typedef {Object} Alarm
 * @property {number} id - unique identifier, 0 = unsaved draft
 * @property {number} hour - 0..23
 * @property {number} minute - 0..59
 * @property {number} days - bitmask: bit 0 = Monday .. bit 6 = Sunday, 0 = one-time
 * @property {boolean} enabled - active state
 * @property {boolean} smart - light-sleep smart-wake enabled
 * @property {number} smartWindow - minutes (10, 20, 30)
 * @property {number} [snoozeMinutes] - snooze duration in minutes
 * @property {string} [vibration] - vibration preset id ('default' | 'gentle')
 * @property {CaptchaConfig} captcha - challenge configuration
 * @property {{ final: number, check: number }} nativeIds - native @zos/alarm ids, 0 = none
 * @property {number} [targetTime] - UTC epoch seconds of scheduled ring
 */

import {
  DEFAULT_SNOOZE_MINUTES,
  DEFAULT_SMART_WINDOW,
  SMART_WINDOWS,
  SNOOZE_OPTIONS,
  DEFAULT_VIBRATION_PRESET,
  VIBRATION_PRESET_IDS,
} from './constants'

export const DEFAULT_CHALLENGE_CHAIN = [
  { type: 'zombie', enabled: true, target: 30, timeoutSec: 180 },
  { type: 'jumping', enabled: false, target: 20, timeoutSec: 120 },
]

export const DEFAULT_CAPTCHA_CONFIG = {
  type: 'zombie',
  steps: 30,
  timeoutSec: 180,
  chain: [
    { type: 'zombie', enabled: true, target: 30, timeoutSec: 180 },
    { type: 'jumping', enabled: false, target: 20, timeoutSec: 120 },
  ],
}

/**
 * Returns ordered array of active/enabled challenge configs.
 * @param {CaptchaConfig} captchaConfig
 * @returns {Array<{ type: string, enabled: boolean, target: number, timeoutSec: number }>}
 */
export function getActiveChallenges(captchaConfig) {
  if (!captchaConfig) return []
  if (captchaConfig.type === 'none') return []
  if (Array.isArray(captchaConfig.chain)) {
    return captchaConfig.chain.filter((item) => item && item.enabled)
  }
  if (captchaConfig.type && captchaConfig.type !== 'none') {
    return [
      {
        type: captchaConfig.type,
        enabled: true,
        target: captchaConfig.steps || captchaConfig.target || 30,
        timeoutSec: captchaConfig.timeoutSec || 180,
      },
    ]
  }
  return []
}
/**
 * Ensures backwards compatibility for legacy alarm records missing captcha or snooze fields.
 * @param {Alarm} alarm
 * @returns {Alarm}
 */
export function normalizeAlarm(alarm) {
  if (!alarm) return alarm
  alarm.id = Number(alarm.id) || 0
  if (!alarm.captcha) {
    alarm.captcha = {
      type: 'zombie',
      steps: 30,
      timeoutSec: 180,
      chain: [
        { type: 'zombie', enabled: true, target: 30, timeoutSec: 180 },
        { type: 'jumping', enabled: false, target: 20, timeoutSec: 120 },
      ],
    }
  } else {
    if (!alarm.captcha.chain || !Array.isArray(alarm.captcha.chain)) {
      const isNone = alarm.captcha.type === 'none'
      const isZombie = alarm.captcha.type === 'zombie'
      const isJumping = alarm.captcha.type === 'jumping'
      alarm.captcha.chain = [
        {
          type: 'zombie',
          enabled: !isNone && (isZombie || !alarm.captcha.type),
          target: Number(alarm.captcha.steps) || 30,
          timeoutSec: Number(alarm.captcha.timeoutSec) || 180,
        },
        {
          type: 'jumping',
          enabled: !isNone && isJumping,
          target: Number(alarm.captcha.jumps) || 20,
          timeoutSec: Number(alarm.captcha.timeoutSec) || 120,
        },
      ]
    }
  }
  if (typeof alarm.snooze === 'undefined') {
    alarm.snooze = true
  }
  if (!alarm.snoozeMinutes || !SNOOZE_OPTIONS.includes(alarm.snoozeMinutes)) {
    alarm.snoozeMinutes = DEFAULT_SNOOZE_MINUTES
  }
  if (!alarm.smartWindow || !SMART_WINDOWS.includes(alarm.smartWindow)) {
    alarm.smartWindow = DEFAULT_SMART_WINDOW
  }
  if (!alarm.vibration || !VIBRATION_PRESET_IDS.includes(alarm.vibration)) {
    alarm.vibration = DEFAULT_VIBRATION_PRESET
  }
  if (typeof alarm.targetTime === 'undefined') {
    alarm.targetTime = 0
  }
  return alarm
}

/**
 * Creates an unsaved draft alarm initialized with current time and default settings.
 * @returns {Alarm}
 */
export function createDraftAlarm() {
  const now = new Date()
  return {
    id: 0,
    hour: now.getHours(),
    minute: now.getMinutes(),
    days: 0,
    enabled: true,
    smart: false,
    smartWindow: 20,
    snooze: true,
    snoozeMinutes: DEFAULT_SNOOZE_MINUTES,
    vibration: DEFAULT_VIBRATION_PRESET,
    captcha: {
      ...DEFAULT_CAPTCHA_CONFIG,
      chain: DEFAULT_CAPTCHA_CONFIG.chain.map((c) => ({ ...c })),
    },
    nativeIds: { final: 0, check: 0 },
    targetTime: 0,
  }
}
