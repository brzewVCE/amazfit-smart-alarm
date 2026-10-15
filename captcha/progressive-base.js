import { createWidget, widget, align, text_style, prop } from '@zos/ui'
import { px } from '@zos/utils'
import {
  setPageBrightTime,
  pauseDropWristScreenOff,
} from '@zos/display'
import { COLOR, formatDuration, getCenteredBounds, getDevice, DESIGN_WIDTH, DESIGN_HEIGHT } from '../ui'
import { CaptchaStrategy } from './base'

function updateWidgetText(targetWidget, text) {
  if (!targetWidget) return
  try {
    targetWidget.setProperty(prop.MORE, { text })
  } catch (e) {
    try {
      targetWidget.setProperty(prop.TEXT, text)
    } catch (e2) {}
  }
}

function updateWidgetWidth(targetWidget, width, x, y, height, radius = null) {
  if (!targetWidget) return
  const widgetProperties = { x: px(x), y: px(y), w: px(width), h: px(height) }
  if (radius != null) widgetProperties.radius = px(radius)
  try {
    targetWidget.setProperty(prop.MORE, widgetProperties)
  } catch (e) {
    try {
      targetWidget.setProperty(prop.W, px(width))
    } catch (e2) {}
  }
}

/**
 * Base class for progressive, sensor-driven CAPTCHA challenges
 * (e.g. Zombie Walk, Heart Rate Surge, Shake, etc.).
 *
 * Encapsulates:
 * - Responsive screen bounds (getCenteredBounds) for both square and round displays
 * - Metric counter, progress bar track and dynamic fill
 * - 1-second countdown timer and fallback timeout handling
 * - Wake locks (keeping display on during active challenge)
 * - Snooze action button and callbacks
 * - Unified success and failure dispatching
 */
export class ProgressiveChallengeStrategy extends CaptchaStrategy {
  constructor(id, label, options = {}) {
    super(id, label)
    this.challengeTitle = options.title || label.toUpperCase()
    this.challengeSubtitle = options.subtitle || 'Complete challenge to dismiss'
    this.unitLabel = options.unitLabel || 'completed'

    // Runtime state
    this._ctx = null
    this._currentValue = 0
    this._targetValue = 1
    this._remainingSeconds = 180
    this._statusText = 'Sensor active'
    this._timerId = null

    // Cached widget references for in-place UI updates
    this._counterWidget = null
    this._fillWidget = null
    this._timerWidget = null
    this._statusWidget = null

    // Bar geometry cached for in-place fill resizing
    this._barLayout = null
  }

  /**
   * Subclass hook called during start() to configure target values and timeout.
   * @param {Object} config
   */
  onChallengeInit(config) {}

  /**
   * Subclass hook called during start() to initialize sensors and listeners.
   * @param {Object} ctx
   */
  onStartChallenge(ctx) {}

  /**
   * Subclass hook executed on every 1-second countdown tick.
   */
  onTick() {}

  /**
   * Subclass hook called during cleanup() to dispose sensors and timers.
   * @param {boolean} isCancelled
   */
  onCleanup(isCancelled) {}

  /**
   * Formats text displayed in the large central metric widget.
   * @returns {string}
   */
  getCounterText() {
    return `${this._currentValue} / ${this._targetValue}`
  }

  /**
   * Calculates progress ratio between 0 and 1.
   * @returns {number}
   */
  getProgress() {
    if (this._targetValue <= 0) return 0
    return Math.min(1, Math.max(0, this._currentValue / this._targetValue))
  }

  /**
   * Formats the countdown timer text.
   * @returns {string}
   */
  getTimerText() {
    return `Alarm resumes in ${formatDuration(this._remainingSeconds)}`
  }

  /**
   * Checks whether the user has satisfied the challenge conditions.
   * @returns {boolean}
   */
  isSuccess() {
    return this._currentValue >= this._targetValue
  }

  /**
   * Computes fill width and clamped corner radius for the progress bar.
   * Radius never exceeds half the fill width so tiny widths render as a
   * rounded stub instead of a circular blob.
   * @param {number} barWidth
   * @returns {{ fillWidth: number, fillRadius: number }}
   */
  _getFillDimensions(barWidth) {
    const progressRatio = this.getProgress()
    const fillWidth = Math.min(barWidth, Math.max(0, Math.floor(barWidth * progressRatio)))
    const fillRadius = Math.min(8, Math.max(0, Math.floor(fillWidth / 2)))
    return { fillWidth, fillRadius }
  }

