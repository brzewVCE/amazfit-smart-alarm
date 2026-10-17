import { createWidget, widget, align } from '@zos/ui'
import { px } from '@zos/utils'
import { Step } from '@zos/sensor'
import { COLOR, formatDuration } from '../../ui'
import { ProgressiveChallengeStrategy } from '../progressive-base'

export const DEFAULT_JUMPING_TARGET = 20
export const JUMPING_TARGET_STEP = 5
export const JUMPING_TARGET_MIN = 5
export const JUMPING_TARGET_MAX = 100

export const DEFAULT_JUMPING_TIMEOUT_SEC = 120
export const JUMPING_TIMEOUT_STEP_SEC = 30
export const JUMPING_TIMEOUT_MIN_SEC = 30
export const JUMPING_TIMEOUT_MAX_SEC = 300

function extractJumpCount(sensorInstance) {
  if (!sensorInstance) return null
  try {
    if (typeof sensorInstance.getCurrent === 'function') {
      const stepCount = sensorInstance.getCurrent()
      if (typeof stepCount === 'number' && !Number.isNaN(stepCount)) return stepCount
    }
  } catch (_ignored) {}
  try {
    if (typeof sensorInstance.current === 'number' && !Number.isNaN(sensorInstance.current)) {
      return sensorInstance.current
    }
  } catch (_ignored) {}
  try {
    if (typeof sensorInstance.getStep === 'function') {
      const stepCount = sensorInstance.getStep()
      if (typeof stepCount === 'number' && !Number.isNaN(stepCount)) return stepCount
    }
  } catch (_ignored) {}
  try {
    if (typeof sensorInstance.step === 'number' && !Number.isNaN(sensorInstance.step)) {
      return sensorInstance.step
    }
  } catch (_ignored) {}
  return null
}

function createLegacyMotionSensor() {
  if (typeof hmSensor !== 'undefined' && hmSensor && hmSensor.createSensor && hmSensor.id) {
    try {
      return hmSensor.createSensor(hmSensor.id.STEP)
    } catch (_ignored) {}
  }
  return null
}

export class JumpingJacksStrategy extends ProgressiveChallengeStrategy {
  constructor() {
    super('jumping', 'Jumping Jacks', {
      title: 'JUMPING JACKS',
      subtitle: 'Jump to turn off alarm',
      unitLabel: 'jumps counted',
    })

    this._stepSensor = null
    this._legacySensor = null
    this._onSensorChange = null
    this._initialSteps = -1
    this._lastRawSteps = 0
  }

  getDefaultConfig() {
    return {
      type: this.id,
      target: DEFAULT_JUMPING_TARGET,
      timeoutSec: DEFAULT_JUMPING_TIMEOUT_SEC,
    }
  }

  getSummary(challengeConfig) {
    const jumps = (challengeConfig && (challengeConfig.target || challengeConfig.jumps)) || DEFAULT_JUMPING_TARGET
    const timeout = (challengeConfig && challengeConfig.timeoutSec) || DEFAULT_JUMPING_TIMEOUT_SEC
    return `${jumps} jumps, ${formatDuration(timeout)}`
  }

