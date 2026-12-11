import { exhibits } from './acervo.js'
import { themes, pages, slideDetails, captions } from './layout.js'
import { atomicModels, mountAtomicModel } from './atom-model.js'
import { labels, languages } from './locales/ui.js'

const W = 1920
const H = 1080
const SCALE_DEFAULT = 100
const SCALE_MIN = 80
const SCALE_MAX = 125
const SCALE_STEP = 5

const stage = document.querySelector('#stage')
const viewport = stage.querySelector('.stage-viewport')
const content = stage.querySelector('.stage-content')
const byId = Object.fromEntries(exhibits.map(item => [item.id, item]))
const screens = {}
const savedPages = new Map()
let current = null
let originPage = 'cur1'

const preferences = {
  motion: !matchMedia('(prefers-reduced-motion: reduce)').matches,
  scale: SCALE_DEFAULT,
  language: 'pt-BR',
}
const preferencesKey = 'painel-museu-preferences'
try {
  const saved = JSON.parse(localStorage.getItem(preferencesKey))
  if (Object.hasOwn(languages, saved?.language)) preferences.language = saved.language
  if (typeof saved?.motion === 'boolean') preferences.motion = saved.motion
  const savedScale = saved?.scale
  if (Number.isInteger(savedScale) && savedScale >= SCALE_MIN && savedScale <= SCALE_MAX && savedScale % SCALE_STEP === 0) {
    preferences.scale = savedScale
  }
} catch {
  // O painel também funciona em janelas que bloqueiam o armazenamento local.
}
stage.dataset.motion = preferences.motion

const esc = text => String(text).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const pct = (value, total) => `${(value / total) * 100}%`
let locale = {}
const t = (text, values = {}) => {
  const index = ['en-US', 'es-ES'].indexOf(preferences.language)
  return (labels[text]?.[index] ?? text).replace(/\{(\w+)\}/g, (match, key) => values[key] ?? match)
}
const localizedItem = id => ({ ...byId[id], ...locale.entries?.[id] })

function box({ x, y, w, h }) {
  return `left:${pct(x, W)};top:${pct(y, H)};width:${pct(w, W)};height:${pct(h, H)}`
}

function slideImage(src, className) {
  const hd = src.replace('deck/', 'deck/1080p/')
  return `<img class="${className}" src="${hd}" srcset="${hd} 1920w, ${src} 3840w" alt="">`
}

function screen(id, className, html) {
  const el = document.createElement('section')
  el.className = `screen ${className}`
  el.dataset.screen = id
  el.innerHTML = html
  content.append(el)
  screens[id] = el
  return el
}

function hot(rect, label, action, extra = '') {
  return `<button type="button" class="hot ${extra}" style="${box(rect)}" aria-label="${esc(label)}" data-go="${action}"></button>`
}

/* ---------- menu ---------- */

function buildMenu() {
  const rows = [
    { go: 'historia', cls: 'gold', btn: 'btn-ouro', icon: 'ico-rad', prev: 'prev-hist', text: 'História da Radiação', top: 29, bar: 67, ico: 118 },
    { go: 'cur1', cls: 'green', btn: 'btn-verde', icon: 'ico-pergaminho', prev: 'prev-cur', text: 'Curiosidades Históricas', top: 382, bar: 64, ico: 132 },
    { go: 'apl1', cls: 'blue', btn: 'btn-azul', icon: 'ico-atomo', prev: 'prev-aplic', text: 'Aplicações Modernas da Radiação', top: 735, bar: 71, ico: 134 },
  ]
  screen('menu', 'menu', `
    <video class="menu-video" src="deck/menu.mp4" muted loop playsinline autoplay preload="auto"></video>
    ${rows.map((row, i) => `
      <button type="button" class="menu-row ${row.cls}" data-go="${row.go}" style="--i:${i};--top:${row.top}px;--bar:${row.bar}px;--ico:${row.ico}px">
        <span class="menu-label" style="background-image:url(deck/${row.btn}.webp)">
          <img src="deck/${row.icon}.webp" alt="">
          <span>${t(row.text)}</span>
        </span>
        <span class="menu-preview"><img src="deck/${row.prev}.webp" alt=""></span>
      </button>`).join('')}
  `)
}

