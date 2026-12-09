import { exit, home, back } from '@zos/router'
import { px } from '@zos/utils'
import {
  Vibrator,
  VIBRATOR_SCENE_TIMER,
  VIBRATOR_SCENE_CALL,
  VIBRATOR_SCENE_SHORT_LIGHT,
  VIBRATOR_SCENE_SHORT_MIDDLE,
  VIBRATOR_SCENE_SHORT_STRONG,
  VIBRATOR_SCENE_NOTIFICATION,
} from '@zos/sensor'
import { set as setNativeAlarm } from '@zos/alarm'
import {
  setPageBrightTime,
  pauseDropWristScreenOff,
  resetDropWristScreenOff,
  pausePalmScreenOff,
  resetPalmScreenOff,
} from '@zos/display'
import * as display from '@zos/display'
import {
  getAlarmById,
  getAlarms,
  scheduleNextCheck,
  rearmAfterRing,
  snooze,
  cancelIfSet,
  disarmFinalTimer,
  checkForWakeSignal,
  SNOOZE_MINUTES,
  DEFAULT_SNOOZE_MINUTES,
  logEvent,
  getActiveChallenges,
  resolveVibrationPreset,
  getGentleVibrationStage,
  pickDefinedScene,
} from '../alarm'

const GENTLE_SCENES = {
  SHORT_LIGHT: pickDefinedScene(VIBRATOR_SCENE_SHORT_LIGHT, VIBRATOR_SCENE_SHORT_MIDDLE, VIBRATOR_SCENE_NOTIFICATION, VIBRATOR_SCENE_TIMER),
  SHORT_MIDDLE: pickDefinedScene(VIBRATOR_SCENE_SHORT_MIDDLE, VIBRATOR_SCENE_SHORT_LIGHT, VIBRATOR_SCENE_NOTIFICATION, VIBRATOR_SCENE_TIMER),
  SHORT_STRONG: pickDefinedScene(VIBRATOR_SCENE_SHORT_STRONG, VIBRATOR_SCENE_NOTIFICATION, VIBRATOR_SCENE_SHORT_MIDDLE, VIBRATOR_SCENE_TIMER),
}