  renderSettings(page, challengeConfig, onUpdate, startY = 180) {
    if (!challengeConfig.target) {
      challengeConfig.target = challengeConfig.jumps || DEFAULT_JUMPING_TARGET
    }
    if (!challengeConfig.timeoutSec) {
      challengeConfig.timeoutSec = DEFAULT_JUMPING_TIMEOUT_SEC
    }

    let currentY = startY
    const cardBounds = typeof page.getCardBounds === 'function' ? page.getCardBounds() : { x: 24, w: 384 }
    const cardX = cardBounds.x
    const cardWidth = cardBounds.w
    const buttonWidth = 104
    const textWidth = Math.max(80, cardWidth - 2 * buttonWidth - 16)
    const textX = cardX + buttonWidth + 8
    const rightButtonX = cardX + cardWidth - buttonWidth

    page.track(
      createWidget(widget.TEXT, {
        x: px(cardX),
        y: px(currentY),
        w: px(cardWidth),
        h: px(32),
        text: 'Jumps to dismiss:',
        text_size: px(24),
        color: COLOR.textDim,
        align_h: align.LEFT,
        align_v: align.CENTER_V,
      })
    )
    currentY += 32 + 12

    page.track(
      createWidget(widget.BUTTON, {
        x: px(cardX),
        y: px(currentY),
        w: px(buttonWidth),
        h: px(60),
        radius: px(18),
        normal_color: COLOR.surface,
        press_color: COLOR.surfaceAlt,
        text: `-${JUMPING_TARGET_STEP}`,
        text_size: px(26),
        click_func: () => {
          challengeConfig.target = Math.max(
            JUMPING_TARGET_MIN,
            Math.min(JUMPING_TARGET_MAX, challengeConfig.target - JUMPING_TARGET_STEP)
          )
          challengeConfig.jumps = challengeConfig.target
          onUpdate()
        },
      })
    )

    page.track(
      createWidget(widget.TEXT, {
        x: px(textX),
        y: px(currentY),
        w: px(textWidth),
        h: px(60),
        text: `${challengeConfig.target} jumps`,
        text_size: px(26),
        color: COLOR.primary,
        align_h: align.CENTER_H,
        align_v: align.CENTER_V,
      })
    )

    page.track(
      createWidget(widget.BUTTON, {
        x: px(rightButtonX),
        y: px(currentY),
        w: px(buttonWidth),
        h: px(60),
        radius: px(18),
        normal_color: COLOR.surface,
        press_color: COLOR.surfaceAlt,
        text: `+${JUMPING_TARGET_STEP}`,
        text_size: px(26),
        click_func: () => {
          challengeConfig.target = Math.max(
            JUMPING_TARGET_MIN,
            Math.min(JUMPING_TARGET_MAX, challengeConfig.target + JUMPING_TARGET_STEP)
          )
          challengeConfig.jumps = challengeConfig.target
          onUpdate()
        },
      })
    )
    currentY += 60 + 20

    page.track(
      createWidget(widget.TEXT, {
        x: px(cardX),
        y: px(currentY),
        w: px(cardWidth),
        h: px(32),
        text: 'Timeout (resumes alarm):',
        text_size: px(24),
        color: COLOR.textDim,
        align_h: align.LEFT,
        align_v: align.CENTER_V,
      })
    )
    currentY += 32 + 12

    page.track(
      createWidget(widget.BUTTON, {
        x: px(cardX),
        y: px(currentY),
        w: px(buttonWidth),
        h: px(60),
        radius: px(18),
        normal_color: COLOR.surface,
        press_color: COLOR.surfaceAlt,
        text: `-${JUMPING_TIMEOUT_STEP_SEC}s`,
        text_size: px(24),
        click_func: () => {
          challengeConfig.timeoutSec = Math.max(
            JUMPING_TIMEOUT_MIN_SEC,
            Math.min(JUMPING_TIMEOUT_MAX_SEC, challengeConfig.timeoutSec - JUMPING_TIMEOUT_STEP_SEC)
          )
          onUpdate()
        },
      })
    )

    page.track(
      createWidget(widget.TEXT, {
        x: px(textX),
        y: px(currentY),
        w: px(textWidth),
        h: px(60),
        text: formatDuration(challengeConfig.timeoutSec),
        text_size: px(26),
        color: COLOR.primary,
        align_h: align.CENTER_H,
        align_v: align.CENTER_V,
      })
    )

    page.track(
      createWidget(widget.BUTTON, {
        x: px(rightButtonX),
        y: px(currentY),
        w: px(buttonWidth),
        h: px(60),
        radius: px(18),
        normal_color: COLOR.surface,
        press_color: COLOR.surfaceAlt,
        text: `+${JUMPING_TIMEOUT_STEP_SEC}s`,
        text_size: px(24),
        click_func: () => {
          challengeConfig.timeoutSec = Math.max(
            JUMPING_TIMEOUT_MIN_SEC,
            Math.min(JUMPING_TIMEOUT_MAX_SEC, challengeConfig.timeoutSec + JUMPING_TIMEOUT_STEP_SEC)
          )
          onUpdate()
        },
      })
    )
    currentY += 60 + 20

    return currentY
  }