/* ---------- grades ---------- */

function buildPage(id) {
  const page = pages[id]
  const theme = themes[page.theme]
  const panels = page.strip
    ? page.strip.map((ids, p) => page.tiles.map((rect, i) => tileHtml(rect, ids[i] && localizedItem(ids[i]), p === 0)).join(''))
    : page.sheets.map(sheet => `${slideImage(sheet.art, 'strip-art')}${sheet.tiles.map((rect, i) => captionTile(rect, sheet.items[i])).join('')}`)
  const translated = preferences.language !== 'pt-BR'
  const html = `${slideImage(translated ? theme.bg : page.bg, 'bg')}<h1 class="${translated ? 'page-heading' : 'sr'}">${t(theme.name)}</h1>
    <div class="strip"><div class="strip-track">${panels.map(panel => `<div class="strip-page">${panel}</div>`).join('')}</div></div>`
  const el = screen(id, `page tone-${theme.tone}`, html)
  initStrip(el, panels.length)
  el.pager.restore(savedPages.get(id) ?? 0)
}

// Área de toque sobre a miniatura do slide, com a legenda escrita em HTML (grande e legível).
function captionTile(rect, id) {
  const text = locale.captions?.[id] ?? (preferences.language === 'pt-BR' ? captions[id] : null) ?? localizedItem(id).title
  return `<button type="button" class="hot cap-tile" style="${box(rect)}" data-go="item:${id}" aria-label="${esc(text)}"><span class="cap">${esc(text)}</span></button>`
}

function tileHtml(rect, item, eager = false) {
  if (!item) return `<div class="tile empty" style="${box(rect)}" aria-hidden="true"></div>`
  return `<button type="button" class="tile ${item.hazard ? 'hazard' : ''}" style="${box(rect)}" data-go="item:${item.id}" aria-label="${esc(item.period ? `${item.period}: ${item.title}` : item.title)}">
    <img src="assets/${item.image}.webp" alt="" loading="${eager ? 'eager' : 'lazy'}">
    <span>${item.period ? `<b>${esc(item.period)}</b>` : ''}${esc(item.title)}</span></button>`
}

// Faixa das grades: deslizar com o dedo, rodinha do mouse ou setas.
function initStrip(el, total) {
  const strip = el.querySelector('.strip')
  const index = () => Math.min(total - 1, Math.max(0, Math.round(strip.scrollLeft / W)))
  // "target" é a página pedida; cliques rápidos nas setas somam em vez de se perderem no meio da animação.
  let target = 0
  let displayed = 0
  const goTo = i => {
    target = (i + total) % total
    strip.scrollTo({ left: target * W, behavior: preferences.motion ? 'smooth' : 'auto' })
  }
  el.pager = {
    total, index, step: delta => goTo(target + delta),
    restore: page => {
      target = displayed = page
      strip.scrollLeft = page * W
    },
  }
  strip.addEventListener('scrollend', () => { target = index() })
  strip.addEventListener('scroll', () => {
    const page = index()
    if (page === displayed) return
    displayed = page
    if (screens[current] === el) syncDock()
  }, { passive: true })
  let wheelLock = 0
  strip.addEventListener('wheel', event => {
    if (Math.abs(event.deltaX) >= Math.abs(event.deltaY) || preferences.scale > SCALE_DEFAULT) return
    if (Math.abs(event.deltaY) < 4) return
    event.preventDefault()
    const now = Date.now()
    if (now < wheelLock) return
    wheelLock = now + 550
    goTo(target + Math.sign(event.deltaY))
  }, { passive: false })
}

/* ---------- fichas ---------- */

function videoBlock(src, rect) {
  return `<div class="video-wrap" style="${box(rect)}">
    <video src="${src}" playsinline preload="metadata"></video>
    <button type="button" class="video-toggle" aria-label="${t('Reproduzir ou pausar o vídeo')}"><span></span></button>
  </div>`
}

