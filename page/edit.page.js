import { createWidget, widget, align, text_style, prop } from '@zos/ui'
import { back } from '@zos/router'
import { px } from '@zos/utils'
import { setScrollMode, scrollTo, SCROLL_MODE_FREE } from '@zos/page'
import { onGesture, offGesture, GESTURE_RIGHT } from '@zos/interaction'
import {
  getAlarmById,
  createDraftAlarm,
  removeAlarm,
  nextAlarmId,
  upsertAlarm,
  scheduleAlarm,
  cancelNative,
  logEvent,
  WEEKDAYS,
  SMART_WINDOWS,
  SNOOZE_OPTIONS,
  DEFAULT_SNOOZE_MINUTES,
} from '../alarm'
import { COLOR, formatTime, WidgetTracker, getCenteredBounds, getSafeWidth, centerX, isRoundScreen, getDevice, DESIGN_WIDTH } from '../ui'
import { getCaptcha, getAvailableCaptchas } from '../captcha'

function parseParams(params) {
  if (!params) return {}
  if (typeof params === 'object') return params
  if (typeof params === 'string') {
    try {
      const obj = JSON.parse(params)
      if (typeof obj === 'object' && obj !== null) return obj
    } catch (e) {}
    const out = {}
    params.split('&').forEach((pair) => {
      const [k, v] = pair.split('=')
      if (k) out[k] = v
    })
    return out
  }
  return {}
}


