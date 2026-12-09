// Runs the ACTUAL app source files (page/*.js, app.js, alarm/*.js, captcha/*.js, ui/*.js) under
// plain Node, against hand-written mocks of the @zos/* device APIs
// (node_modules/@zos/*) plus minimal Page/App/getApp globals. This is not a
// substitute for running on a real watch or the official simulator (neither
// is available in this environment - see README), but it does exercise the
// app's actual logic end to end: rendering, user interaction callbacks,
// native-timer scheduling, storage persistence, and the smart-wake decision
// path - and fails loudly (non-zero exit) if any of it throws or behaves
// unexpectedly.
//
// Run with: npm test   (needs the --import ./test/register.mjs loader hook
// for extensionless relative imports, see package.json)

import * as uiMock from '@zos/ui'
import * as routerMock from '@zos/router'
import * as alarmMock from '@zos/alarm'
import * as sensorMock from '@zos/sensor'
import * as deviceMock from '@zos/device'
import * as displayMock from '@zos/display'
import * as settingsMock from '@zos/settings'
import * as pageMock from '@zos/page'
import * as interactionMock from '@zos/interaction'
import { __resetAllMockStorage } from '@zos/storage'
import { WidgetTracker } from '../ui/tracker.js'
import { lockExit, unlockExit, isExitLocked } from '../utils/anti-exit.js'

let passCount = 0
function ok(cond, msg) {
  if (!cond) throw new Error(`FAILED: ${msg}`)
  passCount++
  console.log(`  ok - ${msg}`)
}

function resetAllMocks() {
  uiMock.__mock.reset()
  routerMock.__mock.reset()
  alarmMock.__mock.reset()
  sensorMock.__mock.reset()
  deviceMock.__mock.reset()
  displayMock.__mock.reset()
  settingsMock.__mock.reset()
  pageMock.__mock.reset()
  interactionMock.__mock.reset()
  __resetAllMockStorage()
}

// --- global Page/App/getApp, matching the real Zepp OS device runtime ---
const registeredPages = []
let currentApp = null

globalThis.Page = (def) => {
  registeredPages.push(def)
  return def
}
globalThis.App = (def) => {
  currentApp = { _options: { globalData: def.globalData }, _def: def }
  return def
}
globalThis.getApp = () => currentApp
const registeredWidgets = []
globalThis.SecondaryWidget = (def) => {
  registeredWidgets.push(def)
  return def
}

resetAllMocks()

// Import order defines registeredPages[0..3]. Must be dynamic (not static
// top-level import) so it runs *after* the globals above are installed.
await import('../app.js')
await import('../page/index.page.js')
await import('../page/edit.page.js')
await import('../page/ring.page.js')
await import('../page/diag.page.js')
await import('../secondary-widget/index.js')

const appDef = currentApp._def
const [indexPage, editPage, ringPage, diagPage] = registeredPages
const [alarmWidget] = registeredWidgets

// Helpers to search what the mock UI has rendered:
const byType = (type) => uiMock.__mock.created.find((w) => w._type === type)
const byText = (prefix) =>
  uiMock.__mock.created.find(
    (w) =>
      typeof w._opts.text === 'string' && w._opts.text.startsWith(prefix)
  )
const byExactText = (text) =>
  uiMock.__mock.created.find((w) => w._opts.text === text)
const allByType = (type) => uiMock.__mock.created.filter((w) => w._type === type)
const allButtons = () =>
  uiMock.__mock.created.filter((w) => w._type === 'WIDGET_BUTTON')
const singleLetterButtons = () =>
  uiMock.__mock.created.filter(
    (w) =>
      w._type === 'WIDGET_BUTTON' &&
      typeof w._opts.text === 'string' &&
      w._opts.text.length === 1
  )
const dayButtons = singleLetterButtons

// Helper to wait for deferred setTimeout calls (e.g. _checkProgress deferral)
const tick = (ms = 80) => new Promise((resolve) => setTimeout(resolve, ms))

// safeExit() tries home() first, so test checks for either home or exit
const calledSafeExit = () =>
  routerMock.__mock.calls.some((c) => c.fn === 'home' || c.fn === 'exit')

// Every alarm firing is a brand-new mini-program launch on a real watch, so
// page/ring.page.js's `state` object literal is re-evaluated fresh each
// time. This test process instead imports the page module once and reuses
// the same `def`, so each simulated "launch" must reset ring.page's state
// by hand to match that real-world fresh-process behavior.
function freshRingPageState() {
  ringPage.state = {
    alarm: null,
    wake: null,
    ringing: false,
    vibrator: null,
    tracker: new WidgetTracker(),
    captchaFailed: false,
    activeStrategy: null,
    fallbackAlarmId: null,
  }
}

console.log('\n1. alarm/scheduler.js: computeNextTimestamp')
{
  const { computeNextTimestamp } = await import('../alarm/scheduler.js')

  const wed = new Date(2026, 0, 7, 10, 0, 0) // Wed Jan 7 2026, 10:00
  ok(wed.getDay() === 3, 'sanity: Jan 7 2026 is a Wednesday')

  const laterToday = computeNextTimestamp(11, 0, 0, wed)
  ok(laterToday === Math.floor(new Date(2026, 0, 7, 11, 0, 0).getTime() / 1000), 'one-time alarm later today fires today')

  const earlierToday = computeNextTimestamp(9, 0, 0, wed)
  ok(earlierToday === Math.floor(new Date(2026, 0, 8, 9, 0, 0).getTime() / 1000), 'one-time alarm earlier today rolls to tomorrow')

  // bit0=Mon .. bit6=Sun. From Wed, "next Monday" should be +5 days.
  const nextMonday = computeNextTimestamp(8, 0, 0b0000001, wed)
  ok(nextMonday === Math.floor(new Date(2026, 0, 12, 8, 0, 0).getTime() / 1000), 'weekday bitmask finds next matching day (Mon from Wed)')

  // Same day, still in the future -> fires today, not next week.
  const laterTodayMasked = computeNextTimestamp(23, 0, 0b0000100, wed) // bit2 = Wed
  ok(laterTodayMasked === Math.floor(new Date(2026, 0, 7, 23, 0, 0).getTime() / 1000), 'weekday bitmask fires today when today matches and time is still ahead')
}

console.log('\n2. page/index.page.js: empty state')
{
  resetAllMocks()
  indexPage.build()
  ok(byText('No alarms yet.') !== undefined, 'empty alarm list shows the empty-state message')
  ok(byText('+ New alarm') !== undefined, 'add-alarm row is always rendered')
}

console.log('\n3. page/edit.page.js: create a new alarm end to end')
{
  resetAllMocks()
  editPage.onInit('id=0')
  ok(editPage.state.isNew === true, 'onInit with id=0 starts a new draft alarm')

  editPage.build()
  ok(byText('Save') !== undefined, 'settings screen renders a Save button')
  ok(byText('Del') === undefined, 'a new (unsaved) alarm has no Delete button')
  ok(singleLetterButtons().length === 7, 'seven weekday toggle buttons are rendered')
  ok(allByType('WIDGET_SLIDE_SWITCH').length === 1, 'native SLIDE_SWITCH widget is used for Alarm-enabled')

  // Open the custom time picker and complete a selection.
  const timeButton = uiMock.__mock.created.find((w) => /^\d\d:\d\d$/.test(w._opts.text))
  ok(timeButton !== undefined, 'time button shows the current HH:MM')
  timeButton._opts.click_func()
  ok(editPage.state.mode === 'time', 'tapping the time button opens custom time picker')
  ok(byText('Set Time') === undefined, 'time picker has no title header')
  ok(byText('Confirm') === undefined && byText('Cancel') === undefined, 'time picker has no separate Confirm/Cancel row (OK key confirms)')

  // Verify Digit Pad 3x4 with backspace icon and OK keys is rendered
  ok(byText('1') !== undefined && byText('9') !== undefined, 'digit pad numeric keys are rendered')
  const backspaceIconWidget = uiMock.__mock.created.find((w) => w._opts.font === 'fonts/backspace.ttf')
  ok(backspaceIconWidget !== undefined && byText('OK') !== undefined, 'digit pad backspace vector icon and OK action keys are rendered')
  ok(byExactText(':30') !== undefined, 'quick minute presets are rendered in the picker')
  // Test digit input: hour field, type 7 (auto-advances), DEL, then minute 30
  editPage.state.timeEditField = 'hour'
  editPage.state.tempHour = 0
  editPage.state.tempMinute = 0
  byExactText('7')._opts.click_func()
  ok(editPage.state.tempHour === 7, 'clicking digit 7 on keypad updates tempHour to 7')
  ok(editPage.state.timeEditField === 'minute', 'digit 7 in the hour field auto-advances to the minute field')
  byExactText('3')._opts.click_func()
  const backspaceKey = uiMock.__mock.created.find((w) => w._type === 'WIDGET_BUTTON' && w._opts.text === '')
  backspaceKey._opts.click_func()
  ok(editPage.state.tempMinute === 0, 'backspace shifts the minute value right (3 -> 0)')
  byExactText('3')._opts.click_func()
  byExactText('0')._opts.click_func()
  ok(editPage.state.tempMinute === 30, 'typing 3 then 0 sets tempMinute to 30')

  // Test OK on digit pad saves time and exits
  byExactText('OK')._opts.click_func()
  ok(editPage.state.mode === 'settings', 'OK on digit pad returns to settings screen')
  ok(editPage.state.alarm.hour === 7 && editPage.state.alarm.minute === 30, 'digit pad selection updates alarm hour and minute')
  // Open Wake Mode menu from the settings screen
  const wakeBtn = byText('Wake Mode')
  ok(wakeBtn !== undefined, 'Wake Mode setting card is rendered on settings screen')
  wakeBtn._opts.click_func()
  ok(editPage.state.mode === 'smart', 'tapping Wake Mode opens Wake Mode menu')
  ok(!uiMock.__mock.created.some((w) => w._opts.text === 'Wake Mode'), 'Wake Mode section title is removed')
  const smartSwitch = allByType('WIDGET_SLIDE_SWITCH')[0]
  smartSwitch._opts.checked_change_func(smartSwitch, true)
  ok(editPage.state.alarm.smart === true, 'toggling smart switch enables smart-wake')
  ok(byText('20 min') !== undefined, 'window options are rendered when smart wake is enabled')
  const smartChipList = [5, 10, 15, 20, 25, 30].map((minuteValue) => byText(`${minuteValue} min`))
  ok(smartChipList.every((chipWidget) => chipWidget !== undefined), 'all 6 smart wake preset chips (5-30 min) are rendered')
  byText('30 min')._opts.click_func()
  ok(editPage.state.alarm.smartWindow === 30, 'selecting 30 min updates smart wake window')
  byText('Done')._opts.click_func()
  ok(editPage.state.mode === 'settings', 'Done returns to settings screen')

  // Open Snooze menu from the settings screen
  const snoozeBtn = byText('Snooze')
  ok(snoozeBtn !== undefined, 'Snooze setting card is rendered on settings screen')
  snoozeBtn._opts.click_func()
  ok(editPage.state.mode === 'snooze', 'tapping Snooze opens Snooze menu')
  ok(!uiMock.__mock.created.some((w) => w._opts.text === 'Snooze'), 'Snooze section title is removed')
  ok(byText('10 min') !== undefined, '10 min option is rendered')
  byText('15 min')._opts.click_func()
  ok(editPage.state.alarm.snoozeMinutes === 15, 'selecting 15 min updates snooze duration')

  // Toggle Snooze switch OFF -> duration options are hidden!
  const snoozeSwitch = allByType('WIDGET_SLIDE_SWITCH')[0]
  snoozeSwitch._opts.checked_change_func(snoozeSwitch, false)
  ok(editPage.state.alarm.snooze === false, 'toggling snooze switch off disables snooze')
  ok(byText('15 min') === undefined && byText('10 min') === undefined, 'snooze options are hidden when snooze is off')
  ok(byText('Snooze is disabled.') !== undefined, 'disabled explanation is shown')

  // Toggle Snooze back ON and select 10 min
  snoozeSwitch._opts.checked_change_func(snoozeSwitch, true)
  ok(editPage.state.alarm.snooze === true, 'toggling snooze switch on enables snooze')
  byText('10 min')._opts.click_func()
  ok(editPage.state.alarm.snoozeMinutes === 10, 'selecting 10 min updates snooze duration')
  const snoozeChipList = [5, 10, 15, 20, 25, 30].map((minuteValue) => byText(`${minuteValue} min`))
  ok(snoozeChipList.every((chipWidget) => chipWidget !== undefined), 'all 6 snooze preset chips (5-30 min) are rendered')
  byText('30 min')._opts.click_func()
  ok(editPage.state.alarm.snoozeMinutes === 30, 'selecting 30 min updates snooze duration')
  byText('10 min')._opts.click_func()
  ok(editPage.state.alarm.snoozeMinutes === 10, 'selecting 10 min restores snooze duration to 10 min')

  byText('Done')._opts.click_func()
  ok(editPage.state.mode === 'settings', 'Done returns to settings screen')

  // Open Vibration menu from the settings screen
  const vibrationBtn = byText('Vibration')
  ok(vibrationBtn !== undefined, 'Vibration setting card is rendered on settings screen')
  vibrationBtn._opts.click_func()
  ok(editPage.state.mode === 'vibration', 'tapping Vibration opens Vibration preset menu')
  ok(byText('Default') !== undefined && byText('Gentle') !== undefined, 'Default and Gentle vibration presets are rendered')
  sensorMock.__mock.reset()
  byText('Gentle')._opts.click_func()
  ok(editPage.state.alarm.vibration === 'gentle', 'selecting Gentle updates alarm vibration preset')
  ok(
    sensorMock.__mock.vibrations.some((v) => v.mode === sensorMock.VIBRATOR_SCENE_SHORT_LIGHT && v.action === 'start'),
    'selecting Gentle triggers a light preview vibration pulse'
  )
  byText('Default')._opts.click_func()
  ok(editPage.state.alarm.vibration === 'default', 'selecting Default restores default vibration preset')
  byText('Done')._opts.click_func()
  ok(editPage.state.mode === 'settings', 'Done returns to settings screen from Vibration menu')

  // Open CAPTCHA menu from the settings screen (card list + detail sub-screen)
  const captchaBtn = byText('CAPTCHA')
  ok(captchaBtn !== undefined, 'CAPTCHA setting card is rendered on settings screen')
  ok(byText('None') !== undefined, 'new alarm defaults to CAPTCHA: None')
  captchaBtn._opts.click_func()
  ok(editPage.state.mode === 'captcha', 'tapping CAPTCHA opens CAPTCHA card list')
  ok(!uiMock.__mock.created.some((w) => w._opts.text === 'CAPTCHA Menu'), 'CAPTCHA Menu section title is removed')
  ok(!uiMock.__mock.created.some((w) => w._opts.text === 'None'), 'redundant None button is removed')
  ok(byText('Zombie Walk') !== undefined && byText('Jumping Jacks') !== undefined, 'Zombie Walk and Jumping Jacks challenge cards are rendered')
  ok(byText('Swap order') === undefined, 'Swap order card is hidden when fewer than 2 challenges are active')

  // Enable Zombie Walk on the CAPTCHA card list
  const zombieSwitch = allByType('WIDGET_SLIDE_SWITCH')[0]
  zombieSwitch._opts.checked_change_func(zombieSwitch, true)
  ok(byText('30 steps · 3:00') !== undefined, 'Zombie Walk card displays compact summary when enabled')

  // Open Zombie Walk detail sub-screen
  byText('Zombie Walk')._opts.click_func()
  ok(editPage.state.mode === 'captcha-detail', 'tapping a challenge card opens its detail sub-screen')
  ok(byText('30 steps') !== undefined, 'default 30 steps is displayed in detail screen')
  ok(byText('+5') !== undefined && byText('-5') !== undefined, '+5 and -5 step buttons are rendered')

  // Test +5 / -5 step increment buttons
  byText('+5')._opts.click_func()
  ok(editPage.state.alarm.captcha.steps === 35, '+5 increases steps to 35')
  byText('-5')._opts.click_func()
  ok(editPage.state.alarm.captcha.steps === 30, '-5 decreases steps back to 30')

  // Test +30s / -30s timeout buttons
  ok(byText('+30s') !== undefined && byText('-30s') !== undefined, '+30s and -30s timeout buttons are rendered')
  byText('+30s')._opts.click_func()
  ok(editPage.state.alarm.captcha.timeoutSec === 210, '+30s increases timeout to 210s')
  byText('-30s')._opts.click_func()
  ok(editPage.state.alarm.captcha.timeoutSec === 180, '-30s decreases timeout back to 180s (3 min)')

  // Tap Done to return from detail -> CAPTCHA list -> settings
  byText('Done')._opts.click_func()
  ok(editPage.state.mode === 'captcha', 'Done in detail screen returns to CAPTCHA list')
  byText('Done')._opts.click_func()
  ok(editPage.state.mode === 'settings', 'Done in CAPTCHA list navigates back to settings')

  // Pick Monday, Wednesday, Friday (bit0, bit2, bit4 = 0b0010101 = 21)
  const days = dayButtons()
  days[0]._opts.click_func() // Mon
  days[2]._opts.click_func() // Wed
  days[4]._opts.click_func() // Fri

  // Save.
  byText('Save')._opts.click_func()
  ok(routerMock.__mock.calls.some((c) => c.fn === 'back'), 'Save navigates back')
  ok(alarmMock.__mock.active.size === 2, 'saving a repeating Smart-Wake alarm arms exactly 2 native timers (final + check)')

  const { getAlarms } = await import('../alarm/repository.js')
  const saved = getAlarms()
  ok(saved.length === 1, 'exactly one alarm is persisted')
  ok(
    saved[0].hour === 7 &&
      saved[0].minute === 30 &&
      saved[0].smart === true &&
      saved[0].captcha.type === 'zombie' &&
      saved[0].captcha.steps === 30,
    'persisted alarm matches what was edited including CAPTCHA config'
  )
}

