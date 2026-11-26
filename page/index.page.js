import { createWidget, widget, align, text_style, event } from '@zos/ui'
import { push, replace } from '@zos/router'
import { px } from '@zos/utils'
import { setScrollMode, SCROLL_MODE_FREE } from '@zos/page'
import { getAlarms, upsertAlarm, scheduleAlarm, cancelNative, APP_VERSION } from '../alarm'
import { COLOR, formatTime, daysSummary, WidgetTracker, isRoundScreen, getCenteredBounds, centerX, getDevice, devicePx, DESIGN_WIDTH } from '../ui'

const LIST_SCALE = 2
const ROW_GAP = 12 * LIST_SCALE
const CARD_HEIGHT = 84 * LIST_SCALE
const ADD_ROW_HEIGHT = 60
const BOTTOM_SPACER_HEIGHT = 120 * LIST_SCALE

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
    const isRound = isRoundScreen()
    const device = getDevice()
    const deviceWidth = device.width || DESIGN_WIDTH


    const alarms = getAlarms()
      .slice()
      .sort((firstAlarm, secondAlarm) => firstAlarm.hour * 60 + firstAlarm.minute - (secondAlarm.hour * 60 + secondAlarm.minute))

    const openNewAlarm = () => {
      push({ url: 'page/edit.page', params: 'id=0' })
    }

    // Add-alarm row is the first item of the list content: it can never sit on
    // top of a card and it is reachable without scrolling.
    const listTop = isRound ? 84 : 72
    const addBounds = getCenteredBounds(listTop, ADD_ROW_HEIGHT, isRound ? 360 : (deviceWidth - 32))
    this.track(
      createWidget(widget.BUTTON, {
        x: devicePx(addBounds.x),
        y: px(listTop),
        w: devicePx(addBounds.w),
        h: px(ADD_ROW_HEIGHT),
        radius: px(18),
        normal_color: COLOR.surface,
        press_color: COLOR.surfaceAlt,
        text: '+ New alarm',
        text_size: px(26),
        color: COLOR.primary,
        click_func: openNewAlarm,
      })
    )
    let currentY = listTop + ADD_ROW_HEIGHT + ROW_GAP

    if (alarms.length === 0) {
      const emptyY = currentY + 24
      const emptyBounds = getCenteredBounds(emptyY, 80, isRound ? 340 : (deviceWidth - 32))
      this.track(
        createWidget(widget.TEXT, {
          x: devicePx(emptyBounds.x),
          y: px(emptyY),
          w: devicePx(emptyBounds.w),
          h: px(80),
          text: 'No alarms yet.',
          text_size: px(26),
          color: COLOR.textDim,
          align_h: align.CENTER_H,
          align_v: align.CENTER_V,
          text_style: text_style.WRAP,
        })
      )

      const diagBtnY = emptyY + 90
      const diagBtnBounds = getCenteredBounds(diagBtnY, 48, isRound ? 320 : (deviceWidth - 48))
      this.track(
        createWidget(widget.BUTTON, {
          x: devicePx(diagBtnBounds.x),
          y: px(diagBtnY),
          w: devicePx(diagBtnBounds.w),
          h: px(48),
          radius: px(24),
          normal_color: COLOR.surface,
          press_color: COLOR.surfaceAlt,
          text: `Dev Menu & Logs (v${APP_VERSION})`,
          text_size: px(18),
          color: COLOR.primary,
          click_func: () => {
            push({ url: 'page/diag.page' })
          },
        })
      )
    } else {
      alarms.forEach((alarm, alarmIndex) => {
        const cardBounds = getCenteredBounds(
          currentY,
          CARD_HEIGHT,
          isRound ? 360 : (deviceWidth - 32)
        )
        const cardX = cardBounds.x
        const cardWidth = cardBounds.w
        const isEvenRowIndex = alarmIndex % 2 === 0
        const alarmCardNormalColor = alarm.enabled
          ? (isEvenRowIndex ? 0x2c2c34 : 0x222228)
          : (isEvenRowIndex ? 0x1c1c20 : 0x141418)
        const alarmCardPressColor = 0x3a3a44
        const onCardClick = () => {
          push({ url: 'page/edit.page', params: `id=${alarm.id}` })
        }

        // Full Card Button background spanning entire card width
        this.track(
          createWidget(widget.BUTTON, {
            x: devicePx(cardX),
            y: px(currentY),
            w: devicePx(cardWidth),
            h: px(CARD_HEIGHT),
            radius: px(20 * LIST_SCALE),
            normal_color: alarmCardNormalColor,
            press_color: alarmCardPressColor,
            text: '',
            click_func: onCardClick,
          })
        )

        // Alarm Time Display (Line 1, large bold). The text sits above the
        // card button and swallows touches, so it needs its own tap handler.
        // CLICK_UP (not CLICK_DOWN) only fires once the framework has decided
        // the gesture is a tap, so dragging over the text scrolls the list.
        const alarmTimeText = formatTime(alarm.hour, alarm.minute)
        const alarmTimeWidget = this.track(
          createWidget(widget.TEXT, {
            x: devicePx(cardX) + px(18 * LIST_SCALE),
            y: px(currentY + 12 * LIST_SCALE),
            w: devicePx(cardWidth) - px(130),
            h: px(38 * LIST_SCALE),
            text: alarmTimeText,
            text_size: px(36 * LIST_SCALE),
            color: alarm.enabled ? COLOR.text : COLOR.textDim,
            align_h: align.LEFT,
            align_v: align.CENTER_V,
            text_style: text_style.NONE,
            click_func: onCardClick,
          })
        )
        try {
          alarmTimeWidget.addEventListener(event.CLICK_UP, onCardClick)
        } catch (listenerError) {}

        // Alarm Subtitle Display (Line 2, smaller days/smart summary)
        const alarmSubtitleText = alarm.smart
          ? `${daysSummary(alarm.days)} · Smart`
          : daysSummary(alarm.days)
        const alarmSubtitleWidget = this.track(
          createWidget(widget.TEXT, {
            x: devicePx(cardX) + px(18 * LIST_SCALE),
            y: px(currentY + 50 * LIST_SCALE),
            w: devicePx(cardWidth) - px(130),
            h: px(24 * LIST_SCALE),
            text: alarmSubtitleText,
            text_size: px(18 * LIST_SCALE),
            color: COLOR.textDim,
            align_h: align.LEFT,
            align_v: align.CENTER_V,
            text_style: text_style.NONE,
            click_func: onCardClick,
          })
        )
        try {
          alarmSubtitleWidget.addEventListener(event.CLICK_UP, onCardClick)
        } catch (listenerError) {}

        // Vector Toggle Switch pill background
        const switchW = 64
        const switchH = 38
        const switchR = 19
        const switchX = devicePx(cardX) + devicePx(cardWidth) - devicePx(switchW) - px(20)
        const switchY = px(currentY) + Math.floor((px(CARD_HEIGHT) - devicePx(switchH)) / 2)
        this.track(
          createWidget(widget.BUTTON, {
            x: devicePx(switchX),
            y: devicePx(switchY),
            w: devicePx(switchW),
            h: devicePx(switchH),
            radius: devicePx(switchR),
            normal_color: alarm.enabled ? COLOR.primary : COLOR.border,
            press_color: COLOR.primaryDim,
            text: '',
            click_func: () => {
              this.toggleAlarmState(alarm, !alarm.enabled)
              this.render()
            },
          })
        )

        // Switch knob (white circle)
        const knobSize = 30
        const knobX = alarm.enabled
          ? (switchX + devicePx(switchW) - devicePx(knobSize) - devicePx(4))
          : (switchX + devicePx(4))
        const knobY = switchY + devicePx(4)
        this.track(
          createWidget(widget.BUTTON, {
            x: devicePx(knobX),
            y: devicePx(knobY),
            w: devicePx(knobSize),
            h: devicePx(knobSize),
            radius: devicePx(knobSize / 2),
            normal_color: 0xffffff,
            press_color: 0xffffff,
            text: '',
            click_func: () => {
              this.toggleAlarmState(alarm, !alarm.enabled)
              this.render()
            },
          })
        )

        // Native SLIDE_SWITCH widget
        this.track(
          createWidget(widget.SLIDE_SWITCH, {
            x: devicePx(switchX),
            y: devicePx(switchY),
            w: devicePx(switchW),
            h: devicePx(switchH),
            select_bg: 'switch_on.png',
            un_select_bg: 'switch_off.png',
            slide_src: 'switch_knob.png',
            slide_select_x: 30,
            slide_un_select_x: 4,
            checked: Boolean(alarm.enabled),
            checked_change_func: (_switchWidget, isChecked) => {
              this.toggleAlarmState(alarm, isChecked)
              this.render()
            },
          })
        )
        currentY += CARD_HEIGHT + ROW_GAP
      })

      // Version & Dev badge at bottom of list
      const badgeW = 220
      const badgeX = centerX(badgeW, deviceWidth)
      let isNavigatingToDiag = false
      const openDiagPage = () => {
        if (isNavigatingToDiag) return
        isNavigatingToDiag = true
        push({ url: 'page/diag.page' })
      }
      this.track(
        createWidget(widget.BUTTON, {
          x: devicePx(badgeX),
          y: px(currentY + 16),
          w: px(badgeW),
          h: px(36),
          radius: px(18),
          normal_color: COLOR.surface,
          press_color: COLOR.surfaceAlt,
          text: `v${APP_VERSION} · Dev Menu`,
          text_size: px(16),
          color: COLOR.textDim,
          click_func: openDiagPage,
        })
      )
      currentY += 36 + 24

      // Bottom scroll spacer
      this.track(
        createWidget(widget.FILL_RECT, {
          x: px(0),
          y: px(currentY),
          w: devicePx(deviceWidth),
          h: px(BOTTOM_SPACER_HEIGHT),
          color: COLOR.background,
        })
      )
    }
  },

  onDestroy() {
    this.state.tracker.destroy()
  },
})
