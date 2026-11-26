import { set, cancel, getAllAlarms } from '@zos/alarm'
import { SMART_CHECK_INTERVAL_SEC } from './constants'
import { getAlarms, saveAlarms, upsertAlarm } from './repository'
import { logEvent } from './diagnostics'

const RING_URL = 'page/ring.page'

/**
 * Computes next UTC timestamp (seconds) at which `hour:minute` occurs, respecting the
 * `days` weekday bitmask (bit 0 = Monday .. bit 6 = Sunday). `days === 0`
 * means "next time this clock time occurs" (today or tomorrow).
 *
 * @param {number} hour
 * @param {number} minute
 * @param {number} days - bitmask
 * @param {Date} [from=new Date()]
 * @returns {number} UTC epoch seconds
 */
export function computeNextTimestamp(hour, minute, days, from = new Date()) {
  const base = new Date(from)
  base.setSeconds(0, 0)

  if (!days) {
    const candidate = new Date(base)
    candidate.setHours(hour, minute, 0, 0)
    if (candidate.getTime() <= from.getTime()) {
      candidate.setDate(candidate.getDate() + 1)
    }
    return Math.floor(candidate.getTime() / 1000)
  }

  for (let offset = 0; offset < 8; offset++) {
    const candidate = new Date(base)
    candidate.setDate(candidate.getDate() + offset)
    candidate.setHours(hour, minute, 0, 0)

    // JS getDay(): 0 = Sunday .. 6 = Saturday. Our bitmask bit index: 0 = Monday .. 6 = Sunday.
    const jsDay = candidate.getDay()
    const bitIndex = jsDay === 0 ? 6 : jsDay - 1
    const matchesDay = (days & (1 << bitIndex)) !== 0
    const isInFuture = candidate.getTime() > from.getTime()

    if (matchesDay && isInFuture) {
      return Math.floor(candidate.getTime() / 1000)
    }
  }

  return Math.floor(base.getTime() / 1000)
}

/**
 * Picks the enabled alarm that fires soonest. Disabled alarms never contribute
 * to the countdown, so they are ignored here.
 *
 * @param {import('./model').Alarm[]} [alarmList]
 * @param {Date} [from=new Date()]
 * @returns {{ alarm: import('./model').Alarm, targetTime: number } | null}
 */
export function getNextAlarm(alarmList = null, from = new Date()) {
  const list = Array.isArray(alarmList) ? alarmList : getAlarms()
  let best = null
  for (let i = 0; i < list.length; i++) {
    const alarm = list[i]
    if (!alarm || !alarm.enabled) continue
    const targetTime = computeNextTimestamp(alarm.hour, alarm.minute, alarm.days, from)
    if (!best || targetTime < best.targetTime) {
      best = { alarm, targetTime }
    }
  }
  return best
}

export function toRawAlarmId(item) {
  if (!item) return 0
  return typeof item === 'object' && item !== null ? Number(item.id) || 0 : Number(item) || 0
}

export function cancelIfSet(id) {
  const rawId = toRawAlarmId(id)
  if (!rawId) return
  try {
    try {
      cancel({ id: rawId })
    } catch (e1) {
      cancel(rawId)
    }
  } catch (e) {
    logEvent('CANCEL_ERR', { id: rawId, err: String(e && e.message ? e.message : e) })
  }
}

/**
 * Cancels active native OS alarms associated with the alarm entity.
 * @param {import('./model').Alarm} alarm
 */
export function cancelNative(alarm) {
  if (!alarm) return
  try {
    if (alarm.nativeIds) {
      cancelIfSet(alarm.nativeIds.final)
      cancelIfSet(alarm.nativeIds.check)
    }
    logEvent('CANCEL_NATIVE', { id: alarm.id, prevFinal: alarm.nativeIds?.final })
    alarm.nativeIds = { final: 0, check: 0 }
  } catch (e) {}
}

/**
 * Cancels all native OS alarms registered for this mini-program.
 */