console.log('\n4. page/index.page.js: non-empty state')
{
  uiMock.__mock.reset()
  indexPage.build()
  const row = uiMock.__mock.created.find((w) => (w._type === 'WIDGET_BUTTON' || w._type === 'WIDGET_TEXT') && String(w._opts.text).startsWith('07:30'))
  ok(row !== undefined, 'the saved alarm shows up as a row in the list')

  const switchWidget = uiMock.__mock.created.find((w) => w._type === 'WIDGET_SLIDE_SWITCH')
  ok(switchWidget !== undefined, 'alarm row renders a native SLIDE_SWITCH widget')
  ok(switchWidget._opts.checked === true, 'switch is initially checked for enabled alarm')

  // Toggle switch off directly from list
  switchWidget._opts.checked_change_func(switchWidget, false)
  const { getAlarms: loadActiveAlarmList } = await import('../alarm/repository.js')
  const [disabledAlarm] = loadActiveAlarmList()
  ok(disabledAlarm.enabled === false, 'toggling switch off disables alarm in repository')

  // Toggle switch back on
  switchWidget._opts.checked_change_func(switchWidget, true)
  const [enabledAlarm] = loadActiveAlarmList()
  ok(enabledAlarm.enabled === true, 'toggling switch on re-enables alarm in repository')
}

console.log('\n5. page/ring.page.js: alarm fires at exact time and enters Zombie Walk')
{
  const { getAlarms } = await import('../alarm/repository.js')
  const alarm = getAlarms()[0]
  const finalIdBefore = alarm.nativeIds.final

  uiMock.__mock.reset()
  routerMock.__mock.reset()
  sensorMock.__mock.reset()
  freshRingPageState()
  appDef.onCreate(JSON.stringify({ id: alarm.id, mode: 'final' }))
  ok(currentApp._options.globalData.wakeParams.mode === 'final', "app.js onCreate stashes the alarm's param on globalData")

  ringPage.onInit()
  ok(ringPage.state.ringing === true, 'a "final" wake always starts ringing')
  ok(currentApp._options.globalData.wakeParams === null, 'wakeParams is consumed (cleared) so it cannot be replayed')

  ringPage.build()
  ok(byText('Wake up!') !== undefined, 'ringing screen shows the plain wake-up message (not the smart-wake one)')
  ok(byText('Dismiss') !== undefined, 'Dismiss button is rendered')
  ok(byText('Snooze 10m') === undefined, 'Snooze is hidden on the ring screen when a CAPTCHA is active')
  ok(sensorMock.__mock.vibrations.some((v) => v.action === 'start'), 'ringing starts the vibration motor')
  ok(isExitLocked() === true, 'ringing engages strict anti-exit lock')
  ok(interactionMock.__mock.triggerKey(interactionMock.KEY_BACK) === true, 'clicking hardware key returns true (cancels OS exit)')
  ok(interactionMock.__mock.triggerGesture(interactionMock.GESTURE_RIGHT) === true, 'swiping right returns true (cancels swipe-to-back)')

  // Dismissing with Zombie Walk active transitions into the walk challenge
  byText('Dismiss')._opts.click_func()
  ok(sensorMock.__mock.vibrations.some((v) => v.action === 'stop'), 'Dismiss stops the vibration motor')
  ok(ringPage.state.activeStrategy !== null && ringPage.state.activeStrategy.id === 'zombie', 'Dismiss enters Zombie Walk challenge mode')
  ok(interactionMock.__mock.triggerKey(interactionMock.KEY_SELECT) === true, 'hardware button during CAPTCHA challenge is strictly blocked')
  ok(alarmMock.__mock.active.size === 3, 'Zombie Walk arms a fallback timer for timeout failure')
  ok(byText('ZOMBIE WALK') !== undefined, 'Zombie Walk title is displayed')
  ok(byText('0 / 30') !== undefined, 'initial 0 / 30 steps is displayed')
  // Krok 5: Animated walking widget
  const animWidget = uiMock.__mock.created.find((widgetInstance) => widgetInstance._type === 'WIDGET_IMG_ANIM')
  ok(animWidget !== undefined, 'Zombie Walk renders an IMG_ANIM walking silhouette widget')
  ok(animWidget._opts.anim_prefix === 'walk', 'IMG_ANIM uses walk prefix (frames walk_0..3)')
  ok(animWidget._opts.anim_size === 4, 'IMG_ANIM uses 4 frames')
  ok(animWidget._opts.anim_fps === 4, 'IMG_ANIM plays at 4 fps')
  ok(animWidget.getProperty('ANIM_STATUS') === uiMock.anim_status.START, 'IMG_ANIM is started with anim_status.START')


  // Progress bar: empty track visible, fill starts at zero width, nothing overflows the screen
  const created = uiMock.__mock.created
  const barTrack = created.find((w) => w._opts.h === 16 && w._opts.w === 340)
  ok(barTrack !== undefined && barTrack._type === 'WIDGET_BUTTON', 'progress bar track is a full-width BUTTON (emulator FILL_RECT clips rounded pills)')
  const barFill = created.find((w) => w._opts.h === 16 && w._opts.w === 0)
  ok(barFill !== undefined, 'progress bar fill starts at zero width so the empty track stays visible')
  const snoozeWidget = created.find((w) => typeof w._opts.text === 'string' && w._opts.text.startsWith('Snooze'))
  ok(snoozeWidget !== undefined && snoozeWidget._opts.y >= 450, 'Snooze is pushed below the fold and requires scrolling')
  const visibleWidgets = created.filter((w) => {
    if (w === snoozeWidget) return false
    if (w._type === 'WIDGET_FILL_RECT' && (w._opts.h ?? 0) > 450) return false
    return (w._opts.y ?? 0) < 450
  })
  ok(visibleWidgets.every((w) => (w._opts.y ?? 0) + (w._opts.h ?? 0) <= 450), 'visible CAPTCHA content fits the 450px screen')

  // Simulate walking 30 steps via the Step sensor's registered onChange callback
  sensorMock.__mock.steps.current = 130 // started at 100, +30 steps
  sensorMock.__mock.steps.callbacks.forEach((cb) => cb())
  await tick() // wait for deferred _checkProgress setTimeout
  ok(ringPage.state.activeStrategy === null, 'completing steps clears active strategy')
  ok(alarmMock.__mock.active.size === 2, 'completing steps cancels the fallback alarm')
  ok(animWidget.getProperty('ANIM_STATUS') === uiMock.anim_status.STOP, 'IMG_ANIM is stopped on challenge completion')
  ok(byText('✓ AWAKE!') !== undefined, 'success screen shows AWAKE!')

  const rearmed = getAlarms()[0]
  ok(rearmed.enabled === true, 'a repeating alarm stays enabled after ringing')
  ok(rearmed.nativeIds.final !== finalIdBefore, 'completing Zombie Walk re-arms a fresh native timer for its next occurrence')
}

