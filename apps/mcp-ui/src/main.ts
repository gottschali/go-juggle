import './styles.css'
import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
  type McpUiHostContext,
} from '@modelcontextprotocol/ext-apps/app-with-deps'
import {
  createPlayerState,
  drawSimulationFrame,
  presetsForNotation,
  type PatternPayload,
  type PlayerState,
} from './renderer'

const notationEl = document.getElementById('notation') as HTMLElement
const badgesEl = document.getElementById('badges') as HTMLElement
const openLinkEl = document.getElementById('open-link') as HTMLAnchorElement
const canvas = document.getElementById('stage') as HTMLCanvasElement
const emptyStateEl = document.getElementById('empty-state') as HTMLElement
const playBtn = document.getElementById('play-btn') as HTMLButtonElement
const speedInput = document.getElementById('speed-input') as HTMLInputElement
const speedValue = document.getElementById('speed-value') as HTMLOutputElement
const presetWrap = document.getElementById('preset-wrap') as HTMLElement
const presetSelect = document.getElementById('preset-select') as HTMLSelectElement

let playerState: PlayerState | null = null
let playing = true
let speed = 0.75
let simTimeSec = 0
let lastTimestamp: number | null = null
let isDark = window.matchMedia('(prefers-color-scheme: dark)').matches

function applyHostContext(ctx?: McpUiHostContext): void {
  if (!ctx) return
  if (ctx.theme) {
    applyDocumentTheme(ctx.theme)
    isDark = ctx.theme === 'dark'
  }
  if (ctx.styles?.variables) {
    applyHostStyleVariables(ctx.styles.variables)
  }
}

function renderBadges(payload: PatternPayload): void {
  badgesEl.innerHTML = ''
  const { info } = payload
  const items = [
    `${info.props} ${info.props === 1 ? 'prop' : 'props'}`,
    `period ${info.period}`,
    `max ${info.max_height}`,
  ]
  if (info.is_prime) items.push('prime')
  if (info.is_excited) items.push('excited')
  if (info.flags?.Sync) items.push('sync')
  if (info.flags?.Multiplex) items.push('multiplex')
  if (info.flags?.Passing) items.push('passing')

  for (const label of items) {
    const span = document.createElement('span')
    span.className = 'badge'
    span.textContent = label
    badgesEl.appendChild(span)
  }
}

function loadPattern(payload: PatternPayload): void {
  notationEl.textContent = payload.info.name
    ? `${payload.notation} - ${payload.info.name}`
    : payload.notation
  renderBadges(payload)

  const targetUrl =
    payload.links?.animator ??
    `https://juggle.ch/apps/pattern-animator?ss=${encodeURIComponent(payload.notation)}`
  openLinkEl.href = targetUrl

  if (typeof payload.speed === 'number' && payload.speed >= 0.25 && payload.speed <= 2) {
    speed = payload.speed
    speedInput.value = String(speed)
    speedValue.textContent = `${speed.toFixed(2)}x`
  }

  const options = presetsForNotation(payload.notation)
  presetSelect.innerHTML = ''
  for (const opt of options) {
    const option = document.createElement('option')
    option.value = opt.value
    option.textContent = opt.label
    presetSelect.appendChild(option)
  }
  presetWrap.style.display = payload.info.flags?.Passing ? 'none' : 'inline-flex'

  playerState = createPlayerState(payload, payload.preset ?? 'cascade')
  presetSelect.value = playerState.presetKey
  simTimeSec = 0
  emptyStateEl.classList.add('hidden')
}

function resizeCanvas(): { width: number; height: number } {
  const rect = canvas.getBoundingClientRect()
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const w = Math.max(1, Math.round(rect.width))
  const h = Math.max(1, Math.round(rect.height))
  if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
    canvas.width = w * dpr
    canvas.height = h * dpr
  }
  return { width: w, height: h }
}

function tick(now: number): void {
  if (lastTimestamp !== null && playing) {
    const dt = Math.min(0.1, (now - lastTimestamp) / 1000)
    simTimeSec += dt * speed
  }
  lastTimestamp = now

  if (playerState) {
    const { width, height } = resizeCanvas()
    const ctx = canvas.getContext('2d')
    if (ctx) {
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      ctx.save()
      ctx.scale(dpr, dpr)
      drawSimulationFrame(ctx, playerState, simTimeSec, width, height, isDark)
      ctx.restore()
    }
  }
  requestAnimationFrame(tick)
}

playBtn.addEventListener('click', () => {
  playing = !playing
  playBtn.textContent = playing ? 'Pause' : 'Play'
})

speedInput.addEventListener('input', () => {
  speed = Number(speedInput.value)
  speedValue.textContent = `${speed.toFixed(2)}x`
})

presetSelect.addEventListener('change', () => {
  if (!playerState) return
  playerState = createPlayerState(playerState.payload, presetSelect.value)
})

const app = new App({ name: 'Go Juggle Pattern Player', version: '1.0.0' }, {})

app.ontoolinput = (params) => {
  const raw = params.arguments as { pattern?: string } | undefined
  if (raw?.pattern && !playerState) {
    notationEl.textContent = raw.pattern
    emptyStateEl.textContent = `Loading ${raw.pattern}...`
  }
}

app.ontoolresult = (result) => {
  const data = result.structuredContent as PatternPayload | undefined
  if (!data?.notation || !data?.ladder) {
    emptyStateEl.textContent = 'No pattern simulation returned.'
    return
  }
  loadPattern(data)
}

app.onhostcontextchanged = applyHostContext

openLinkEl.addEventListener('click', (e) => {
  if (!openLinkEl.href) return
  e.preventDefault()
  void app.openLink({ url: openLinkEl.href }).catch(() => {
    window.open(openLinkEl.href, '_blank', 'noreferrer')
  })
})

void app
  .connect()
  .then(() => {
    applyHostContext(app.getHostContext())
  })
  .catch(() => {
    // Allow standalone preview outside an MCP host without failing.
  })

requestAnimationFrame(tick)