// Reduz a fonte até o texto caber inteiro na área, sem precisar rolar.
function fitText(copy) {
  if (!copy) return
  let size = parseFloat(getComputedStyle(copy).fontSize)
  while (copy.scrollHeight > copy.clientHeight + 1 && size > 30) {
    size -= 1
    copy.style.fontSize = `${size}px`
  }
  copy.classList.toggle('scrolls', copy.scrollHeight > copy.clientHeight + 1)
}

function buildDetail(id) {
  const item = localizedItem(id)
  const model = atomicModels[id]
  const theme = themes[item.section === 'historia' ? 'historia' : item.section]
  const slide = slideDetails[id]
  const sourcesBlock = left => item.sources ? `<details class="slide-sources" style="left: ${left}px">
    <summary>${t('Saiba mais')}</summary>
    <ul>${item.sources.map(([label, url], index) => `<li><a href="${esc(url)}" data-source="${index}" target="_blank" rel="noopener noreferrer">${esc(t(label))}</a></li>`).join('')}</ul>
  </details>` : ''
  let html
  if (slide && preferences.language === 'pt-BR') {
    html = `${slideImage(slide.bg, 'bg')}<h1 class="sr">${esc(item.title)}</h1>
      ${slide.sourcePatch ? `<div class="source-patch" aria-hidden="true">${slideImage(slide.bg, 'bg')}</div>` : ''}
      ${videoBlock(slide.video, slide.box)}
      ${sourcesBlock(slide.box.x)}`
  } else {
    const photos = (item.images ?? [item.image]).filter(photo => photo !== model?.replace)
    const hasThumbnails = photos.length > 1 || model
    const size = item.description.length > 900 ? 'xs' : item.description.length > 700 ? 's' : item.description.length > 450 ? 'm' : 'l'
    const titleSize = item.title.length > 45 ? 'long' : item.title.length > 28 ? 'mid' : ''
    html = `${slideImage(theme.bg, 'bg')}
      <div class="head"><img src="${theme.icon}" alt=""><span>${t(theme.name).toLocaleUpperCase(preferences.language)}</span></div>
      <h1 class="title ${titleSize}">${esc(item.title)}</h1>
      ${item.period ? `<p class="period ${item.hazard ? 'hazard' : ''}">${item.hazard ? '☢ ' : ''}${esc(item.period)}</p>` : ''}
      ${slide ? `${videoBlock(slide.video, { x: 250, y: 195, w: 344, h: 611 })}${sourcesBlock(250)}` : `<div class="gallery ${hasThumbnails ? 'multi' : ''}">
        <figure class="photo ${item.object ? 'object' : ''}" style="--bg:url(assets/${photos[0]}.webp)"><img class="main" src="assets/${photos[0]}.webp" alt=""></figure>
        ${model ? `<figure class="atomic-view" hidden>
          <canvas width="600" height="600" tabindex="0" aria-label="${esc(t('{name} em 3D', { name: t(model.name) }))}"></canvas>
        </figure>` : ''}
        ${hasThumbnails ? `<div class="thumbs">${photos.map((p, i) => `<button type="button" class="thumb ${i ? '' : 'on'}" data-photo="assets/${p}.webp" aria-label="${t('Foto')} ${i + 1}" aria-pressed="${!i}"><img src="assets/${p}.webp" alt=""></button>`).join('')}
          ${model ? `<button type="button" class="thumb model-thumb" aria-pressed="false">${t('Modelo 3D')}</button>` : ''}
        </div>` : ''}
      </div>`}
      <div class="copy size-${size}">${item.summary ? `<p class="lead">${esc(item.summary)}</p>` : ''}${item.description.split('\n').filter(Boolean).map(p => `<p>${esc(p)}</p>`).join('')}</div>
`
  }
  const el = screen(`item:${id}`, `detail tone-${theme.tone}`, html)
  el.dataset.item = id
  fitText(el.querySelector('.copy'))
}

/* ---------- barra de navegação (fica fora do conteúdo das telas) ---------- */

const icon = {
  back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  home: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11l9-8 9 8M5.5 9.5V20h5v-6h3v6h5V9.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  next: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
}