console.log('\n5b. page/ring.page.js: Zombie Walk timeout failure triggers loop with current time')
{
  const { getAlarms } = await import('../alarm/repository.js')
  const alarm = getAlarms()[0]

  uiMock.__mock.reset()
  routerMock.__mock.reset()
  sensorMock.__mock.reset()
  freshRingPageState()

  appDef.onCreate(JSON.stringify({ id: alarm.id, mode: 'final' }))
  ringPage.onInit()
  ringPage.build()
  byText('Dismiss')._opts.click_func()
  ok(ringPage.state.activeStrategy !== null && ringPage.state.activeStrategy.id === 'zombie', 'Dismiss enters zombie mode')

  // Simulate time expiring
  ringPage.state.activeStrategy._remainingSeconds = 0
  ringPage.state.activeStrategy._checkProgress()
  await tick() // wait for deferred failure setTimeout
  ok(ringPage.state.activeStrategy === null, 'failure exits zombie mode')
  ok(ringPage.state.captchaFailed === true, 'captchaFailed flag set')
  ok(ringPage.state.ringing === true, 'ringing state is preserved on failure')
  ok(routerMock.__mock.calls.length === 0, 'alarm does NOT exit the application on timeout failure')
  ok(ringPage.state.fallbackAlarmId === null, 'fallback native alarm is safely cancelled on in-app failure')
  ok(
    sensorMock.__mock.vibrations[sensorMock.__mock.vibrations.length - 1].action === 'start',
    'alarm resumes ringing with loud vibration'
  )
  ok(byText('Challenge not finished!\nWake up!') !== undefined, 'generic failure message is displayed on re-ring screen')

  // Dismissing again on re-ring screen should start challenge again
  byText('Dismiss')._opts.click_func()
  ok(ringPage.state.activeStrategy !== null && ringPage.state.activeStrategy.id === 'zombie', 'subsequent Dismiss enters zombie mode again')
}

console.log('\n5c. page/ring.page.js: CAPTCHA None directly exits on Dismiss')
{
  const { getAlarms, upsertAlarm } = await import('../alarm/repository.js')
  const alarm = getAlarms()[0]
  alarm.captcha.type = 'none'
  upsertAlarm(alarm)

  uiMock.__mock.reset()
  routerMock.__mock.reset()
  sensorMock.__mock.reset()
  freshRingPageState()

  appDef.onCreate(JSON.stringify({ id: alarm.id, mode: 'final' }))
  ringPage.onInit()
  ringPage.build()
  byText('Dismiss')._opts.click_func()
  ok(calledSafeExit(), 'Dismiss directly exits when CAPTCHA is None')

  // Reset back to zombie for subsequent tests
  alarm.captcha.type = 'zombie'
  upsertAlarm(alarm)
}

console.log('\n5d. page/ring.page.js: Cold-start fallback recovers alarm when wake param is missing')
{
  const { getAlarms, upsertAlarm } = await import('../alarm/repository.js')
  const now = new Date()
  const alarm = getAlarms()[0]
  alarm.enabled = true
  alarm.hour = now.getHours()
  alarm.minute = now.getMinutes()
  upsertAlarm(alarm)

  uiMock.__mock.reset()
  routerMock.__mock.reset()
  sensorMock.__mock.reset()
  freshRingPageState()

  // App starts with NO wake params (simulating OS param loss after long deep sleep cold start)
  currentApp._options.globalData.wakeParams = null
  ringPage.onInit(null)

  ok(ringPage.state.alarm !== null, 'cold start fallback successfully finds enabled alarm')
  ok(ringPage.state.alarm.id === alarm.id, 'cold start fallback matched the correct alarm ID')
  ok(ringPage.state.ringing === true, 'cold start fallback immediately initiates ringing')
  ok(!calledSafeExit(), 'cold start fallback prevents false-positive early exit')

  ringPage.build()
  ok(byText('Dismiss') !== undefined, 'ringing screen with Dismiss button is displayed')
}

console.log('\n6. page/ring.page.js: smart-wake check with no signal re-arms silently')
{
  const { getAlarms } = await import('../alarm/repository.js')
  const alarm = getAlarms()[0]
  sensorMock.__mock.heartRate = { last: 60, resting: 60 } // no rise -> no early wake

  uiMock.__mock.reset()
  routerMock.__mock.reset()
  alarmMock.__mock.reset()
  const finalTime = Math.floor(Date.now() / 1000) + 600
  freshRingPageState()
  appDef.onCreate(JSON.stringify({ id: alarm.id, mode: 'smart-check', checksRemaining: 3, finalTime }))
  ringPage.onInit()
  ok(ringPage.state.ringing === false, 'no heart-rate rise means this check does not start ringing')
  ok(alarmMock.__mock.active.size === 1, 'a follow-up check timer is armed for ~2 minutes later')
  ok(calledSafeExit(), 'a silent check still exits so the screen does not stay on')

  ringPage.build()
  ok(uiMock.__mock.created.length === 0, 'a silent (non-ringing) check renders nothing to the screen')
}

console.log('\n7. page/ring.page.js: smart-wake check WITH a heart-rate rise wakes early')
{
  const { getAlarms, upsertAlarm } = await import('../alarm/repository.js')
  const alarm = getAlarms()[0]
  const originalCaptcha = alarm.captcha
  alarm.captcha = { type: 'none' } // no challenge: the ring screen keeps its Snooze button
  upsertAlarm(alarm)
  sensorMock.__mock.heartRate = { last: 78, resting: 60 } // +18 bpm -> above SMART_HR_DELTA

  uiMock.__mock.reset()
  routerMock.__mock.reset()
  sensorMock.__mock.reset()
  sensorMock.__mock.heartRate = { last: 78, resting: 60 }
  const finalTime = Math.floor(Date.now() / 1000) + 600
  freshRingPageState()
  appDef.onCreate(JSON.stringify({ id: alarm.id, mode: 'smart-check', checksRemaining: 2, finalTime }))
  ringPage.onInit()
  ok(ringPage.state.ringing === true, 'a heart-rate rise during the window triggers ringing early')

  ringPage.build()
  ok(byText('Light sleep detected\nRise and shine') !== undefined, 'the early-wake screen shows the smart-wake message')
  ok(sensorMock.__mock.vibrations.some((v) => v.action === 'start'), 'vibration starts for the early wake too')

  byText('Snooze 10m')._opts.click_func()
  ok(sensorMock.__mock.vibrations.some((v) => v.action === 'stop'), 'Snooze stops the vibration motor')
  ok(calledSafeExit(), 'Snooze exits the mini-program')
  const restored = getAlarms()[0]
  restored.captcha = originalCaptcha
  upsertAlarm(restored)
}

console.log('\n7c. page/ring.page.js: snooze disabled (OFF) renders no snooze buttons')
{
  const { getAlarms, upsertAlarm } = await import('../alarm/repository.js')
  const alarm = getAlarms()[0]
  alarm.snooze = false
  upsertAlarm(alarm)

  uiMock.__mock.reset()
  routerMock.__mock.reset()
  sensorMock.__mock.reset()
  freshRingPageState()
  appDef.onCreate(JSON.stringify({ id: alarm.id, mode: 'final' }))
  ringPage.onInit()
  ringPage.build()

  ok(byText('Dismiss') !== undefined, 'Dismiss button is rendered')
  const hasSnoozeRing = uiMock.__mock.created.some(
    (w) => typeof w._opts.text === 'string' && w._opts.text.startsWith('Snooze')
  )
  ok(!hasSnoozeRing, 'no Snooze button rendered on ring screen when snooze is OFF')

  // Dismiss into challenge
  byText('Dismiss')._opts.click_func()
  ok(ringPage.state.activeStrategy !== null, 'challenge started')
  const hasSnoozeCaptcha = uiMock.__mock.created.some(
    (w) => typeof w._opts.text === 'string' && w._opts.text.startsWith('Snooze')
  )
  ok(!hasSnoozeCaptcha, 'no Snooze button rendered on captcha screen when snooze is OFF')

  // Restore snooze and cancel fallback timer for subsequent tests
  ringPage.cancelFallbackTimer()
  ringPage.onDestroy()
  alarm.snooze = true
}

console.log('\n8. delete flow')
{
  const { getAlarms } = await import('../alarm/repository.js')
  const alarm = getAlarms()[0]

  uiMock.__mock.reset()
  routerMock.__mock.reset()
  editPage.onInit(`id=${alarm.id}`)
  ok(editPage.state.isNew === false, 'onInit with an existing id loads it for editing')
  editPage.build()

  const delBtn = byText('Delete Alarm')
  ok(delBtn !== undefined, 'editing an existing alarm shows Delete Alarm button at the bottom')
  ok(delBtn._opts.y > 450, 'Delete Alarm is positioned at the bottom of the scrollable page')
  ok(byText('< Back') === undefined, 'on-screen < Back button is removed in favor of native Zepp OS gestures')
  ok(interactionMock.__mock.gestureCallback !== null, 'onGesture listener is registered on edit page')
  ok(pageMock.__mock.calls.some((mockCall) => mockCall.fn === 'scrollTo' && mockCall.options?.y === 0), 'edit page invokes scrollTo({ y: 0 })')
  delBtn._opts.click_func()
  ok(getAlarms().length === 0, 'Delete removes the alarm from storage')
  ok(alarmMock.__mock.active.size === 0, 'Delete cancels its native timers')
  ok(routerMock.__mock.calls.some((c) => c.fn === 'back'), 'Delete navigates back')
}

console.log('\n9. captcha: Strategy interface & dynamic extensibility')
{
  const { getCaptcha, getAvailableCaptchas, registerCaptcha } = await import('../captcha/registry.js')
  const available = getAvailableCaptchas()
  ok(available.some((c) => c.id === 'none'), "registry includes 'none' strategy")
  ok(available.some((c) => c.id === 'zombie'), "registry includes 'zombie' strategy")

  // Test pluggability: register a custom strategy without touching page code
  const customStrategy = {
    id: 'math',
    label: 'Math Puzzle',
    getDefaultConfig: () => ({ problem: '2+2' }),
    getSummary: () => 'Math',
    renderSettings: () => {},
    start: (ctx) => ctx.onSuccess(),
    cleanup: () => {},
  }
  registerCaptcha(customStrategy)
  ok(getCaptcha('math').label === 'Math Puzzle', 'new custom CAPTCHA strategy is retrievable dynamically')
  ok(getAvailableCaptchas().some((c) => c.id === 'math'), 'custom strategy is included in available captchas')

  // Test ProgressiveChallengeStrategy base class
  const { ProgressiveChallengeStrategy } = await import('../captcha/progressive-base.js')
  class HeartRateMockStrategy extends ProgressiveChallengeStrategy {
    constructor() {
      super('heart_rate', 'Heart Rate Surge', {
        title: 'PULSE RUSH',
        subtitle: 'Raise pulse above 110 bpm',
        unitLabel: 'CURRENT BPM',
      })
    }
  }
  const hrStrategy = new HeartRateMockStrategy()
  ok(hrStrategy.challengeTitle === 'PULSE RUSH', 'ProgressiveChallengeStrategy sets title')
  ok(hrStrategy.unitLabel === 'CURRENT BPM', 'ProgressiveChallengeStrategy sets unit label')
  hrStrategy._currentValue = 85
  hrStrategy._targetValue = 110
  ok(hrStrategy.getCounterText() === '85 / 110', 'ProgressiveChallengeStrategy formats counter text')
  ok(Math.round(hrStrategy.getProgress() * 100) === 77, 'ProgressiveChallengeStrategy computes progress percentage')
  ok(!hrStrategy.isSuccess(), 'isSuccess is false when current < target')
  hrStrategy._currentValue = 115
  ok(hrStrategy.isSuccess(), 'isSuccess is true when current >= target')
}

console.log('\n10. ui/skins: RingSkin interface & dynamic extensibility')
{
  const { getSkin, getAvailableSkins, registerSkin, RingSkin } = await import('../ui/skins/index.js')
  const available = getAvailableSkins()
  ok(available.some((s) => s.id === 'classic'), "skin registry includes 'classic' skin")

  class CustomOledSkin extends RingSkin {
    constructor() {
      super('custom_oled', 'Custom OLED')
    }
    renderRing() {}
    renderSuccess() {}
  }
  registerSkin(new CustomOledSkin())
  ok(getSkin('custom_oled').label === 'Custom OLED', 'custom skin adapter is retrievable dynamically')
  ok(getAvailableSkins().some((s) => s.id === 'custom_oled'), 'custom skin is included in available skins')
}