  /**
   * Starts the progressive challenge.
   * @param {Object} ctx
   */
  start(ctx) {
    this._ctx = ctx
    const config = ctx.config || {}
    this._currentValue = 0
    this._targetValue = 1
    this._remainingSeconds = config.timeoutSec || 180
    this._statusText = 'Sensor active'
    this._isFinished = false
    this._cleanedUp = false

    this.onChallengeInit(config)

    // Keep screen bright during challenge
    try {
      const brightMs = Math.min(this._remainingSeconds * 1000 + 10000, 300000)
      setPageBrightTime({ brightTime: brightMs })
      pauseDropWristScreenOff({ duration: brightMs })
    } catch (e) {}

    // Build the responsive UI
    this._buildChallengeUI()

    // Subclass hook to initialize sensors
    this.onStartChallenge(ctx)

    // Start 1-second periodic countdown
    this._timerId = setInterval(() => {
      this._onTick()
    }, 1000)
  }

  _buildChallengeUI() {
    if (!this._ctx) return
    this._ctx.clearWidgets()

    const device = getDevice()
    const deviceWidth = device.width || DESIGN_WIDTH
    const deviceHeight = device.height || DESIGN_HEIGHT

    // Bottom-anchored vertical stack: fits any device height without scrolling.
    // Element heights (36+26+78+24+16+32+24 = 236) and the snooze offset are fixed;
    // the 64px of inter-element padding compresses on short screens (bip5 380px)
    // so the header never rises above the status-bar floor or past the subtitle.
    const snoozeY = deviceHeight - 68
    const headerFloor = 76
    const padScale = Math.max(0, Math.min(1, (snoozeY - headerFloor - 236) / 64))
    const scalePadding = (basePaddingPx) => Math.round(basePaddingPx * padScale)
    const statusY = snoozeY - (24 + scalePadding(16))
    const timerY = statusY - (32 + scalePadding(6))
    const barY = timerY - (16 + scalePadding(14))
    const labelY = barY - (24 + scalePadding(12))
    const countY = labelY - (78 + scalePadding(4))
    const subY = countY - (26 + scalePadding(8))
    const headerY = subY - (36 + scalePadding(4))

    // Clamp desired widths to the device so narrow screens (bip5 320px) keep x >= 16
    const contentWidth = Math.min(384, deviceWidth - 32)
    const barWidth = Math.min(340, deviceWidth - 32)
    const headerBounds = getCenteredBounds(headerY, 36, contentWidth)
    const subBounds = getCenteredBounds(subY, 26, contentWidth)
    const countBounds = getCenteredBounds(countY, 78, contentWidth)
    const labelBounds = getCenteredBounds(labelY, 24, contentWidth)
    const barBounds = getCenteredBounds(barY, 16, barWidth)
    const timerBounds = getCenteredBounds(timerY, 32, contentWidth)
    const statusBounds = getCenteredBounds(statusY, 24, contentWidth)
    const snoozeBounds = getCenteredBounds(snoozeY, 64, 220)

    this._barLayout = { x: barBounds.x, y: barY, width: barBounds.w }

    // Background
    this._ctx.trackWidget(
      createWidget(widget.FILL_RECT, {
        x: px(0),
        y: px(0),
        w: px(deviceWidth),
        h: px(deviceHeight),
        color: COLOR.background,
      })
    )

    // Header title
    this._ctx.trackWidget(
      createWidget(widget.TEXT, {
        x: px(headerBounds.x),
        y: px(headerY),
        w: px(headerBounds.w),
        h: px(36),
        text: this.challengeTitle,
        text_size: px(28),
        color: COLOR.primary,
        align_h: align.CENTER_H,
        align_v: align.CENTER_V,
      })
    )

    // Subtitle
    this._ctx.trackWidget(
      createWidget(widget.TEXT, {
        x: px(subBounds.x),
        y: px(subY),
        w: px(subBounds.w),
        h: px(26),
        text: this.challengeSubtitle,
        text_size: px(20),
        color: COLOR.textDim,
        align_h: align.CENTER_H,
        align_v: align.CENTER_V,
      })
    )

    // Big Metric Counter
    this._counterWidget = this._ctx.trackWidget(
      createWidget(widget.TEXT, {
        x: px(countBounds.x),
        y: px(countY),
        w: px(countBounds.w),
        h: px(78),
        text: this.getCounterText(),
        text_size: px(58),
        color: COLOR.text,
        align_h: align.CENTER_H,
        align_v: align.CENTER_V,
      })
    )

    // Label under counter
    this._ctx.trackWidget(
      createWidget(widget.TEXT, {
        x: px(labelBounds.x),
        y: px(labelY),
        w: px(labelBounds.w),
        h: px(24),
        text: this.unitLabel,
        text_size: px(18),
        color: COLOR.textDim,
        align_h: align.CENTER_H,
        align_v: align.CENTER_V,
      })
    )

    // Progress bar track as BUTTON: emulator FILL_RECT renders radius >= h/2 as a
    // small pill (same artifact as the switch knob), BUTTON keeps full-width rounding
    this._ctx.trackWidget(
      createWidget(widget.BUTTON, {
        x: px(barBounds.x),
        y: px(barY),
        w: px(barBounds.w),
        h: px(16),
        radius: px(8),
        normal_color: COLOR.surfaceAlt,
        press_color: COLOR.surfaceAlt,
        click_func: () => {},
      })
    )

    // Progress bar fill: BUTTON for the same rounded-rect reason as the track
    const fillDims = this._getFillDimensions(barBounds.w)
    this._fillWidget = this._ctx.trackWidget(
      createWidget(widget.BUTTON, {
        x: px(barBounds.x),
        y: px(barY),
        w: px(fillDims.fillWidth),
        h: px(16),
        radius: px(fillDims.fillRadius),
        normal_color: COLOR.primary,
        press_color: COLOR.primary,
        click_func: () => {},
      })
    )

    // Countdown timer
    this._timerWidget = this._ctx.trackWidget(
      createWidget(widget.TEXT, {
        x: px(timerBounds.x),
        y: px(timerY),
        w: px(timerBounds.w),
        h: px(32),
        text: this.getTimerText(),
        text_size: px(21),
        color: COLOR.textDim,
        align_h: align.CENTER_H,
        align_v: align.CENTER_V,
      })
    )

    // Status indicator
    this._statusWidget = this._ctx.trackWidget(
      createWidget(widget.TEXT, {
        x: px(statusBounds.x),
        y: px(statusY),
        w: px(statusBounds.w),
        h: px(24),
        text: this._statusText,
        text_size: px(17),
        color: COLOR.textDim,
        align_h: align.CENTER_H,
        align_v: align.CENTER_V,
      })
    )

    // Snooze button delegated to generic base implementation (y from computed layout)
    this.renderSnoozeButton(this._ctx, { x: snoozeBounds.x, y: snoozeY, w: snoozeBounds.w, h: 64 })
  }

