# Smart Alarm

Vocabulary for a Zepp OS smart alarm mini program. UI copy is English-only;
this file pins the words the code, the docs and the UI use for the same thing.

## Language

**Alarm**:
A wake-up entry with a clock time, a weekday mask (`days === 0` means "once, next
occurrence") and an enabled flag.
_Avoid_: timer, reminder, wake-up

**Enabled alarm**:
An alarm that will actually fire and therefore contributes to the countdown.
_Avoid_: active alarm, armed alarm, alarm on

**Next alarm**:
The enabled alarm that fires soonest; the source of every countdown in the app.

**Wake Mode**:
The wake-up behaviour of a single alarm: `Standard` rings at the scheduled time,
`Smart` may ring up to the **wake window** earlier while the wearer is in light
sleep.
_Avoid_: smart alarm mode, wake period

**Wake window**:
The number of minutes before the scheduled time in which a Smart alarm may fire.
_Avoid_: window size, smart window length

**CAPTCHA challenge**:
A task the wearer must complete to dismiss a ringing alarm (e.g. Zombie Walk).
Challenges can be chained; an empty chain means "dismiss instantly".
_Avoid_: puzzle, minigame

**Widget**:
A full-screen page reached by swiping left from the watchface. Read-mostly, and
limited to click interaction: no scroll, no swipe, no hardware keys.
_Avoid_: app widget, secondary widget, tile, card

**Shortcut Card**:
An entry in the negative screen (swipe right from the watchface) that launches
the mini program. Distinct from a Widget; not implemented here.
_Avoid_: quick card, widget
