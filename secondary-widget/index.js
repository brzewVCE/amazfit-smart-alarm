import { createWidget, widget, align, text_style } from '@zos/ui'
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
// is a compact, static mirror of the alarm list: a countdown, alarm rows and an
// add row. Tapping a row edits it, tapping its pill toggles it.
const ROW_GAP = 8
const LIST_TOP = 176
const LIST_BOTTOM = 416
const ROW_HEIGHT_ENABLED = 70
const ROW_HEIGHT_DISABLED = 42
const HIDDEN_ROW_HEIGHT = 24
const ROW_WIDTH = 310
const PILL_WIDTH = 40
const PILL_HEIGHT = 22
const PILL_X = 374 - PILL_WIDTH
const COUNTDOWN_TOP = 36
const COUNTDOWN_HEIGHT = 64
const SEPARATOR_TOP = COUNTDOWN_TOP + COUNTDOWN_HEIGHT + 10
const ADD_ROW_TOP = SEPARATOR_TOP + 14

function rowHeight(alarm) {
  return alarm.enabled ? ROW_HEIGHT_ENABLED : ROW_HEIGHT_DISABLED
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
          x: px(16),
          y: px(40),
          w: px(358),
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

    // Enabled alarms get taller, brighter cards; disabled ones stay compact so
    // more alarms fit without scrolling.
    const visibleRows = []
    let rowY = LIST_TOP
    for (let i = 0; i < rows.length; i++) {
      const height = rowHeight(rows[i].alarm)
      if (rowY + height > LIST_BOTTOM) break
      visibleRows.push({ alarm: rows[i].alarm, y: rowY, height })
      rowY += height + ROW_GAP
    }

    this.track(
      createWidget(widget.TEXT, {
        x: px(24),
        y: px(20),
        w: px(240),
        h: px(20),
        text: 'NEXT ALARM',
        text_size: px(16),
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
        x: px(16),
        y: px(COUNTDOWN_TOP),
        w: px(358),
        h: px(COUNTDOWN_HEIGHT),
        radius: px(20),
        normal_color: COLOR.surface,
        press_color: COLOR.surfaceAlt,
        text: countdownText,
        text_size: px(nextAlarm ? 40 : 24),
        // Same white-on-neutral treatment as the alarm time rows: the countdown
        // is a value readout, not an accent action.
        color: nextAlarm ? COLOR.text : COLOR.textDim,
        click_func: () => push({ url: 'page/index.page' }),
      })
    )

    // Rendered as a BUTTON: FILL_RECT in a widget context ignores `w` and
    // draws a ~85px stub whatever width is asked for.
    this.track(
      createWidget(widget.BUTTON, {
        x: px(16),
        y: px(SEPARATOR_TOP),
        w: px(358),
        h: px(2),
        radius: px(1),
        normal_color: 0xffffff,
        press_color: 0xffffff,
        text: '',
      })
    )

    this.track(
      createWidget(widget.BUTTON, {
        x: px(16),
        y: px(ADD_ROW_TOP),
        w: px(358),
        h: px(44),
        radius: px(16),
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
      const rowY = row.y
      const height = row.height
      const isEnabled = Boolean(alarm.enabled)

      this.track(
        createWidget(widget.BUTTON, {
          x: px(16),
          y: px(rowY),
          w: px(ROW_WIDTH),
          h: px(height),
          radius: px(isEnabled ? 20 : 14),
          normal_color: isEnabled ? 0x2c2c34 : 0x141418,
          press_color: isEnabled ? 0x3a3a44 : 0x32323a,
          text: `${formatTime(alarm.hour, alarm.minute)} · ${daysSummary(alarm.days)}`,
          text_size: px(isEnabled ? 24 : 19),
          color: isEnabled ? COLOR.text : COLOR.textDim,
          click_func: () => push({ url: 'page/edit.page', params: `id=${alarm.id}` }),
        })
      )

      const pillY = rowY + Math.floor((height - PILL_HEIGHT) / 2)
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

      const knobSize = 16
      this.track(
        createWidget(widget.BUTTON, {
          x: px(isEnabled ? PILL_X + PILL_WIDTH - knobSize - 3 : PILL_X + 3),
          y: px(pillY + 3),
          w: px(knobSize),
          h: px(knobSize),
          radius: px(knobSize / 2),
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
          x: px(16),
          y: px(hiddenY),
          w: px(358),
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
