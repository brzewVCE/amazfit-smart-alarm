import { createWidget, widget, align, text_style } from '@zos/ui'
import { push, replace } from '@zos/router'
import { px } from '@zos/utils'
import { setScrollMode, SCROLL_MODE_FREE } from '@zos/page'
import { getAlarms, upsertAlarm, scheduleAlarm, cancelNative, APP_VERSION } from '../alarm'
import { COLOR, formatTime, daysSummary, WidgetTracker, isRoundScreen, getCenteredBounds, DESIGN_WIDTH } from '../ui'

const ROW_GAP = 12
const LIST_TOP = 76
const CARD_HEIGHT = 84
const CARD_WIDTH_ROUND = 340
const CARD_WIDTH_RECT = 396
const BOTTOM_SPACER_HEIGHT = 120

function enableFreeScroll() {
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
}

Page({
  state: {
    tracker: new WidgetTracker(),
  },

  onInit() {
    try {
      const app = typeof getApp === 'function' ? getApp() : null
      const globalData = app ? (app.globalData || app._options?.globalData) : null
      if (globalData && globalData.wakeParams) {
        replace({ url: 'page/ring.page' })
        return
      }
    } catch (e) {}
    enableFreeScroll()
  },

  build() {
    try {
      const app = typeof getApp === 'function' ? getApp() : null
      const globalData = app ? (app.globalData || app._options?.globalData) : null
      if (globalData && globalData.wakeParams) {
        return
      }
    } catch (e) {}
    enableFreeScroll()
    this.render()
  },

  onShow() {
    try {
      const app = typeof getApp === 'function' ? getApp() : null
      const globalData = app ? (app.globalData || app._options?.globalData) : null
      if (globalData && globalData.wakeParams) {
        replace({ url: 'page/ring.page' })
        return
      }
    } catch (e) {}
    this.render()
  },

  clear() {
    this.state.tracker.clear()
  },

  track(w) {
    return this.state.tracker.track(w)
  },
  toggleAlarmState(alarm, isEnabled) {
    try {
      alarm.enabled = isEnabled
      if (isEnabled) {
        scheduleAlarm(alarm)
      } else {
        cancelNative(alarm)
        upsertAlarm(alarm)
      }
    } catch (error) {}
  },


  render() {
    this.clear()

    // Title
    this.track(
      createWidget(widget.TEXT, {
        x: px(16),
        y: px(16),
        w: px(196),
        h: px(44),
        text: 'Smart Alarm',
        text_size: px(28),
        color: COLOR.text,
        align_h: align.LEFT,
        align_v: align.CENTER_V,
        text_style: text_style.NONE,
      })
    )

    // Dev Menu entry button in header (fits within 372px on 390px display)
    this.track(
      createWidget(widget.BUTTON, {
        x: px(216),
        y: px(16),
        w: px(156),
        h: px(40),
        radius: px(20),
        normal_color: COLOR.surface,
        press_color: COLOR.surfaceAlt,
        text: '⚙ Dev Menu',
        text_size: px(18),
        color: COLOR.primary,
        click_func: () => {
          push({ url: 'page/diag.page' })
        },
      })
    )

    // Floating Action Button (+) in bottom right
    this.track(
      createWidget(widget.BUTTON, {
        x: px(286),
        y: px(356),
        w: px(88),
        h: px(88),
        radius: px(44),
        normal_color: COLOR.primary,
        press_color: COLOR.primaryDim,
        text: '+',
        text_size: px(48),
        click_func: () => {
          push({ url: 'page/edit.page', params: 'id=0' })
        },
      })
    )

    // Version & Dev badge at bottom left
    this.track(
      createWidget(widget.BUTTON, {
        x: px(16),
        y: px(392),
        w: px(254),
        h: px(38),
        radius: px(19),
        normal_color: COLOR.surface,
        press_color: COLOR.surfaceAlt,
        text: `v${APP_VERSION} · Dev Menu`,
        text_size: px(16),
        color: COLOR.textDim,
        click_func: () => {
          push({ url: 'page/diag.page' })
        },
      })
    )

    const alarms = getAlarms()
      .slice()
      .sort((firstAlarm, secondAlarm) => firstAlarm.hour * 60 + firstAlarm.minute - (secondAlarm.hour * 60 + secondAlarm.minute))

    if (alarms.length === 0) {
      this.track(
        createWidget(widget.TEXT, {
          x: px(24),
          y: px(140),
          w: px(342),
          h: px(90),
          text: 'No alarms yet.\nTap + to add one.',
          text_size: px(26),
          color: COLOR.textDim,
          align_h: align.CENTER_H,
          align_v: align.CENTER_V,
          text_style: text_style.WRAP,
        })
      )

      this.track(
        createWidget(widget.BUTTON, {
          x: px(24),
          y: px(240),
          w: px(342),
          h: px(48),
          radius: px(24),
          normal_color: COLOR.surface,
          press_color: COLOR.surfaceAlt,
          text: `⚙ Dev Menu & Logs (v${APP_VERSION})`,
          text_size: px(18),
          color: COLOR.primary,
          click_func: () => {
            push({ url: 'page/diag.page' })
          },
        })
      )
      return
    }

    const hasRoundScreen = isRoundScreen()
    let currentY = LIST_TOP

    alarms.forEach((alarm) => {
      const cardBounds = getCenteredBounds(
        currentY,
        CARD_HEIGHT,
        hasRoundScreen ? CARD_WIDTH_ROUND : CARD_WIDTH_RECT
      )
      const cardX = cardBounds.x
      const cardWidth = cardBounds.w
      const subtitle = alarm.smart
        ? `${daysSummary(alarm.days)} · Smart`
        : daysSummary(alarm.days)

      // Card Row Button - clicking opens edit screen, stopping before switch
      this.track(
        createWidget(widget.BUTTON, {
          x: px(cardX),
          y: px(currentY),
          w: px(cardWidth - 88),
          h: px(CARD_HEIGHT),
          radius: px(20),
          normal_color: alarm.enabled ? COLOR.surfaceAlt : COLOR.surface,
          press_color: COLOR.border,
          text: `${formatTime(alarm.hour, alarm.minute)}   ${subtitle}`,
          text_size: px(26),
          color: alarm.enabled ? COLOR.text : COLOR.textDim,
          align_h: align.LEFT,
          click_func: () => {
            push({ url: 'page/edit.page', params: `id=${alarm.id}` })
          },
        })
      )

      // Native SLIDE_SWITCH on the right side of the card
      this.track(
        createWidget(widget.SLIDE_SWITCH, {
          x: px(cardX + cardWidth - 84),
          y: px(currentY + Math.floor((CARD_HEIGHT - 40) / 2)),
          w: px(70),
          h: px(40),
          select_bg: 'switch_on.png',
          un_select_bg: 'switch_off.png',
          slide_src: 'switch_knob.png',
          slide_select_x: px(34),
          slide_un_select_x: px(4),
          slide_y: px(4),
          checked: Boolean(alarm.enabled),
          checked_change_func: (_switchWidget, isChecked) => {
            this.toggleAlarmState(alarm, isChecked)
          },
        })
      )

      currentY += CARD_HEIGHT + ROW_GAP
    })

    // Bottom scroll spacer
    this.track(
      createWidget(widget.FILL_RECT, {
        x: px(0),
        y: px(currentY),
        w: px(DESIGN_WIDTH),
        h: px(BOTTOM_SPACER_HEIGHT),
        color: COLOR.background,
      })
    )
  },

  onDestroy() {
    this.state.tracker.destroy()
  },
})
