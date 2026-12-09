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
 * Picks the first defined (non-null, non-undefined) vibration scene constant.
 * Avoids `||` because Zepp OS scene enum values may include 0.
 * @param {...any} candidates
 */
export function pickDefinedScene(...candidates) {
  for (let i = 0; i < candidates.length; i++) {
    if (candidates[i] !== undefined && candidates[i] !== null) {
      return candidates[i]
    }
  }
  return undefined
}

/**
 * Computes the Apple Watch / Garmin-inspired 5-phase gentle wake-up pattern:
 * crisp 20ms tap bursts ("pyk pyk pyk ... pyk pyk pyk") that start whisper-soft
 * and sparse, gradually increasing cadence and tap intensity without ever
 * turning into a harsh continuous buzz.
 *
 * @param {number} elapsedMs
 * @returns {{
 *   stage: number,
 *   sceneKey: 'SHORT_LIGHT' | 'SHORT_MIDDLE' | 'SHORT_STRONG',
 *   taps: number,
 *   tapGapMs: number,
 *   pauseMs: number
 * }}
 */
export function getGentleVibrationStage(elapsedMs) {
  const safeElapsed = Math.max(0, Number(elapsedMs) || 0)
  if (safeElapsed < 15000) {
    // Phase 1 (0-15s): whisper-soft double tap, long calm pause
    return { stage: 1, sceneKey: 'SHORT_LIGHT', taps: 2, tapGapMs: 160, pauseMs: 3500 }
  }
  if (safeElapsed < 35000) {
    // Phase 2 (15-35s): delicate triple tap ("pyk pyk pyk ... pyk pyk pyk")
    return { stage: 2, sceneKey: 'SHORT_LIGHT', taps: 3, tapGapMs: 150, pauseMs: 2500 }
  }
  if (safeElapsed < 60000) {
    // Phase 3 (35-60s): quicker light triple tap
    return { stage: 3, sceneKey: 'SHORT_LIGHT', taps: 3, tapGapMs: 130, pauseMs: 1500 }
  }
  if (safeElapsed < 90000) {
    // Phase 4 (60-90s): medium-intensity triple tap
    return { stage: 4, sceneKey: 'SHORT_MIDDLE', taps: 3, tapGapMs: 140, pauseMs: 1400 }
  }
  // Phase 5 (90s+): firm crisp triple tap (still tapping, never continuous buzz)
  return { stage: 5, sceneKey: 'SHORT_STRONG', taps: 3, tapGapMs: 150, pauseMs: 1200 }
}
