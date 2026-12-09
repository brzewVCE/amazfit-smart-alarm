import { createWidget, widget, align, text_style, prop, event } from '@zos/ui'
import { back } from '@zos/router'
import { px } from '@zos/utils'
import { setScrollMode, scrollTo, SCROLL_MODE_FREE } from '@zos/page'
import { onGesture, offGesture, GESTURE_RIGHT } from '@zos/interaction'
import {
  Vibrator,
  VIBRATOR_SCENE_SHORT_LIGHT,
  VIBRATOR_SCENE_DURATION,
  VIBRATOR_SCENE_TIMER,
} from '@zos/sensor'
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
  DEFAULT_SMART_WINDOW,
  SNOOZE_OPTIONS,
  DEFAULT_SNOOZE_MINUTES,
  VIBRATION_PRESETS,
  DEFAULT_VIBRATION_PRESET,
  getVibrationPreset,
  pickDefinedScene,
  getActiveChallenges,
} from '../alarm'
import {
  COLOR,
  formatTime,
  formatDuration,
  WidgetTracker,
  getCenteredBounds,
  centerX,
  isRoundScreen,
  getDevice,
  devicePx,
  DESIGN_WIDTH,
  DESIGN_HEIGHT,
} from '../ui'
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
    mode: 'settings', // 'settings' | 'time' | 'captcha' | 'captcha-detail' | 'smart' | 'snooze' | 'vibration'
    editingCaptchaType: null,
    tempHour: 0,
    tempMinute: 0,
    timeEditField: 'hour', // 'hour' | 'minute'
    hourWidget: null,
    minWidget: null,
    vibrator: null,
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
              if (this.state.mode === 'captcha-detail') {
                this.setMode('captcha')
                return true
              }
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

  handleKeypadBackspace() {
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
          x: devicePx(cardX),
          y: px(currentY),
          w: devicePx(cardWidth),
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
  renderChipGrid(startY, minuteOptionList, selectedOptionKey, selectCallback) {
    if (!Array.isArray(minuteOptionList) || minuteOptionList.length === 0) return 0
    const cardBounds = this.getCardBounds()
    const cardX = cardBounds.x
    const cardWidth = cardBounds.w
    const columnCount = 3
    const gapSpacing = 8
    const chipWidth = Math.floor((cardWidth - (columnCount - 1) * gapSpacing) / columnCount)
    const chipHeight = 48

    minuteOptionList.forEach((minuteOption, optionIndex) => {
      const columnIndex = optionIndex % columnCount
      const rowIndex = Math.floor(optionIndex / columnCount)
      const chipX = cardX + columnIndex * (chipWidth + gapSpacing)
      const chipY = startY + rowIndex * (chipHeight + gapSpacing)
      const isSelected = minuteOption.optionKey !== undefined && minuteOption.optionKey === selectedOptionKey

      this.track(
        createWidget(widget.BUTTON, {
          x: px(chipX),
          y: px(chipY),
          w: px(chipWidth),
          h: px(chipHeight),
          radius: px(14),
          normal_color: isSelected ? COLOR.primaryDim : COLOR.surface,
          press_color: COLOR.border,
          text: minuteOption.label,
          text_size: px(22),
          color: isSelected ? COLOR.text : COLOR.textDim,
          click_func: () => {
            selectCallback(minuteOption.optionKey)
            this.render()
          },
        })
      )
    })

    const rowCount = Math.ceil(minuteOptionList.length / columnCount)
    return rowCount * chipHeight + (rowCount - 1) * gapSpacing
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
    } else if (this.state.mode === 'captcha-detail') {
      this.renderCaptchaDetailMenu()
    } else if (this.state.mode === 'smart') {
      this.renderSmartWakeMenu()
    } else if (this.state.mode === 'snooze') {
      this.renderSnoozeMenu()
    } else if (this.state.mode === 'vibration') {
      this.renderVibrationMenu()
    } else {
      this.renderSettings()
    }
  },


  renderTimePicker() {
    const pad = (n) => String(n).padStart(2, '0')
    const isRound = isRoundScreen()
    const deviceWidth = getDevice().width || DESIGN_WIDTH
    const deviceHeight = getDevice().height || DESIGN_HEIGHT
    let y = isRound ? 44 : 56

    // Digital display [HH] : [MM], clamped to the round safe chord
    const displayBounds = getCenteredBounds(y, 76, 320, deviceWidth, deviceHeight)
    const colonW = 40
    const displayBtnW = Math.floor((displayBounds.w - colonW) / 2)
    const displayStartX = centerX(2 * displayBtnW + colonW, deviceWidth)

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
    const presetGap = 8
    const presetBounds = getCenteredBounds(y, 44, 360, deviceWidth, deviceHeight)
    const presetW = Math.floor((presetBounds.w - 3 * presetGap) / 4)
    const presetStartX = centerX(4 * presetW + 3 * presetGap, deviceWidth)
    const presetList = [
      { label: ':00', minuteValue: 0 },
      { label: ':15', minuteValue: 15 },
      { label: ':30', minuteValue: 30 },
      { label: ':45', minuteValue: 45 },
    ]
    presetList.forEach((preset, colIndex) => {
      this.track(
        createWidget(widget.BUTTON, {
          x: px(presetStartX + colIndex * (presetW + presetGap)),
          y: px(y),
          w: px(presetW),
          h: px(44),
          radius: px(14),
          normal_color: COLOR.surface,
          press_color: COLOR.primaryDim,
          text: preset.label,
          text_size: px(22),
          click_func: () => {
            this.state.tempMinute = preset.minuteValue
            this.state.timeEditField = 'minute'
            this.render()
          },
        })
      )
    })
    y += 44 + 12

    // Digit Pad 3x4: [1][2][3], [4][5][6], [7][8][9], [DEL][0][OK]
    // Uniform key size for every row: the grid width is clamped by the
    // bottom row's safe chord so DEL/0/OK match the digit keys.
    const keyGap = 10
    const bottomPad = 14
    const keyHeight = Math.min(
      48,
      Math.floor((deviceHeight - y - bottomPad - 3 * keyGap) / 4)
    )
    const lastRowY = y + 3 * (keyHeight + keyGap)
    const gridBounds = getCenteredBounds(lastRowY, keyHeight, 360, deviceWidth, deviceHeight)
    const keyWidth = Math.floor((gridBounds.w - 2 * keyGap) / 3)
    const gridStartX = centerX(3 * keyWidth + 2 * keyGap, deviceWidth)
    const keypadRowList = [
      ['1', '2', '3'],
      ['4', '5', '6'],
      ['7', '8', '9'],
      ['DEL', '0', 'OK'],
    ]
    let rowY = y
    keypadRowList.forEach((keyLabelList) => {
      keyLabelList.forEach((keyLabel, colIndex) => {
        const keyX = gridStartX + colIndex * (keyWidth + keyGap)
        const isConfirmKey = keyLabel === 'OK'
        const isBackspaceKey = keyLabel === 'DEL'
        const normalColor = isConfirmKey ? COLOR.primary : COLOR.surfaceAlt
        const pressColor = isConfirmKey ? COLOR.primaryDim : COLOR.border

        if (isBackspaceKey) {
          this.track(
            createWidget(widget.BUTTON, {
              x: px(keyX),
              y: px(rowY),
              w: px(keyWidth),
              h: px(keyHeight),
              radius: px(14),
              normal_color: normalColor,
              press_color: pressColor,
              text: '',
              click_func: () => this.handleKeypadBackspace(),
            })
          )
          this.track(
            createWidget(widget.TEXT, {
              x: px(keyX),
              y: px(rowY),
              w: px(keyWidth),
              h: px(keyHeight),
              text: 'X',
              font: 'fonts/backspace.ttf',
              text_size: px(28),
              color: COLOR.text,
              align_h: align.CENTER_H,
              align_v: align.CENTER_V,
            })
          )
        } else {
          this.track(
            createWidget(widget.BUTTON, {
              x: px(keyX),
              y: px(rowY),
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
                } else {
                  this.handleKeypadDigit(Number(keyLabel))
                }
              },
            })
          )
        }
      })
      rowY += keyHeight + keyGap
    })
  },

  setEnabled(checked) {
    this.state.alarm.enabled = checked
    this.render()
  },

  toggleDay(bitIndex) {
    this.state.alarm.days ^= 1 << bitIndex
    this.render()
  },

  setSmart(checked) {
    this.state.alarm.smart = checked
    this.render()
  },
  setSnooze(checked) {
    this.state.alarm.snooze = checked
    this.render()
  },


  /** Renders a standard Save button with safe bounds. Returns the height used. */
  renderSaveButton(y, h = 58, w = null) {
    const cardBounds = this.getCardBounds()
    const finalW = w != null ? w : cardBounds.w
    const finalX = centerX(finalW, getDevice().width || DESIGN_WIDTH)
    this.track(
      createWidget(widget.BUTTON, {
        x: devicePx(finalX),
        y: px(y),
        w: devicePx(finalW),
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
        x: devicePx(switchX),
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
        x: devicePx(knobX),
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
        x: devicePx(switchX),
        y: px(switchY),
        w: px(switchW),
        h: px(switchH),
        select_bg: 'switch_on.png',
        un_select_bg: 'switch_off.png',
        slide_src: 'switch_knob.png',
        slide_select_x: 30,
        slide_un_select_x: 4,
        checked,
        checked_change_func: (_widget, isChecked) => onChange(isChecked),
      })
    )
    return h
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

  ensureCaptchaConfig() {
    const alarm = this.state.alarm
    if (!alarm.captcha) {
      alarm.captcha = {
        type: 'none',
        steps: 30,
        timeoutSec: 180,
        chain: [
          { type: 'zombie', enabled: false, target: 30, timeoutSec: 180 },
          { type: 'jumping', enabled: false, target: 20, timeoutSec: 120 },
        ],
      }
    }
    if (!alarm.captcha.chain || !Array.isArray(alarm.captcha.chain)) {
      const isNone = alarm.captcha.type === 'none'
      const isZombie = alarm.captcha.type === 'zombie'
      const isJumping = alarm.captcha.type === 'jumping'
      alarm.captcha.chain = [
        {
          type: 'zombie',
          enabled: !isNone && (isZombie || !alarm.captcha.type),
          target: Number(alarm.captcha.steps) || 30,
          timeoutSec: Number(alarm.captcha.timeoutSec) || 180,
        },
        {
          type: 'jumping',
          enabled: !isNone && isJumping,
          target: Number(alarm.captcha.jumps) || 20,
          timeoutSec: Number(alarm.captcha.timeoutSec) || 120,
        },
      ]
    }
    this.syncCaptchaConfig()
  },

  syncCaptchaConfig() {
    const alarm = this.state.alarm
    if (!alarm || !alarm.captcha || !Array.isArray(alarm.captcha.chain)) return
    const chain = alarm.captcha.chain
    const zombieConfig = chain.find((entry) => entry && entry.type === 'zombie')
    if (zombieConfig) {
      alarm.captcha.steps = zombieConfig.target || 30
    }
    const jumpingConfig = chain.find((entry) => entry && entry.type === 'jumping')
    if (jumpingConfig) {
      alarm.captcha.jumps = jumpingConfig.target || 20
    }
    const firstActive = chain.find((entry) => entry && entry.enabled)
    if (firstActive) {
      alarm.captcha.type = firstActive.type
      if (firstActive.timeoutSec) {
        alarm.captcha.timeoutSec = firstActive.timeoutSec
      }
    } else {
      alarm.captcha.type = 'none'
    }
  },

  stopPreviewVibration() {
    if (this._previewVibTimer) {
      clearTimeout(this._previewVibTimer)
      this._previewVibTimer = null
    }
    if (this.state.vibrator) {
      try {
        this.state.vibrator.stop()
      } catch (e) {}
    }
  },

  previewVibration(presetId) {
    this.stopPreviewVibration()
    try {
      if (!this.state.vibrator) {
        this.state.vibrator = new Vibrator()
      }
      const vibrator = this.state.vibrator
      if (!vibrator) return

      const triggerOnce = (scene) => {
        if (scene === undefined || scene === null) return
        try {
          vibrator.setMode({ mode: scene })
        } catch (e) {
          try {
            vibrator.setMode(scene)
          } catch (e2) {}
        }
        try {
          vibrator.start({ mode: scene })
        } catch (e) {
          try {
            vibrator.start()
          } catch (e2) {}
        }
      }

      if (presetId === 'gentle') {
        const lightScene = pickDefinedScene(VIBRATOR_SCENE_SHORT_LIGHT, VIBRATOR_SCENE_DURATION)
        let tapsLeft = 3
        const firePreviewTap = () => {
          triggerOnce(lightScene)
          tapsLeft -= 1
          if (tapsLeft > 0) {
            this._previewVibTimer = setTimeout(firePreviewTap, 150)
          } else {
            this._previewVibTimer = null
          }
        }
        firePreviewTap()
        return
      }

      const strongScene = pickDefinedScene(VIBRATOR_SCENE_DURATION, VIBRATOR_SCENE_TIMER)
      triggerOnce(strongScene)
      this._previewVibTimer = setTimeout(() => {
        this.stopPreviewVibration()
      }, 450)
    } catch (e) {}
  },

  /** Renders a Zepp OS left-aligned settings row card (title + value + chevron). Returns row height. */
  renderSettingCard(y, titleText, valueText, onClick) {
    const h = 74
    const cardBounds = this.getCardBounds()
    const cardX = cardBounds.x
    const cardW = cardBounds.w

    this.track(
      createWidget(widget.BUTTON, {
        x: devicePx(cardX),
        y: px(y),
        w: devicePx(cardW),
        h: px(h),
        radius: px(20),
        normal_color: COLOR.surface,
        press_color: COLOR.surfaceAlt,
        text: '',
        click_func: onClick,
      })
    )

    const textW = cardW - 56
    const titleWidget = this.track(
      createWidget(widget.TEXT, {
        x: devicePx(cardX) + px(18),
        y: px(y + 10),
        w: devicePx(textW),
        h: px(30),
        text: titleText,
        text_size: px(24),
        color: COLOR.text,
        align_h: align.LEFT,
        align_v: align.CENTER_V,
        text_style: text_style.NONE,
        click_func: onClick,
      })
    )
    try {
      titleWidget.addEventListener(event.CLICK_UP, onClick)
    } catch (e) {}

    const valueWidget = this.track(
      createWidget(widget.TEXT, {
        x: devicePx(cardX) + px(18),
        y: px(y + 40),
        w: devicePx(textW),
        h: px(24),
        text: valueText,
        text_size: px(19),
        color: COLOR.textDim,
        align_h: align.LEFT,
        align_v: align.CENTER_V,
        text_style: text_style.NONE,
        click_func: onClick,
      })
    )
    try {
      valueWidget.addEventListener(event.CLICK_UP, onClick)
    } catch (e) {}

    const chevronWidget = this.track(
      createWidget(widget.TEXT, {
        x: devicePx(cardX) + devicePx(cardW) - px(36),
        y: px(y),
        w: px(24),
        h: px(h),
        text: '>',
        text_size: px(24),
        color: COLOR.textDim,
        align_h: align.CENTER_H,
        align_v: align.CENTER_V,
        text_style: text_style.NONE,
        click_func: onClick,
      })
    )
    try {
      chevronWidget.addEventListener(event.CLICK_UP, onClick)
    } catch (e) {}

    return h
  },

  renderCaptchaMenu() {
    this.ensureCaptchaConfig()
    const alarm = this.state.alarm
    const chain = alarm.captcha.chain
    const isRound = isRoundScreen()
    let currentY = isRound ? 84 : 72
    const cardBounds = this.getCardBounds()
    const cardX = cardBounds.x
    const cardWidth = cardBounds.w

    // Clean Zepp OS card list: each challenge is a card with summary + switch;
    // tapping the card body opens its detail configuration sub-screen.
    chain.forEach((challengeConfig) => {
      const strategy = getCaptcha(challengeConfig.type)
      if (!strategy || strategy.id === 'none') return

      const isChallengeEnabled = Boolean(challengeConfig.enabled)
      const isZombie = strategy.id === 'zombie'
      const targetVal = challengeConfig.target || (isZombie ? 30 : 20)
      const targetUnit = isZombie ? 'steps' : 'jumps'
      const timeoutVal = challengeConfig.timeoutSec || (isZombie ? 180 : 120)
      const summaryText = isChallengeEnabled
        ? `${targetVal} ${targetUnit} · ${formatDuration(timeoutVal)}`
        : 'Off'

      const cardH = 88
      const switchW = 64
      const switchH = 38
      const switchR = 19
      const switchX = cardX + cardWidth - switchW - 14
      const switchY = currentY + Math.floor((cardH - switchH) / 2)
      const textWidth = Math.max(100, switchX - cardX - 24)

      const openDetail = () => {
        this.state.editingCaptchaType = challengeConfig.type
        this.setMode('captcha-detail')
      }

      this.track(
        createWidget(widget.BUTTON, {
          x: devicePx(cardX),
          y: px(currentY),
          w: devicePx(cardWidth),
          h: px(cardH),
          radius: px(22),
          normal_color: isChallengeEnabled ? COLOR.surface : 0x141416,
          press_color: COLOR.surfaceAlt,
          text: '',
          click_func: openDetail,
        })
      )

      const nameWidget = this.track(
        createWidget(widget.TEXT, {
          x: devicePx(cardX) + px(18),
          y: px(currentY + 14),
          w: px(textWidth),
          h: px(32),
          text: strategy.label,
          text_size: px(24),
          color: isChallengeEnabled ? COLOR.text : COLOR.textDim,
          align_h: align.LEFT,
          align_v: align.CENTER_V,
          text_style: text_style.NONE,
          click_func: openDetail,
        })
      )
      try {
        nameWidget.addEventListener(event.CLICK_UP, openDetail)
      } catch (e) {}

      const summaryWidget = this.track(
        createWidget(widget.TEXT, {
          x: devicePx(cardX) + px(18),
          y: px(currentY + 48),
          w: px(textWidth),
          h: px(26),
          text: summaryText,
          text_size: px(18),
          color: isChallengeEnabled ? COLOR.primary : COLOR.textDim,
          align_h: align.LEFT,
          align_v: align.CENTER_V,
          text_style: text_style.NONE,
          click_func: openDetail,
        })
      )
      try {
        summaryWidget.addEventListener(event.CLICK_UP, openDetail)
      } catch (e) {}

      const toggleChallenge = (nextChecked) => {
        challengeConfig.enabled = Boolean(nextChecked)
        this.syncCaptchaConfig()
        this.render()
      }

      // Vector switch pill
      this.track(
        createWidget(widget.BUTTON, {
          x: devicePx(switchX),
          y: px(switchY),
          w: px(switchW),
          h: px(switchH),
          radius: px(switchR),
          normal_color: isChallengeEnabled ? COLOR.primary : COLOR.border,
          press_color: COLOR.primaryDim,
          text: '',
          click_func: () => toggleChallenge(!isChallengeEnabled),
        })
      )

      const knobSize = 30
      const knobX = isChallengeEnabled ? switchX + switchW - knobSize - 4 : switchX + 4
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
          click_func: () => toggleChallenge(!isChallengeEnabled),
        })
      )

      // Native SLIDE_SWITCH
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
          slide_y: 4,
          checked: isChallengeEnabled,
          checked_change_func: (_switchWidget, isChecked) => toggleChallenge(isChecked),
        })
      )

      currentY += cardH + 12
    })

    // Show clean order swap card only when 2+ challenges are active
    const activeChallenges = getActiveChallenges(alarm.captcha)
    if (activeChallenges.length >= 2) {
      const firstLabel = (getCaptcha(activeChallenges[0].type) || {}).label || activeChallenges[0].type
      const secondLabel = (getCaptcha(activeChallenges[1].type) || {}).label || activeChallenges[1].type
      currentY += this.renderSettingCard(
        currentY,
        'Swap order',
        `1. ${firstLabel} -> 2. ${secondLabel}`,
        () => {
          const first = chain[0]
          chain[0] = chain[1]
          chain[1] = first
          this.syncCaptchaConfig()
          this.render()
        }
      ) + 14
    }

    // Done button at bottom
    const doneBounds = getCenteredBounds(currentY, 60, 384)
    this.track(
      createWidget(widget.BUTTON, {
        x: devicePx(doneBounds.x),
        y: px(currentY),
        w: devicePx(doneBounds.w),
        h: px(60),
        radius: px(20),
        normal_color: COLOR.primary,
        press_color: COLOR.primaryDim,
        text: 'Done',
        text_size: px(26),
        color: COLOR.text,
        click_func: () => {
          this.setMode('settings')
        },
      })
    )
    currentY += 60 + 18

    this.track(
      createWidget(widget.FILL_RECT, {
        x: px(0),
        y: px(currentY),
        w: px(DESIGN_WIDTH),
        h: px(150),
        color: COLOR.background,
      })
    )
  },

  renderCaptchaDetailMenu() {
    this.ensureCaptchaConfig()
    const alarm = this.state.alarm
    const chain = alarm.captcha.chain
    const challengeConfig =
      chain.find((entry) => entry && entry.type === this.state.editingCaptchaType) || chain[0]
    if (!challengeConfig) {
      this.setMode('captcha')
      return
    }
    const strategy = getCaptcha(challengeConfig.type)
    const isRound = isRoundScreen()
    let currentY = isRound ? 84 : 72
    const cardBounds = this.getCardBounds()
    const cardX = cardBounds.x
    const cardWidth = cardBounds.w

    const isZombieChallenge = strategy.id === 'zombie'
    const targetLabel = isZombieChallenge ? 'Steps to dismiss' : 'Jumps to dismiss'
    const targetUnit = isZombieChallenge ? 'steps' : 'jumps'
    const targetMin = isZombieChallenge ? 10 : 5
    const targetMax = isZombieChallenge ? 200 : 100
    const targetDelta = 5

    if (!challengeConfig.target) {
      challengeConfig.target = isZombieChallenge ? 30 : 20
    }
    if (!challengeConfig.timeoutSec) {
      challengeConfig.timeoutSec = isZombieChallenge ? 180 : 120
    }

    // Enable switch row for this challenge
    currentY += this.renderSwitchRow(
      currentY,
      strategy.label,
      Boolean(challengeConfig.enabled),
      (isChecked) => {
        challengeConfig.enabled = Boolean(isChecked)
        this.syncCaptchaConfig()
        this.render()
      }
    )
    currentY += 16

    const buttonWidth = 96
    const innerPad = 14
    const innerW = cardWidth - 2 * innerPad
    const textWidth = Math.max(80, innerW - 2 * buttonWidth - 16)
    const textX = cardX + innerPad + buttonWidth + 8
    const rightButtonX = cardX + cardWidth - innerPad - buttonWidth

    // Card 1: Target count stepper (BUTTON used for full-width rounded card;
    // Zepp OS FILL_RECT clips width to ~85px in some runtimes)
    const card1H = 104
    this.track(
      createWidget(widget.BUTTON, {
        x: devicePx(cardX),
        y: px(currentY),
        w: devicePx(cardWidth),
        h: px(card1H),
        radius: px(20),
        normal_color: COLOR.surface,
        press_color: COLOR.surface,
        text: '',
      })
    )
    this.track(
      createWidget(widget.TEXT, {
        x: devicePx(cardX) + px(innerPad),
        y: px(currentY + 10),
        w: px(innerW),
        h: px(26),
        text: targetLabel,
        text_size: px(20),
        color: COLOR.textDim,
        align_h: align.LEFT,
        align_v: align.CENTER_V,
      })
    )
    const row1Y = currentY + 42
    this.track(
      createWidget(widget.BUTTON, {
        x: devicePx(cardX) + px(innerPad),
        y: px(row1Y),
        w: px(buttonWidth),
        h: px(48),
        radius: px(14),
        normal_color: COLOR.surfaceAlt,
        press_color: COLOR.border,
        text: `-${targetDelta}`,
        text_size: px(24),
        click_func: () => {
          challengeConfig.target = Math.max(
            targetMin,
            Math.min(targetMax, challengeConfig.target - targetDelta)
          )
          this.syncCaptchaConfig()
          this.render()
        },
      })
    )
    this.track(
      createWidget(widget.TEXT, {
        x: px(textX),
        y: px(row1Y),
        w: px(textWidth),
        h: px(48),
        text: `${challengeConfig.target} ${targetUnit}`,
        text_size: px(24),
        color: COLOR.primary,
        align_h: align.CENTER_H,
        align_v: align.CENTER_V,
      })
    )
    this.track(
      createWidget(widget.BUTTON, {
        x: px(rightButtonX),
        y: px(row1Y),
        w: px(buttonWidth),
        h: px(48),
        radius: px(14),
        normal_color: COLOR.surfaceAlt,
        press_color: COLOR.border,
        text: `+${targetDelta}`,
        text_size: px(24),
        click_func: () => {
          challengeConfig.target = Math.max(
            targetMin,
            Math.min(targetMax, challengeConfig.target + targetDelta)
          )
          this.syncCaptchaConfig()
          this.render()
        },
      })
    )
    currentY += card1H + 14

    // Card 2: Timeout stepper
    const timeoutMin = 30
    const timeoutMax = 600
    const timeoutDelta = 30
    const card2H = 104
    this.track(
      createWidget(widget.BUTTON, {
        x: devicePx(cardX),
        y: px(currentY),
        w: devicePx(cardWidth),
        h: px(card2H),
        radius: px(20),
        normal_color: COLOR.surface,
        press_color: COLOR.surface,
        text: '',
      })
    )
    this.track(
      createWidget(widget.TEXT, {
        x: devicePx(cardX) + px(innerPad),
        y: px(currentY + 10),
        w: px(innerW),
        h: px(26),
        text: 'Timeout (resumes alarm)',
        text_size: px(20),
        color: COLOR.textDim,
        align_h: align.LEFT,
        align_v: align.CENTER_V,
      })
    )
    const row2Y = currentY + 42
    this.track(
      createWidget(widget.BUTTON, {
        x: devicePx(cardX) + px(innerPad),
        y: px(row2Y),
        w: px(buttonWidth),
        h: px(48),
        radius: px(14),
        normal_color: COLOR.surfaceAlt,
        press_color: COLOR.border,
        text: `-${timeoutDelta}s`,
        text_size: px(22),
        click_func: () => {
          challengeConfig.timeoutSec = Math.max(
            timeoutMin,
            Math.min(timeoutMax, challengeConfig.timeoutSec - timeoutDelta)
          )
          this.syncCaptchaConfig()
          this.render()
        },
      })
    )
    this.track(
      createWidget(widget.TEXT, {
        x: px(textX),
        y: px(row2Y),
        w: px(textWidth),
        h: px(48),
        text: formatDuration(challengeConfig.timeoutSec),
        text_size: px(24),
        color: COLOR.primary,
        align_h: align.CENTER_H,
        align_v: align.CENTER_V,
      })
    )
    this.track(
      createWidget(widget.BUTTON, {
        x: px(rightButtonX),
        y: px(row2Y),
        w: px(buttonWidth),
        h: px(48),
        radius: px(14),
        normal_color: COLOR.surfaceAlt,
        press_color: COLOR.border,
        text: `+${timeoutDelta}s`,
        text_size: px(22),
        click_func: () => {
          challengeConfig.timeoutSec = Math.max(
            timeoutMin,
            Math.min(timeoutMax, challengeConfig.timeoutSec + timeoutDelta)
          )
          this.syncCaptchaConfig()
          this.render()
        },
      })
    )
    currentY += card2H + 18

    // Done button back to CAPTCHA list
    const doneBounds = getCenteredBounds(currentY, 60, 384)
    this.track(
      createWidget(widget.BUTTON, {
        x: devicePx(doneBounds.x),
        y: px(currentY),
        w: devicePx(doneBounds.w),
        h: px(60),
        radius: px(20),
        normal_color: COLOR.primary,
        press_color: COLOR.primaryDim,
        text: 'Done',
        text_size: px(26),
        color: COLOR.text,
        click_func: () => {
          this.setMode('captcha')
        },
      })
    )
    currentY += 60 + 18

    this.track(
      createWidget(widget.FILL_RECT, {
        x: px(0),
        y: px(currentY),
        w: px(DESIGN_WIDTH),
        h: px(150),
        color: COLOR.background,
      })
    )
  },

  renderVibrationMenu() {
    const alarm = this.state.alarm
    const selectedPreset = alarm.vibration || DEFAULT_VIBRATION_PRESET
    const isRound = isRoundScreen()
    let currentY = isRound ? 84 : 72
    const cardBounds = this.getCardBounds()
    const cardX = cardBounds.x
    const cardWidth = cardBounds.w

    this.track(
      createWidget(widget.TEXT, {
        x: devicePx(cardX) + px(8),
        y: px(currentY),
        w: devicePx(cardWidth) - px(16),
        h: px(28),
        text: 'Vibration preset',
        text_size: px(22),
        color: COLOR.textDim,
        align_h: align.LEFT,
        align_v: align.CENTER_V,
      })
    )
    currentY += 36

    VIBRATION_PRESETS.forEach((preset) => {
      const isSelected = preset.id === selectedPreset
      const rowH = 84
      const selectPreset = () => {
        alarm.vibration = preset.id
        this.previewVibration(preset.id)
        this.render()
      }

      this.track(
        createWidget(widget.BUTTON, {
          x: devicePx(cardX),
          y: px(currentY),
          w: devicePx(cardWidth),
          h: px(rowH),
          radius: px(20),
          normal_color: isSelected ? COLOR.surfaceAlt : COLOR.surface,
          press_color: COLOR.border,
          text: '',
          click_func: selectPreset,
        })
      )

      // Radio indicator (BUTTON renders a true circle; FILL_RECT only rounds top-left on Zepp OS)
      this.track(
        createWidget(widget.BUTTON, {
          x: devicePx(cardX) + px(18),
          y: px(currentY + Math.floor((rowH - 26) / 2)),
          w: px(26),
          h: px(26),
          radius: px(13),
          normal_color: isSelected ? COLOR.primary : COLOR.border,
          press_color: isSelected ? COLOR.primary : COLOR.border,
          text: '',
          click_func: selectPreset,
        })
      )
      if (isSelected) {
        this.track(
          createWidget(widget.BUTTON, {
            x: devicePx(cardX) + px(25),
            y: px(currentY + Math.floor((rowH - 12) / 2)),
            w: px(12),
            h: px(12),
            radius: px(6),
            normal_color: COLOR.text,
            press_color: COLOR.text,
            text: '',
            click_func: selectPreset,
          })
        )
      }

      const textX = devicePx(cardX) + px(58)
      const textW = devicePx(cardWidth) - px(72)
      const labelWidget = this.track(
        createWidget(widget.TEXT, {
          x: textX,
          y: px(currentY + 12),
          w: textW,
          h: px(32),
          text: preset.label,
          text_size: px(26),
          color: isSelected ? COLOR.text : COLOR.textDim,
          align_h: align.LEFT,
          align_v: align.CENTER_V,
          text_style: text_style.NONE,
          click_func: selectPreset,
        })
      )
      try {
        labelWidget.addEventListener(event.CLICK_UP, selectPreset)
      } catch (e) {}

      const descWidget = this.track(
        createWidget(widget.TEXT, {
          x: textX,
          y: px(currentY + 46),
          w: textW,
          h: px(24),
          text: preset.description,
          text_size: px(18),
          color: COLOR.textDim,
          align_h: align.LEFT,
          align_v: align.CENTER_V,
          text_style: text_style.NONE,
          click_func: selectPreset,
        })
      )
      try {
        descWidget.addEventListener(event.CLICK_UP, selectPreset)
      } catch (e) {}

      currentY += rowH + 12
    })

    currentY += 6
    const doneBounds = getCenteredBounds(currentY, 60, 384)
    this.track(
      createWidget(widget.BUTTON, {
        x: devicePx(doneBounds.x),
        y: px(currentY),
        w: devicePx(doneBounds.w),
        h: px(60),
        radius: px(20),
        normal_color: COLOR.primary,
        press_color: COLOR.primaryDim,
        text: 'Done',
        text_size: px(26),
        color: COLOR.text,
        click_func: () => {
          this.stopPreviewVibration()
          this.setMode('settings')
        },
      })
    )
    currentY += 60 + 18

    this.track(
      createWidget(widget.FILL_RECT, {
        x: px(0),
        y: px(currentY),
        w: px(DESIGN_WIDTH),
        h: px(150),
        color: COLOR.background,
      })
    )
  },

  renderSmartWakeMenu() {
    const currentAlarm = this.state.alarm
    const isRound = isRoundScreen()
    let currentY = isRound ? 84 : 72

    // Smart Wake toggle switch
    currentY += this.renderSwitchRow(currentY, 'Smart Wake', currentAlarm.smart, (isChecked) => {
      this.setSmart(isChecked)
    })
    currentY += 16

    if (currentAlarm.smart) {
      const cardBounds = this.getCardBounds()
      const currentWindow = currentAlarm.smartWindow || DEFAULT_SMART_WINDOW
      const labelY = currentY
      const readoutY = labelY + 28
      const chipsY = readoutY + 54

      // Render chips first so button widgets are registered in tracker before readout text
      const smartWindowOptionList = SMART_WINDOWS.map((minuteCount) => ({
        label: `${minuteCount} min`,
        optionKey: minuteCount,
      }))
      const chipsHeight = this.renderChipGrid(chipsY, smartWindowOptionList, currentWindow, (selectedWindow) => {
        currentAlarm.smartWindow = selectedWindow
      })

      // Section label
      this.track(
        createWidget(widget.TEXT, {
          x: devicePx(cardBounds.x),
          y: px(labelY),
          w: devicePx(cardBounds.w),
          h: px(24),
          text: 'Wake window:',
          text_size: px(20),
          color: COLOR.textDim,
          align_h: align.CENTER_H,
          align_v: align.CENTER_V,
        })
      )

      // Prominent readout
      this.track(
        createWidget(widget.TEXT, {
          x: devicePx(cardBounds.x),
          y: px(readoutY),
          w: devicePx(cardBounds.w),
          h: px(48),
          text: `${currentWindow} min`,
          text_size: px(46),
          color: COLOR.primary,
          align_h: align.CENTER_H,
          align_v: align.CENTER_V,
        })
      )

      currentY = chipsY + chipsHeight + 14

      // Explanatory description
      const descHeight = 50
      this.track(
        createWidget(widget.TEXT, {
          x: devicePx(cardBounds.x),
          y: px(currentY),
          w: devicePx(cardBounds.w),
          h: px(descHeight),
          text: 'Wakes you gently during light sleep (max 30 min).',
          text_size: px(20),
          color: COLOR.textDim,
          align_h: align.CENTER_H,
          align_v: align.TOP,
          text_style: text_style.WRAP,
        })
      )
      currentY += descHeight + 16
    } else {
      // Off state explanation
      const cardBounds = this.getCardBounds()
      const textHeight = 120
      this.track(
        createWidget(widget.TEXT, {
          x: devicePx(cardBounds.x),
          y: px(currentY + 12),
          w: devicePx(cardBounds.w),
          h: px(textHeight),
          text: 'Smart Wake is disabled.\n\nAlarm will ring exactly at the scheduled time.',
          text_size: px(22),
          color: COLOR.textDim,
          align_h: align.CENTER_H,
          align_v: align.TOP,
          text_style: text_style.WRAP,
        })
      )
      currentY += textHeight + 24
    }

    // Done button at bottom
    const doneBounds = getCenteredBounds(currentY, 58, 384)
    this.track(
      createWidget(widget.BUTTON, {
        x: devicePx(doneBounds.x),
        y: px(currentY),
        w: devicePx(doneBounds.w),
        h: px(58),
        radius: px(18),
        normal_color: COLOR.primary,
        press_color: COLOR.primaryDim,
        text: 'Done',
        text_size: px(26),
        click_func: () => {
          this.setMode('settings')
        },
      })
    )
    currentY += 58 + 18

    // Bottom scroll padding spacer using FILL_RECT
    this.track(
      createWidget(widget.FILL_RECT, {
        x: px(0),
        y: px(currentY),
        w: px(DESIGN_WIDTH),
        h: px(150),
        color: COLOR.background,
      })
    )
  },

  renderSnoozeMenu() {
    const currentAlarm = this.state.alarm
    const isSnoozeOn = currentAlarm.snooze !== false
    const isRound = isRoundScreen()
    let currentY = isRound ? 84 : 72

    // Snooze toggle switch
    currentY += this.renderSwitchRow(currentY, 'Enable Snooze', isSnoozeOn, (isChecked) => {
      this.setSnooze(isChecked)
    })
    currentY += 16

    if (isSnoozeOn) {
      const cardBounds = this.getCardBounds()
      const currentMinutes = currentAlarm.snoozeMinutes || DEFAULT_SNOOZE_MINUTES
      const labelY = currentY
      const readoutY = labelY + 28
      const chipsY = readoutY + 54

      // Render chips first so button widgets are registered in tracker before readout text
      const snoozeOptionList = SNOOZE_OPTIONS.map((minuteCount) => ({
        label: `${minuteCount} min`,
        optionKey: minuteCount,
      }))
      const chipsHeight = this.renderChipGrid(chipsY, snoozeOptionList, currentMinutes, (selectedMinutes) => {
        currentAlarm.snoozeMinutes = selectedMinutes
      })

      // Section label
      this.track(
        createWidget(widget.TEXT, {
          x: devicePx(cardBounds.x),
          y: px(labelY),
          w: devicePx(cardBounds.w),
          h: px(24),
          text: 'Snooze duration:',
          text_size: px(20),
          color: COLOR.textDim,
          align_h: align.CENTER_H,
          align_v: align.CENTER_V,
        })
      )

      // Prominent readout
      this.track(
        createWidget(widget.TEXT, {
          x: devicePx(cardBounds.x),
          y: px(readoutY),
          w: devicePx(cardBounds.w),
          h: px(48),
          text: `${currentMinutes} min`,
          text_size: px(46),
          color: COLOR.primary,
          align_h: align.CENTER_H,
          align_v: align.CENTER_V,
        })
      )

      currentY = chipsY + chipsHeight + 14

      // Explanatory description
      const descHeight = 50
      this.track(
        createWidget(widget.TEXT, {
          x: devicePx(cardBounds.x),
          y: px(currentY),
          w: devicePx(cardBounds.w),
          h: px(descHeight),
          text: 'Allows postponing the alarm when ringing.',
          text_size: px(20),
          color: COLOR.textDim,
          align_h: align.CENTER_H,
          align_v: align.TOP,
          text_style: text_style.WRAP,
        })
      )
      currentY += descHeight + 16
    } else {
      // Off state explanation - generous height and top-aligned so it never gets clipped
      const cardBounds = this.getCardBounds()
      const textHeight = 120
      this.track(
        createWidget(widget.TEXT, {
          x: devicePx(cardBounds.x),
          y: px(currentY + 12),
          w: devicePx(cardBounds.w),
          h: px(textHeight),
          text: 'Snooze is disabled.\n\nAlarm can only be dismissed when ringing — no snooze button will be shown.',
          text_size: px(22),
          color: COLOR.textDim,
          align_h: align.CENTER_H,
          align_v: align.TOP,
          text_style: text_style.WRAP,
        })
      )
      currentY += textHeight + 24
    }

    // Done button at bottom
    const doneBounds = getCenteredBounds(currentY, 58, 384)
    this.track(
      createWidget(widget.BUTTON, {
        x: devicePx(doneBounds.x),
        y: px(currentY),
        w: devicePx(doneBounds.w),
        h: px(58),
        radius: px(18),
        normal_color: COLOR.primary,
        press_color: COLOR.primaryDim,
        text: 'Done',
        text_size: px(26),
        click_func: () => {
          this.setMode('settings')
        },
      })
    )
    currentY += 58 + 18

    // Bottom scroll padding spacer using FILL_RECT
    this.track(
      createWidget(widget.FILL_RECT, {
        x: px(0),
        y: px(currentY),
        w: px(DESIGN_WIDTH),
        h: px(150),
        color: COLOR.background,
      })
    )
  },

  renderSettings() {
    const alarm = this.state.alarm
    this.ensureCaptchaConfig()

    const isRound = isRoundScreen()
    const deviceWidth = getDevice().width || DESIGN_WIDTH
    let y = isRound ? 84 : 72

    // Time Display & Edit Button
    const cardBounds = this.getCardBounds()
    this.track(
      createWidget(widget.BUTTON, {
        x: devicePx(cardBounds.x),
        y: px(y),
        w: devicePx(cardBounds.w),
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

    // Wake Mode setting card
    const wakeValue = alarm.smart ? `Smart (${alarm.smartWindow}m)` : 'Standard'
    y += this.renderSettingCard(y, 'Wake Mode', wakeValue, () => {
      this.setMode('smart')
    }) + 12

    // Snooze setting card
    const isSnoozeOn = alarm.snooze !== false
    const snoozeMin = alarm.snoozeMinutes || DEFAULT_SNOOZE_MINUTES
    const snoozeValue = isSnoozeOn ? `${snoozeMin} min` : 'Off'
    y += this.renderSettingCard(y, 'Snooze', snoozeValue, () => {
      this.setMode('snooze')
    }) + 12

    // Vibration preset setting card
    const vibPreset = getVibrationPreset(alarm.vibration)
    y += this.renderSettingCard(y, 'Vibration', vibPreset.label, () => {
      this.setMode('vibration')
    }) + 12

    // CAPTCHA setting card
    this.ensureCaptchaConfig()
    const activeChallenges = getActiveChallenges(alarm.captcha)
    let captchaValue = 'None'
    if (activeChallenges.length === 1) {
      const strategy = getCaptcha(activeChallenges[0].type)
      captchaValue = strategy.label || 'Challenge'
    } else if (activeChallenges.length > 1) {
      captchaValue = `Chain (${activeChallenges.length})`
    }
    y += this.renderSettingCard(y, 'CAPTCHA', captchaValue, () => {
      this.setMode('captcha')
    }) + 20

    // Secondary Save button at bottom of settings
    y += this.renderSaveButton(y, 58) + 18

    // Delete Alarm button at bottom (for existing alarms)
    if (!this.state.isNew) {
      this.track(
        createWidget(widget.BUTTON, {
          x: devicePx(cardBounds.x),
          y: px(y),
          w: devicePx(cardBounds.w),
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
        w: devicePx(deviceWidth),
        h: px(160),
        color: COLOR.background,
      })
    )
  },

  onDestroy() {
    this._isDestroyed = true
    this._gestureCallback = null
    this.stopPreviewVibration()
    this.state.vibrator = null
    try {
      if (typeof offGesture === 'function') {
        offGesture()
      }
    } catch (gestureError) {}
    this.clear()
  },
})
