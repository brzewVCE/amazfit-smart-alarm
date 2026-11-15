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
    const messageY = isRound ? 90 : 80
    const messageHeight = 40
    const messageWidth = isRound ? 320 : (deviceWidth - 32)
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

    // Real-time clock display: large, anchored directly above the action buttons
    const buttonY = isRound ? 280 : 260
    const timeTextSize = isRound ? 88 : 96
    const timeHeight = isRound ? 100 : 110
    const timeY = buttonY - timeHeight - 16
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

    const buttonHeight = 64

    if (snoozeEnabled !== false) {
      // Two action buttons side by side (Snooze and Dismiss)
      const buttonGap = 12
      const totalButtonWidth = isRound ? 340 : (deviceWidth - 32)
      const buttonWidth = Math.floor((totalButtonWidth - buttonGap) / 2)
      const startX = centerX(totalButtonWidth, deviceWidth)

      // Snooze action button (left side)
      tracker.track(
        createWidget(widget.BUTTON, {
          x: devicePx(startX),
          y: px(buttonY),
          w: devicePx(buttonWidth),
          h: px(buttonHeight),
          radius: px(20),
          normal_color: COLOR.surfaceAlt,
          press_color: COLOR.border,
          text: `Snooze ${snoozeMinutes}m`,
          text_size: px(20),
          color: COLOR.text,
          click_func: onSnooze,
        })
      )

      // Dismiss action button (right side)
      tracker.track(
        createWidget(widget.BUTTON, {
          x: px(startX + buttonWidth + buttonGap),
          y: px(buttonY),
          w: devicePx(buttonWidth),
          h: px(buttonHeight),
          radius: px(20),
          normal_color: COLOR.primary,
          press_color: COLOR.primaryDim,
          text: 'Dismiss',
          text_size: px(24),
          color: COLOR.background,
          click_func: onDismiss,
        })
      )
    } else {
      // Dismiss action button (single, centered, prominent when snooze is disabled)
      const dismissButtonWidth = isRound ? 300 : (deviceWidth - 48)
      tracker.track(
        createWidget(widget.BUTTON, {
          x: devicePx(centerX(dismissButtonWidth, deviceWidth)),
          y: px(buttonY),
          w: px(dismissButtonWidth),
          h: px(buttonHeight),
          radius: px(22),
          normal_color: COLOR.primary,
          press_color: COLOR.primaryDim,
          text: 'Dismiss',
          text_size: px(26),
          color: COLOR.background,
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
