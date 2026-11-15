import { createWidget, widget, align, text_style, event } from '@zos/ui'
import { push, replace } from '@zos/router'
import { px } from '@zos/utils'
import { setScrollMode, SCROLL_MODE_FREE } from '@zos/page'
import { getAlarms, upsertAlarm, scheduleAlarm, cancelNative, APP_VERSION } from '../alarm'
import { COLOR, formatTime, daysSummary, WidgetTracker, isRoundScreen, getCenteredBounds, centerX, getDevice, devicePx, DESIGN_WIDTH } from '../ui'

const ROW_GAP = 12
const CARD_HEIGHT = 84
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
    const isRound = isRoundScreen()
    const device = getDevice()
    const deviceWidth = device.width || DESIGN_WIDTH
    const deviceHeight = device.height || 450


    const alarms = getAlarms()
      .slice()
      .sort((firstAlarm, secondAlarm) => firstAlarm.hour * 60 + firstAlarm.minute - (secondAlarm.hour * 60 + secondAlarm.minute))

    if (alarms.length === 0) {
      const emptyY = isRound ? 120 : 100
      const emptyBounds = getCenteredBounds(emptyY, 80, isRound ? 340 : (deviceWidth - 32))
      this.track(
        createWidget(widget.TEXT, {
          x: devicePx(emptyBounds.x),
          y: px(emptyY),
          w: devicePx(emptyBounds.w),
          h: px(80),
          text: 'No alarms yet.\nTap + to add one.',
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
          text: `⚙ Dev Menu & Logs (v${APP_VERSION})`,
          text_size: px(18),
          color: COLOR.primary,
          click_func: () => {
            push({ url: 'page/diag.page' })
          },
        })
      )
    } else {
      const listTop = isRound ? 84 : 72
      let currentY = listTop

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
            radius: px(20),
            normal_color: alarmCardNormalColor,
            press_color: alarmCardPressColor,
            text: '',
            click_func: onCardClick,
          })
        )

        // Alarm Time Display (Line 1, large bold)
        const alarmTimeText = formatTime(alarm.hour, alarm.minute)
        const alarmTimeWidget = this.track(
          createWidget(widget.TEXT, {
            x: px(cardX + 18),
            y: px(currentY + 12),
            w: px(cardWidth - 110),
            h: px(38),
            text: alarmTimeText,
            text_size: px(36),
            color: alarm.enabled ? COLOR.text : COLOR.textDim,
            align_h: align.LEFT,
            align_v: align.CENTER_V,
            text_style: text_style.NONE,
          })
        )
        try {
          alarmTimeWidget.addEventListener(event.CLICK_DOWN, onCardClick)
        } catch (listenerError) {}

        // Alarm Subtitle Display (Line 2, smaller days/smart summary)
        const alarmSubtitleText = alarm.smart
          ? `${daysSummary(alarm.days)} · Smart`
          : daysSummary(alarm.days)
        const alarmSubtitleWidget = this.track(
          createWidget(widget.TEXT, {
            x: px(cardX + 18),
            y: px(currentY + 50),
            w: px(cardWidth - 110),
            h: px(24),
            text: alarmSubtitleText,
            text_size: px(18),
            color: COLOR.textDim,
            align_h: align.LEFT,
            align_v: align.CENTER_V,
            text_style: text_style.NONE,
          })
        )
        try {
          alarmSubtitleWidget.addEventListener(event.CLICK_DOWN, onCardClick)
        } catch (listenerError) {}

        // Vector Toggle Switch pill background
        const switchW = 64
        const switchH = 38
        const switchR = 19
        const switchX = cardX + cardWidth - switchW - 14
        const switchY = currentY + Math.floor((CARD_HEIGHT - switchH) / 2)
        this.track(
          createWidget(widget.BUTTON, {
            x: devicePx(switchX),
            y: px(switchY),
            w: px(switchW),
            h: px(switchH),
            radius: px(switchR),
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
        const knobX = alarm.enabled ? (switchX + switchW - knobSize - 4) : (switchX + 4)
        const knobY = switchY + 4
        this.track(
          createWidget(widget.BUTTON, {
            x: devicePx(knobX),
            y: px(knobY),
            w: px(knobSize),
            h: px(knobSize),
            radius: px(knobSize / 2),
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
            y: px(switchY),
            w: px(switchW),
            h: px(switchH),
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
      const badgeWidget = this.track(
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
      try {
        badgeWidget.addEventListener(event.CLICK_DOWN, openDiagPage)
      } catch (listenerError) {}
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

    // Floating Action Button (+) rendered on the topmost layer
    const fabSize = 76
    const fabX = isRound ? centerX(fabSize, deviceWidth) : (deviceWidth - fabSize - 20)
    const fabY = isRound ? (deviceHeight - fabSize - 36) : (deviceHeight - fabSize - 20)
    const onAddAlarmClick = () => {
      push({ url: 'page/edit.page', params: 'id=0' })
    }

    this.track(
      createWidget(widget.BUTTON, {
        x: devicePx(fabX),
        y: px(fabY),
        w: px(fabSize),
        h: px(fabSize),
        radius: px(fabSize / 2),
        normal_color: COLOR.primary,
        press_color: COLOR.primaryDim,
        text: '',
        click_func: onAddAlarmClick,
      })
    )

    const fabTextWidget = this.track(
      createWidget(widget.TEXT, {
        x: devicePx(fabX),
        y: px(fabY - 6),
        w: px(fabSize),
        h: px(fabSize),
        text: '+',
        text_size: px(46),
        color: COLOR.background,
        align_h: align.CENTER_H,
        align_v: align.CENTER_V,
        text_style: text_style.NONE,
        click_func: onAddAlarmClick,
      })
    )
    try {
      fabTextWidget.addEventListener(event.CLICK_DOWN, onAddAlarmClick)
    } catch (listenerError) {}
  },

  onDestroy() {
    this.state.tracker.destroy()
  },
})
