import { DEFAULT_VIBRATION_PRESET, VIBRATION_PRESETS } from './constants'

/**
 * Returns metadata for a vibration preset id, falling back to the default preset.
 * @param {string} presetId
 * @returns {{ id: string, label: string, description: string }}
 */
export function getVibrationPreset(presetId) {
  return VIBRATION_PRESETS.find((preset) => preset.id === presetId) || VIBRATION_PRESETS[0]
}

/**
 * Resolves the effective vibration preset for a ring session.
 * Failed CAPTCHA re-rings always escalate to full-strength default vibration.
 * @param {Object} alarm
 * @param {boolean} [isCaptchaFail=false]
 * @returns {'default' | 'gentle'}
 */
export function resolveVibrationPreset(alarm, isCaptchaFail = false) {
  if (isCaptchaFail) return DEFAULT_VIBRATION_PRESET
  return alarm && alarm.vibration === 'gentle' ? 'gentle' : DEFAULT_VIBRATION_PRESET
}

/**
 * Computes the gentle wake-up ramp stage for a given elapsed ring duration.
 * Starts very light and sparse, gradually increasing cadence and intensity,
 * capping at NOTIFICATION without escalating to continuous TIMER.
 *
 * @param {number} elapsedMs
 * @returns {{ stage: number, sceneKey: 'SHORT_LIGHT' | 'SHORT_MIDDLE' | 'NOTIFICATION', intervalMs: number }}
 */
export function getGentleVibrationStage(elapsedMs) {
  const safeElapsed = Math.max(0, Number(elapsedMs) || 0)
  if (safeElapsed < 20000) {
    return { stage: 1, sceneKey: 'SHORT_LIGHT', intervalMs: 4000 }
  }
  if (safeElapsed < 45000) {
    return { stage: 2, sceneKey: 'SHORT_LIGHT', intervalMs: 2000 }
  }
  if (safeElapsed < 75000) {
    return { stage: 3, sceneKey: 'SHORT_MIDDLE', intervalMs: 1500 }
  }
  return { stage: 4, sceneKey: 'NOTIFICATION', intervalMs: 1500 }
}