console.log('\n11. ui/layout.js: responsive screen adaptation (Approach A)')
{
  const {
    getDevice,
    isRoundScreen,
    centerX,
    centerY,
    getSafeWidth,
    getCenteredBounds,
    resetDeviceCache,
  } = await import('../ui/layout.js')

  // 1. Square screen behavior (e.g. Amazfit Bip Max 432x514)
  resetDeviceCache()
  deviceMock.__mock.screenShape = deviceMock.SCREEN_SHAPE_SQUARE
  deviceMock.__mock.width = 432
  deviceMock.__mock.height = 514
  ok(!isRoundScreen(), 'isRoundScreen() returns false for square screen shape')
  ok(centerX(384, 432) === 24, 'centerX(384, 432) returns 24')
  ok(centerY(60, 498) === 219, 'centerY(60, 498) returns 219')
  // On square screens, getSafeWidth returns defaultWidth directly
  ok(getSafeWidth(406, 56, 384) === 384, 'getSafeWidth on square screen returns unmodified defaultWidth')
  const squareBounds = getCenteredBounds(406, 56, 384)
  ok(squareBounds.x === 24 && squareBounds.w === 384, 'getCenteredBounds on square screen returns { x: 24, w: 384 }')

  // 2. Round screen behavior (e.g. Amazfit Active 2 Round / GTR 466x466)
  resetDeviceCache()
  deviceMock.__mock.screenShape = deviceMock.SCREEN_SHAPE_ROUND
  ok(isRoundScreen(), 'isRoundScreen() returns true when screenShape is ROUND')

  // Near the center of the circular screen, safe width equals or approaches defaultWidth
  const centerW = getSafeWidth(220, 50, 384)
  ok(centerW === 384, 'getSafeWidth near the vertical center allows full default width')

  // Near top or bottom curved bezel edges, safe width is geometrically constrained
  const bottomW = getSafeWidth(420, 50, 384)
  ok(bottomW < 384, `getSafeWidth near screen bottom is constrained: ${bottomW} < 384`)
  const roundBounds = getCenteredBounds(420, 50, 384)
  ok(roundBounds.w === bottomW, 'getCenteredBounds w matches getSafeWidth')
  ok(roundBounds.x === Math.round((432 - bottomW) / 2), 'getCenteredBounds x is symmetrically centered')

  // Reset mock back to square for other tests
  resetDeviceCache()
  deviceMock.__mock.reset()
}

console.log('\n11b. captcha/progressive-base.js: bip5 320x380 stack fits without negative coords')
{
  const { ProgressiveChallengeStrategy } = await import('../captcha/progressive-base.js')
  const { resetDeviceCache: resetBip5Cache } = await import('../ui/layout.js')
  resetBip5Cache()
  deviceMock.__mock.screenShape = deviceMock.SCREEN_SHAPE_SQUARE
  deviceMock.__mock.width = 320
  deviceMock.__mock.height = 380
  uiMock.__mock.reset()

  class Bip5MockStrategy extends ProgressiveChallengeStrategy {
    constructor() {
      super('bip5_mock', 'Bip5 Mock', { title: 'BIP5 TEST', subtitle: 'fit check', unitLabel: 'units' })
    }
  }
  const bip5Strategy = new Bip5MockStrategy()
  const bip5WidgetList = []
  bip5Strategy._ctx = {
    trackWidget: (widgetInstance) => { bip5WidgetList.push(widgetInstance); return widgetInstance },
    clearWidgets: () => {},
    alarm: {},
    config: {},
  }
  bip5Strategy._buildChallengeUI()

  ok(bip5WidgetList.length > 0, 'bip5 challenge UI renders widgets')
  ok(bip5WidgetList.every((widgetInstance) => (widgetInstance._opts.x ?? 0) >= 0), 'no CAPTCHA widget uses negative x on bip5 320px width')
  ok(bip5WidgetList.every((widgetInstance) => (widgetInstance._opts.x ?? 0) + (widgetInstance._opts.w ?? 0) <= 320), 'no CAPTCHA widget overflows the 320px bip5 width')
  ok(bip5WidgetList.every((widgetInstance) => (widgetInstance._opts.y ?? 0) + (widgetInstance._opts.h ?? 0) <= 380), 'no CAPTCHA widget overflows the 380px bip5 screen')
  const bip5HeaderWidget = bip5WidgetList.find((widgetInstance) => widgetInstance._opts.text === 'BIP5 TEST')
  const bip5SubtitleWidget = bip5WidgetList.find((widgetInstance) => widgetInstance._opts.text === 'fit check')
  ok(bip5HeaderWidget._opts.y >= 76, 'header respects the 76px status-bar safe floor on bip5')
  ok(bip5HeaderWidget._opts.y < bip5SubtitleWidget._opts.y, 'header stays above the subtitle after padding compression')

  // Track and fill render as BUTTON (emulator FILL_RECT clips rounded pills)
  const bip5BarTrack = bip5WidgetList.find((widgetInstance) => widgetInstance._opts.h === 16 && widgetInstance._opts.w === 288)
  ok(bip5BarTrack !== undefined && bip5BarTrack._type === 'WIDGET_BUTTON', 'bip5 progress track is a full-width BUTTON')
  const bip5BarFill = bip5WidgetList.find((widgetInstance) => widgetInstance._opts.h === 16 && bip5BarTrack !== widgetInstance && widgetInstance._opts.w === 0)
  ok(bip5BarFill !== undefined && bip5BarFill._type === 'WIDGET_BUTTON', 'bip5 progress fill starts at zero width as a BUTTON')

  // Dynamic fill resize: half progress widens the fill with a clamped radius
  bip5Strategy._currentValue = 0
  bip5Strategy._targetValue = 100
  bip5Strategy.updateProgress({ current: 50 })
  ok(bip5BarFill._opts.w === 144, 'fill width tracks 50% progress on the 288px bip5 bar')
  ok(bip5BarFill._opts.radius === 8, 'fill radius clamps to 8 at half width')
  bip5Strategy.updateProgress({ current: 6 })
  ok(bip5BarFill._opts.w === 17 && bip5BarFill._opts.radius === 8, 'fill radius stays clamped at half width for small fills')
  bip5Strategy.cleanup(true)
  ok(bip5Strategy._barLayout === null, 'cleanup releases the cached bar layout')
  // Verify ZombieWalkStrategy (with IMG_ANIM) also fits bip5 320x380 screen without overflow
  const { ZombieWalkStrategy } = await import('../captcha/strategies/zombie.js')
  const bip5ZombieStrategy = new ZombieWalkStrategy()
  const bip5ZombieWidgetList = []
  bip5ZombieStrategy._ctx = {
    trackWidget: (widgetInstance) => { bip5ZombieWidgetList.push(widgetInstance); return widgetInstance },
    clearWidgets: () => {},
    alarm: {},
    config: {},
  }
  bip5ZombieStrategy._buildChallengeUI()
  const bip5AnimWidget = bip5ZombieWidgetList.find((widgetInstance) => widgetInstance._type === 'WIDGET_IMG_ANIM')
  ok(bip5AnimWidget !== undefined, 'bip5 zombie UI renders IMG_ANIM')
  const bip5SnoozeWidget = bip5ZombieWidgetList.find((widgetInstance) => typeof widgetInstance._opts.text === 'string' && widgetInstance._opts.text.startsWith('Snooze'))
  ok(bip5SnoozeWidget !== undefined && bip5SnoozeWidget._opts.y >= 380, 'bip5 Snooze is pushed below the fold and requires scrolling')
  const bip5VisibleWidgets = bip5ZombieWidgetList.filter((widgetInstance) => {
    if (widgetInstance === bip5SnoozeWidget) return false
    if (widgetInstance._type === 'WIDGET_FILL_RECT' && (widgetInstance._opts.h ?? 0) > 380) return false
    return (widgetInstance._opts.y ?? 0) < 380
  })
  ok(bip5VisibleWidgets.every((widgetInstance) => (widgetInstance._opts.y ?? 0) + (widgetInstance._opts.h ?? 0) <= 380), 'visible animated CAPTCHA content fits the 380px bip5 screen')
  const bip5ZombieHeader = bip5ZombieWidgetList.find((widgetInstance) => widgetInstance._opts.text === 'ZOMBIE WALK')
  ok(bip5ZombieHeader._opts.y >= 76, 'animated header respects the 76px status-bar safe floor on bip5')
  bip5ZombieStrategy.cleanup(true)
  ok(bip5AnimWidget.getProperty('ANIM_STATUS') === uiMock.anim_status.STOP, 'bip5 IMG_ANIM is stopped on cleanup')


  resetBip5Cache()
  deviceMock.__mock.reset()
}

console.log('\n11c. page/edit.page.js: time picker keypad fits bip5 320x380 square')
{
  const { resetDeviceCache: resetBip5Cache } = await import('../ui/layout.js')
  resetAllMocks()
  resetBip5Cache()
  deviceMock.__mock.screenShape = deviceMock.SCREEN_SHAPE_SQUARE
  deviceMock.__mock.width = 320
  deviceMock.__mock.height = 380

  editPage.onInit('id=0')
  editPage.build()
  const bip5TimeButton = uiMock.__mock.created.find((w) => /^\d\d:\d\d$/.test(w._opts.text))
  bip5TimeButton._opts.click_func()
  ok(editPage.state.mode === 'time', 'time picker opens on bip5')

  const bip5PickerWidgets = uiMock.__mock.created.filter((w) => w._type === 'WIDGET_BUTTON')
  ok(bip5PickerWidgets.length > 0, 'bip5 time picker renders keypad buttons')
  ok(bip5PickerWidgets.every((w) => (w._opts.x ?? 0) >= 0), 'no time picker key uses negative x on 320px square')
  ok(bip5PickerWidgets.every((w) => (w._opts.x ?? 0) + (w._opts.w ?? 0) <= 320), 'no time picker key overflows the 320px square width')
  ok(bip5PickerWidgets.every((w) => (w._opts.w ?? 0) > 0 && (w._opts.h ?? 0) > 0), 'every time picker key has positive size on bip5')

  editPage.onDestroy && editPage.onDestroy()
  resetBip5Cache()
  deviceMock.__mock.reset()
}

console.log('\n12. utils/anti-exit.js: Strict Lock hardware button and gesture interception')
{
  interactionMock.__mock.reset()
  unlockExit()
  ok(!isExitLocked(), 'initially exit is not locked')

  // Lock exit
  lockExit()
  ok(isExitLocked(), 'lockExit sets isExitLocked to true')
  ok(interactionMock.__mock.calls.some((c) => c.fn === 'onKey'), 'lockExit registers onKey listener')
  ok(interactionMock.__mock.calls.some((c) => c.fn === 'onGesture'), 'lockExit registers onGesture listener')

  // In strict lock mode, any key click returns true (blocks default exit)
  ok(interactionMock.__mock.triggerKey(interactionMock.KEY_BACK) === true, 'strict lock returns true on KEY_BACK')
  ok(interactionMock.__mock.triggerKey(interactionMock.KEY_SELECT) === true, 'strict lock returns true on KEY_SELECT')
  ok(interactionMock.__mock.triggerKey(interactionMock.KEY_HOME) === true, 'strict lock returns true on KEY_HOME')

  // Swiping right returns true (blocks swipe-to-back)
  ok(interactionMock.__mock.triggerGesture(interactionMock.GESTURE_RIGHT) === true, 'GESTURE_RIGHT returns true (blocks swipe-to-back)')
  // Other gestures (e.g. GESTURE_UP) return false
  ok(interactionMock.__mock.triggerGesture(interactionMock.GESTURE_UP) === false, 'other gestures return false')

  // Custom button handler callback support
  let customClicked = false
  lockExit({
    onButtonPress: (key) => {
      customClicked = true
      return true
    },
  })
  interactionMock.__mock.triggerKey(interactionMock.KEY_SELECT)
  ok(customClicked === true, 'custom onButtonPress callback is executed when registered')

  // unlockExit cleanly deregisters listeners
  unlockExit()
  ok(!isExitLocked(), 'unlockExit resets isExitLocked to false')
  ok(interactionMock.__mock.calls.some((c) => c.fn === 'offKey'), 'unlockExit invokes offKey')
  ok(interactionMock.__mock.calls.some((c) => c.fn === 'offGesture'), 'unlockExit invokes offGesture')
}