export function cancelAllNative() {
  try {
    if (typeof getAllAlarms === 'function') {
      const raw = getAllAlarms() || []
      for (const item of raw) {
        cancelIfSet(item)
      }
    }
  } catch (e) {}
}

/**
 * Cancels all active OS timers and wipes all stored alarms from the repository.
 */
export function clearAllAlarms() {
  const all = getAlarms()
  for (const a of all) {
    cancelNative(a)
  }
  cancelAllNative()
  saveAlarms([])
  logEvent('ALARMS_RESET', { count: all.length })
}

/**
 * Disarms the exact-time final timer of an alarm entity, zeroing its ID and persisting.
 * Used when an early Smart Wake trigger occurs.
 * @param {import('./model').Alarm} alarm
 */
export function disarmFinalTimer(alarm) {
  if (!alarm || !alarm.nativeIds) return
  if (alarm.nativeIds.final) {
    cancelIfSet(alarm.nativeIds.final)
    alarm.nativeIds.final = 0
    upsertAlarm(alarm)
  }
}

/**
 * Arms (or re-arms) the native OS timers for an alarm: the exact-time "final"
 * alarm, and, if smart-wake is enabled, an earlier "check" alarm that polls
 * heart rate at the start of the wake window.
 *
 * @param {import('./model').Alarm} alarm
 * @param {Date} [from=new Date()]
 * @returns {import('./model').Alarm}
 */
export function scheduleAlarm(alarm, from = new Date()) {
  cancelNative(alarm)

  const targetTime = computeNextTimestamp(alarm.hour, alarm.minute, alarm.days, from)
  alarm.targetTime = targetTime

  alarm.nativeIds.final = set({
    url: RING_URL,
    time: targetTime,
    store: true,
    param: JSON.stringify({ id: alarm.id, mode: 'final' }),
  })

  logEvent('SCHEDULE', {
    id: alarm.id,
    h: alarm.hour,
    m: alarm.minute,
    target: targetTime,
    nativeId: alarm.nativeIds.final,
  })

  if (alarm.smart) {
    const windowStart = targetTime - alarm.smartWindow * 60
    const checksAvailable = Math.max(
      1,
      Math.floor((alarm.smartWindow * 60) / SMART_CHECK_INTERVAL_SEC)
    )
    const firstCheckTime = Math.max(windowStart, Math.floor(Date.now() / 1000) + 5)

    alarm.nativeIds.check = set({
      url: RING_URL,
      time: firstCheckTime,
      store: true,
      param: JSON.stringify({
        id: alarm.id,
        mode: 'smart-check',
        checksRemaining: checksAvailable,
        finalTime: targetTime,
      }),
    })
  }

  upsertAlarm(alarm)
  return alarm
}

/**
 * Schedules the next periodic heart-rate check within a smart-wake window.
 */
export function scheduleNextCheck(alarm, checksRemaining, finalTime) {
  cancelIfSet(alarm.nativeIds.check)

  alarm.nativeIds.check = set({
    url: RING_URL,
    delay: SMART_CHECK_INTERVAL_SEC,
    store: true,
    param: JSON.stringify({
      id: alarm.id,
      mode: 'smart-check',
      checksRemaining,
      finalTime,
    }),
  })

  upsertAlarm(alarm)
}

/**
 * Called once the ring screen has been dismissed or challenge completed.
 * Re-arms repeating alarms or disables one-shot alarms.
 * @param {import('./model').Alarm} alarm
 * @param {string} [wakeMode='final'] - 'final' | 'smart-check' | 'captcha-fail'
 */
