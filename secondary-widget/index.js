import { createWidget, widget, align, text_style, event } from '@zos/ui'
import { push } from '@zos/router'
import { px } from '@zos/utils'
// Leaf imports only: the `../alarm` and `../ui` barrels pull in @zos/sensor and
// @zos/settings, which a widget context does not necessarily provide.
import { getAlarms, getAlarmById, upsertAlarm } from '../alarm/repository'
import {
  getNextAlarm,
  computeNextTimestamp,
  scheduleAlarm,
  cancelNative,
} from '../alarm/scheduler'
import { COLOR } from '../ui/theme'
import { WidgetTracker } from '../ui/tracker'
import { formatTime, formatCountdown, daysSummary } from '../ui/formatters'

// Widgets may only react to clicks (no scroll, no swipe, no gestures), so this
// is a compact, static mirror of the alarm list: a countdown, uniform large
// alarm cards and an add row. Tapping a card edits it, tapping its switch toggles it.
const CARD_X = 16
const CARD_WIDTH = 358
const COUNTDOWN_LABEL_TOP = 12
const COUNTDOWN_TOP = 36
const COUNTDOWN_HEIGHT = 64
const SEPARATOR_TOP = COUNTDOWN_TOP + COUNTDOWN_HEIGHT + 8
const ADD_ROW_TOP = SEPARATOR_TOP + 8
const ADD_ROW_HEIGHT = 44
const LIST_TOP = ADD_ROW_TOP + ADD_ROW_HEIGHT + 8
const LIST_BOTTOM = 424
const ROW_HEIGHT = 80
const ROW_GAP = 6
const HIDDEN_ROW_HEIGHT = 22
const PILL_WIDTH = 56
const PILL_HEIGHT = 32
const PILL_X = CARD_X + CARD_WIDTH - PILL_WIDTH - 16
const KNOB_SIZE = 24

const TAP_SLOP_PX = 16

/**
 * Attaches a tap handler to a non-BUTTON widget (e.g. TEXT) that cancels itself
 * whenever the touch moves horizontally or vertically (carousel swipe).
 */
function attachSwipeSafeTap(targetWidget, onTap) {
  let downX = 0
  let downY = 0
  let tracking = false
  try {
    targetWidget.addEventListener(event.CLICK_DOWN, (info) => {
      tracking = true
      downX = info && typeof info.x === 'number' ? info.x : 0
      downY = info && typeof info.y === 'number' ? info.y : 0
    })
    targetWidget.addEventListener(event.MOVE, (info) => {
      if (!tracking) return
      if (!info || typeof info.x !== 'number') {
        tracking = false
        return
      }
      if (Math.abs(info.x - downX) > TAP_SLOP_PX || Math.abs(info.y - downY) > TAP_SLOP_PX) {
        tracking = false
      }
    })
    targetWidget.addEventListener(event.CLICK_UP, (info) => {
      if (!tracking) return
      tracking = false
      if (
        info &&
        typeof info.x === 'number' &&
        (Math.abs(info.x - downX) > TAP_SLOP_PX || Math.abs(info.y - downY) > TAP_SLOP_PX)
      ) {
        return
      }
      onTap()
    })
  } catch (listenerError) {}
}

/** Enabled alarms ordered by when they will actually fire, then the rest by clock time. */
function orderRows(alarmList, now) {
  const enabled = []
  const disabled = []
  for (let i = 0; i < alarmList.length; i++) {
    const alarm = alarmList[i]
    if (!alarm) continue
    if (alarm.enabled) {
      enabled.push({
        alarm,
        targetTime: computeNextTimestamp(alarm.hour, alarm.minute, alarm.days, now),
      })
    } else {
      disabled.push({ alarm, targetTime: Infinity })
    }
  }
  enabled.sort((first, second) => first.targetTime - second.targetTime)
  disabled.sort(
    (first, second) =>
      first.alarm.hour * 60 + first.alarm.minute - (second.alarm.hour * 60 + second.alarm.minute)
  )
  return enabled.concat(disabled)
}