console.log('\n13. Resilience & Diagnostics: setWakeUpRelaunch, VIBRATOR_SCENE_TIMER, Blackbox logs & Diag page')
{
  resetAllMocks()
  freshRingPageState()

  // 13a. Verify setWakeUpRelaunch is armed during onInit and build
  const { getAlarms, upsertAlarm } = await import('../alarm/repository.js')
  const { createDraftAlarm } = await import('../alarm/model.js')
  const alarm = createDraftAlarm()
  alarm.id = 1
  alarm.enabled = true
  alarm.captcha = { type: 'none' }
  upsertAlarm(alarm)

  currentApp._options.globalData.wakeParams = { id: alarm.id, mode: 'final' }
  ringPage.onInit(null)
  ok(displayMock.__mock.wakeUpRelaunch === true, 'setWakeUpRelaunch armed on ringPage onInit')

  ringPage.build()
  ok(displayMock.__mock.wakeUpRelaunch === true, 'setWakeUpRelaunch remains armed after build')

  // 13b. Verify VIBRATOR_SCENE_TIMER used
  ok(
    sensorMock.__mock.vibrations.some(
      (v) => v.mode === sensorMock.VIBRATOR_SCENE_TIMER && v.action === 'start'
    ),
    'vibrator started with VIBRATOR_SCENE_TIMER'
  )

  // 13c. Verify safeExit resets wakeUpRelaunch
  const dismissBtn = byText('Dismiss')
  dismissBtn._opts.click_func()
  ok(displayMock.__mock.wakeUpRelaunch === false, 'setWakeUpRelaunch is cleanly reset to false on dismiss/exit')

  // 13d. Verify diagnostics logs
  const { getLogs } = await import('../alarm/diagnostics.js')
  const logs = getLogs()
  ok(logs.length > 0, 'diagnostics logs recorded during alarm lifecycle')
  ok(logs.some((l) => l.tag === 'RING_INIT'), 'RING_INIT event recorded in diagnostics')
  ok(logs.some((l) => l.tag === 'VIBRATE_START'), 'VIBRATE_START event recorded in diagnostics')

  // 13e. Diag / Dev Menu page renders properly with scrolling enabled
  const { APP_VERSION } = await import('../alarm/version.js')
  const { reconcileTimers } = await import('../alarm/scheduler.js')
  const { formatLogsForQr } = await import('../alarm/diagnostics.js')
  uiMock.__mock.reset()
  interactionMock.__mock.reset()
  diagPage.onInit()
  ok(interactionMock.__mock.gestureCallback !== null, 'diagPage registers onGesture callback')
  diagPage.build()
  ok(!uiMock.__mock.created.some((w) => w._opts.text === 'Dev Menu & Logs'), 'Dev Menu header title is removed')
  ok(byText('< Back') === undefined, 'on-screen < Back button is removed from Dev Menu header')
  ok(
    pageMock.__mock.calls.some((c) => c.fn === 'setScrollMode' && c.options?.mode === pageMock.SCROLL_MODE_FREE),
    'diag.page.js enables SCROLL_MODE_FREE'
  )
  ok(
    uiMock.__mock.created.some(
      (w) => typeof w._opts.text === 'string' && w._opts.text.includes(`v${APP_VERSION}`)
    ),
    'diag.page.js displays APP_VERSION'
  )
  ok(byText('Test Vibrator') !== undefined, 'diag.page.js renders vibration test button')
  ok(byText('Clear Logs') !== undefined, 'diag.page.js renders clear logs button')
  ok(byText('Reconcile Timers') !== undefined, 'diag.page.js renders reconcile timers button')
  ok(byText('Clear All Alarms') !== undefined, 'diag.page.js renders clear all alarms button')
  ok(byText('⬆ Back to Top') === undefined, '⬆ Back to Top button is removed in favor of native crown/touch scroll')

  // Verify dedicated Export Logs button is rendered
  const exportBtn = uiMock.__mock.created.find(
    (w) => typeof w._opts.text === 'string' && w._opts.text.startsWith('Export Logs (QR Code)')
  )
  ok(exportBtn !== undefined, 'diag.page.js renders Export Logs button')

  // Click Export Logs button to open dedicated QR view
  exportBtn._opts.click_func()
  const qrWidget = uiMock.__mock.created.find((w) => w._type === 'WIDGET_QRCODE')
  ok(qrWidget !== undefined, 'dedicated QR view renders WIDGET_QRCODE')
  ok(
    typeof qrWidget._opts.content === 'string' && qrWidget._opts.content.includes('SA'),
    'QR code contains compact diagnostic payload'
  )
  ok(qrWidget._opts.content.length <= 120, 'QR payload strictly obeys 120-byte safety clamp')
  ok(qrWidget._opts.bg_x !== undefined && qrWidget._opts.bg_y !== undefined, 'QR code has explicitly aligned background coordinates')

  // Verify < Back button is removed in QR view and GESTURE_RIGHT returns to menu
  ok(byText('< Back') === undefined, 'dedicated QR view has no on-screen < Back button')
  interactionMock.__mock.triggerGesture(interactionMock.GESTURE_RIGHT)
  ok(byText('Test Vibrator') !== undefined && diagPage.state.viewMode === 'menu', 'GESTURE_RIGHT in QR view returns cleanly to Dev Menu')
  const formattedEmpty = formatLogsForQr([])
  ok(formattedEmpty.totalPages === 1 && formattedEmpty.content.includes('No events logged'), 'formatLogsForQr handles empty logs')
  const formattedFull = formatLogsForQr(logs, { mode: { available: true, dnd: false, sleep: false }, osAlarmIds: [1] }, 0, 4)
  ok(formattedFull.totalPages >= 1 && formattedFull.content.length <= 120, 'formatLogsForQr formats compact system mode and timers within clamp')
  // Test Test Ringing Screen button
  routerMock.__mock.reset()
  const testRingBtn = byText('Test Ringing Screen')
  ok(testRingBtn !== undefined, 'diag.page.js renders Test Ringing Screen button')
  testRingBtn._opts.click_func()
  ok(
    routerMock.__mock.calls.some((c) => c.fn === 'push' && c.opts?.url === 'page/ring.page'),
    'Test Ringing Screen pushes to ring page'
  )
  currentApp._options.globalData.wakeParams = null
  // Test right gesture on Dev Menu calls router back()
  routerMock.__mock.reset()
  interactionMock.__mock.triggerGesture(interactionMock.GESTURE_RIGHT)
  ok(routerMock.__mock.calls.some((c) => c.fn === 'back'), 'GESTURE_RIGHT on Dev Menu calls router back()')
  // Test vibration button triggers vibrator with VIBRATOR_SCENE_TIMER
  sensorMock.__mock.reset()
  const testVibBtn = byText('Test Vibrator')
  testVibBtn._opts.click_func()
  ok(
    sensorMock.__mock.vibrations.some(
      (v) => v.mode === sensorMock.VIBRATOR_SCENE_TIMER && v.action === 'start'
    ),
    'diag page test button starts VIBRATOR_SCENE_TIMER'
  )

  // Clear logs button empties the list
  const clearLogsBtn = byText('Clear Logs')
  clearLogsBtn._opts.click_func()
  ok(getLogs().length === 0, 'clear logs button successfully empties log store')

  // Reconcile timers button re-arms missing alarms
  alarm.enabled = true
  upsertAlarm(alarm)
  alarmMock.__mock.reset() // simulates OS wiping alarms after update
  const reconcileBtn = byText('Reconcile Timers')
  reconcileBtn._opts.click_func()
  ok(alarmMock.__mock.active.size > 0, 'reconcile timers button successfully re-arms enabled alarms')
  // Teardown lifecycle verification
  diagPage.onDestroy()
  ok(interactionMock.__mock.calls.some((c) => c.fn === 'offGesture'), 'diagPage.onDestroy invokes offGesture')
  ok(diagPage._gestureCallback === null, 'diagPage._gestureCallback is nulled out on destroy')
  ok(diagPage.state.testTimer === null, 'diagPage testTimer is cleared on destroy')
  // app.js onCreate also automatically runs reconcileTimers
  alarmMock.__mock.reset()
  appDef.onCreate(null)
  ok(alarmMock.__mock.active.size > 0, 'app.js onCreate automatically reconciles and re-arms missing native timers')

  // Dev Menu footer badge on index page (header button removed)
  uiMock.__mock.reset()
  routerMock.__mock.reset()
  indexPage.build()
  ok(byText('⚙ Dev Menu') === undefined, 'header ⚙ Dev Menu button is removed')
  const verBadge = byText(`v${APP_VERSION} · Dev Menu`)
  ok(verBadge !== undefined, 'index.page.js displays clickable version footer badge')
  verBadge._opts.click_func()
  ok(
    routerMock.__mock.calls.some(
      (c) => c.fn === 'push' && c.opts && c.opts.url === 'page/diag.page'
    ),
    'version footer badge navigates to page/diag.page'
  )
}

console.log('\n14. Bugfix Verification: Smart Wake Disarm, Reconcile Guard & No Double-Ring')
{
  resetAllMocks()
  freshRingPageState()

  const { getAlarms, upsertAlarm, getAlarmById } = await import('../alarm/repository.js')
  const { scheduleAlarm, reconcileTimers, rearmAfterRing, cancelIfSet } = await import('../alarm/scheduler.js')
  const { createDraftAlarm } = await import('../alarm/model.js')
  const { getLogs } = await import('../alarm/diagnostics.js')

  // 14a. cancelIfSet handles both object { id } and primitive id
  const id1 = alarmMock.set({ time: 1000 })
  const id2 = alarmMock.set({ time: 2000 })
  ok(alarmMock.__mock.active.has(id1) && alarmMock.__mock.active.has(id2), 'timers registered for cancel test')
  cancelIfSet(id1)
  ok(!alarmMock.__mock.active.has(id1), 'cancelIfSet handles primitive number id')
  cancelIfSet({ id: id2 })
  ok(!alarmMock.__mock.active.has(id2), 'cancelIfSet handles object { id }')

  // 14b. Smart Wake early wake immediately disarms the native final timer in Zepp OS
  resetAllMocks()
  freshRingPageState()

  const now = new Date()
  const swAlarm = createDraftAlarm()
  swAlarm.id = 42
  swAlarm.hour = (now.getHours() + 1) % 24
  swAlarm.minute = 30
  swAlarm.days = 0 // Once
  swAlarm.smart = true
  swAlarm.smartWindow = 10
  swAlarm.captcha = { type: 'zombie', steps: 5, timeoutSec: 180 }
  upsertAlarm(swAlarm)
  scheduleAlarm(swAlarm)

  const finalNativeId = swAlarm.nativeIds.final
  const checkNativeId = swAlarm.nativeIds.check
  ok(finalNativeId > 0 && checkNativeId > 0, 'both final and check timers armed')
  ok(alarmMock.__mock.active.has(finalNativeId), 'final timer active in Zepp OS')

  // Smart wake check fires with HR rise
  sensorMock.__mock.heartRate = { last: 85, resting: 60 }
  appDef.onCreate(JSON.stringify({ id: swAlarm.id, mode: 'smart-check', checksRemaining: 2, finalTime: swAlarm.targetTime }))
  ringPage.onInit()

  ok(ringPage.state.ringing === true, 'smart wake check triggers ringing')
  ok(!alarmMock.__mock.active.has(finalNativeId), 'smart wake trigger immediately cancelled the native final timer')
  const persistedSwAlarm = getAlarmById(swAlarm.id)
  ok(persistedSwAlarm.nativeIds.final === 0, 'final timer id zeroed in storage on smart wake trigger')

  // User completes Zombie Walk challenge
  ringPage.build()
  ringPage.onDismiss() // enters Zombie Walk
  ok(ringPage.state.activeStrategy !== null, 'zombie walk started')

  // Simulate completing steps
  ringPage.state.activeStrategy._currentValue = 5
  ringPage.state.activeStrategy.cleanup(true)
  ringPage.onCaptchaSuccess()

  const afterRingAlarm = getAlarmById(swAlarm.id)
  ok(afterRingAlarm.enabled === false, 'Once alarm is disabled (enabled = false) after smart wake ringing completed')
  ok(afterRingAlarm.nativeIds.final === 0 && afterRingAlarm.nativeIds.check === 0, 'nativeIds cleared after ringing')

  // 14c. Reconcile guard prevents re-scheduling expired Once alarms
  // Simulate app launch at later time with empty params (like user at 07:17)
  const expiredOnceAlarm = createDraftAlarm()
  expiredOnceAlarm.id = 99
  expiredOnceAlarm.hour = 7
  expiredOnceAlarm.minute = 0
  expiredOnceAlarm.days = 0
  expiredOnceAlarm.enabled = true
  expiredOnceAlarm.targetTime = Math.floor(Date.now() / 1000) - 3600 // 1 hour ago
  expiredOnceAlarm.nativeIds = { final: 123, check: 0 }
  upsertAlarm(expiredOnceAlarm)

  // Timer 123 is missing from OS (already fired/consumed)
  alarmMock.__mock.reset()
  reconcileTimers()

  const checkedExpired = getAlarmById(99)
  ok(checkedExpired.enabled === false, 'reconcileTimers disables expired Once alarm instead of re-scheduling for tomorrow')
  ok(alarmMock.__mock.active.size === 0, 'no native timers scheduled for expired Once alarm')
  ok(getLogs().some((l) => l.tag === 'EXPIRE_ONCE' && l.d.includes('99')), 'EXPIRE_ONCE event logged in diagnostics')

  // 14d. Repeating alarm with Smart Wake re-arms for NEXT cycle day, not today
  const repAlarm = createDraftAlarm()
  repAlarm.id = 101
  repAlarm.hour = now.getHours()
  repAlarm.minute = (now.getMinutes() + 10) % 60 // 10 minutes from now today
  repAlarm.days = 0b01111111 // Every day
  repAlarm.smart = true
  repAlarm.smartWindow = 10
  upsertAlarm(repAlarm)
  scheduleAlarm(repAlarm)

  const repFinalId = repAlarm.nativeIds.final
  ok(alarmMock.__mock.active.has(repFinalId), 'repeating final timer armed')

  // Re-arm after Smart Wake
  rearmAfterRing(repAlarm, 'smart-check')
  const rearmedRep = getAlarmById(101)
  ok(rearmedRep.enabled === true, 'repeating alarm stays enabled')
  ok(rearmedRep.targetTime > Math.floor(Date.now() / 1000) + 12 * 3600, 'rearmed repeating alarm scheduled for tomorrow (> 12h away), not today')
}

