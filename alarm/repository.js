import { LocalStorage } from '@zos/storage'
import { STORAGE_KEY_ALARMS, STORAGE_KEY_NEXT_ID } from './constants'
import { normalizeAlarm } from './model'

const STORAGE_PATH = 'smart_alarm_repo'

/**
 * Opens a fresh LocalStorage handle for one repository operation.
 *
 * A LocalStorage instance keeps the whole file in memory for its lifetime. The
 * widget is built as a separate JS bundle, so a module-level handle captured
 * whichever alarms existed when that bundle first ran. It then served that
 * snapshot forever and wrote it back over alarms edited in the app. Opening a
 * handle per operation makes every read hit the current file and every write
 * start from the current file instead of an old snapshot.
 *
 * @returns {LocalStorage}
 */
function openStorage() {
  return new LocalStorage(STORAGE_PATH)
}

/**
 * Retrieves all stored alarms, normalizing any legacy records.
 * @returns {import('./model').Alarm[]}
 */
export function getAlarms() {
  const list = openStorage().getItem(STORAGE_KEY_ALARMS, [])
  return list.map(normalizeAlarm)
}

/**
 * Persists the entire alarms list to storage.
 * @param {import('./model').Alarm[]} alarms
 */
export function saveAlarms(alarms) {
  openStorage().setItem(STORAGE_KEY_ALARMS, alarms)
}

/**
 * Finds an alarm by its ID.
 * @param {number} id
 * @returns {import('./model').Alarm|null}
 */
export function getAlarmById(id) {
  const numId = Number(id) || 0
  const alarm = getAlarms().find((a) => a.id === numId)
  return alarm ? normalizeAlarm(alarm) : null
}

/**
 * Inserts or updates an alarm entity in storage.
 * @param {import('./model').Alarm} alarm
 * @returns {import('./model').Alarm}
 */
export function upsertAlarm(alarm) {
  normalizeAlarm(alarm)
  const alarms = getAlarms()
  const index = alarms.findIndex((a) => a.id === alarm.id)
  if (index >= 0) {
    alarms[index] = alarm
  } else {
    alarms.push(alarm)
  }
  saveAlarms(alarms)
  return alarm
}

/**
 * Deletes an alarm by ID from storage.
 * @param {number} id
 */
export function removeAlarm(id) {
  const numId = Number(id) || 0
  saveAlarms(getAlarms().filter((a) => a.id !== numId))
}

/**
 * Generates and increments the next available alarm ID.
 * @returns {number}
 */
export function nextAlarmId() {
  const storage = openStorage()
  const id = Number(storage.getItem(STORAGE_KEY_NEXT_ID, 1)) || 1
  storage.setItem(STORAGE_KEY_NEXT_ID, id + 1)
  return id
}