const dock = document.createElement('nav')
dock.className = 'dock'
dock.dataset.mode = 'hidden'
dock.setAttribute('aria-label', 'Navegação')
dock.innerHTML = `
  <button type="button" class="dock-btn" data-show="item" data-go="back">${icon.back}<span data-message="Voltar">Voltar</span></button>
  <div class="dock-pager" data-show="page">
    <button type="button" class="dock-round" data-pager="-1" data-label="Página anterior" aria-label="Página anterior">${icon.back}</button>
    <span class="dock-count" aria-live="polite">1 / 1</span>
    <button type="button" class="dock-round" data-pager="1" data-label="Próxima página" aria-label="Próxima página">${icon.next}</button>
  </div>
  <button type="button" class="dock-btn" data-show="page" data-go="menu">${icon.home}<span data-message="Voltar ao Menu">Voltar ao Menu</span></button>`
stage.append(dock)

function syncDock() {
  const el = screens[current]
  const mode = !el || current === 'menu' ? 'hidden' : el.dataset.item ? 'item' : 'page'
  dock.dataset.mode = mode
  dock.dataset.tone = [...(el?.classList ?? [])].find(c => c.startsWith('tone-'))?.slice(5) ?? 'gold'
  if (mode === 'page' && el.pager) {
    dock.querySelector('.dock-count').textContent = `${el.pager.index() + 1} / ${el.pager.total}`
    dock.classList.toggle('single', el.pager.total < 2)
  }
}

/* ---------- opções do painel ---------- */

const fsIcon = {
  expand: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  compress: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
}
const root = document.documentElement
const enterFullscreen = root.requestFullscreen ?? root.webkitRequestFullscreen
const fsElement = () => document.fullscreenElement ?? document.webkitFullscreenElement
const options = document.createElement('div')
options.className = 'options'
options.innerHTML = `
  <button type="button" class="options-trigger" data-label="Opções do painel" aria-label="Opções do painel" aria-expanded="false" aria-controls="panel-options" title="Opções do painel">
    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>
  </button>
  <section id="panel-options" class="options-panel" aria-labelledby="options-title" hidden>
    <h2 id="options-title" data-message="Opções do painel">Opções do painel</h2>
    <button type="button" class="option-row option-fullscreen"></button>
    <label class="option-row">
      <span data-message="Animações de navegação">Animações de navegação</span>
      <input class="option-switch" type="checkbox" role="switch">
    </label>
    <div class="option-row option-scale" role="group" aria-labelledby="scale-label">
      <span id="scale-label" data-message="Escala do painel">Escala do painel</span>
      <div class="scale-controls">
        <button type="button" class="scale-step" data-scale-step="-1" data-label="Diminuir escala" aria-label="Diminuir escala">−</button>
        <button type="button" class="scale-reset" title="Restaurar para ${SCALE_DEFAULT}%"></button>
        <button type="button" class="scale-step" data-scale-step="1" data-label="Aumentar escala" aria-label="Aumentar escala">+</button>
      </div>
    </div>
    <fieldset class="language-options">
      <legend data-message="Idioma">Idioma</legend>
      ${Object.entries(languages).map(([code, { name, country, flag }]) => `
        <label class="language-option" lang="${code}">
          <input type="radio" name="panel-language" value="${code}">
          <span class="language-flag" aria-hidden="true">${flag}</span>
          <span><strong>${name}</strong><small>${country} · ${code}</small></span>
          <span class="language-check" aria-hidden="true">✓</span>
        </label>`).join('')}
      <p class="language-status" role="status" hidden></p>
    </fieldset>
    <p class="scale-hint" data-message="Role ou arraste pelas bordas para ver toda a tela.">Role ou arraste pelas bordas para ver toda a tela.</p>
  </section>`
const optionsTrigger = options.querySelector('.options-trigger')
const optionsPanel = options.querySelector('.options-panel')
const fsButton = options.querySelector('.option-fullscreen')
const motionSwitch = options.querySelector('.option-switch')
const scaleReset = options.querySelector('.scale-reset')
const scaleDown = options.querySelector('[data-scale-step="-1"]')
const scaleUp = options.querySelector('[data-scale-step="1"]')
fsButton.hidden = !enterFullscreen