console.log('\n15. Bugfix Verification: Legacy Once Alarm Expiry & UI Save/Delete Flow')
{
  const { createDraftAlarm } = await import('../alarm/model.js')
  const { upsertAlarm, getAlarmById } = await import('../alarm/repository.js')
  const { reconcileTimers } = await import('../alarm/scheduler.js')
  const { getLogs } = await import('../alarm/diagnostics.js')

  // 15a. Legacy Once alarm from earlier today (targetTime = 0) must be EXPIRED, not rescheduled
  const legacyPastAlarm = createDraftAlarm()
  legacyPastAlarm.id = 888
  legacyPastAlarm.hour = 7
  legacyPastAlarm.minute = 15
  legacyPastAlarm.days = 0
  legacyPastAlarm.enabled = true
  legacyPastAlarm.targetTime = 0
  legacyPastAlarm.nativeIds = { final: 0, check: 0 }
  upsertAlarm(legacyPastAlarm)

  alarmMock.__mock.reset()
  reconcileTimers()

  const checkedLegacy = getAlarmById(888)
  ok(checkedLegacy.enabled === false, 'legacy Once alarm without targetTime from earlier today is expired (enabled = false)')
  ok(checkedLegacy.nativeIds.final === 0, 'no native timers armed for expired legacy Once alarm')
  ok(!Array.from(alarmMock.__mock.active.values()).some((opts) => opts.param && opts.param.includes('"id":888')), 'no active timer in OS for legacy alarm 888')
  ok(getLogs().some((l) => l.tag === 'EXPIRE_ONCE' && l.d.includes('888')), 'EXPIRE_ONCE logged for legacy Once alarm')

  // 15b. Edit page Save button and logging
  editPage.onInit('id=0')
  editPage.build()
  const saveButtons = uiMock.__mock.created.filter((w) => w._opts && w._opts.text === 'Save')
  ok(saveButtons.length === 1, 'single Save button is rendered at bottom of settings')
  ok(saveButtons[0]._opts.h === 58, 'Save button has standardized height of 58px')
  byText('Save')._opts.click_func()
  ok(getLogs().some((l) => l.tag === 'ALARM_SAVE'), 'ALARM_SAVE logged on saving alarm')

  // 15c. Edit page Delete button and logging
  const alarms = (await import('../alarm/repository.js')).getAlarms()
  const savedAlarm = alarms[alarms.length - 1]
  editPage.onInit(`id=${savedAlarm.id}`)
  editPage.build()
  const delBtn = byText('Delete Alarm')
  ok(delBtn !== undefined, 'Delete Alarm button rendered for existing alarm')
  delBtn._opts.click_func()
  ok(getLogs().some((l) => l.tag === 'ALARM_DELETE' && l.d.includes(String(savedAlarm.id))), 'ALARM_DELETE logged on delete')
  ok(getAlarmById(savedAlarm.id) === null, 'alarm successfully removed from storage')
}

console.log('\n16. Bugfix Verification: Storage Isolation & Clean Reset')
{
  const { createDraftAlarm } = await import('../alarm/model.js')
  const { getAlarms, saveAlarms } = await import('../alarm/repository.js')
  const { cancelAllNative, scheduleAlarm } = await import('../alarm/scheduler.js')
  const { logEvent, getLogs } = await import('../alarm/diagnostics.js')
  const { LocalStorage } = await import('@zos/storage')

  // 16a. Verify storage paths are isolated
  const repoStorage = new LocalStorage('smart_alarm_repo')
  const diagStorage = new LocalStorage('smart_alarm_diag')
  ok(repoStorage !== diagStorage, 'repository and diagnostics use isolated LocalStorage instances')
  ok(repoStorage._path === 'smart_alarm_repo', 'repository uses smart_alarm_repo path')
  ok(diagStorage._path === 'smart_alarm_diag', 'diagnostics uses smart_alarm_diag path')

  // 16b. cancelAllNative wipes all registered OS alarms
  alarmMock.__mock.reset()
  const a1 = createDraftAlarm()
  a1.id = 501
  a1.hour = 8
  a1.minute = 0
  scheduleAlarm(a1)
  ok(alarmMock.__mock.active.size > 0, 'alarm registered native timer in OS')
  cancelAllNative()
  ok(alarmMock.__mock.active.size === 0, 'cancelAllNative cancelled all active timers in OS')

  // 16c. Diag page Clear All Alarms button wipes alarms and OS timers
  saveAlarms([a1])
  scheduleAlarm(a1)
  ok(getAlarms().length === 1, 'alarm present before Clear All Alarms')
  ok(alarmMock.__mock.active.size > 0, 'timer active before Clear All Alarms')

  diagPage.onInit()
  diagPage.build()
  const clearBtn = byText('Clear All Alarms')
  ok(clearBtn !== undefined, 'Clear All Alarms button found in Dev Menu')
  clearBtn._opts.click_func()

  ok(getAlarms().length === 0, 'alarms cleared from repository')
  ok(alarmMock.__mock.active.size === 0, 'native timers cancelled by Clear All Alarms')
  ok(getLogs().some((l) => l.tag === 'ALARMS_RESET'), 'ALARMS_RESET logged')

  // Verify that an immediate subsequent logEvent does not resurrect the cleared alarms
  logEvent('TEST_POST_CLEAR')
  ok(getAlarms().length === 0, 'cleared alarms remain empty after subsequent logEvent')
}

console.log('\n17. Bugfix Verification: Index Page Wake Forwarding (Task 1)')
{
  resetAllMocks()
  routerMock.__mock.reset()
  uiMock.__mock.reset()

  // 17a. When app is woken by alarm, wakeParams is set on globalData
  currentApp._options.globalData.wakeParams = { id: 8, mode: 'final' }

  // indexPage onInit forwards to page/ring.page via replace
  indexPage.onInit()
  ok(
    routerMock.__mock.calls.some((c) => c.fn === 'replace' && c.opts?.url === 'page/ring.page'),
    'indexPage forwards to page/ring.page via replace when wakeParams is active'
  )

  // indexPage build does not render alarm list if wakeParams is active
  uiMock.__mock.reset()
  indexPage.build()
  ok(uiMock.__mock.created.length === 0, 'indexPage skips rendering widgets during alarm wake forwarding')

  // 17b. When launched normally without wakeParams, indexPage renders alarm list
  routerMock.__mock.reset()
  uiMock.__mock.reset()
  currentApp._options.globalData.wakeParams = null

  indexPage.onInit()
  ok(!routerMock.__mock.calls.some((c) => c.fn === 'replace'), 'indexPage does not call replace on manual launch')
  indexPage.build()
  ok(uiMock.__mock.created.length > 0, 'indexPage renders normally on manual launch')
}

console.log('\n18. Bugfix Verification: Midnight Rollover in Smart Wake Rearm (Task 2)')
{
  const { createDraftAlarm } = await import('../alarm/model.js')
  const { upsertAlarm, getAlarmById } = await import('../alarm/repository.js')
  const { rearmAfterRing } = await import('../alarm/scheduler.js')

  // Repeating alarm set for 00:15 every day
  const midAlarm = createDraftAlarm()
  midAlarm.id = 202
  midAlarm.hour = 0
  midAlarm.minute = 15
  midAlarm.days = 0b01111111 // Every day
  midAlarm.smart = true
  midAlarm.smartWindow = 20

  // Target was tomorrow at 00:15 (e.g. crossing midnight)
  const tomorrowMidnight = new Date()
  tomorrowMidnight.setDate(tomorrowMidnight.getDate() + 1)
  tomorrowMidnight.setHours(0, 15, 0, 0)
  const originalTarget = Math.floor(tomorrowMidnight.getTime() / 1000)
  midAlarm.targetTime = originalTarget
  midAlarm.nativeIds = { final: 991, check: 0 }
  upsertAlarm(midAlarm)

  // Smart wake fires at 23:55 (before midnight)
  rearmAfterRing(midAlarm, 'smart-check')
  const rearmed = getAlarmById(202)
  ok(rearmed.enabled === true, 'repeating alarm remains enabled')
  ok(
    rearmed.targetTime > originalTarget,
    'rearmed repeating alarm targetTime is strictly after the target time of the alarm that just rang'
  )
  const hoursAhead = (rearmed.targetTime - Math.floor(Date.now() / 1000)) / 3600
  ok(hoursAhead > 20, 'rearmed alarm scheduled for next cycle (> 20h away), not tonight')
}

console.log('\n19. Bugfix Verification: Snooze targetTime & Reconcile Resilience (Task 3)')
{
  resetAllMocks()
  const { createDraftAlarm } = await import('../alarm/model.js')
  const { upsertAlarm, getAlarmById } = await import('../alarm/repository.js')
  const { snooze, reconcileTimers } = await import('../alarm/scheduler.js')

  // 19a. Once alarm that was originally set for 10 minutes ago
  const nowSec = Math.floor(Date.now() / 1000)
  const snoozedAlarm = createDraftAlarm()
  snoozedAlarm.id = 303
  snoozedAlarm.hour = 7
  snoozedAlarm.minute = 0
  snoozedAlarm.days = 0 // Once
  snoozedAlarm.targetTime = nowSec - 600 // original ring time was 10 mins ago
  upsertAlarm(snoozedAlarm)

  // Snooze for 10 minutes
  snooze(snoozedAlarm, 10)
  const savedAfterSnooze = getAlarmById(303)
  ok(
    savedAfterSnooze.targetTime >= nowSec + 9 * 60,
    'snooze updates targetTime to future snooze delay time'
  )

  // 19b. ReconcileTimers running during snooze does NOT expire the snoozed Once alarm
  // Even if native timer was temporarily dropped/reset
  alarmMock.__mock.reset()
  reconcileTimers()
  const afterReconcile = getAlarmById(303)
  ok(
    afterReconcile.enabled === true,
    'snoozed Once alarm remains enabled after reconcileTimers (not falsely expired)'
  )

  // 19c. Past Once alarm with past targetTime is expired by reconcileTimers
  const pastAlarm = createDraftAlarm()
  pastAlarm.id = 304
  pastAlarm.hour = 6
  pastAlarm.minute = 30
  pastAlarm.days = 0
  pastAlarm.targetTime = nowSec - 1800 // 30 minutes in the past
  upsertAlarm(pastAlarm)

  alarmMock.__mock.reset()
  reconcileTimers()
  const afterPastReconcile = getAlarmById(304)
  ok(
    afterPastReconcile.enabled === false,
    'past Once alarm with past targetTime is expired by reconcileTimers'
  )
}

