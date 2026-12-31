import './style.css'
import { loadingHTML, loadingScreen } from './loading.js'
import {
  createIcons,
  Trophy,
  Volume2,
  VolumeX,
  Play,
  CircleHelp,
  MapPin,
  Camera,
  Pause,
  Timer,
  CarFront,
  Octagon,
  ChevronsUp,
  X,
  ChevronRight,
  RotateCcw,
  Home,
} from 'lucide'

const $ = (id) => document.getElementById(id)
const icons = () =>
  createIcons({
    icons: {
      Trophy,
      Volume2,
      VolumeX,
      Play,
      CircleHelp,
      MapPin,
      Camera,
      Pause,
      Timer,
      CarFront,
      Octagon,
      ChevronsUp,
      X,
      ChevronRight,
      RotateCcw,
      Home,
    },
  })
const icon = (name) => '<i data-lucide="' + name + '"></i>'
const sheet = $('sheet')
let game,
  scene,
  audio,
  motor,
  loading = false,
  stalled = false
const prefs = { sound: true, chase: false, best: 0, wins: 0 }
try {
  Object.assign(prefs, JSON.parse(localStorage.getItem('roary-class-dash-v1')))
} catch {}
function save() {
  try {
    localStorage.setItem('roary-class-dash-v1', JSON.stringify(prefs))
  } catch {}
}
function soundIcon() {
  for (const el of document.querySelectorAll('[data-act="sound"]')) {
    el.innerHTML = icon(prefs.sound ? 'volume-2' : 'volume-x')
    el.setAttribute('aria-label', prefs.sound ? 'Mute sound' : 'Turn sound on')
  }
  icons()
}
function beep(freq = 500, length = 0.09, delay = 0, pan = 0, level = 0.15) {
  if (!audio || !prefs.sound) return
  const t = audio.currentTime + delay,
    o = audio.createOscillator(),
    gain = audio.createGain()
  o.type = 'triangle'
  o.frequency.value = freq
  gain.gain.setValueAtTime(level, t)
  gain.gain.exponentialRampToValueAtTime(0.001, t + length)
  if (pan && audio.createStereoPanner) {
    const side = audio.createStereoPanner()
    side.pan.value = pan
    o.connect(gain).connect(side).connect(audio.destination)
  } else o.connect(gain).connect(audio.destination)
  o.start(t)
  o.stop(t + length)
}
function engine(speed, running) {
  if (!audio) return
  if (!motor) {
    const tone = audio.createOscillator(),
      volume = audio.createGain()
    tone.type = 'triangle'
    volume.gain.value = 0
    tone.connect(volume).connect(audio.destination)
    tone.start()
    motor = { tone, volume }
  }
  const now = audio.currentTime
  motor.tone.frequency.setTargetAtTime(52 + Math.abs(speed) * 3.1, now, 0.08)
  motor.volume.gain.setTargetAtTime(running && prefs.sound ? 0.028 : 0, now, 0.04)
}
function flag() {
  let d = ''
  const pt = (i, j) => i * 26 + ' ' + (j * 18 - 9 * Math.sin(i * 1.23 + j * 0.16))
  for (let j = 0; j < 6; j++)
    for (let i = 0; i < 5; i++) {
      d +=
        '<path d="M' +
        pt(i, j) +
        ' L' +
        pt(i + 1, j) +
        ' ' +
        pt(i + 1, j + 1) +
        ' ' +
        pt(i, j + 1) +
        'Z" fill="' +
        ((i + j) % 2 ? '#061b42' : '#fff') +
        '" stroke="#061b42" stroke-width="1"/>'
    }
  $('flag').innerHTML = d
}
flag()
soundIcon()