function savePreferences() {
  try {
    localStorage.setItem(preferencesKey, JSON.stringify(preferences))
  } catch {
    // As preferências valem até recarregar a página quando o armazenamento está bloqueado.
  }
}

function setScale(value) {
  const scale = Math.min(SCALE_MAX, Math.max(SCALE_MIN, value))
  const overflowX = viewport.scrollWidth - viewport.clientWidth
  const overflowY = viewport.scrollHeight - viewport.clientHeight
  const x = overflowX > 0 ? viewport.scrollLeft / overflowX : .5
  const y = overflowY > 0 ? viewport.scrollTop / overflowY : 0

  preferences.scale = scale
  stage.style.setProperty('--panel-scale', scale / SCALE_DEFAULT)
  stage.dataset.zoomed = scale > SCALE_DEFAULT
  viewport.tabIndex = scale > SCALE_DEFAULT ? 0 : -1
  viewport.scrollTo({
    left: x * (viewport.scrollWidth - viewport.clientWidth),
    top: y * (viewport.scrollHeight - viewport.clientHeight),
  })
  scaleDown.disabled = scale === SCALE_MIN
  scaleUp.disabled = scale === SCALE_MAX
  scaleReset.textContent = `${scale}%`
  scaleReset.setAttribute('aria-label', t('Escala em {value}%. Restaurar para {default}%', { value: scale, default: SCALE_DEFAULT }))
  scaleReset.title = t('Restaurar para {value}%', { value: SCALE_DEFAULT })
}

function changeScale(scale) {
  setScale(scale)
  savePreferences()
}

function showOptions(open, restoreFocus = false) {
  optionsPanel.hidden = !open
  optionsTrigger.setAttribute('aria-expanded', String(open))
  if (open) optionsPanel.querySelector('button:not([hidden]), input').focus()
  else if (restoreFocus) optionsTrigger.focus()
}

function syncFullscreen() {
  const on = Boolean(fsElement())
  fsButton.innerHTML = `${on ? fsIcon.compress : fsIcon.expand}<span>${t(on ? 'Sair da tela cheia' : 'Tela cheia')}</span>`
}
function toggleFullscreen() {
  const request = fsElement()
    ? (document.exitFullscreen ?? document.webkitExitFullscreen)?.call(document)
    : enterFullscreen?.call(root, { navigationUI: 'hide' })
  request?.catch?.(() => {})
}
optionsTrigger.addEventListener('click', () => showOptions(optionsPanel.hidden))
fsButton.addEventListener('click', () => {
  toggleFullscreen()
  showOptions(false, true)
})
document.addEventListener('pointerdown', event => {
  if (!optionsPanel.hidden && !options.contains(event.target)) showOptions(false)
})
document.addEventListener('fullscreenchange', syncFullscreen)
document.addEventListener('webkitfullscreenchange', syncFullscreen)
motionSwitch.checked = preferences.motion
motionSwitch.addEventListener('change', () => {
  preferences.motion = motionSwitch.checked
  stage.dataset.motion = preferences.motion
  if (!preferences.motion) finishTransition?.()
  savePreferences()
})
scaleDown.addEventListener('click', () => changeScale(preferences.scale - SCALE_STEP))
scaleUp.addEventListener('click', () => changeScale(preferences.scale + SCALE_STEP))
scaleReset.addEventListener('click', () => changeScale(SCALE_DEFAULT))
setScale(preferences.scale)
syncFullscreen()
stage.append(options)

/* ---------- navegação ---------- */

function resolve(target) {
  if (target === 'back') return originPage
  return target
}

function ensure(id) {
  if (screens[id]) return
  if (id === 'menu') buildMenu()
  else if (id.startsWith('item:')) buildDetail(id.slice(5))
  else buildPage(id)
}

let finishTransition = null

// Só mostra uma tela quando todas as imagens dela já estão decodificadas; assim nada "pisca"
// ou entra aos poucos por cima da tela anterior.
async function ready(el) {
  const page = (el.pager?.index() ?? 0) + 1
  const imgs = el.querySelectorAll(`img:not(.strip-page img), .strip-page:nth-child(${page}) img`)
  const loads = Array.from(imgs, img => img.decode?.().catch(() => {}))
  let timer
  const limit = new Promise(resolve => { timer = setTimeout(resolve, 3000) })
  await Promise.race([Promise.all(loads), limit])
  clearTimeout(timer)
}