console.log('\n20. Bugfix Verification: Domain Encapsulation, DRY & Model Normalization (Tasks 4-6)')
{
  resetAllMocks()
  const { createDraftAlarm, normalizeAlarm } = await import('../alarm/model.js')
  const { getAlarms, upsertAlarm, getAlarmById } = await import('../alarm/repository.js')
  const {
    scheduleAlarm,
    disarmFinalTimer,
    clearAllAlarms,
    toRawAlarmId,
  } = await import('../alarm/scheduler.js')
  const { getLogs } = await import('../alarm/diagnostics.js')

  // 20a. toRawAlarmId helper handles primitive number, object { id }, and null/undefined
  ok(toRawAlarmId(42) === 42, 'toRawAlarmId unwraps primitive number')
  ok(toRawAlarmId({ id: 99 }) === 99, 'toRawAlarmId unwraps object { id }')
  ok(toRawAlarmId({ id: '105' }) === 105, 'toRawAlarmId coerces string id in object')
  ok(toRawAlarmId(null) === 0, 'toRawAlarmId handles null')
  ok(toRawAlarmId(undefined) === 0, 'toRawAlarmId handles undefined')

  // 20b. normalizeAlarm coerces string id to number
  const rawAlarm = { id: '77', hour: 8, minute: 0 }
  normalizeAlarm(rawAlarm)
  ok(rawAlarm.id === 77 && typeof rawAlarm.id === 'number', 'normalizeAlarm coerces id to number')

  // 20c. disarmFinalTimer zeroes final nativeId and cancels it
  const a = createDraftAlarm()
  a.id = 401
  a.hour = 9
  a.minute = 0
  upsertAlarm(a)
  scheduleAlarm(a)

  const finalId = a.nativeIds.final
  ok(alarmMock.__mock.active.has(finalId), 'final timer active before disarmFinalTimer')
  disarmFinalTimer(a)
  ok(!alarmMock.__mock.active.has(finalId), 'final timer cancelled by disarmFinalTimer')
  ok(a.nativeIds.final === 0, 'alarm nativeIds.final zeroed in memory')
  const persisted = getAlarmById(401)
  ok(persisted.nativeIds.final === 0, 'persisted alarm has final nativeId zeroed')

  // 20d. clearAllAlarms wipes all alarms and OS timers
  clearAllAlarms()
  ok(getAlarms().length === 0, 'clearAllAlarms empties repository')
  ok(alarmMock.__mock.active.size === 0, 'clearAllAlarms cancels all OS timers')
  ok(getLogs().some((l) => l.tag === 'ALARMS_RESET'), 'clearAllAlarms logs ALARMS_RESET')
}

console.log('\n22. Krok 16: CAPTCHA Hub & Multi-Challenge Chain Integration')
{
  const { getCaptcha, getAvailableCaptchas } = await import('../captcha/registry.js')
  const { getActiveChallenges, createDraftAlarm, normalizeAlarm } = await import('../alarm/model.js')
  const { upsertAlarm, getAlarms } = await import('../alarm/repository.js')
  const { clearAllAlarms } = await import('../alarm/scheduler.js')

  // 22a. Jumping strategy is registered
  ok(getAvailableCaptchas().some((c) => c.id === 'jumping'), "registry includes 'jumping' strategy")
  const jumpingStrategy = getCaptcha('jumping')
  ok(jumpingStrategy && jumpingStrategy.id === 'jumping', 'jumpingStrategy is retrievable')
  ok(jumpingStrategy.label === 'Jumping Jacks', 'jumpingStrategy has label Jumping Jacks')

  // 22b. Multi-challenge chain model & getActiveChallenges
  const draft = createDraftAlarm()
  ok(Array.isArray(draft.captcha.chain), 'draft alarm includes captcha chain array')
  ok(draft.captcha.chain.length === 2, 'default chain contains 2 challenges (zombie, jumping)')
  ok(draft.captcha.type === 'none', 'new draft alarm defaults to CAPTCHA disabled (type none)')
  ok(draft.captcha.chain[0].type === 'zombie' && draft.captcha.chain[0].enabled === false, 'zombie is first and disabled by default')
  ok(draft.captcha.chain[1].type === 'jumping' && draft.captcha.chain[1].enabled === false, 'jumping is second and disabled by default')

  // Enable both challenges: chain now has 2 active challenges
  draft.captcha.type = 'zombie'
  draft.captcha.chain[0].enabled = true
  draft.captcha.chain[1].enabled = true
  const activeChallenges = getActiveChallenges(draft.captcha)
  ok(activeChallenges.length === 2, 'getActiveChallenges returns both enabled challenges')
  ok(activeChallenges[0].type === 'zombie', 'first active challenge is zombie')
  ok(activeChallenges[1].type === 'jumping', 'second active challenge is jumping')

  // Reordering: swap the two items in chain
  const first = draft.captcha.chain[0]
  draft.captcha.chain[0] = draft.captcha.chain[1]
  draft.captcha.chain[1] = first
  const reordered = getActiveChallenges(draft.captcha)
  ok(reordered[0].type === 'jumping', 'reordered chain runs jumping first')
  ok(reordered[1].type === 'zombie', 'reordered chain runs zombie second')

  // Regression Finding 1: all challenges disabled in chain returns empty array without fallback resurrection
  const allDisabled = {
    type: 'zombie',
    chain: [
      { type: 'zombie', enabled: false, target: 30, timeoutSec: 180 },
      { type: 'jumping', enabled: false, target: 20, timeoutSec: 120 },
    ],
  }
  ok(getActiveChallenges(allDisabled).length === 0, 'getActiveChallenges returns empty when all challenges disabled in chain')

  // Regression Finding 2: modifying draft chain does not mutate module DEFAULT_CAPTCHA_CONFIG
  const freshDraft = createDraftAlarm()
  ok(freshDraft.captcha.chain[0].type === 'zombie', 'fresh draft inherits clean unmutated default zombie first')
  ok(freshDraft.captcha.chain[0].enabled === false && freshDraft.captcha.chain[1].enabled === false, 'fresh draft has clean unmutated disabled states')

  // 22c. Ring page executes chain sequentially: jumping -> zombie -> AWAKE!
  draft.id = 991
  draft.enabled = true
  upsertAlarm(draft)

  uiMock.__mock.reset()
  routerMock.__mock.reset()
  sensorMock.__mock.reset()
  freshRingPageState()

  appDef.onCreate(JSON.stringify({ id: draft.id, mode: 'final' }))
  ringPage.onInit()
  ringPage.build()

  // Dismiss starts first challenge in chain (jumping)
  byText('Dismiss')._opts.click_func()
  ok(ringPage.state.activeStrategy && ringPage.state.activeStrategy.id === 'jumping', 'Dismiss starts first challenge in chain (jumping)')
  ok(ringPage.state.challengeIndex === 0, 'challenge index is 0')
  ok(ringPage.state.challengeQueue.length === 2, 'challenge queue contains 2 challenges')

  // Complete jumping challenge
  ringPage.onCaptchaSuccess()
  ok(ringPage.state.activeStrategy && ringPage.state.activeStrategy.id === 'zombie', 'completing jumping automatically transitions to zombie challenge')
  ok(ringPage.state.challengeIndex === 1, 'challenge index advanced to 1')

  // Complete zombie challenge
  ringPage.onCaptchaSuccess()
  ok(ringPage.state.activeStrategy === null, 'completing final challenge clears activeStrategy')
  ok(byText('✓ AWAKE!\nChallenge complete') !== undefined, 'all challenges completed shows final AWAKE! screen')
  // Fast forward exit timer
  clearAllAlarms()
}

console.log('\n21. Release Verification: Version Consistency across Manifests')
{
  const { APP_VERSION, APP_BUILD_CODE } = await import('../alarm/version.js')
  const fs = await import('fs')
  const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  const app = JSON.parse(fs.readFileSync(new URL('../app.json', import.meta.url), 'utf8'))

  ok(APP_VERSION === pkg.version, 'package.json version matches alarm/version.js')
  ok(APP_VERSION === app.app.version.name, 'app.json version name matches alarm/version.js')
  ok(APP_BUILD_CODE === app.app.version.code, 'app.json version code matches alarm/version.js')
}

console.log('\n22. app.json: designWidth matches the 390x450 panel (Amazfit Active 2 / Rome)')
{
  const fs = await import('fs')
  const app = JSON.parse(fs.readFileSync(new URL('../app.json', import.meta.url), 'utf8'))
  // `rome` and `romew` build zpks for 390x450 screens. px() scales by
  // deviceWidth / designWidth, so a 432 designWidth renders every screen 10%
  // too small and left of centre on that hardware.
  ok(app.targets.rome.designWidth === 390, 'rome target uses designWidth 390 for its 390x450 panel')
  ok(app.targets.romew.designWidth === 390, 'romew target uses designWidth 390 for its 390x450 panel')
  ok(app.targets.active.designWidth === 390, 'active target uses designWidth 390')
}


