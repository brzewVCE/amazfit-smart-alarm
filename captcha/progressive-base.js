import { createWidget, widget, align, text_style, prop, anim_status } from '@zos/ui'
import { px } from '@zos/utils'
import { setScrollMode, scrollTo, SCROLL_MODE_FREE } from '@zos/page'
import {
  setPageBrightTime,
  pauseDropWristScreenOff,
} from '@zos/display'
import { COLOR, formatDuration, getCenteredBounds, getDevice, devicePx, DESIGN_WIDTH, DESIGN_HEIGHT } from '../ui'
import { CaptchaStrategy } from './base'

function enableChallengeScroll() {
  try {
    setScrollMode({
      mode: SCROLL_MODE_FREE,
      options: {
        modeParams: {
          bounce: false,
        },
      },
    })
  } catch (error) {
    try {
      setScrollMode({ mode: SCROLL_MODE_FREE })
    } catch (fallbackError) {}
  }
  try {
    scrollTo({ y: 0, animated: false })
  } catch (error) {
    try {
      scrollTo({ y: 0 })
    } catch (fallbackError) {}
  }
}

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
    this._animWidget = null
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
   * Subclass hook returning animation configuration if challenge displays IMG_ANIM.
   * @returns {Object|null}
   */
  getAnimationConfig() {
    return null
  }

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

    // Animated challenges use a top-anchored stack: the larger animation and
    // the full readout stay on screen, while Snooze is pushed below the fold
    // and requires a scroll. Non-animated challenges keep the original
    // bottom-anchored, no-scroll layout.
    let snoozeY
    const headerFloor = 76
    const animConfig = this.getAnimationConfig()
    const hasAnimation = Boolean(animConfig && animConfig.animCount > 0)
    const isShortDisplay = deviceHeight < 400

    let headerY
    let subY
    let animY
    let countY
    let labelY
    let barY
    let timerY
    let statusY
    let headerHeight
    let subHeight
    let countHeight
    let labelHeight
    let barHeight
    let timerHeight
    let statusHeight
    let animSize
    let counterTextSize

    if (hasAnimation) {
      animSize = isShortDisplay ? (animConfig.animShortSize || 84) : (animConfig.animSize || 120)
      headerHeight = isShortDisplay ? 28 : 34
      subHeight = isShortDisplay ? 20 : 24
      countHeight = isShortDisplay ? 48 : 58
      labelHeight = isShortDisplay ? 18 : 22
      barHeight = 16
      timerHeight = isShortDisplay ? 24 : 28
      statusHeight = isShortDisplay ? 18 : 22
      counterTextSize = isShortDisplay ? 42 : 50
      const gap = isShortDisplay ? 4 : 6

      headerY = headerFloor
      subY = headerY + headerHeight + gap
      animY = subY + subHeight + gap
      countY = animY + animSize + gap
      labelY = countY + countHeight + 4
      barY = labelY + labelHeight + gap
      timerY = barY + barHeight + 10
      statusY = timerY + timerHeight + gap
      snoozeY = statusY + statusHeight + 28
    } else {
      snoozeY = deviceHeight - 68
      headerHeight = 36
      subHeight = 26
      animSize = 0
      countHeight = 78
      labelHeight = 24
      barHeight = 16
      timerHeight = 32
      statusHeight = 24
      counterTextSize = 58

      const padScale = Math.max(0, Math.min(1, (snoozeY - headerFloor - 236) / 64))
      const scalePadding = (basePaddingPx) => Math.round(basePaddingPx * padScale)
      statusY = snoozeY - (24 + scalePadding(16))
      timerY = statusY - (32 + scalePadding(6))
      barY = timerY - (16 + scalePadding(14))
      labelY = barY - (24 + scalePadding(12))
      countY = labelY - (78 + scalePadding(4))
      subY = countY - (26 + scalePadding(8))
      headerY = subY - (36 + scalePadding(4))
    }

    if (hasAnimation) {
      enableChallengeScroll()
    }

    // Clamp desired widths to the device so narrow screens (bip5 320px) keep x >= 16
    const contentWidth = Math.min(384, deviceWidth - 32)
    const barWidth = Math.min(340, deviceWidth - 32)
    const headerBounds = getCenteredBounds(headerY, headerHeight, contentWidth)
    const subBounds = getCenteredBounds(subY, subHeight, contentWidth)
    const countBounds = getCenteredBounds(countY, countHeight, contentWidth)
    const labelBounds = getCenteredBounds(labelY, labelHeight, contentWidth)
    const barBounds = getCenteredBounds(barY, barHeight, barWidth)
    const timerBounds = getCenteredBounds(timerY, timerHeight, contentWidth)
    const statusBounds = getCenteredBounds(statusY, statusHeight, contentWidth)
    const snoozeBounds = getCenteredBounds(snoozeY, 64, 220)

    this._barLayout = { x: barBounds.x, y: barY, width: barBounds.w }

    // Background
    this._ctx.trackWidget(
      createWidget(widget.FILL_RECT, {
        x: px(0),
        y: px(0),
        w: devicePx(deviceWidth),
        h: px(hasAnimation ? Math.max(deviceHeight, snoozeY + 64 + 184) : deviceHeight),
        color: COLOR.background,
      })
    )

    // Header title
    this._ctx.trackWidget(
      createWidget(widget.TEXT, {
        x: devicePx(headerBounds.x),
        y: px(headerY),
        w: devicePx(headerBounds.w),
        h: px(headerHeight),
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
        x: devicePx(subBounds.x),
        y: px(subY),
        w: devicePx(subBounds.w),
        h: px(subHeight),
        text: this.challengeSubtitle,
        text_size: px(20),
        color: COLOR.textDim,
        align_h: align.CENTER_H,
        align_v: align.CENTER_V,
      })
    )
    // Optional animated activity visualizer (IMG_ANIM)
    if (hasAnimation) {
      const animBounds = getCenteredBounds(animY, animSize, animSize)
      this._animWidget = this._ctx.trackWidget(
        createWidget(widget.IMG_ANIM, {
          x: devicePx(animBounds.x),
          y: px(animY),
          anim_path: animConfig.animPath || 'anim',
          anim_prefix: animConfig.animPrefix || 'walk',
          anim_size: animConfig.animCount || 4,
          anim_ext: animConfig.animExt || 'png',
          anim_fps: animConfig.animFps || 4,
          anim_repeat: true,
          repeat_count: 0,
          // Official IMG_ANIM showcase passes 3 here; the symbolic START is
          // applied below via setProperty once the widget exists.
          anim_status: 3,
        })
      )
      try {
        if (this._animWidget && typeof this._animWidget.setProperty === 'function') {
          this._animWidget.setProperty(prop.W, px(animSize))
          this._animWidget.setProperty(prop.H, px(animSize))
        }
      } catch (e) {}
      try {
        if (this._animWidget && typeof this._animWidget.setProperty === 'function' && anim_status) {
          this._animWidget.setProperty(prop.ANIM_STATUS, anim_status.START)
        }
      } catch (e) {}
    }


    // Big Metric Counter
    this._counterWidget = this._ctx.trackWidget(
      createWidget(widget.TEXT, {
        x: devicePx(countBounds.x),
        y: px(countY),
        w: devicePx(countBounds.w),
        h: px(countHeight),
        text: this.getCounterText(),
        text_size: px(counterTextSize),
        color: COLOR.text,
        align_h: align.CENTER_H,
        align_v: align.CENTER_V,
      })
    )

    // Label under counter
    this._ctx.trackWidget(
      createWidget(widget.TEXT, {
        x: devicePx(labelBounds.x),
        y: px(labelY),
        w: devicePx(labelBounds.w),
        h: px(labelHeight),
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
        x: devicePx(barBounds.x),
        y: px(barY),
        w: devicePx(barBounds.w),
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
        x: devicePx(barBounds.x),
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
        x: devicePx(timerBounds.x),
        y: px(timerY),
        w: devicePx(timerBounds.w),
        h: px(timerHeight),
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
        x: devicePx(statusBounds.x),
        y: px(statusY),
        w: devicePx(statusBounds.w),
        h: px(statusHeight),
        text: this._statusText,
        text_size: px(17),
        color: COLOR.textDim,
        align_h: align.CENTER_H,
        align_v: align.CENTER_V,
      })
    )

    // Snooze button delegated to generic base implementation (y from computed layout)
    this.renderSnoozeButton(this._ctx, { x: snoozeBounds.x, y: snoozeY, w: snoozeBounds.w, h: 64 })

    // Scrollable tail: gives the scroll layer content below the Snooze button.
    if (hasAnimation) {
      this._ctx.trackWidget(
        createWidget(widget.FILL_RECT, {
          x: px(0),
          y: px(snoozeY + 64 + 24),
          w: devicePx(deviceWidth),
          h: px(160),
          color: COLOR.background,
        })
      )
    }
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

    if (this._animWidget) {
      try {
        if (typeof this._animWidget.setProperty === 'function' && anim_status) {
          this._animWidget.setProperty(prop.ANIM_STATUS, anim_status.STOP)
        }
      } catch (e) {}
      this._animWidget = null
    }

    this._counterWidget = null
    this._fillWidget = null
    this._timerWidget = null
    this._statusWidget = null
    this._barLayout = null
  }
}