let navToken = 0

async function go(target) {
  const id = resolve(target)
  const token = ++navToken
  if (id === current) return
  ensure(id)
  await ready(screens[id])
  if (token !== navToken) return // outro toque chegou enquanto carregava
  finishTransition?.()
  showOptions(false)
  if (pages[id]) originPage = id

  const previous = screens[current]
  const next = screens[id]
  const menuVideo = previous?.querySelector('.menu-video')
  const kind = id === 'menu' ? 'fade-slow' : 'fade'
  current = id
  syncDock()
  viewport.scrollTo({ left: (viewport.scrollWidth - viewport.clientWidth) / 2, top: 0 })

  if (previous) {
    previous.querySelector('.slide-sources')?.removeAttribute('open')
    previous.querySelectorAll('video').forEach(video => {
      if (!video.classList.contains('menu-video')) { video.pause(); video.currentTime = 0 }
    })
    previous.querySelector('.video-wrap')?.classList.remove('playing')
  }

  // A tela que entra fica por cima e a que sai fica opaca por baixo: nunca há duas telas translúcidas.
  next.classList.add('on')
  previous?.classList.remove('on')
  if (previous && preferences.motion) {
    next.classList.add(`in-${kind}`)
    previous.classList.add('leaving', `out-${kind}`)
    const done = () => {
      clearTimeout(timer)
      previous.classList.remove('leaving', `out-${kind}`)
      next.classList.remove(`in-${kind}`)
      menuVideo?.pause()
      finishTransition = null
    }
    const timer = setTimeout(done, kind === 'fade-slow' ? 750 : 450)
    finishTransition = done
  } else menuVideo?.pause()

  next.querySelector('.menu-video')?.play().catch(() => {})
  const wrap = next.querySelector('.video-wrap')
  if (wrap) playVideo(wrap)
}

function playVideo(wrap) {
  const video = wrap.querySelector('video')
  video.currentTime = 0
  video.play().then(() => wrap.classList.add('playing')).catch(() => wrap.classList.remove('playing'))
}

const sourceDialog = document.createElement('dialog')
sourceDialog.className = 'source-dialog'
sourceDialog.setAttribute('aria-labelledby', 'source-title')
sourceDialog.innerHTML = `
  <header>
    <h2 id="source-title"></h2>
    <form method="dialog"><button type="submit" autofocus data-message="Fechar">Fechar</button></form>
  </header>
  <div class="source-content">
    <details class="source-online">
      <summary data-message="Versão online">Versão online</summary>
      <iframe sandbox="allow-scripts allow-same-origin" referrerpolicy="no-referrer"></iframe>
    </details>
    <h3 class="source-kind"></h3>
    <p></p>
    <figure class="source-qr" hidden>
      <img alt="">
      <figcaption data-message="Escaneie com a câmera do celular para ler a fonte.">Escaneie com a câmera do celular para ler a fonte.</figcaption>
    </figure>
    <div class="source-pages"></div>
  </div>`
document.body.append(sourceDialog)
const sourceFrame = sourceDialog.querySelector('iframe')
const sourceTitle = sourceDialog.querySelector('h2')
const sourceContent = sourceDialog.querySelector('.source-content')
const sourceKind = sourceDialog.querySelector('h3')
const sourceNote = sourceDialog.querySelector('p')
const sourceQr = sourceDialog.querySelector('.source-qr')
const sourceQrImage = sourceQr.querySelector('img')
const sourcePages = sourceDialog.querySelector('.source-pages')
const sourceOnline = sourceDialog.querySelector('.source-online')
let sourceVideo

sourceOnline.addEventListener('toggle', () => {
  if (!sourceOnline.open || !sourceDialog.open) sourceFrame.removeAttribute('src')
  else if (!sourceFrame.hasAttribute('src')) sourceFrame.src = sourceOnline.dataset.url
})

