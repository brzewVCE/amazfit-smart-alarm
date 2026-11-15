import { createWidget, widget, align, text_style } from '@zos/ui'
import { push, back } from '@zos/router'
import { px } from '@zos/utils'
import { getDeviceInfo } from '@zos/device'
import { Vibrator, VIBRATOR_SCENE_TIMER } from '@zos/sensor'
import { setScrollMode, scrollTo, SCROLL_MODE_FREE } from '@zos/page'
import { onGesture, offGesture, GESTURE_RIGHT } from '@zos/interaction'
import {
  getLogs,
  clearLogs,
  getSystemDiagnosticInfo,
  formatLogsForQr,
  reconcileTimers,
  clearAllAlarms,
  getAlarms,
  upsertAlarm,
  APP_VERSION,
  APP_BUILD_CODE,
  APP_BUILD_DATE,
} from '../alarm'
import { COLOR, WidgetTracker, isRoundScreen, getCenteredBounds, devicePx } from '../ui'

Page({
  state: {
    tracker: new WidgetTracker(),
    testVibrator: null,
    testTimer: null,
    pageIdx: 0,
    viewMode: 'menu', // 'menu' | 'qr'
  },

  onInit() {
    this._isDestroyed = false
    this._isExiting = false
    if (this.state) {
      this.state.viewMode = 'menu'
      this.state.pageIdx = 0
    }
    this.enableScrolling()
    try {
      if (typeof onGesture === 'function') {
        const targetRightGesture = typeof GESTURE_RIGHT !== 'undefined' ? GESTURE_RIGHT : 4
        this._gestureCallback = (gestureEvent) => {
          try {
            if (this._isDestroyed || this._isExiting || !this.state) {
              return false
            }
            if (gestureEvent === targetRightGesture) {
              if (this.state.viewMode === 'qr') {
                this.state.viewMode = 'menu'
                this.resetViewport()
                this.render()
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
    this.enableScrolling()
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

  onShow() {
    // Page already built and rendered, prevent redundant re-renders
  },
  enableScrolling() {
    try {
      setScrollMode({
        mode: SCROLL_MODE_FREE,
        options: {
          modeParams: {
            bounce: true,
          },
        },
      })
    } catch (e) {
      try {
        setScrollMode({ mode: SCROLL_MODE_FREE })
      } catch (e2) {}
    }
  },

  clear() {
    this.state.tracker.clear()
  },

  track(w) {
    return this.state.tracker.track(w)
  },

  render() {
    this.clear()
    if (this.state.viewMode === 'qr') {
      this.renderQrView()
    } else {
      this.renderMenu()
    }
  },

  renderMenu() {
    const sys = getSystemDiagnosticInfo()
    const logs = getLogs()
    let dev = { width: 390, height: 450 }
    try {
      dev = getDeviceInfo() || dev
    } catch (e) {}

    const isRound = isRoundScreen()
    let y = isRound ? 72 : 56
    const defaultCardWidth = isRound ? 384 : (dev.width - 32)

    // Version & Device Info Banner
    const verBounds = getCenteredBounds(y, 48, defaultCardWidth)
    const roundLabel = isRound ? 'Round' : 'Square'
    const verText = `Version: v${APP_VERSION} (b${APP_BUILD_CODE}) | ${APP_BUILD_DATE}\nScreen: ${dev.width || 390}x${dev.height || 450} (${roundLabel})`
    this.track(
      createWidget(widget.TEXT, {
        x: devicePx(verBounds.x),
        y: px(y),
        w: devicePx(verBounds.w),
        h: px(48),
        text: verText,
        text_size: px(16),
        color: COLOR.text,
        align_h: isRound ? align.CENTER_H : align.LEFT,
        align_v: align.TOP,
      })
    )

    y += 52

    // System Status Banner (DND / Sleep / Timers)
    const statusBounds = getCenteredBounds(y, 48, defaultCardWidth)
    let statusText = ''
    if (sys.mode.available) {
      statusText += `DND: ${sys.mode.dnd ? 'ON (!)' : 'OFF'} | Sleep: ${sys.mode.sleep ? 'ON (!)' : 'OFF'}\n`
    } else {
      statusText += `Sleep/DND mode: [Standard API]\n`
    }
    statusText += `Zepp OS Timers: ${sys.osAlarmIds.length} [${sys.osAlarmIds.join(', ') || 'none'}]`

    this.track(
      createWidget(widget.TEXT, {
        x: devicePx(statusBounds.x),
        y: px(y),
        w: devicePx(statusBounds.w),
        h: px(48),
        text: statusText,
        text_size: px(16),
        color: sys.mode.dnd || sys.mode.sleep ? COLOR.danger : COLOR.textDim,
        align_h: isRound ? align.CENTER_H : align.LEFT,
        align_v: align.TOP,
      })
    )

    y += 52

    // Actions Row 1: Test Vibrator & Clear Logs
    const actionRowBounds = getCenteredBounds(y, 44, defaultCardWidth)
    const actionGap = 10
    const halfButtonWidth = Math.floor((actionRowBounds.w - actionGap) / 2)
    this.track(
      createWidget(widget.BUTTON, {
        x: devicePx(actionRowBounds.x),
        y: px(y),
        w: px(halfButtonWidth),
        h: px(44),
        radius: px(22),
        normal_color: COLOR.primaryDim,
        press_color: COLOR.primary,
        text: 'Test Vibrator',
        text_size: px(18),
        color: COLOR.text,
        click_func: () => {
          this.runVibrationTest()
        },
      })
    )

    this.track(
      createWidget(widget.BUTTON, {
        x: px(actionRowBounds.x + halfButtonWidth + actionGap),
        y: px(y),
        w: px(halfButtonWidth),
        h: px(44),
        radius: px(22),
        normal_color: COLOR.surface,
        press_color: COLOR.surfaceAlt,
        text: 'Clear Logs',
        text_size: px(17),
        color: COLOR.textDim,
        click_func: () => {
          clearLogs()
          this.state.pageIdx = 0
          this.render()
        },
      })
    )

    y += 52

    // Actions Row 2: Reconcile Timers button
    const recBounds = getCenteredBounds(y, 44, defaultCardWidth)
    this.track(
      createWidget(widget.BUTTON, {
        x: devicePx(recBounds.x),
        y: px(y),
        w: devicePx(recBounds.w),
        h: px(44),
        radius: px(22),
        normal_color: COLOR.surface,
        press_color: COLOR.surfaceAlt,
        text: 'Reconcile Timers',
        text_size: px(18),
        color: COLOR.primary,
        click_func: () => {
          reconcileTimers()
          this.render()
        },
      })
    )

    y += 52

    // Actions Row 3: Test Alarm Ringing Screen
    const ringBounds = getCenteredBounds(y, 44, defaultCardWidth)
    this.track(
      createWidget(widget.BUTTON, {
        x: devicePx(ringBounds.x),
        y: px(y),
        w: devicePx(ringBounds.w),
        h: px(44),
        radius: px(22),
        normal_color: COLOR.surface,
        press_color: COLOR.surfaceAlt,
        text: 'Test Ringing Screen',
        text_size: px(18),
        color: COLOR.primary,
        click_func: () => {
          const app = typeof getApp === 'function' ? getApp() : null
          const globalData = app ? (app.globalData || app._options?.globalData) : null
          const alarmList = getAlarms()
          let targetAlarm = alarmList.find((a) => a.enabled) || alarmList[0]
          if (!targetAlarm) {
            targetAlarm = { id: 1, hour: 7, minute: 30, days: 127, enabled: true, smart: false, snooze: true, snoozeMinutes: 10 }
            upsertAlarm(targetAlarm)
          } else if (!targetAlarm.enabled) {
            targetAlarm.enabled = true
            upsertAlarm(targetAlarm)
          }
          const serializedRingParams = JSON.stringify({ id: targetAlarm.id, mode: 'final' })
          if (globalData) {
            globalData.wakeParams = { id: targetAlarm.id, mode: 'final' }
          }
          push({ url: 'page/ring.page', params: serializedRingParams })
        },
      })
    )

    y += 52

    // Actions Row 4: Clear All Alarms
    const clearBounds = getCenteredBounds(y, 44, defaultCardWidth)
    this.track(
      createWidget(widget.BUTTON, {
        x: devicePx(clearBounds.x),
        y: px(y),
        w: devicePx(clearBounds.w),
        h: px(44),
        radius: px(22),
        normal_color: COLOR.surface,
        press_color: COLOR.danger,
        text: 'Clear All Alarms',
        text_size: px(18),
        color: COLOR.danger,
        click_func: () => {
          clearAllAlarms()
          this.render()
        },
      })
    )

    y += 52

    // Actions Row 5: Dedicated Export Logs QR Button
    const exportBounds = getCenteredBounds(y, 46, defaultCardWidth)
    this.track(
      createWidget(widget.BUTTON, {
        x: devicePx(exportBounds.x),
        y: px(y),
        w: devicePx(exportBounds.w),
        h: px(46),
        radius: px(23),
        normal_color: COLOR.primaryDim,
        press_color: COLOR.primary,
        text: `Export Logs (QR Code) [${logs.length}]`,
        text_size: px(18),
        color: COLOR.text,
        click_func: () => {
          this.state.viewMode = 'qr'
          this.state.pageIdx = 0
          this.resetViewport()
          this.render()
        },
      })
    )

    y += 54

    // Row 6: Explanatory text under button
    const explanationCardBounds = getCenteredBounds(y, 44, defaultCardWidth)
    this.track(
      createWidget(widget.TEXT, {
        x: devicePx(explanationCardBounds.x),
        y: px(y),
        w: devicePx(explanationCardBounds.w),
        h: px(44),
        text: logs.length === 0
          ? 'No events recorded yet.\nSet an alarm to inspect logs.'
          : `${logs.length} events recorded.\nTap green button above to view scan QR.`,
        text_size: px(15),
        color: COLOR.textDim,
        align_h: align.CENTER_H,
        align_v: align.TOP,
        text_style: text_style.WRAP,
      })
    )

    y += 50

    // Bottom scroll padding spacer using FILL_RECT
    this.track(
      createWidget(widget.FILL_RECT, {
        x: px(0),
        y: px(y),
        w: px(dev.width || 390),
        h: px(120),
        color: COLOR.background,
      })
    )
  },

  renderQrView() {
    const sys = getSystemDiagnosticInfo()
    const logs = getLogs()
    let dev = { width: 390, height: 450 }
    try {
      dev = getDeviceInfo() || dev
    } catch (e) {}

    const isRound = isRoundScreen()
    const topY = isRound ? 72 : 52

    // Header: Title centered on round, left-aligned on square
    const titleBounds = getCenteredBounds(topY, 40, isRound ? 320 : (dev.width - 32))
    this.track(
      createWidget(widget.TEXT, {
        x: devicePx(titleBounds.x),
        y: px(topY),
        w: devicePx(titleBounds.w),
        h: px(40),
        text: 'Export Logs',
        text_size: px(22),
        color: COLOR.primary,
        align_h: isRound ? align.CENTER_H : align.LEFT,
        align_v: align.CENTER_V,
        text_style: text_style.NONE,
      })
    )

    if (logs.length === 0) {
      this.track(
        createWidget(widget.TEXT, {
          x: px(24),
          y: px(180),
          w: px(342),
          h: px(80),
          text: 'No diagnostic events recorded yet.\nSet an alarm to generate logs.',
          text_size: px(17),
          color: COLOR.textDim,
          align_h: align.CENTER_H,
          align_v: align.CENTER_V,
          text_style: text_style.WRAP,
        })
      )
      return
    }

    // Format QR data with 6 events per page (compact & safe <= 120 bytes)
    const qrData = formatLogsForQr(logs, sys, this.state.pageIdx, 6)
    const qrSize = 210
    const qrX = Math.floor(((dev.width || 390) - qrSize) / 2)
    const qrY = topY + 50
    const bgPad = 12

    // Explicitly aligned background coordinates to prevent misalignment
    this.track(
      createWidget(widget.QRCODE, {
        content: qrData.content,
        x: px(qrX),
        y: px(qrY),
        w: px(qrSize),
        h: px(qrSize),
        bg_x: px(qrX - bgPad),
        bg_y: px(qrY - bgPad),
        bg_w: px(qrSize + bgPad * 2),
        bg_h: px(qrSize + bgPad * 2),
      })
    )

    const controlsY = qrY + qrSize + bgPad + 12

    if (qrData.totalPages > 1) {
      const btnW = 104
      const pageW = (dev.width || 390) - 32 - btnW * 2

      this.track(
        createWidget(widget.BUTTON, {
          x: px(16),
          y: px(controlsY),
          w: px(btnW),
          h: px(38),
          radius: px(19),
          normal_color: this.state.pageIdx > 0 ? COLOR.surface : COLOR.surfaceAlt,
          press_color: COLOR.surfaceAlt,
          text: '< Newer',
          text_size: px(16),
          color: this.state.pageIdx > 0 ? COLOR.primary : COLOR.textDim,
          click_func: () => {
            if (this.state.pageIdx > 0) {
              this.state.pageIdx--
              this.render()
            }
          },
        })
      )

      this.track(
        createWidget(widget.TEXT, {
          x: px(16 + btnW),
          y: px(controlsY),
          w: px(pageW),
          h: px(38),
          text: `${qrData.pageIdx + 1} / ${qrData.totalPages}`,
          text_size: px(16),
          color: COLOR.text,
          align_h: align.CENTER_H,
          align_v: align.CENTER_V,
        })
      )

      this.track(
        createWidget(widget.BUTTON, {
          x: px(16 + btnW + pageW),
          y: px(controlsY),
          w: px(btnW),
          h: px(38),
          radius: px(19),
          normal_color: this.state.pageIdx < qrData.totalPages - 1 ? COLOR.surface : COLOR.surfaceAlt,
          press_color: COLOR.surfaceAlt,
          text: 'Older >',
          text_size: px(16),
          color: this.state.pageIdx < qrData.totalPages - 1 ? COLOR.primary : COLOR.textDim,
          click_func: () => {
            if (this.state.pageIdx < qrData.totalPages - 1) {
              this.state.pageIdx++
              this.render()
            }
          },
        })
      )
    }

    const scanHintY = controlsY + (qrData.totalPages > 1 ? 44 : 8)
    const scanHintBounds = getCenteredBounds(scanHintY, 24, isRound ? 320 : (dev.width - 32))
    this.track(
      createWidget(widget.TEXT, {
        x: devicePx(scanHintBounds.x),
        y: px(scanHintY),
        w: devicePx(scanHintBounds.w),
        h: px(24),
        text: `Point camera to scan (${logs.length} events)`,
        text_size: px(14),
        color: COLOR.textDim,
        align_h: align.CENTER_H,
        align_v: align.CENTER_V,
      })
    )
  },

  runVibrationTest() {
    try {
      if (this.state.testTimer) {
        clearTimeout(this.state.testTimer)
        this.state.testTimer = null
      }
      if (!this.state.testVibrator) {
        this.state.testVibrator = new Vibrator()
      }
      const v = this.state.testVibrator
      const scene = VIBRATOR_SCENE_TIMER || 'VIBRATOR_SCENE_TIMER'
      try {
        v.setMode({ mode: scene })
      } catch (e) {
        try {
          v.setMode(scene)
        } catch (e2) {}
      }
      try {
        v.start({ mode: scene })
      } catch (e) {
        try {
          v.start()
        } catch (e2) {}
      }
      this.state.testTimer = setTimeout(() => {
        try {
          v.stop()
        } catch (e) {}
      }, 3000)
    } catch (e) {}
  },

  onDestroy() {
    this._isDestroyed = true
    this._gestureCallback = null
    try {
      if (typeof offGesture === 'function') {
        offGesture()
      }
    } catch (gestureError) {}
    if (this.state.testTimer) {
      clearTimeout(this.state.testTimer)
      this.state.testTimer = null
    }
    if (this.state.testVibrator) {
      try {
        this.state.testVibrator.stop()
      } catch (e) {}
      this.state.testVibrator = null
    }
    this.clear()
  },
})