Page({
  state: {
    alarm: null,
    isNew: true,
    mode: 'settings', // 'settings' | 'time' | 'captcha' | 'smart' | 'snooze'
    tempHour: 0,
    tempMinute: 0,
    timeEditField: 'hour', // 'hour' | 'minute'
    hourWidget: null,
    minWidget: null,
    tracker: new WidgetTracker(),
  },

  onInit(paramsStr) {
    this._isDestroyed = false
    this._isExiting = false
    this.state.mode = 'settings'
    this.state.timeEditField = 'hour'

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

    const { id } = parseParams(paramsStr)
    const numId = Number(id) || 0

    if (numId) {
      const existing = getAlarmById(numId)
      this.state.alarm = existing || createDraftAlarm()
      this.state.isNew = !existing
    } else {
      this.state.alarm = createDraftAlarm()
      this.state.isNew = true
    }

    try {
      if (typeof onGesture === 'function') {
        const targetRightGesture = typeof GESTURE_RIGHT !== 'undefined' ? GESTURE_RIGHT : 4
        this._gestureCallback = (gestureEvent) => {
          try {
            if (this._isDestroyed || this._isExiting || !this.state) {
              return false
            }
            if (gestureEvent === targetRightGesture) {
              if (this.state.mode !== 'settings') {
                this.setMode('settings')
                return true
              }
              this._isExiting = true
              back()
              return true
            }
            return false
          } catch (callbackError) {
            return false
          }
        }
        onGesture({ callback: this._gestureCallback })
      }
    } catch (gestureError) {}
  },

  build() {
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
    this.resetViewport()
    this.render()
  },

  resetViewport() {
    try {
      scrollTo({ y: 0, animated: false })
    } catch (firstError) {
      try {
        scrollTo({ y: 0 })
      } catch (fallbackError) {}
    }
  },

  setMode(nextMode) {
    this.resetViewport()
    this.state.mode = nextMode
    this.render()
  },

  /**
   * Renders a native Zepp OS title bar respecting round and rectangular displays.
   */
  renderHeader(y, title) {
    const isRound = isRoundScreen()
    const headerHeight = 44
    const titleBounds = getCenteredBounds(y, headerHeight, isRound ? 320 : 380)

    this.track(
      createWidget(widget.TEXT, {
        x: px(titleBounds.x),
        y: px(y),
        w: px(titleBounds.w),
        h: px(headerHeight),
        text: title,
        text_size: px(26),
        color: COLOR.textDim,
        align_h: isRound ? align.CENTER_H : align.LEFT,
        align_v: align.CENTER_V,
      })
    )

    return headerHeight
  },
  handleKeypadDigit(digit) {
    if (this.state.timeEditField === 'hour') {
      const nextHour = this.state.tempHour * 10 + digit
      if (nextHour <= 23 && this.state.tempHour > 0) {
        this.state.tempHour = nextHour
        this.state.timeEditField = 'minute'
      } else if (digit >= 3) {
        this.state.tempHour = digit
        this.state.timeEditField = 'minute'
      } else {
        this.state.tempHour = digit
      }
    } else {
      const nextMinute = (this.state.tempMinute * 10 + digit) % 100
      this.state.tempMinute = nextMinute > 59 ? digit : nextMinute
    }
    this.render()
  },

  handleKeypadClear() {
    if (this.state.timeEditField === 'hour') {
      this.state.tempHour = Math.floor(this.state.tempHour / 10)
    } else {
      this.state.tempMinute = Math.floor(this.state.tempMinute / 10)
    }
    this.render()
  },

  commitTimeSelection() {
    this.state.alarm.hour = this.state.tempHour
    this.state.alarm.minute = this.state.tempMinute
    this.setMode('settings')
  },
  getCardBounds() {
    const isRound = isRoundScreen()
    const deviceWidth = getDevice().width || DESIGN_WIDTH
    const w = isRound ? 360 : (deviceWidth - 32)
    const x = centerX(w, deviceWidth)
    return { x, w }
  },

  renderRadioList(y, optionList, selectedOptionKey, onSelect) {
    if (!Array.isArray(optionList) || optionList.length === 0) return 0
    const cardBounds = this.getCardBounds()
    const cardX = cardBounds.x
    const cardWidth = cardBounds.w
    const rowHeight = 60
    const rowGap = 10
    let currentY = y

    optionList.forEach((option) => {
      const isSelected = option.optionKey !== undefined && option.optionKey === selectedOptionKey

      // Row Button
      this.track(
        createWidget(widget.BUTTON, {
          x: px(cardX),
          y: px(currentY),
          w: px(cardWidth),
          h: px(rowHeight),
          radius: px(16),
          normal_color: isSelected ? COLOR.surfaceAlt : COLOR.surface,
          press_color: COLOR.border,
          text: option.label,
          text_size: px(26),
          color: isSelected ? COLOR.text : COLOR.textDim,
          align_h: align.CENTER_H,
          click_func: () => {
            onSelect(option.optionKey)
            this.render()
          },
        })
      )

      // Outer radio circle
      this.track(
        createWidget(widget.FILL_RECT, {
          x: px(cardX + 16),
          y: px(currentY + Math.floor((rowHeight - 24) / 2)),
          w: px(24),
          h: px(24),
          radius: px(12),
          color: isSelected ? COLOR.primary : COLOR.border,
        })
      )

      // Inner radio dot if selected
      if (isSelected) {
        this.track(
          createWidget(widget.FILL_RECT, {
            x: px(cardX + 22),
            y: px(currentY + Math.floor((rowHeight - 12) / 2)),
            w: px(12),
            h: px(12),
            radius: px(6),
            color: COLOR.text,
          })
        )
      }

      currentY += rowHeight + rowGap
    })

    return currentY - y
  },


  clear() {
    this.state.tracker.clear()
    this.state.hourWidget = null
    this.state.minWidget = null
  },

  track(w) {
    return this.state.tracker.track(w)
  },

  render() {
    this.clear()

    if (this.state.mode === 'time') {
      this.renderTimePicker()
    } else if (this.state.mode === 'captcha') {
      this.renderCaptchaMenu()
    } else if (this.state.mode === 'smart') {
      this.renderSmartWakeMenu()
    } else if (this.state.mode === 'snooze') {
      this.renderSnoozeMenu()
    } else {
      this.renderSettings()
    }
  },

  setTempHour(h) {
    this.state.tempHour = ((h % 24) + 24) % 24
    this.render()
  },

  setTempMinute(m) {
    this.state.tempMinute = ((m % 60) + 60) % 60
    this.render()
  },

  renderTimePicker() {
    const pad = (n) => String(n).padStart(2, '0')
    const isRound = isRoundScreen()
    const deviceWidth = getDevice().width || DESIGN_WIDTH
    let y = isRound ? 64 : 56

    y += this.renderHeader(y, 'Set Time') + 12

    // Digital display of Hour and Minute
    const displayBtnW = 140
    const colonW = 40
    const totalDisplayW = 2 * displayBtnW + colonW
    const displayStartX = centerX(totalDisplayW, deviceWidth)

    this.state.hourWidget = this.track(
      createWidget(widget.BUTTON, {
        x: px(displayStartX),
        y: px(y),
        w: px(displayBtnW),
        h: px(76),
        radius: px(18),
        normal_color: this.state.timeEditField === 'hour' ? COLOR.primaryDim : COLOR.surfaceAlt,
        press_color: COLOR.border,
        text: pad(this.state.tempHour),
        text_size: px(52),
        click_func: () => {
          this.state.timeEditField = 'hour'
          this.render()
        },
      })
    )

    // Colon separator
    this.track(
      createWidget(widget.TEXT, {
        x: px(displayStartX + displayBtnW),
        y: px(y),
        w: px(colonW),
        h: px(76),
        text: ':',
        text_size: px(48),
        color: COLOR.primary,
        align_h: align.CENTER_H,
        align_v: align.CENTER_V,
      })
    )

    // Minute Display Button
    this.state.minWidget = this.track(
      createWidget(widget.BUTTON, {
        x: px(displayStartX + displayBtnW + colonW),
        y: px(y),
        w: px(displayBtnW),
        h: px(76),
        radius: px(18),
        normal_color: this.state.timeEditField === 'minute' ? COLOR.primaryDim : COLOR.surfaceAlt,
        press_color: COLOR.border,
        text: pad(this.state.tempMinute),
        text_size: px(52),
        click_func: () => {
          this.state.timeEditField = 'minute'
          this.render()
        },
      })
    )
    y += 76 + 10

    // Quick minute presets (:00, :15, :30, :45)
    const presets = [
      { label: ':00', val: 0 },
      { label: ':15', val: 15 },
      { label: ':30', val: 30 },
      { label: ':45', val: 45 },
    ]
    const preW = 86
    const preGap = 8
    const totalPreW = 4 * preW + 3 * preGap
    const preStartX = centerX(totalPreW, deviceWidth)
    presets.forEach((p, i) => {
      this.track(
        createWidget(widget.BUTTON, {
          x: px(preStartX + i * (preW + preGap)),
          y: px(y),
          w: px(preW),
          h: px(44),
          radius: px(14),
          normal_color: COLOR.surface,
          press_color: COLOR.primaryDim,
          text: p.label,
          text_size: px(22),
          click_func: () => this.setTempMinute(p.val),
        })
      )
    })
    y += 44 + 12

    // Unified Digit Pad 3x4: [1][2][3], [4][5][6], [7][8][9], [C][0][OK]
    const keypadRowList = [
      ['1', '2', '3'],
      ['4', '5', '6'],
      ['7', '8', '9'],
      ['C', '0', 'OK'],
    ]
    const keyWidth = 110
    const keyHeight = 48
    const keyGap = 10
    const totalKeypadW = 3 * keyWidth + 2 * keyGap
    const keypadStartX = centerX(totalKeypadW, deviceWidth)

    keypadRowList.forEach((row) => {
      row.forEach((keyLabel, colIndex) => {
        const keyX = keypadStartX + colIndex * (keyWidth + keyGap)
        const isConfirmKey = keyLabel === 'OK'
        const isClearKey = keyLabel === 'C'
        const normalColor = isConfirmKey ? COLOR.primary : COLOR.surfaceAlt
        const pressColor = isConfirmKey ? COLOR.primaryDim : COLOR.border

        this.track(
          createWidget(widget.BUTTON, {
            x: px(keyX),
            y: px(y),
            w: px(keyWidth),
            h: px(keyHeight),
            radius: px(14),
            normal_color: normalColor,
            press_color: pressColor,
            text: keyLabel,
            text_size: px(24),
            color: isConfirmKey ? COLOR.background : COLOR.text,
            click_func: () => {
              if (isConfirmKey) {
                this.commitTimeSelection()
              } else if (isClearKey) {
                this.handleKeypadClear()
              } else {
                this.handleKeypadDigit(Number(keyLabel))
              }
            },
          })
        )
      })
      y += keyHeight + 8
    })
    y += 10

    // Action Buttons: Cancel and Confirm
    const actionW = 170
    const actionGap = 12
    const totalActionW = 2 * actionW + actionGap
    const actionStartX = centerX(totalActionW, deviceWidth)

    // Cancel Button
    this.track(
      createWidget(widget.BUTTON, {
        x: px(actionStartX),
        y: px(y),
        w: px(actionW),
        h: px(58),
        radius: px(18),
        normal_color: COLOR.surface,
        press_color: COLOR.border,
        text: 'Cancel',
        text_size: px(26),
        click_func: () => {
          this.setMode('settings')
        },
      })
    )

    // Confirm Button
    this.track(
      createWidget(widget.BUTTON, {
        x: px(actionStartX + actionW + actionGap),
        y: px(y),
        w: px(actionW),
        h: px(58),
        radius: px(18),
        normal_color: COLOR.primary,
        press_color: COLOR.primaryDim,
        text: 'Confirm',
        text_size: px(26),
        color: COLOR.background,
        click_func: () => {
          this.commitTimeSelection()
        },
      })
    )
    y += 58 + 18

    // Bottom scroll padding spacer using FILL_RECT
    this.track(
      createWidget(widget.FILL_RECT, {
        x: px(0),
        y: px(y),
        w: px(deviceWidth),
        h: px(120),
        color: COLOR.background,
      })
    )
  },

  setEnabled(checked) {
    this.state.alarm.enabled = checked
  },

  toggleDay(bitIndex) {
    this.state.alarm.days ^= 1 << bitIndex
    this.render()
  },

  setSmart(checked) {
    this.state.alarm.smart = checked
    this.render()
  },

  /** Renders a standard Save button with safe bounds. Returns the height used. */
  renderSaveButton(y, h = 58, w = null) {
    const cardBounds = this.getCardBounds()
    const finalW = w != null ? w : cardBounds.w
    const finalX = centerX(finalW, getDevice().width || DESIGN_WIDTH)
    this.track(
      createWidget(widget.BUTTON, {
        x: px(finalX),
        y: px(y),
        w: px(finalW),
        h: px(h),
        radius: px(20),
        normal_color: COLOR.primary,
        press_color: COLOR.primaryDim,
        text: 'Save',
        text_size: px(28),
        click_func: () => this.saveAndExit(),
      })
    )
    return h
  },

  /** A label + native SLIDE_SWITCH row with responsive bounds. Returns row height used. */
  renderSwitchRow(y, labelText, checked, onChange) {
    const h = 50
    const cardBounds = this.getCardBounds()
    const switchW = 64
    const switchH = 38
    const switchR = 19
    const switchX = cardBounds.x + cardBounds.w - switchW - 8
    const switchY = y + Math.floor((h - switchH) / 2)
    const labelW = cardBounds.w - switchW - 16

    this.track(
      createWidget(widget.TEXT, {
        x: px(cardBounds.x + 8),
        y: px(y),
        w: px(labelW),
        h: px(h),
        text: labelText,
        text_size: px(24),
        color: COLOR.text,
        align_h: align.LEFT,
        align_v: align.CENTER_V,
        text_style: text_style.NONE,
      })
    )

    // Vector switch pill
    this.track(
      createWidget(widget.BUTTON, {
        x: px(switchX),
        y: px(switchY),
        w: px(switchW),
        h: px(switchH),
        radius: px(switchR),
        normal_color: checked ? COLOR.primary : COLOR.border,
        press_color: COLOR.primaryDim,
        text: '',
        click_func: () => onChange(!checked),
      })
    )

    // White knob circle
    const knobSize = 30
    const knobX = checked ? (switchX + switchW - knobSize - 4) : (switchX + 4)
    const knobY = switchY + 4
    this.track(
      createWidget(widget.BUTTON, {
        x: px(knobX),
        y: px(knobY),
        w: px(knobSize),
        h: px(knobSize),
        radius: px(knobSize / 2),
        normal_color: 0xffffff,
        press_color: 0xffffff,
        text: '',
        click_func: () => onChange(!checked),
      })
    )

    // Native SLIDE_SWITCH
    this.track(
      createWidget(widget.SLIDE_SWITCH, {
        x: px(switchX),
        y: px(switchY),
        w: px(switchW),
        h: px(switchH),
        select_bg: 'switch_on.png',
        un_select_bg: 'switch_off.png',
        slide_src: 'switch_knob.png',
        slide_select_x: 34,
        slide_un_select_x: 4,
        slide_y: 4,
        checked,
        checked_change_func: (_widget, isChecked) => onChange(isChecked),
      })
    )
    return h
  },

  cycleSmartWindow() {
    const alarm = this.state.alarm
    const idx = SMART_WINDOWS.indexOf(alarm.smartWindow)
    alarm.smartWindow = SMART_WINDOWS[(idx + 1) % SMART_WINDOWS.length]
    this.render()
  },

  cycleSnooze() {
    const alarm = this.state.alarm
    if (!alarm.snoozeMinutes) alarm.snoozeMinutes = DEFAULT_SNOOZE_MINUTES
    const idx = SNOOZE_OPTIONS.indexOf(alarm.snoozeMinutes)
    alarm.snoozeMinutes = SNOOZE_OPTIONS[(idx + 1) % SNOOZE_OPTIONS.length]
    this.render()
  },

  saveAndExit() {
    const alarm = this.state.alarm
    if (this.state.isNew) {
      alarm.id = nextAlarmId()
    }
    if (alarm.enabled) {
      scheduleAlarm(alarm)
    } else {
      cancelNative(alarm)
      upsertAlarm(alarm)
    }
    logEvent('ALARM_SAVE', {
      id: alarm.id,
      time: `${alarm.hour}:${alarm.minute}`,
      enabled: alarm.enabled,
      isNew: this.state.isNew,
    })
    back()
  },

  deleteAndExit() {
    const alarm = this.state.alarm
    logEvent('ALARM_DELETE', { id: alarm.id })
    cancelNative(alarm)
    removeAlarm(alarm.id)
    back()
  },

  renderCaptchaMenu() {
    const alarm = this.state.alarm
    if (!alarm.captcha) {
      alarm.captcha = { type: 'zombie', steps: 30, timeoutSec: 180 }
    }
    const currentStrategy = getCaptcha(alarm.captcha.type)
    const available = getAvailableCaptchas()

    const isRound = isRoundScreen()
    let y = isRound ? 84 : 56
    y += this.renderHeader(y, 'CAPTCHA Menu')
    y += 20

    const strategyOptionList = available.map((strategy) => ({
      label: strategy.label,
      optionKey: strategy.id,
    }))
    y += this.renderRadioList(y, strategyOptionList, alarm.captcha.type, (selectedId) => {
      alarm.captcha.type = selectedId
    }) + 10

    // Delegate rendering specific configuration controls to the active strategy
    if (currentStrategy && currentStrategy.renderSettings) {
      const nextY = currentStrategy.renderSettings(this, alarm.captcha, () => this.render(), y)
      if (typeof nextY === 'number') {
        y = nextY
      } else {
        y += 280
      }
    }

    // Done button at bottom
    const doneBounds = getCenteredBounds(y, 64, 384)
    this.track(
      createWidget(widget.BUTTON, {
        x: px(doneBounds.x),
        y: px(y),
        w: px(doneBounds.w),
        h: px(64),
        radius: px(20),
        normal_color: COLOR.primary,
        press_color: COLOR.primaryDim,
        text: 'Done',
        text_size: px(28),
        click_func: () => {
          this.setMode('settings')
        },
      })
    )
    y += 64 + 18

    // Bottom scroll padding spacer using FILL_RECT
    this.track(
      createWidget(widget.FILL_RECT, {
        x: px(0),
        y: px(y),
        w: px(DESIGN_WIDTH),
        h: px(150),
        color: COLOR.background,
      })
    )
  },

  renderSmartWakeMenu() {
    const alarm = this.state.alarm

    const isRound = isRoundScreen()
    let y = isRound ? 84 : 56
    y += this.renderHeader(y, 'Wake Mode')
    y += 20

    // Smart Wake toggle switch
    y += this.renderSwitchRow(y, 'Smart Wake', alarm.smart, (checked) => {
      this.setSmart(checked)
    })
    y += 20

    if (alarm.smart) {
      // Section label
      this.track(
        createWidget(widget.TEXT, {
          x: px(24),
          y: px(y),
          w: px(384),
          h: px(32),
          text: 'Wake window before alarm:',
          text_size: px(24),
          color: COLOR.textDim,
          align_h: align.LEFT,
          align_v: align.CENTER_V,
        })
      )
      y += 32 + 14

      const smartWindowOptionList = SMART_WINDOWS.map((win) => ({
        label: `${win} min`,
        optionKey: win,
      }))
      y += this.renderRadioList(y, smartWindowOptionList, alarm.smartWindow, (selectedWin) => {
        alarm.smartWindow = selectedWin
      }) + 10
      // Explanatory description
      const descH = 160
      this.track(
        createWidget(widget.TEXT, {
          x: px(24),
          y: px(y),
          w: px(384),
          h: px(descH),
          text: `Monitors light sleep within ${alarm.smartWindow} min before alarm time to wake you up gently at the optimal moment.`,
          text_size: px(22),
          color: COLOR.textDim,
          align_h: align.CENTER_H,
          align_v: align.TOP,
          text_style: text_style.WRAP,
        })
      )
      y += descH + 24
    } else {
      // Off state explanation - generous height and top-aligned so it never gets clipped
      const textH = 240
      this.track(
        createWidget(widget.TEXT, {
          x: px(24),
          y: px(y),
          w: px(384),
          h: px(textH),
          text: 'Smart Wake is disabled.\n\nAlarm will ring exactly at the scheduled time.',
          text_size: px(24),
          color: COLOR.textDim,
          align_h: align.CENTER_H,
          align_v: align.TOP,
          text_style: text_style.WRAP,
        })
      )
      y += textH + 28
    }

    // Done button at bottom
    const doneBounds = getCenteredBounds(y, 64, 384)
    this.track(
      createWidget(widget.BUTTON, {
        x: px(doneBounds.x),
        y: px(y),
        w: px(doneBounds.w),
        h: px(64),
        radius: px(20),
        normal_color: COLOR.primary,
        press_color: COLOR.primaryDim,
        text: 'Done',
        text_size: px(28),
        click_func: () => {
          this.setMode('settings')
        },
      })
    )
    y += 64 + 18

    // Bottom scroll padding spacer using FILL_RECT
    this.track(
      createWidget(widget.FILL_RECT, {
        x: px(0),
        y: px(y),
        w: px(DESIGN_WIDTH),
        h: px(150),
        color: COLOR.background,
      })
    )
  },

  renderSnoozeMenu() {
    const alarm = this.state.alarm
    const isSnoozeOn = alarm.snooze !== false

    const isRound = isRoundScreen()
    let y = isRound ? 84 : 56
    y += this.renderHeader(y, 'Snooze')
    y += 20

    // Snooze toggle switch
    y += this.renderSwitchRow(y, 'Enable Snooze', isSnoozeOn, (checked) => {
      alarm.snooze = checked
      this.render()
    })
    y += 20

    if (isSnoozeOn) {
      const currentMin = alarm.snoozeMinutes || DEFAULT_SNOOZE_MINUTES

      // Section label
      this.track(
        createWidget(widget.TEXT, {
          x: px(24),
          y: px(y),
          w: px(384),
          h: px(32),
          text: 'Snooze duration:',
          text_size: px(24),
          color: COLOR.textDim,
          align_h: align.LEFT,
          align_v: align.CENTER_V,
        })
      )
      y += 32 + 14

      const snoozeOptionList = SNOOZE_OPTIONS.map((min) => ({
        label: `${min} min`,
        optionKey: min,
      }))
      y += this.renderRadioList(y, snoozeOptionList, currentMin, (selectedMin) => {
        alarm.snoozeMinutes = selectedMin
      }) + 10

      // Explanatory description
      const descH = 160
      this.track(
        createWidget(widget.TEXT, {
          x: px(24),
          y: px(y),
          w: px(384),
          h: px(descH),
          text: `Allows postponing alarm for ${currentMin} minutes when ringing. Snooze button will appear on the ringing screen.`,
          text_size: px(22),
          color: COLOR.textDim,
          align_h: align.CENTER_H,
          align_v: align.TOP,
          text_style: text_style.WRAP,
        })
      )
      y += descH + 24
    } else {
      // Off state explanation - generous height and top-aligned so it never gets clipped
      const textH = 240
      this.track(
        createWidget(widget.TEXT, {
          x: px(24),
          y: px(y),
          w: px(384),
          h: px(textH),
          text: 'Snooze is disabled.\n\nAlarm can only be dismissed when ringing — no snooze button will be shown.',
          text_size: px(24),
          color: COLOR.textDim,
          align_h: align.CENTER_H,
          align_v: align.TOP,
          text_style: text_style.WRAP,
        })
      )
      y += textH + 28
    }

    // Done button at bottom
    const doneBounds = getCenteredBounds(y, 64, 384)
    this.track(
      createWidget(widget.BUTTON, {
        x: px(doneBounds.x),
        y: px(y),
        w: px(doneBounds.w),
        h: px(64),
        radius: px(20),
        normal_color: COLOR.primary,
        press_color: COLOR.primaryDim,
        text: 'Done',
        text_size: px(28),
        click_func: () => {
          this.setMode('settings')
        },
      })
    )
    y += 64 + 18

    // Bottom scroll padding spacer using FILL_RECT
    this.track(
      createWidget(widget.FILL_RECT, {
        x: px(0),
        y: px(y),
        w: px(DESIGN_WIDTH),
        h: px(150),
        color: COLOR.background,
      })
    )
  },

  renderSettings() {
    const alarm = this.state.alarm
    if (!alarm.captcha) {
      alarm.captcha = {
        type: 'zombie',
        steps: 30,
        timeoutSec: 180,
      }
    }

    const isRound = isRoundScreen()
    const deviceWidth = getDevice().width || DESIGN_WIDTH
    let y = isRound ? 64 : 56
    y += this.renderHeader(y, this.state.isNew ? 'New Alarm' : 'Edit Alarm')
    y += 18

    // Time Display & Edit Button
    const cardBounds = this.getCardBounds()
    this.track(
      createWidget(widget.BUTTON, {
        x: px(cardBounds.x),
        y: px(y),
        w: px(cardBounds.w),
        h: px(88),
        radius: px(22),
        normal_color: COLOR.surfaceAlt,
        press_color: COLOR.border,
        text: formatTime(alarm.hour, alarm.minute),
        text_size: px(56),
        click_func: () => {
          this.state.tempHour = alarm.hour
          this.state.tempMinute = alarm.minute
          this.state.timeEditField = 'hour'
          this.setMode('time')
        },
      })
    )
    y += 88 + 14

    // Primary Save button
    y += this.renderSaveButton(y, 58) + 18

    // Alarm enabled toggle
    y += this.renderSwitchRow(y, 'Alarm enabled', alarm.enabled, (checked) =>
      this.setEnabled(checked)
    )
    y += 18

    // Weekdays selector row
    const dayGap = 6
    const dayW = Math.floor((cardBounds.w - 6 * dayGap) / 7)
    const totalW = 7 * dayW + 6 * dayGap
    const startX = centerX(totalW, deviceWidth)
    WEEKDAYS.forEach((day, i) => {
      const active = (alarm.days & (1 << i)) !== 0
      this.track(
        createWidget(widget.BUTTON, {
          x: px(startX + i * (dayW + dayGap)),
          y: px(y),
          w: px(dayW),
          h: px(54),
          radius: px(14),
          normal_color: active ? COLOR.primary : COLOR.surface,
          press_color: COLOR.primaryDim,
          text: day.label,
          text_size: px(22),
          click_func: () => this.toggleDay(i),
        })
      )
    })
    y += 54 + 20

    // Wake Mode edit window button
    const wakeLabel = alarm.smart
      ? `Wake Mode: Smart (${alarm.smartWindow}m)`
      : 'Wake Mode: Standard (Off)'
    this.track(
      createWidget(widget.BUTTON, {
        x: px(cardBounds.x),
        y: px(y),
        w: px(cardBounds.w),
        h: px(60),
        radius: px(18),
        normal_color: COLOR.surface,
        press_color: COLOR.border,
        text: wakeLabel,
        text_size: px(22),
        click_func: () => {
          this.setMode('smart')
        },
      })
    )
    y += 60 + 14

    // Snooze edit window button
    const isSnoozeOn = alarm.snooze !== false
    const snoozeMin = alarm.snoozeMinutes || DEFAULT_SNOOZE_MINUTES
    const snoozeLabel = isSnoozeOn
      ? `Snooze: ${snoozeMin} min`
      : 'Snooze: Off'
    this.track(
      createWidget(widget.BUTTON, {
        x: px(cardBounds.x),
        y: px(y),
        w: px(cardBounds.w),
        h: px(60),
        radius: px(18),
        normal_color: COLOR.surface,
        press_color: COLOR.border,
        text: snoozeLabel,
        text_size: px(22),
        click_func: () => {
          this.setMode('snooze')
        },
      })
    )
    y += 60 + 14

    // CAPTCHA settings button
    const currentStrategy = getCaptcha(alarm.captcha.type)
    const captchaLabel =
      currentStrategy.id === 'none'
        ? 'CAPTCHA: None'
        : isRound
        ? `CAPTCHA: ${currentStrategy.label}`
        : `CAPTCHA: ${currentStrategy.label} (${currentStrategy.getSummary(alarm.captcha)})`
    this.track(
      createWidget(widget.BUTTON, {
        x: px(cardBounds.x),
        y: px(y),
        w: px(cardBounds.w),
        h: px(60),
        radius: px(18),
        normal_color: COLOR.surface,
        press_color: COLOR.border,
        text: captchaLabel,
        text_size: px(22),
        click_func: () => {
          this.setMode('captcha')
        },
      })
    )
    y += 60 + 20

    // Secondary Save button at bottom of settings
    y += this.renderSaveButton(y, 58) + 18

    // Delete Alarm button at bottom (for existing alarms)
    if (!this.state.isNew) {
      this.track(
        createWidget(widget.BUTTON, {
          x: px(cardBounds.x),
          y: px(y),
          w: px(cardBounds.w),
          h: px(60),
          radius: px(20),
          normal_color: COLOR.surface,
          press_color: COLOR.danger,
          text: 'Delete Alarm',
          color: COLOR.danger,
          text_size: px(24),
          click_func: () => this.deleteAndExit(),
        })
      )
      y += 60 + 20
    }
    // Bottom scroll padding spacer using FILL_RECT
    this.track(
      createWidget(widget.FILL_RECT, {
        x: px(0),
        y: px(y),
        w: px(deviceWidth),
        h: px(160),
        color: COLOR.background,
      })
    )
  },

  onDestroy() {
    this._isDestroyed = true
    this._gestureCallback = null
    try {
      if (typeof offGesture === 'function') {
        offGesture()
      }
    } catch (gestureError) {}
    this.clear()
  },
})