sourceDialog.addEventListener('close', () => {
  sourceOnline.open = false
  sourceFrame.removeAttribute('src')
  sourceQrImage.removeAttribute('src')
  sourcePages.replaceChildren()
  sourceVideo?.play().catch(() => {})
  sourceVideo = null
})

stage.addEventListener('click', event => {
  const source = event.target.closest('.slide-sources a')
  if (source) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    const item = byId[screens[current].dataset.item]
    const sourceIndex = Number(source.dataset.source)
    const [originalLabel, url, { note, online, document: localDocument }] = item.sources[sourceIndex]
    const label = t(originalLabel)
    sourceTitle.textContent = label
    sourceKind.textContent = t(localDocument ? 'Documento completo' : 'Resumo da fonte')
    sourceNote.textContent = locale.entries?.[item.id]?.notes?.[sourceIndex] ?? note
    sourceQr.hidden = Boolean(online || localDocument)
    if (!sourceQr.hidden) {
      sourceQrImage.alt = t('QR code para a fonte {name}', { name: label })
      sourceQrImage.src = `assets/fontes/qr/${item.id}-${source.dataset.source}.png`
    }
    sourceOnline.hidden = !online || !navigator.onLine
    sourceOnline.dataset.url = url
    sourceFrame.title = label
    sourceDialog.classList.toggle('embedded', Boolean(localDocument))
    sourcePages.innerHTML = localDocument ? Array.from({ length: localDocument.pages }, (_, i) => {
      const page = i + 1
      return `<img src="assets/fontes/${localDocument.folder}/pagina-${page}.webp" alt="${esc(t('{name}, página {page} de {total}', { name: label, page, total: localDocument.pages }))}" loading="${i ? 'lazy' : 'eager'}" width="${localDocument.width}" height="${localDocument.height}">`
    }).join('') : ''
    const video = screens[current]?.querySelector('.video-wrap video')
    if (video && !video.paused) {
      sourceVideo = video
      video.pause()
    }
    sourceDialog.showModal()
    sourceOnline.open = !sourceOnline.hidden
    if (sourceOnline.open) sourceFrame.src = url
    sourceContent.scrollTop = 0
    return
  }
  const thumb = event.target.closest('.thumb')
  if (thumb) {
    const gallery = thumb.closest('.gallery')
    const photo = gallery.querySelector('.photo')
    const viewer = gallery.querySelector('.atomic-view')
    const showModel = thumb.classList.contains('model-thumb')
    photo.hidden = showModel
    if (viewer) viewer.hidden = !showModel
    if (showModel && !viewer.dataset.mounted) {
      mountAtomicModel(viewer.querySelector('canvas'), atomicModels[gallery.closest('.detail').dataset.item])
      viewer.dataset.mounted = 'true'
    }
    if (!showModel) {
      photo.querySelector('.main').src = thumb.dataset.photo
      photo.style.setProperty('--bg', `url(${thumb.dataset.photo})`)
    }
    gallery.querySelectorAll('.thumb').forEach(t => {
      t.classList.toggle('on', t === thumb)
      t.setAttribute('aria-pressed', String(t === thumb))
    })
    return
  }
  const toggle = event.target.closest('.video-toggle')
  if (toggle) {
    const wrap = toggle.closest('.video-wrap')
    const video = wrap.querySelector('video')
    if (video.paused) { video.ended && (video.currentTime = 0); video.play(); wrap.classList.add('playing') }
    else { video.pause(); wrap.classList.remove('playing') }
    return
  }
  const pager = event.target.closest('[data-pager]')
  if (pager) { screens[current]?.pager?.step(Number(pager.dataset.pager)); return }
  const target = event.target.closest('[data-go]')
  if (target) go(target.dataset.go)
})

stage.addEventListener('ended', event => {
  event.target.closest?.('.video-wrap')?.classList.remove('playing')
}, true)