  onChallengeInit(challengeConfig) {
    this._targetValue = challengeConfig.target || challengeConfig.jumps || DEFAULT_JUMPING_TARGET
    this._remainingSeconds = challengeConfig.timeoutSec || DEFAULT_JUMPING_TIMEOUT_SEC
    this._currentValue = 0
    this._initialSteps = -1
    this._lastRawSteps = 0
  }

  onStartChallenge(_context) {
    try {
      this._stepSensor = new Step()
    } catch (_ignored) {
      this._stepSensor = null
    }

    if (!this._stepSensor) {
      try {
        this._legacySensor = createLegacyMotionSensor()
      } catch (_ignored) {
        this._legacySensor = null
      }
    }

    const baselineSteps = this._readRawCount()
    if (baselineSteps !== null) {
      this._initialSteps = baselineSteps
      this._lastRawSteps = baselineSteps
      this._statusText = `Baseline: ${baselineSteps} motion`
    }

    this._onSensorChange = () => this._onMotionUpdate()

    if (this._stepSensor && typeof this._stepSensor.onChange === 'function') {
      try {
        this._stepSensor.onChange(this._onSensorChange)
      } catch (_ignored) {}
    } else if (
      this._legacySensor &&
      typeof this._legacySensor.addEventListener === 'function' &&
      typeof hmSensor !== 'undefined' &&
      hmSensor.event
    ) {
      try {
        this._legacySensor.addEventListener(hmSensor.event.CHANGE, this._onSensorChange)
      } catch (_ignored) {}
    }
  }

  _readRawCount() {
    const primaryCount = extractJumpCount(this._stepSensor)
    if (primaryCount !== null) return primaryCount

    const fallbackCount = extractJumpCount(this._legacySensor)
    if (fallbackCount !== null) return fallbackCount

    return null
  }

  _onMotionUpdate() {
    const currentMotion = this._readRawCount()
    if (currentMotion !== null) {
      this._lastRawSteps = currentMotion
      if (this._initialSteps < 0) {
        this._initialSteps = currentMotion
        this._currentValue = 0
      } else if (currentMotion >= this._initialSteps) {
        this._currentValue = currentMotion - this._initialSteps
      } else {
        this._initialSteps = currentMotion
        this._currentValue = 0
      }
    }

    const statusText = this._lastRawSteps > 0
      ? `Sensor active (${this._lastRawSteps})`
      : 'Sensor active'

    this.updateProgress({
      current: this._currentValue,
      statusText,
    })
  }

  onTick() {
    this._onMotionUpdate()
  }

  onCleanup(_isCancelled) {
    if (this._stepSensor) {
      try {
        if (typeof this._stepSensor.offChange === 'function') {
          this._stepSensor.offChange(this._onSensorChange || undefined)
        }
      } catch (_ignored) {}
      this._stepSensor = null
    }
    if (this._legacySensor) {
      try {
        if (
          typeof this._legacySensor.removeEventListener === 'function' &&
          typeof hmSensor !== 'undefined' &&
          hmSensor.event
        ) {
          this._legacySensor.removeEventListener(hmSensor.event.CHANGE, this._onSensorChange)
        }
      } catch (_ignored) {}
      this._legacySensor = null
    }

    this._onSensorChange = null
    this._initialSteps = -1
    this._lastRawSteps = 0
    this._currentValue = 0
  }
}

export const jumpingCaptcha = new JumpingJacksStrategy()