export function rearmAfterRing(alarm, wakeMode = 'final') {
  if (!alarm) return
  try {
    cancelNative(alarm)

    if (alarm.days) {
      if (wakeMode === 'smart-check') {
        // Today's wake-up already completed early via Smart Wake.
        // Advance schedule calculation past the target time of the alarm that just rang,
        // correctly handling midnight crossing (e.g. 00:15 alarm triggered at 23:55).
        const nowSec = Math.floor(Date.now() / 1000)
        let baseSec = alarm.targetTime || 0
        if (!baseSec || baseSec <= nowSec) {
          const windowSec = (alarm.smartWindow || 10) * 60
          baseSec = nowSec + windowSec
        }
        scheduleAlarm(alarm, new Date((baseSec + 1) * 1000))
      } else {
        scheduleAlarm(alarm)
      }
      logEvent('REARM_REPEAT', { id: alarm.id, days: alarm.days })
    } else {
      alarm.enabled = false
      alarm.targetTime = 0
      alarm.nativeIds = { final: 0, check: 0 }
      upsertAlarm(alarm)
      logEvent('DISARM_ONCE', { id: alarm.id })
    }
  } catch (e) {
    logEvent('REARM_ERR', { id: alarm.id, err: String(e && e.message ? e.message : e) })
  }
}

/**
 * Snoozes an alarm for the given minutes by setting a delayed native timer.
 * @param {import('./model').Alarm} alarm
 * @param {number} minutes
 */
export function snooze(alarm, minutes) {
  cancelNative(alarm)
  alarm.targetTime = Math.floor(Date.now() / 1000) + minutes * 60
  alarm.nativeIds.final = set({
    url: RING_URL,
    delay: minutes * 60,
    store: true,
    param: JSON.stringify({ id: alarm.id, mode: 'final' }),
  })
  logEvent('SNOOZE', { id: alarm.id, minutes, nativeId: alarm.nativeIds.final, targetTime: alarm.targetTime })
  upsertAlarm(alarm)
}

/**
 * Verifies that all enabled alarms have active native timers registered in Zepp OS.
 * If any enabled alarm lost its timer (e.g. after mini-program update or watch reboot),
 * automatically re-arms it. Expired one-shot alarms are permanently disabled instead.
 * @returns {number} count of alarms re-armed
 */
export function reconcileTimers() {
  let rearmedCount = 0
  try {
    const alarms = getAlarms()
    let activeOsIds = []
    try {
      if (typeof getAllAlarms === 'function') {
        const raw = getAllAlarms() || []
        activeOsIds = raw.map(toRawAlarmId).filter(Boolean)
      }
    } catch (e) {}

    const nowSec = Math.floor(Date.now() / 1000)

    for (const alarm of alarms) {
      if (alarm.enabled) {
        const hasFinal =
          alarm.nativeIds &&
          alarm.nativeIds.final &&
          activeOsIds.includes(alarm.nativeIds.final)

        if (!hasFinal) {
          if (!alarm.days) {
            // One-shot ("Once") alarm:
            // Check if it already expired:
            // 1. If alarm.targetTime is set, check if targetTime <= nowSec.
            // 2. If alarm.targetTime is missing/0 (legacy alarm), check if today's hour:minute has already passed.
            const now = new Date(nowSec * 1000)
            const alarmClockMin = alarm.hour * 60 + alarm.minute
            const nowClockMin = now.getHours() * 60 + now.getMinutes()

            const isExpired = alarm.targetTime
              ? alarm.targetTime <= nowSec
              : alarmClockMin < nowClockMin

            if (isExpired) {
              alarm.enabled = false
              alarm.targetTime = 0
              alarm.nativeIds = { final: 0, check: 0 }
              upsertAlarm(alarm)
              logEvent('EXPIRE_ONCE', {
                id: alarm.id,
                time: `${alarm.hour}:${alarm.minute}`,
              })
              continue
            }
          }

          scheduleAlarm(alarm)
          rearmedCount++
          logEvent('AUTO_RESCHEDULE', {
            id: alarm.id,
            time: `${alarm.hour}:${alarm.minute}`,
            newNativeId: alarm.nativeIds ? alarm.nativeIds.final : 0,
          })
        }
      }
    }
  } catch (e) {
    logEvent('RECONCILE_ERR', { err: String(e && e.message ? e.message : e) })
  }
  return rearmedCount
}