// Foto de proporção parecida com a moldura preenche tudo (sem faixas); as bem diferentes
// (retratos, panorâmicas) ficam inteiras sobre um fundo desfocado da própria foto.
stage.addEventListener('load', event => {
  const img = event.target
  if (!img.classList?.contains('main')) return
  const frame = img.closest('.photo')
  const ratio = (img.naturalWidth / img.naturalHeight) / (frame.clientWidth / frame.clientHeight)
  const fills = ratio > 0.8 && ratio < 1.25
  img.classList.toggle('fill', fills)
  // Ficha com uma foto só: a moldura acompanha a proporção da foto, sem sobras.
  const gallery = frame.closest('.gallery')
  if (!gallery.classList.contains('multi') && !fills) {
    frame.style.flex = 'none'
    frame.style.height = `${Math.min(740, 700 / (img.naturalWidth / img.naturalHeight))}px`
  }
}, true)

/* ---------- palco e modo quiosque ---------- */

// Escala o palco 1920x1080 para caber em qualquer janela ou TV (HD, 4K, vertical, etc.).
function fit() {
  const vw = window.innerWidth
  const vh = window.innerHeight
  const scale = Math.min(vw / W, vh / H)
  stage.style.transform = `translate(${(vw - W * scale) / 2}px, ${(vh - H * scale) / 2}px) scale(${scale})`
}
addEventListener('resize', fit)
addEventListener('orientationchange', fit)
addEventListener('load', fit)
visualViewport?.addEventListener('resize', fit)
new ResizeObserver(fit).observe(document.documentElement)
fit()

addEventListener('keydown', event => {
  if (sourceDialog.open) return
  if (event.key === 'Escape') {
    if (optionsPanel.hidden) go('menu')
    else {
      event.preventDefault()
      showOptions(false, true)
    }
    return
  }
  if (event.key === 'f' || event.key === 'F') {
    toggleFullscreen()
    return
  }
  const pager = screens[current]?.pager
  if (pager && optionsPanel.hidden && event.target !== viewport && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) {
    event.preventDefault()
    pager.step(event.key === 'ArrowRight' ? 1 : -1)
  }
})
addEventListener('contextmenu', event => event.preventDefault())
addEventListener('dragstart', event => event.preventDefault())

// Duplo toque não deve dar zoom na TV.
let lastTouch = 0
addEventListener('touchend', event => {
  if (event.target.closest?.('.scale-controls')) return
  const now = Date.now()
  if (now - lastTouch < 350) event.preventDefault()
  lastTouch = now
}, { passive: false })

function syncLanguage() {
  root.lang = preferences.language
  document.title = `${t('História da Radiação')} · Painel Museu`
  viewport.setAttribute('aria-label', t('Área de exibição'))
  dock.setAttribute('aria-label', t('Navegação'))
  optionsTrigger.title = t('Opções do painel')
  for (const container of [dock, options, sourceDialog]) {
    container.querySelectorAll('[data-message]').forEach(el => { el.textContent = t(el.dataset.message) })
    container.querySelectorAll('[data-label]').forEach(el => el.setAttribute('aria-label', t(el.dataset.label)))
  }
  options.querySelector(`[name="panel-language"][value="${preferences.language}"]`).checked = true
  setScale(preferences.scale)
  syncFullscreen()
}

const languageOptions = options.querySelector('.language-options')
const languageStatus = options.querySelector('.language-status')
let languageRequest = 0

async function changeLanguage(language) {
  const token = ++languageRequest
  languageStatus.hidden = true
  if (language === preferences.language && current) return
  let translation
  try {
    translation = await languages[language].load?.()
  } catch {
    if (token !== languageRequest) return
    languageStatus.textContent = t('Não foi possível carregar o idioma.')
    languageStatus.hidden = false
    if (current) {
      syncLanguage()
      return
    }
    language = 'pt-BR'
  }
  if (token !== languageRequest) return
  locale = translation?.default ?? {}
  preferences.language = language
  savePreferences()
  syncLanguage()

  if (!current) {
    go('menu')
    return
  }

  const target = current
  finishTransition?.()
  for (const [id, el] of Object.entries(screens)) {
    if (el.pager) savedPages.set(id, el.pager.index())
    el.querySelector('video')?.pause()
    el.remove()
    delete screens[id]
  }
  current = null
  await go(target)
  if (token === languageRequest) optionsTrigger.focus()
}

languageOptions.addEventListener('change', event => {
  changeLanguage(event.target.value)
})
changeLanguage(preferences.language)