function row(symbol, title, description, action = '') {
  const tag = action ? 'button' : 'div'
  return (
    '<' +
    tag +
    ' class="row" data-act="' +
    action +
    '">' +
    icon(symbol) +
    '<div><b>' +
    title +
    '</b><span>' +
    description +
    '</span></div>' +
    (action ? icon('chevron-right') : '') +
    '</' +
    tag +
    '>'
  )
}
function button(action, label, symbol, primary = false) {
  return (
    '<button class="' +
    (primary ? 'primary' : 'secondary') +
    '" data-act="' +
    action +
    '">' +
    icon(symbol) +
    label +
    '</button>'
  )
}
function panel(name, title, html, closable = true) {
  scene = name
  sheet.classList.remove('win')
  sheet.innerHTML =
    '<h2 id="panelHeading">' +
    title +
    '</h2>' +
    (closable ? '<button class="close" data-act="close" aria-label="Close">' + icon('x') + '</button>' : '') +
    '<div class="stack">' +
    html +
    '</div>'
  if (!sheet.open) sheet.showModal()
  soundIcon()
  sheet.scrollTop = 0
}
function stats(label, value) {
  return '<div class="stats">' + label + '<b>' + value + '</b></div>'
}
function records() {
  panel(
    'records',
    'Personal records',
    stats('Successful shifts', prefs.wins) +
      stats('Best score', (prefs.best || 0) + ' pts') +
      button('close', 'Done', 'chevron-right', true),
  )
}
function help() {
  panel(
    'help',
    'How to play',
    row(
      'car-front',
      'Class Dash',
      'Hold Gas and drag to turn, or use WASD. Brake to stop and reverse. Pick a student by ring color. Gold rides (400–499 m) add 25 seconds, blue (500–599 m) add 35, and pink (600 m or more) add 50. Follow the arrow to green before class starts. Keep going until the clock hits zero.',
    ) +
      row(
        'camera',
        'Switch views',
        'Tap the camera or press C to change views. Tap the map to look up a building. Press Esc to pause.',
      ) +
      button('start', 'Play', 'play', true),
  )
}
function guide() {
  if (scene !== 'drive') return
  game.pause()
  panel(
    'guide',
    'Modesto A. Maidique',
    '<div class="mapPicker">' +
      '<div class="chart"><canvas id="atlas" width="1200" height="772" aria-label="Campus parking and buildings"></canvas></div>' +
      '<div class="chartTools"><button aria-label="Zoom out" id="less">−</button><button id="resetMap">Full map</button><button id="aerial" aria-pressed="false">Aerial</button><button aria-label="Zoom in" id="more">+</button></div>' +
      '<select aria-label="Find a building or parking lot" id="findPlace"><option value="">Find a building or lot…</option></select><div id="place" hidden></div></div>' +
      button('resume', 'Back to drive', 'play') +
      '<small>Aerial · <a href="https://gisweb.miamidade.gov/arcgis/rest/services/MapCache/MDCImagery_WebMercator/MapServer" target="_blank" rel="noopener">Miami-Dade County GIS</a> · Map &amp; photography · <a target="_blank" rel="noopener" href="https://navigate.fiu.edu/?id=2317">FIU Navigate</a> · <a target="_blank" rel="noopener" href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a></small>',
  )
  game.guide(sheet)
}
$('map').addEventListener('click', guide)
$('map').addEventListener('keydown', (e) => {
  if (['Enter', ' '].includes(e.key)) {
    e.preventDefault()
    guide()
  }
})
function pause() {
  if (scene !== 'drive') return
  game.pause()
  panel(
    'pause',
    'Paused',
    button('resume', 'Resume', 'play', true) +
      button('retry', 'Restart', 'rotate-ccw') +
      button('home', 'Main menu', 'home') +
      '<div class="stats">Game sound<button class="circle" data-act="sound"></button></div>',
  )
}
function close() {
  if (['end', 'lost'].includes(scene) || loading) return
  sheet.close()
  if (scene === 'pause' || scene === 'guide') {
    scene = 'drive'
    game.resume()
  } else scene = 'home'
}
function home() {
  game?.pause()
  sheet.close()
  $('home').hidden = false
  $('drive').hidden = true
  scene = 'home'
}
function finish(won, score, detail) {
  game.pause()
  const best = score > (prefs.best || 0)
  if (won) {
    prefs.wins++
    if (best) prefs.best = score
    save()
  }
  ;(won ? [523, 659, 784, 1046] : [330, 220, 146]).forEach((f, i) => beep(f, 0.36, 0.13 * i))
  panel(
    'end',
    'Time’s up!',
    '<p>' +
      detail +
      '</p>' +
      stats('Score', score + ' pts') +
      stats(best && won ? 'New best!' : 'Personal best', prefs.best || '—') +
      button('retry', 'Play again', won ? 'play' : 'rotate-ccw', true) +
      button('home', 'Main menu', 'home'),
    false,
  )
  sheet.classList.toggle('win', won)
}
async function start() {
  loading = true
  let screen
  try {
    if (!game) {
      panel('loading', 'Heading to MMC…', loadingHTML, false)
      screen = loadingScreen(sheet)
      const { progress } = screen
      progress(0.03, 'Charging the shuttle')
      const { createGame } = await import('./game.js')
      game = await createGame({ $, finish, beep, prefs, engine, audio, progress, lost })
      if (stalled) return
      progress(1, 'All aboard!')
    }
    $('drive').hidden = false
    game.start()
    $('home').hidden = true
    // The browser paints the controls and the map for the first time now. Keep
    // the loading screen above them, because this can stop some frames.
    if (screen) await new Promise((resolve) => setTimeout(resolve, 600))
    sheet.close()
    scene = 'drive'
    // The visitor can leave the page during the load.
    if (document.hidden) pause()
  } catch (e) {
    console.error(e)
    // The message about the lost graphics is already on the screen.
    if (stalled) return
    // A new attempt makes a new picture.
    if (!game) $('world').replaceChildren()
    home()
    panel(
      'error',
      'Couldn’t load campus',
      '<p>Check your connection and make sure WebGL is enabled, then try again.</p>',
    )
  } finally {
    screen?.stop()
    loading = false
  }
}
// The graphics chip dropped the campus, for example because a phone needs its
// memory. Only a new load brings it back.
function lost() {
  stalled = true
  game?.pause()
  loading = false
  panel(
    'lost',
    'The shuttle stalled',
    '<p>Your device stopped the graphics. Load the campus again to continue.</p>' +
      button('reload', 'Load again', 'rotate-ccw', true),
    false,
  )
}
function camera() {
  prefs.chase = !prefs.chase
  save()
  game.camera()
}
document.addEventListener('click', (e) => {
  const a = e.target.closest('button')?.dataset.act
  if (!a || loading) return
  if (!audio && window.AudioContext) audio = new AudioContext()
  if (audio?.state === 'suspended') audio.resume()
  if (a === 'sound') {
    prefs.sound = !prefs.sound
    save()
    soundIcon()
  }
  beep()
  const actions = {
    start,
    records,
    help,
    close,
    home,
    resume: close,
    pause,
    retry: start,
    camera,
    reload: () => location.reload(),
  }
  actions[a]?.()
})
sheet.addEventListener('cancel', (e) => {
  e.preventDefault()
  close()
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden) pause()
})
window.addEventListener('blur', pause)
window.addEventListener('keydown', (e) => {
  if (scene !== 'drive' || e.repeat) return
  if (e.code === 'Escape' || e.code === 'KeyP') {
    e.preventDefault()
    pause()
  }
  if (e.code === 'KeyC') camera()
})
