import i18next from 'i18next'
/** Seconds as m:ss.s, the replay's clock. */
export function clock(time: number): string {
  const minutes = Math.floor(time / 60)
  const seconds = time - minutes * 60
  return `${minutes}:${seconds < 10 ? '0' : ''}${seconds.toFixed(1)}`
}

/** Seconds as m:ss, for a buffer meter and a session's length. */
export function clockWhole(time: number): string {
  const whole = Math.floor(time)
  const seconds = whole % 60
  return `${Math.floor(whole / 60)}:${seconds < 10 ? '0' : ''}${seconds}`
}

/** A length of time in the words of the buffer choices, rounded to a second: "30 s", "2 min", "1 min 11 s". */
export function span(time: number): string {
  const whole = Math.round(time)
  if (whole < 60) return `${whole} s`
  const minutes = Math.floor(whole / 60)
  const seconds = whole % 60
  return seconds
    ? i18next.t('ui.minutesMinSecondsS', '{{minutes}} min {{seconds}} s', { minutes, seconds })
    : i18next.t('ui.minutesMin', '{{minutes}} min', { minutes })
}

/** A file name's date and time, local: "2026-12-06-1430". */
export function stamp(date: Date): string {
  const two = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}-${two(date.getHours())}${two(date.getMinutes())}`
}

/** A replay's kept stretch: "0:50.0 – 1:00.0 · 10 s". */
export const rangeText = (range: readonly [number, number]) =>
  `${clock(range[0])} – ${clock(range[1])} · ${Math.round(range[1] - range[0])} s`