function triggerVibratorScene(vibrator, scene) {
  if (!vibrator || scene === undefined || scene === null) return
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
import { COLOR, formatTime, WidgetTracker, getSkin } from '../ui'
import { getCaptcha } from '../captcha'
import { lockExit, unlockExit } from '../utils/anti-exit'

function getCurrentClockTime() {
  const now = new Date()
  return formatTime(now.getHours(), now.getMinutes())
}

/**
 * Safely exits the ring application back to the watch face.
 * Uses home() first (standard for Zepp OS alarm wake-ups) to prevent
 * watchdog reboots caused by empty activity launcher stacks.
 */
function safeExit() {
  try {
    unlockExit()
  } catch (e) {}
  try {
    resetDropWristScreenOff()
  } catch (e) {}
  try {
    resetPalmScreenOff()
  } catch (e) {}
  try {
    if (typeof display.setWakeUpRelaunch === 'function') {
      display.setWakeUpRelaunch({ relaunch: false })
    }
  } catch (e) {}
  logEvent('SAFE_EXIT')
  try {
    if (typeof home === 'function') {
      home()
      return
    }
  } catch (e) {}
  try {
    if (typeof exit === 'function') {
      exit()
      return
    }
  } catch (e) {}
  try {
    if (typeof back === 'function') {
      back()
      return
    }
  } catch (e) {}
}

Page({
  state: {
    alarm: null,
    wake: null,
    ringing: false,
    vibrator: null,
    tracker: new WidgetTracker(),
    captchaFailed: false,
    activeStrategy: null,
    fallbackAlarmId: null,
    challengeQueue: [],
    challengeIndex: 0,
  },

  onInit(param) {
    this.state.captchaFailed = false
    this.state.challengeQueue = []
    this.state.challengeIndex = 0
    this._isCompleting = false
    let wake = null
    if (param) {
      try {
        wake = typeof param === 'string' ? JSON.parse(param) : param
      } catch (e) {}
    }
    if (!wake) {
      try {
        const app = typeof getApp === 'function' ? getApp() : null
        const globalData = app ? (app.globalData || app._options?.globalData) : null
        if (globalData && globalData.wakeParams) {
          wake = globalData.wakeParams
          globalData.wakeParams = null // consume so subsequent manual launch starts clean
        }
      } catch (e) {}
    }

    // Fallback for Cold-Start / Deep Sleep param loss:
    // If woken by @zos/alarm but param was dropped/empty by OS, search for the enabled alarm
    // closest to the current clock time instead of exiting!
    if (!wake || !wake.id) {
      const allAlarms = getAlarms()
      const now = new Date()
      const currentMin = now.getHours() * 60 + now.getMinutes()
      const candidate = allAlarms
        .filter((a) => a.enabled)
        .sort((a, b) => {
          const diffA = Math.min(
            Math.abs(currentMin - (a.hour * 60 + a.minute)),
            1440 - Math.abs(currentMin - (a.hour * 60 + a.minute))
          )
          const diffB = Math.min(
            Math.abs(currentMin - (b.hour * 60 + b.minute)),
            1440 - Math.abs(currentMin - (b.hour * 60 + b.minute))
          )
          return diffA - diffB
        })[0]

      if (candidate) {
        wake = { id: candidate.id, mode: 'final' }
      }
    }

    this.state.wake = wake

    logEvent('RING_INIT', {
      wake: wake ? { id: wake.id, mode: wake.mode } : null,
      clock: getCurrentClockTime(),
    })

    if (!wake || !wake.id) {
      logEvent('RING_EXIT_NO_WAKE')
      safeExit()
      return
    }

    const alarm = getAlarmById(wake.id)
    this.state.alarm = alarm

    if (!alarm || !alarm.enabled) {
      logEvent('RING_EXIT_NOT_ENABLED', { id: wake.id })
      safeExit()
      return
    }

    // Arm anti-death watchdog: keep app relaunching if screen was turned off
    try {
      if (typeof display.setWakeUpRelaunch === 'function') {
        display.setWakeUpRelaunch({ relaunch: true })
      }
    } catch (e) {}

    if (wake.mode === 'smart-check') {
      if (checkForWakeSignal()) {
        logEvent('SMART_WAKE_TRIGGER', { id: alarm.id })
        disarmFinalTimer(alarm)
        this.state.ringing = true
      } else {
        const remaining = (wake.checksRemaining || 1) - 1
        const nowSec = Math.floor(Date.now() / 1000)
        logEvent('SMART_CHECK_SILENT', { id: alarm.id, remaining })
        if (remaining > 0 && nowSec < wake.finalTime) {
          scheduleNextCheck(alarm, remaining, wake.finalTime)
        }
        safeExit()
      }
    } else if (wake.mode === 'captcha-fail') {
      // Re-woken by OS fallback timer because user did not complete challenge in time
      logEvent('CAPTCHA_FAIL_LOOP', { id: alarm.id })
      this.state.captchaFailed = true
      this.state.ringing = true
    } else {
      logEvent('RING_ARMED', { id: alarm.id, h: alarm.hour, m: alarm.minute })
      this.state.ringing = true
    }
  },

  build() {
    if (!this.state.ringing) return

    this.clearWidgets()

    // Keep screen on and pause wrist drop screen off while alarm is ringing!
    try {
      setPageBrightTime({ brightTime: 180000 })
      pauseDropWristScreenOff({ duration: 180000 })
      pausePalmScreenOff({ duration: 180000 })
      if (typeof display.setWakeUpRelaunch === 'function') {
        display.setWakeUpRelaunch({ relaunch: true })
      }
    } catch (e) {}

    // Strict Anti-Exit Lock: block physical buttons and swipe gestures during ringing
    try {
      lockExit()
    } catch (e) {}

    const early = this.state.wake && this.state.wake.mode === 'smart-check'
    const failedCaptcha = this.state.captchaFailed

    let wakeMessage = 'Wake up!'
    if (early) {
      wakeMessage = 'Light sleep detected\nRise and shine'
    } else if (failedCaptcha) {
      wakeMessage = 'Challenge not finished!\nWake up!'
    }

    const snoozeConfigured =
      this.state.alarm && typeof this.state.alarm.snooze === 'boolean'
        ? this.state.alarm.snooze
        : true
    // With an active CAPTCHA the ring screen only offers Dismiss; Snooze is
    // available inside the challenge (below the fold).
    const hasChallenge = getActiveChallenges(this.state.alarm && this.state.alarm.captcha).length > 0
    const snoozeButtonEnabled = hasChallenge ? false : snoozeConfigured
    const snoozeMin =
      (this.state.alarm && this.state.alarm.snoozeMinutes) || DEFAULT_SNOOZE_MINUTES

    // Auto-snooze safety timer: if no user interaction after 120s of ringing, postpone or re-arm
    if (this._autoSnoozeTimer) {
      clearTimeout(this._autoSnoozeTimer)
      this._autoSnoozeTimer = null
    }
    this._autoSnoozeTimer = setTimeout(() => {
      if (this.state.ringing) {
        logEvent('AUTO_SNOOZE', { id: this.state.alarm?.id })
        if (snoozeConfigured) {
          this.onSnooze()
        } else {
          rearmAfterRing(this.state.alarm, this.state.wake?.mode)
          safeExit()
        }
      }
    }, 120000)

    // Render the watch face appearance using the configured Skin adapter
    try {
      const skin = getSkin(this.state.alarm?.skin || 'classic')
      skin.renderRing(
        { tracker: this.state.tracker, px },
        {
          timeStr: getCurrentClockTime(),
          message: wakeMessage,
          isWarning: failedCaptcha,
          snoozeMinutes: snoozeMin,
          snoozeEnabled: snoozeButtonEnabled,
          onSnooze: () => this.onSnooze(),
          onDismiss: () => this.onDismiss(),
        }
      )
    } catch (e) {}

    this.startVibration()
  },

  startVibration() {
    this.stopVibration()
    try {
      if (!this.state.vibrator) {
        this.state.vibrator = new Vibrator()
      }
      const vibrator = this.state.vibrator
      if (!vibrator) return

      const preset = resolveVibrationPreset(this.state.alarm, this.state.captchaFailed)

      if (preset === 'gentle') {
        const startedAt = Date.now()
        const runGentleBurst = () => {
          if (!this.state.ringing || !this.state.vibrator) {
            this.stopVibration()
            return
          }
          const stage = getGentleVibrationStage(Date.now() - startedAt)
          const scene = GENTLE_SCENES[stage.sceneKey]
          let tapIndex = 0

          const fireNextTap = () => {
            if (!this.state.ringing || !this.state.vibrator) {
              this.stopVibration()
              return
            }
            triggerVibratorScene(this.state.vibrator, scene)
            tapIndex += 1
            if (tapIndex < stage.taps) {
              this._vibratorStepTimer = setTimeout(fireNextTap, stage.tapGapMs)
            } else {
              this._vibratorStepTimer = setTimeout(runGentleBurst, stage.pauseMs)
            }
          }

          fireNextTap()
        }
        logEvent('VIBRATE_START', { preset: 'gentle', scene: 'SHORT_LIGHT' })
        runGentleBurst()
        return
      }

      const scene = pickDefinedScene(VIBRATOR_SCENE_TIMER, VIBRATOR_SCENE_CALL)
      triggerVibratorScene(vibrator, scene)
      logEvent('VIBRATE_START', { preset: 'default', scene: 'TIMER' })

      // Resilient vibration pulse heartbeat:
      // Zepp OS audio/haptic hardware may be in low-power standby during initial page init.
      // Re-issuing start({ mode: VIBRATOR_SCENE_TIMER }) every 2s ensures the motor stays actively vibrating while ringing.
      this._vibratorPulseTimer = setInterval(() => {
        if (this.state.ringing && this.state.vibrator) {
          triggerVibratorScene(this.state.vibrator, scene)
        } else {
          this.stopVibration()
        }
      }, 2000)
    } catch (e) {}
  },

  stopVibration() {
    if (this._vibratorPulseTimer) {
      clearInterval(this._vibratorPulseTimer)
      this._vibratorPulseTimer = null
    }
    if (this._vibratorStepTimer) {
      clearTimeout(this._vibratorStepTimer)
      this._vibratorStepTimer = null
    }
    if (this.state.vibrator) {
      try {
        this.state.vibrator.stop()
      } catch (e) {}
    }
  },

  onSnooze() {
    if (this._autoSnoozeTimer) {
      clearTimeout(this._autoSnoozeTimer)
      this._autoSnoozeTimer = null
    }
    if (this._exitTimer) {
      clearTimeout(this._exitTimer)
      this._exitTimer = null
    }
    this.cancelFallbackTimer()
    if (this.state.activeStrategy) {
      try {
        this.state.activeStrategy.cleanup(true)
      } catch (e) {}
      this.state.activeStrategy = null
    }
    this.state.challengeQueue = []
    this.state.challengeIndex = 0
    this.stopVibration()
    const snoozeMin =
      (this.state.alarm && this.state.alarm.snoozeMinutes) || DEFAULT_SNOOZE_MINUTES
    snooze(this.state.alarm, snoozeMin)
    safeExit()
  },

  onDismiss() {
    if (this._autoSnoozeTimer) {
      clearTimeout(this._autoSnoozeTimer)
      this._autoSnoozeTimer = null
    }
    const captchaConfig = this.state.alarm && this.state.alarm.captcha
    const activeList = getActiveChallenges(captchaConfig)
    const queue = activeList.filter((item) => {
      const strategy = getCaptcha(item.type)
      return strategy && strategy.id !== 'none'
    })

    if (queue.length === 0) {
      this.cancelFallbackTimer()
      this.stopVibration()
      rearmAfterRing(this.state.alarm, this.state.wake?.mode)
      safeExit()
      return
    }

    this.state.challengeQueue = queue
    this.state.challengeIndex = 0
    this.startCurrentChallenge()
  },

  startCurrentChallenge() {
    const queue = this.state.challengeQueue
    const currentIndex = this.state.challengeIndex
    if (!queue || currentIndex >= queue.length) {
      this.onAllChallengesComplete()
      return
    }

    const currentConfig = queue[currentIndex]
    const strategy = getCaptcha(currentConfig.type)
    if (!strategy || strategy.id === 'none') {
      this.state.challengeIndex++
      this.startCurrentChallenge()
      return
    }

    this.cancelFallbackTimer()
    this.stopVibration()
    this.clearWidgets()

    const timeoutSec = currentConfig.timeoutSec || this.state.alarm?.captcha?.timeoutSec || 180
    this.armFallbackTimer(timeoutSec)

    const mergedConfig = {
      ...this.state.alarm?.captcha,
      ...currentConfig,
      steps: currentConfig.target || currentConfig.steps || this.state.alarm?.captcha?.steps || 30,
      jumps: currentConfig.target || currentConfig.jumps || 20,
      timeoutSec,
      challengeIndex: currentIndex + 1,
      totalChallenges: queue.length,
    }

    this.state.activeStrategy = strategy
    try {
      strategy.start({
        trackWidget: (w) => this.track(w),
        clearWidgets: () => this.clearWidgets(),
        alarm: this.state.alarm,
        config: mergedConfig,
        onSuccess: () => this.onCaptchaSuccess(),
        onFail: () => this.onCaptchaFail(),
        onSnooze: () => this.onSnooze(),
      })
    } catch (e) {
      logEvent('CAPTCHA_START_ERR', { error: String(e && e.message ? e.message : e) })
      this.state.challengeIndex++
      const activeQueue = this.state.challengeQueue
      if (activeQueue && this.state.challengeIndex < activeQueue.length) {
        this.startCurrentChallenge()
      } else {
        this.onAllChallengesComplete()
      }
    }
  },

  armFallbackTimer(timeoutSec) {
    const nowSec = Math.floor(Date.now() / 1000)
    // Add 15s grace period so native watchdog timer never fires while
    // the app is in foreground and handling its own in-app countdown.
    const watchdogSec = timeoutSec + 15
    try {
      this.state.fallbackAlarmId = setNativeAlarm({
        url: 'page/ring.page',
        time: nowSec + watchdogSec,
        store: true,
        param: JSON.stringify({ id: this.state.alarm.id, mode: 'captcha-fail' }),
      })
    } catch (e) {}
  },

  cancelFallbackTimer() {
    if (this.state.fallbackAlarmId) {
      cancelIfSet(this.state.fallbackAlarmId)
      this.state.fallbackAlarmId = null
    }
  },

  /**
   * CAPTCHA = SUCCESS: Alarm is officially dismissed and re-armed for next occurrence.
   */
  onCaptchaSuccess() {
    if (!this.state.activeStrategy) return
    this.cancelFallbackTimer()
    if (this.state.activeStrategy) {
      try {
        this.state.activeStrategy.cleanup(false)
      } catch (e) {}
      this.state.activeStrategy = null
    }

    this.state.challengeIndex++
    const queue = this.state.challengeQueue
    if (queue && this.state.challengeIndex < queue.length) {
      this.startCurrentChallenge()
      return
    }

    this.onAllChallengesComplete()
  },

  onAllChallengesComplete() {
    if (this._isCompleting) return
    this._isCompleting = true
    this.cancelFallbackTimer()
    if (this.state.activeStrategy) {
      try {
        this.state.activeStrategy.cleanup(false)
      } catch (e) {}
      this.state.activeStrategy = null
    }
    this.clearWidgets()

    const skin = getSkin(this.state.alarm?.skin || 'classic')
    try {
      skin.renderSuccess(
        { tracker: this.state.tracker, px },
        { message: '✓ AWAKE!\nChallenge complete' }
      )
    } catch (e) {}

    try {
      rearmAfterRing(this.state.alarm, this.state.wake?.mode)
    } catch (e) {}

    this._exitTimer = setTimeout(() => {
      this.stopVibration()
      safeExit()
    }, 1500)
  },

  /**
   * CAPTCHA = FAIL: Time expired or challenge failed. Return to ringing with updated current time!
   */
  onCaptchaFail() {
    if (!this.state.activeStrategy) return
    this.cancelFallbackTimer()
    if (this.state.activeStrategy) {
      try {
        this.state.activeStrategy.cleanup(true)
      } catch (e) {}
      this.state.activeStrategy = null
    }
    this.state.challengeQueue = []
    this.state.challengeIndex = 0
    this.state.captchaFailed = true
    this.state.ringing = true

    // Re-arm screen brightness, pause wrist-drop screen off, and lock exit immediately
    try {
      setPageBrightTime({ brightTime: 180000 })
      pauseDropWristScreenOff({ duration: 180000 })
      pausePalmScreenOff({ duration: 180000 })
    } catch (e) {}
    try {
      lockExit()
    } catch (e) {}

    try {
      this.build()
    } catch (e) {
      this.startVibration()
    }
  },

  clearWidgets() {
    this.state.tracker.clear()
  },

  track(w) {
    return this.state.tracker.track(w)
  },

  onDestroy() {
    logEvent('RING_DESTROY')
    if (this._autoSnoozeTimer) {
      clearTimeout(this._autoSnoozeTimer)
      this._autoSnoozeTimer = null
    }
    if (this._hapticTimer) {
      clearTimeout(this._hapticTimer)
      this._hapticTimer = null
    }
    if (this._exitTimer) {
      clearTimeout(this._exitTimer)
      this._exitTimer = null
    }
    if (this._vibratorPulseTimer) {
      clearInterval(this._vibratorPulseTimer)
      this._vibratorPulseTimer = null
    }
    try {
      unlockExit()
    } catch (e) {}
    this.stopVibration()
    this.state.vibrator = null
    try {
      resetDropWristScreenOff()
    } catch (e) {}
    try {
      resetPalmScreenOff()
    } catch (e) {}
    try {
      if (typeof display.setWakeUpRelaunch === 'function') {
        display.setWakeUpRelaunch({ relaunch: false })
      }
    } catch (e) {}
    if (this.state.activeStrategy) {
      // Clean up challenge runtime UI and sensors, but keep fallback OS alarm
      // active so the alarm rings if the user closed the app without solving!
      this.state.activeStrategy.cleanup(false)
      this.state.activeStrategy = null
    }
    this.clearWidgets()
  },
})