SecondaryWidget({
  state: {
    tracker: new WidgetTracker(),
  },

  build() {
    this.renderSafely()
  },

  // The watchface grants focus again every time the user swipes to this widget,
  // which is also when the countdown can have gone stale.
  onResume() {
    this.renderSafely()
  },

  onPause() {
    this.clear()
  },

  onDestroy() {
    this.clear()
  },

  clear() {
    this.state.tracker.clear()
  },

  track(created) {
    return this.state.tracker.track(created)
  },

  // A crash inside a widget leaves the system placeholder on screen with no
  // hint of what happened, so failures are drawn on the widget itself.
  renderSafely() {
    try {
      this.render()
    } catch (error) {
      this.clear()
      const message = (error && (error.message || error)) || 'unknown error'
      this.track(
        createWidget(widget.TEXT, {
          x: px(CARD_X),
          y: px(40),
          w: px(CARD_WIDTH),
          h: px(200),
          text: `Widget error: ${message}`,
          text_size: px(16),
          color: COLOR.danger,
          align_h: align.LEFT,
          align_v: align.TOP,
          text_style: text_style.WRAP,
        })
      )
    }
  },

  toggleAlarm(alarm) {
    // The widget can sit paused while the app edits the same alarm, so toggle
    // the current stored copy rather than the snapshot this row was drawn from.
    const current = getAlarmById(alarm.id)
    if (!current) {
      this.renderSafely()
      return
    }
    const nextEnabled = !current.enabled
    current.enabled = nextEnabled
    if (nextEnabled) {
      scheduleAlarm(current)
    } else {
      cancelNative(current)
      upsertAlarm(current)
    }
    this.renderSafely()
  },

  render() {
    this.clear()
    const now = new Date()
    const alarmList = getAlarms()
    const rows = orderRows(alarmList, now)
    const nextAlarm = getNextAlarm(alarmList, now)

    // All alarms — enabled and disabled — keep the same generous card height
    // so disabled rows never shrink or jump when toggled.
    const visibleRows = []
    let rowY = LIST_TOP
    for (let i = 0; i < rows.length; i++) {
      if (rowY + ROW_HEIGHT > LIST_BOTTOM) break
      visibleRows.push({ alarm: rows[i].alarm, y: rowY, height: ROW_HEIGHT })
      rowY += ROW_HEIGHT + ROW_GAP
    }

    this.track(
      createWidget(widget.TEXT, {
        x: px(22),
        y: px(COUNTDOWN_LABEL_TOP),
        w: px(240),
        h: px(20),
        text: 'NEXT ALARM',
        text_size: px(15),
        color: COLOR.textDim,
        align_h: align.LEFT,
        align_v: align.CENTER_V,
        text_style: text_style.NONE,
      })
    )

    const countdownText = nextAlarm
      ? formatCountdown(nextAlarm.targetTime, now)
      : (rows.length ? 'No active alarm' : 'No alarms')
    this.track(
      createWidget(widget.BUTTON, {
        x: px(CARD_X),
        y: px(COUNTDOWN_TOP),
        w: px(CARD_WIDTH),
        h: px(COUNTDOWN_HEIGHT),
        radius: px(20),
        normal_color: COLOR.surface,
        press_color: COLOR.surfaceAlt,
        text: countdownText,
        text_size: px(nextAlarm ? 40 : 24),
        color: nextAlarm ? COLOR.text : COLOR.textDim,
        click_func: () => push({ url: 'page/index.page' }),
      })
    )

    // Rendered as a BUTTON: FILL_RECT in a widget context ignores `w` and
    // draws a ~85px stub whatever width is asked for.
    this.track(
      createWidget(widget.BUTTON, {
        x: px(CARD_X),
        y: px(SEPARATOR_TOP),
        w: px(CARD_WIDTH),
        h: px(1),
        radius: px(1),
        normal_color: COLOR.border,
        press_color: COLOR.border,
        text: '',
      })
    )

    this.track(
      createWidget(widget.BUTTON, {
        x: px(CARD_X),
        y: px(ADD_ROW_TOP),
        w: px(CARD_WIDTH),
        h: px(ADD_ROW_HEIGHT),
        radius: px(18),
        normal_color: COLOR.surface,
        press_color: COLOR.surfaceAlt,
        text: '+ New alarm',
        text_size: px(22),
        color: COLOR.primary,
        click_func: () => push({ url: 'page/edit.page', params: 'id=0' }),
      })
    )

    visibleRows.forEach((row) => {
      const alarm = row.alarm
      const currentY = row.y
      const height = row.height
      const isEnabled = Boolean(alarm.enabled)
      const openEdit = () => push({ url: 'page/edit.page', params: `id=${alarm.id}` })

      this.track(
        createWidget(widget.BUTTON, {
          x: px(CARD_X),
          y: px(currentY),
          w: px(CARD_WIDTH),
          h: px(height),
          radius: px(22),
          normal_color: isEnabled ? COLOR.surface : 0x141416,
          press_color: COLOR.surfaceAlt,
          text: '',
          click_func: openEdit,
        })
      )

      const textX = CARD_X + 18
      const textWidth = PILL_X - textX - 12
      const timeWidget = this.track(
        createWidget(widget.TEXT, {
          x: px(textX),
          y: px(currentY + 8),
          w: px(textWidth),
          h: px(42),
          text: formatTime(alarm.hour, alarm.minute),
          text_size: px(36),
          color: isEnabled ? COLOR.text : COLOR.textDim,
          align_h: align.LEFT,
          align_v: align.CENTER_V,
          text_style: text_style.NONE,
        })
      )
      attachSwipeSafeTap(timeWidget, openEdit)

      const subtitle = alarm.smart
        ? `${daysSummary(alarm.days)} · Smart`
        : daysSummary(alarm.days)
      const subtitleWidget = this.track(
        createWidget(widget.TEXT, {
          x: px(textX),
          y: px(currentY + 48),
          w: px(textWidth),
          h: px(24),
          text: subtitle,
          text_size: px(18),
          color: COLOR.textDim,
          align_h: align.LEFT,
          align_v: align.CENTER_V,
          text_style: text_style.NONE,
        })
      )
      attachSwipeSafeTap(subtitleWidget, openEdit)

      const pillY = currentY + Math.floor((height - PILL_HEIGHT) / 2)
      this.track(
        createWidget(widget.BUTTON, {
          x: px(PILL_X),
          y: px(pillY),
          w: px(PILL_WIDTH),
          h: px(PILL_HEIGHT),
          radius: px(PILL_HEIGHT / 2),
          normal_color: isEnabled ? COLOR.primary : COLOR.border,
          press_color: COLOR.primaryDim,
          text: '',
          click_func: () => this.toggleAlarm(alarm),
        })
      )

      const knobInset = Math.floor((PILL_HEIGHT - KNOB_SIZE) / 2)
      this.track(
        createWidget(widget.BUTTON, {
          x: px(isEnabled ? PILL_X + PILL_WIDTH - KNOB_SIZE - knobInset : PILL_X + knobInset),
          y: px(pillY + knobInset),
          w: px(KNOB_SIZE),
          h: px(KNOB_SIZE),
          radius: px(KNOB_SIZE / 2),
          normal_color: 0xffffff,
          press_color: 0xffffff,
          text: '',
          click_func: () => this.toggleAlarm(alarm),
        })
      )
    })

    const hiddenCount = rows.length - visibleRows.length
    if (hiddenCount > 0) {
      const lastRow = visibleRows[visibleRows.length - 1]
      const hiddenY = lastRow ? lastRow.y + lastRow.height + ROW_GAP : LIST_TOP
      this.track(
        createWidget(widget.BUTTON, {
          x: px(CARD_X),
          y: px(hiddenY),
          w: px(CARD_WIDTH),
          h: px(HIDDEN_ROW_HEIGHT),
          radius: px(HIDDEN_ROW_HEIGHT / 2),
          normal_color: COLOR.background,
          press_color: COLOR.surface,
          text: `+${hiddenCount} more`,
          text_size: px(16),
          color: COLOR.textDim,
          click_func: () => push({ url: 'page/index.page' }),
        })
      )
    }
  },
})