  _updateChallengeUI() {
    if (!this._ctx) return

    updateWidgetText(this._counterWidget, this.getCounterText())

    const barLayout = this._barLayout
    if (barLayout) {
      const fillDims = this._getFillDimensions(barLayout.width)
      updateWidgetWidth(
        this._fillWidget,
        fillDims.fillWidth,
        barLayout.x,
        barLayout.y,
        16,
        fillDims.fillRadius
      )
    }

    updateWidgetText(this._timerWidget, this.getTimerText())
    updateWidgetText(this._statusWidget, this._statusText)
  }

  /**
   * Updates state values and refreshes the UI or triggers completion.
   * @param {Object} update
   * @param {number} [update.current]
   * @param {number} [update.target]
   * @param {string} [update.statusText]
   */
  updateProgress(update = {}) {
    if (typeof update.current === 'number') {
      this._currentValue = update.current
    }
    if (typeof update.target === 'number') {
      this._targetValue = update.target
    }
    if (typeof update.statusText === 'string') {
      this._statusText = update.statusText
    }
    this._checkProgress()
  }

  _onTick() {
    this._remainingSeconds = Math.max(0, this._remainingSeconds - 1)
    this.onTick()
    this._checkProgress()
  }

  _checkProgress() {
    if (this._isFinished) return

    if (this.isSuccess()) {
      this._isFinished = true
      const ctx = this._ctx
      // CRITICAL: Defer sensor unsubscription and UI widget teardown by a short delay.
      // If this was triggered synchronously by a native sensor event callback (e.g. Step.onChange),
      // attempting to unsubscribe offChange() or null out sensor objects immediately inside the callback
      // corrupts the underlying C++ event dispatch stack on Zepp OS / FreeRTOS hardware, causing a reboot!
      setTimeout(() => {
        this.cleanup(true)
        if (ctx && ctx.onSuccess) {
          ctx.onSuccess()
        }
      }, 50)
    } else if (this._remainingSeconds <= 0) {
      this._isFinished = true
      const ctx = this._ctx
      setTimeout(() => {
        this.cleanup(true)
        if (ctx && ctx.onFail) {
          ctx.onFail()
        }
      }, 50)
    } else {
      this._updateChallengeUI()
    }
  }

  cleanup(isCancelled = false) {
    if (this._timerId) {
      clearInterval(this._timerId)
      this._timerId = null
    }

    if (this._cleanedUp) return
    this._cleanedUp = true

    try {
      this.onCleanup(isCancelled)
    } catch (e) {}

    this._counterWidget = null
    this._fillWidget = null
    this._timerWidget = null
    this._statusWidget = null
    this._barLayout = null
  }
}