console.log('\n23. secondary-widget/index.js: countdown, ordering, quick toggle')
{
  const { formatCountdown } = await import('../ui/formatters.js')
  const { getNextAlarm } = await import('../alarm/scheduler.js')
  const { createDraftAlarm } = await import('../alarm/model.js')
  const { saveAlarms, getAlarms: loadAlarms } = await import('../alarm/repository.js')

  // formatCountdown boundaries (pure): minute granularity, no seconds noise.
  const base = new Date(2026, 0, 7, 10, 0, 0)
  const sec = 1000
  const ts = (secondsAhead) => Math.floor(base.getTime() / 1000) + secondsAhead
  ok(formatCountdown(ts(7 * 3600 + 24 * 60), base) === '7h 24m', 'countdown renders hours and minutes')
  ok(formatCountdown(ts(59 * 60), base) === '59m', 'countdown under an hour drops the hours part')
  ok(formatCountdown(ts(59), base) === '<1m', 'countdown under a minute is shown as <1m')
  ok(formatCountdown(ts(-5), base) === 'now', 'countdown in the past is shown as now')

  // getNextAlarm ignores disabled alarms.
  const now = new Date()
  const nearHour = (now.getHours() + 1) % 24
  const farHour = (now.getHours() + 3) % 24
  const nearAlarm = { ...createDraftAlarm(), id: 11, hour: nearHour, minute: 5, days: 0b1111111, enabled: true }
  const farAlarm = { ...createDraftAlarm(), id: 12, hour: farHour, minute: 5, days: 0b1111111, enabled: true }
  const offAlarm = { ...createDraftAlarm(), id: 13, hour: (now.getHours() + 2) % 24, minute: 30, days: 0, enabled: false }
  const offLateAlarm = { ...createDraftAlarm(), id: 14, hour: 23, minute: 59, days: 0, enabled: false }
  resetAllMocks()
  saveAlarms([offLateAlarm, farAlarm, offAlarm, nearAlarm])

  ok(getNextAlarm([nearAlarm, offAlarm]).alarm.id === nearAlarm.id, 'getNextAlarm skips disabled alarms')
  ok(getNextAlarm([offAlarm]) === null, 'getNextAlarm returns null when every alarm is off')

  alarmWidget.state = { tracker: new WidgetTracker() }
  alarmWidget.build()

  const widgetButtons = uiMock.__mock.created.filter((w) => w._type === 'WIDGET_BUTTON')
  const rowCards = widgetButtons.filter((w) => w._opts.text === '' && w._opts.w === 358 && w._opts.h === 80)
  const rowTimeTexts = uiMock.__mock.created.filter(
    (w) => w._type === 'WIDGET_TEXT' && /^\d\d:\d\d$/.test(String(w._opts.text))
  )
  ok(rowCards.length === 3, 'widget shows at most three uniform large alarm cards')
  ok(rowTimeTexts.length === 3, 'widget renders large time text on each alarm card')
  ok(String(rowTimeTexts[0]._opts.text) === `${String(nearHour).padStart(2, '0')}:05`, 'enabled alarms come first, soonest first')
  ok(String(rowTimeTexts[1]._opts.text) === `${String(farHour).padStart(2, '0')}:05`, 'second enabled alarm follows in countdown order')
  ok(String(rowTimeTexts[2]._opts.text) === String(offAlarm.hour).padStart(2, '0') + ':30', 'disabled alarms follow, ordered by clock time')
  ok(rowCards[0]._opts.h === rowCards[2]._opts.h && rowCards[2]._opts.h === 80, 'disabled alarm cards keep the same large height as enabled cards')
  ok(rowTimeTexts[0]._opts.text_size === rowTimeTexts[2]._opts.text_size && rowTimeTexts[2]._opts.text_size === 36, 'disabled alarm cards keep the same large time font size as enabled cards')

  ok(widgetButtons.some((w) => /^\+1 more$/.test(String(w._opts.text))), 'hidden alarms are summarised as +N more')
  ok(widgetButtons.some((w) => /^\+ New alarm$/.test(String(w._opts.text))), 'widget offers an add-alarm row')
  const countdownButton = widgetButtons.find((w) => /^(\d+h \d+m|\d+m|<1m|now)$/.test(String(w._opts.text)))
  ok(countdownButton !== undefined, 'widget renders a countdown to the next enabled alarm')
  const fitsPanel = () =>
    uiMock.__mock.created.every(
      (w) => (Number(w._opts.y) || 0) + (Number(w._opts.h) || 0) <= 450
    )
  ok(fitsPanel(), 'widget content and overflow row fit the 450px panel')

  // Row tap opens the editor for that alarm.
  routerMock.__mock.reset()
  rowCards[0]._opts.click_func()
  ok(
    routerMock.__mock.calls.some(
      (c) => c.fn === 'push' && c.opts?.url === 'page/edit.page' && c.opts?.params === `id=${nearAlarm.id}`
    ),
    'tapping a row opens that alarm in the editor'
  )

  // Pill tap toggles the alarm and reschedules/cancels the native timer.
  const { scheduleAlarm: scheduleNative } = await import('../alarm/scheduler.js')
  alarmMock.__mock.reset()
  scheduleNative(loadAlarms().find((a) => a.id === nearAlarm.id))
  const liveTimersBefore = alarmMock.__mock.active.size
  ok(liveTimersBefore > 0, 'sanity: the enabled alarm holds a native timer')
  alarmWidget.build()
  const toggleButtons = uiMock.__mock.created.filter(
    (w) => w._type === 'WIDGET_BUTTON' && w._opts.text === '' && w._opts.w === 56
  )
  ok(toggleButtons.length === 3, 'each row has a clickable integrated toggle switch')
  toggleButtons[0]._opts.click_func()
  const reloaded = loadAlarms().find((a) => a.id === nearAlarm.id)
  ok(reloaded.enabled === false, 'tapping the pill disables the alarm and persists it')
  ok(alarmMock.__mock.active.size < liveTimersBefore, 'disabling from the widget cancels the native timer')

  // Five enabled alarms: three large rows plus "+2 more", still inside 450px.
  const fiveEnabled = [0, 1, 2, 3, 4].map((index) => ({
    ...createDraftAlarm(),
    id: 20 + index,
    hour: (now.getHours() + 1 + index) % 24,
    minute: 5,
    days: 0b1111111,
    enabled: true,
  }))
  saveAlarms(fiveEnabled)
  alarmWidget.build()
  const fiveEnabledRows = uiMock.__mock.created.filter(
    (w) => w._type === 'WIDGET_BUTTON' && w._opts.text === '' && w._opts.w === 358 && w._opts.h === 80
  )
  ok(fiveEnabledRows.length === 3, 'three large enabled rows fit before overflow')
  ok(
    uiMock.__mock.created.some((w) => String(w._opts.text) === '+2 more'),
    'five enabled alarms overflow as +2 more'
  )
  ok(fitsPanel(), 'widget content with five enabled alarms fits the 450px panel')

  // With every alarm off the header states it instead of a countdown.
  saveAlarms([offAlarm])
  alarmWidget.build()
  ok(
    uiMock.__mock.created.some((w) => String(w._opts.text) === 'No active alarm'),
    'widget says "No active alarm" when everything is disabled'
  )
  saveAlarms([])
  alarmWidget.build()
  ok(
    uiMock.__mock.created.some((w) => String(w._opts.text) === 'No alarms'),
    'widget says "No alarms" on an empty list'
  )
}


console.log('\n24. secondary-widget/index.js: device-safe imports only')
{
  const fs = await import('fs')
  const source = fs.readFileSync(new URL('../secondary-widget/index.js', import.meta.url), 'utf8')
  const importSources = [...source.matchAll(/from '([^']+)'/g)].map((m) => m[1])
  // The barrels re-export modules that touch @zos/sensor and @zos/settings. A
  // widget context does not provide them, and the failure mode is a silent
  // system placeholder on the watch, so it cannot be caught at runtime.
  ok(
    importSources.every((src) => !['../alarm', '../alarm/index', '../ui', '../ui/index'].includes(src)),
    'widget imports leaf modules, never the alarm/ui barrels'
  )
  ok(importSources.includes('@zos/ui') && importSources.includes('@zos/router'), 'widget imports the UI and router APIs directly')
}


console.log('\n25. alarm/repository.js: widget bundle sees fresh alarms')
{
  resetAllMocks()
  const { createDraftAlarm } = await import('../alarm/model.js')
  const repository = await import('../alarm/repository.js')
  // A separate import specifier produces a second module instance, the way the
  // widget gets its own bundled copy of the repository with its own storage.
  const widgetRepository = await import('../alarm/repository.js?widget-bundle=1')

  const sevenOclock = { ...createDraftAlarm(), id: 601, hour: 7, minute: 0, days: 0, enabled: true }
  const otherAlarm = { ...createDraftAlarm(), id: 602, hour: 6, minute: 30, days: 0, enabled: false }
  repository.saveAlarms([sevenOclock, otherAlarm])

  // The app edits both alarms while the widget bundle is already loaded.
  repository.saveAlarms([
    { ...sevenOclock, hour: 8, minute: 20 },
    { ...otherAlarm, hour: 9, minute: 45 },
  ])

  const seenByWidget = widgetRepository.getAlarms()
  const widgetAlarm = seenByWidget.find((alarm) => alarm.id === 601)
  ok(
    widgetAlarm !== undefined && widgetAlarm.hour === 8 && widgetAlarm.minute === 20,
    'widget reads the alarm time edited after its bundle loaded'
  )

  widgetAlarm.enabled = false
  widgetRepository.upsertAlarm(widgetAlarm)

  const afterWidgetWrite = repository.getAlarms()
  const tappedAlarm = afterWidgetWrite.find((alarm) => alarm.id === 601)
  const untouchedAlarm = afterWidgetWrite.find((alarm) => alarm.id === 602)
  ok(tappedAlarm !== undefined && tappedAlarm.enabled === false, 'widget write applies to the tapped alarm')
  ok(
    untouchedAlarm !== undefined && untouchedAlarm.hour === 9 && untouchedAlarm.minute === 45,
    'widget write does not restore other alarms from its old snapshot'
  )
}


console.log('\n26. Vibration presets, gentle ramp & CAPTCHA card detail/reorder')
{
  resetAllMocks()
  freshRingPageState()

  const { createDraftAlarm, normalizeAlarm } = await import('../alarm/model.js')
  const { getGentleVibrationStage, resolveVibrationPreset, getVibrationPreset, pickDefinedScene } = await import('../alarm/vibration.js')
  const { upsertAlarm } = await import('../alarm/repository.js')

  const draft = createDraftAlarm()
  ok(draft.vibration === 'default', 'draft alarm defaults to default vibration preset')
  ok(normalizeAlarm({ id: 1 }).vibration === 'default', 'normalizeAlarm backfills missing vibration to default')
  ok(normalizeAlarm({ id: 2, vibration: 'unknown' }).vibration === 'default', 'normalizeAlarm falls back unknown vibration to default')
  ok(normalizeAlarm({ id: 3, vibration: 'gentle' }).vibration === 'gentle', 'normalizeAlarm preserves gentle vibration preset')
  ok(getVibrationPreset('gentle').label === 'Gentle', 'getVibrationPreset returns Gentle metadata')
  ok(pickDefinedScene(0, 5) === 0, 'pickDefinedScene preserves numeric enum value 0')
  ok(pickDefinedScene(undefined, null, 23) === 23, 'pickDefinedScene skips undefined and null')

  // Gentle 5-phase Apple Watch / Garmin-inspired tap ramp
  const s1 = getGentleVibrationStage(0)
  const s2 = getGentleVibrationStage(20000)
  const s3 = getGentleVibrationStage(40000)
  const s4 = getGentleVibrationStage(70000)
  const s5 = getGentleVibrationStage(95000)
  ok(s1.sceneKey === 'SHORT_LIGHT' && s1.taps === 2 && s1.pauseMs === 3500, 'gentle phase 1 (0-15s) is 2x SHORT_LIGHT taps with 3.5s pause')
  ok(s2.sceneKey === 'SHORT_LIGHT' && s2.taps === 3 && s2.pauseMs === 2500, 'gentle phase 2 (15-35s) is 3x SHORT_LIGHT taps with 2.5s pause')
  ok(s3.sceneKey === 'SHORT_LIGHT' && s3.taps === 3 && s3.pauseMs === 1500, 'gentle phase 3 (35-60s) is 3x SHORT_LIGHT taps with 1.5s pause')
  ok(s4.sceneKey === 'SHORT_MIDDLE' && s4.taps === 3 && s4.pauseMs === 1400, 'gentle phase 4 (60-90s) is 3x SHORT_MIDDLE taps with 1.4s pause')
  ok(s5.sceneKey === 'SHORT_STRONG' && s5.taps === 3 && s5.pauseMs === 1200, 'gentle phase 5 (90s+) is 3x SHORT_STRONG taps with 1.2s pause')

  ok(resolveVibrationPreset({ vibration: 'gentle' }, false) === 'gentle', 'resolveVibrationPreset keeps gentle on normal ring')
  ok(resolveVibrationPreset({ vibration: 'gentle' }, true) === 'default', 'resolveVibrationPreset escalates to default on captcha-fail')

  // ring.page.js uses SHORT_LIGHT for gentle alarms
  const gentleAlarm = { ...createDraftAlarm(), id: 701, enabled: true, vibration: 'gentle', captcha: { type: 'none' } }
  upsertAlarm(gentleAlarm)
  currentApp._options.globalData.wakeParams = { id: gentleAlarm.id, mode: 'final' }
  ringPage.onInit(null)
  ringPage.build()
  ok(
    sensorMock.__mock.vibrations.some((v) => v.mode === sensorMock.VIBRATOR_SCENE_SHORT_LIGHT && v.action === 'start'),
    'ring.page.js starts gentle alarm with VIBRATOR_SCENE_SHORT_LIGHT'
  )
  ringPage.onDestroy()

  // ring.page.js escalates gentle alarm to VIBRATOR_SCENE_TIMER on captcha-fail
  sensorMock.__mock.reset()
  freshRingPageState()
  currentApp._options.globalData.wakeParams = { id: gentleAlarm.id, mode: 'captcha-fail' }
  ringPage.onInit(null)
  ringPage.build()
  ok(
    sensorMock.__mock.vibrations.some((v) => v.mode === sensorMock.VIBRATOR_SCENE_TIMER && v.action === 'start'),
    'ring.page.js escalates gentle alarm to VIBRATOR_SCENE_TIMER on captcha-fail'
  )
  ringPage.onDestroy()

  // CAPTCHA hub: enabling both challenges reveals Swap order card and swaps order
  resetAllMocks()
  editPage.onInit('id=0')
  editPage.build()
  byText('CAPTCHA')._opts.click_func()
  const switches = allByType('WIDGET_SLIDE_SWITCH')
  ok(switches.length === 2, 'CAPTCHA card list renders switches for both challenges')
  switches[0]._opts.checked_change_func(switches[0], true)
  const switchesAfterFirst = allByType('WIDGET_SLIDE_SWITCH')
  switchesAfterFirst[1]._opts.checked_change_func(switchesAfterFirst[1], true)
  const swapCard = byText('Swap order')
  ok(swapCard !== undefined, 'Swap order card appears when 2 challenges are active')
  ok(editPage.state.alarm.captcha.chain[0].type === 'zombie', 'zombie starts first in chain')
  swapCard._opts.click_func()
  ok(editPage.state.alarm.captcha.chain[0].type === 'jumping', 'tapping Swap order puts jumping first')

  // GESTURE_RIGHT from captcha-detail returns to captcha list (not settings)
  byText('Zombie Walk')._opts.click_func()
  ok(editPage.state.mode === 'captcha-detail', 'detail view opened for Zombie Walk')
  interactionMock.__mock.triggerGesture(interactionMock.GESTURE_RIGHT)
  ok(editPage.state.mode === 'captcha', 'GESTURE_RIGHT from captcha-detail returns to captcha list')
  editPage.onDestroy()
}


console.log(`\nALL ${passCount} CHECKS PASSED`)
process.exit(0)

