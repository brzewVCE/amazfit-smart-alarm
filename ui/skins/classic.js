import { createWidget, widget, align, text_style } from '@zos/ui'
import { px } from '@zos/utils'
import { COLOR, DESIGN_WIDTH } from '../theme'
import { getDevice, isRoundScreen, centerX, devicePx } from '../layout'
import { RingSkin } from './base'

/**
 * Classic Ring Skin adapter: standard high-contrast, clean layout for Zepp OS.
 */
export class ClassicRingSkin extends RingSkin {
  constructor() {
    super('classic', 'Classic Zepp')
  }

  renderRing(
    ctx,
    { timeStr, message, isWarning, snoozeMinutes, snoozeEnabled = true, onSnooze, onDismiss }
  ) {
    const { tracker } = ctx
    const device = getDevice()
    const deviceWidth = device.width || DESIGN_WIDTH
    const deviceHeight = device.height || 450
    const isRound = isRoundScreen()

    // Background fitting exact device screen dimensions
    tracker.track(
      createWidget(widget.FILL_RECT, {
        x: px(0),
        y: px(0),
        w: devicePx(deviceWidth),
        h: devicePx(deviceHeight),
        color: COLOR.background,
      })
    )

    // Status message at the top (e.g. "Wake up!")
    const messageY = isRound ? 76 : 64
    const messageHeight = 52
    const messageWidth = isRound ? 300 : (deviceWidth - 32)
    tracker.track(
      createWidget(widget.TEXT, {
        x: devicePx(centerX(messageWidth, deviceWidth)),
        y: px(messageY),
        w: px(messageWidth),
        h: px(messageHeight),
        text: message,
        text_size: px(isRound ? 24 : 22),
        color: isWarning ? COLOR.danger : COLOR.primary,
        align_h: align.CENTER_H,
        align_v: align.CENTER_V,
        text_style: text_style.WRAP,
      })
    )

    // Real-time clock display: large, centered above the pill action buttons
    const buttonY = isRound ? 290 : 272
    const timeTextSize = isRound ? 88 : 96
    const timeHeight = isRound ? 104 : 114
    const timeY = buttonY - timeHeight - 24
    const timeWidth = isRound ? 360 : (deviceWidth - 16)
    tracker.track(
      createWidget(widget.TEXT, {
        x: devicePx(centerX(timeWidth, deviceWidth)),
        y: px(timeY),
        w: px(timeWidth),
        h: px(timeHeight),
        text: timeStr,
        text_size: px(timeTextSize),
        color: COLOR.text,
        align_h: align.CENTER_H,
        align_v: align.CENTER_V,
        text_style: text_style.NONE,
      })
    )

    const buttonHeight = 68
    const pillRadius = 34

    if (snoozeEnabled !== false) {
      // Two pill action buttons side by side (Snooze and Dismiss)
      const buttonGap = 12
      const totalButtonWidth = isRound ? 332 : (deviceWidth - 32)
      const buttonWidth = Math.floor((totalButtonWidth - buttonGap) / 2)
      const startX = centerX(totalButtonWidth, deviceWidth)

      // Snooze action pill (left side)
      tracker.track(
        createWidget(widget.BUTTON, {
          x: devicePx(startX),
          y: px(buttonY),
          w: devicePx(buttonWidth),
          h: px(buttonHeight),
          radius: px(pillRadius),
          normal_color: COLOR.surfaceAlt,
          press_color: COLOR.border,
          text: `Snooze ${snoozeMinutes}m`,
          text_size: px(22),
          color: COLOR.text,
          click_func: onSnooze,
        })
      )

      // Dismiss action pill (right side)
      tracker.track(
        createWidget(widget.BUTTON, {
          x: devicePx(startX + buttonWidth + buttonGap),
          y: px(buttonY),
          w: devicePx(buttonWidth),
          h: px(buttonHeight),
          radius: px(pillRadius),
          normal_color: COLOR.primary,
          press_color: COLOR.primaryDim,
          text: 'Dismiss',
          text_size: px(24),
          color: COLOR.text,
          click_func: onDismiss,
        })
      )
    } else {
      // Dismiss action pill (single, centered, prominent when snooze is disabled)
      const dismissButtonWidth = isRound ? 292 : (deviceWidth - 48)
      tracker.track(
        createWidget(widget.BUTTON, {
          x: devicePx(centerX(dismissButtonWidth, deviceWidth)),
          y: px(buttonY),
          w: devicePx(dismissButtonWidth),
          h: px(buttonHeight),
          radius: px(pillRadius),
          normal_color: COLOR.primary,
          press_color: COLOR.primaryDim,
          text: 'Dismiss',
          text_size: px(28),
          color: COLOR.text,
          click_func: onDismiss,
        })
      )
    }
  }

  renderSuccess(ctx, { message = 'Great job!\nAlarm dismissed.' } = {}) {
    const { tracker } = ctx
    const device = getDevice()
    const deviceWidth = device.width || DESIGN_WIDTH
    const deviceHeight = device.height || 450
    const isRound = isRoundScreen()

    tracker.track(
      createWidget(widget.FILL_RECT, {
        x: px(0),
        y: px(0),
        w: devicePx(deviceWidth),
        h: devicePx(deviceHeight),
        color: COLOR.background,
      })
    )

    const messageWidth = isRound ? 320 : (deviceWidth - 32)
    tracker.track(
      createWidget(widget.TEXT, {
        x: devicePx(centerX(messageWidth, deviceWidth)),
        y: px(isRound ? 160 : 140),
        w: px(messageWidth),
        h: px(120),
        text: message,
        text_size: px(32),
        color: COLOR.primary,
        align_h: align.CENTER_H,
        align_v: align.CENTER_V,
        text_style: text_style.WRAP,
      })
    )
  }
}
