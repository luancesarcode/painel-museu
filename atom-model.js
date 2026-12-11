const TAU = Math.PI * 2
const SIZE = 600
const orbit = (radius, angle) => [radius * Math.cos(angle), 0, radius * Math.sin(angle)]

export const atomicModels = {
  h01: { name: 'Modelo de Dalton', replace: 'historia/h01-2', sphere: true },
  h05: { name: 'Modelo de Thomson', replace: 'historia/h05-2', sphere: true, embedded: true },
  h11: { name: 'Modelo de Rutherford', orbits: [145], electrons: [[145, .8], [145, 3.8]] },
  h12: { name: 'Modelo de Bohr', orbits: [86, 170], electrons: [[86, .6], [170, 3.5]] },
}

export function mountAtomicModel(canvas, model) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  let yaw = -.45
  let pitch = -.55
  let pointer = null

  function project([x, y, z]) {
    const horizontal = x * Math.cos(yaw) - z * Math.sin(yaw)
    const depth = x * Math.sin(yaw) + z * Math.cos(yaw)
    return {
      x: SIZE / 2 + horizontal,
      y: SIZE / 2 + y * Math.cos(pitch) - depth * Math.sin(pitch),
      z: y * Math.sin(pitch) + depth * Math.cos(pitch),
    }
  }

  function sphere(point, radius, colors) {
    const { x, y } = project(point)
    const gradient = ctx.createRadialGradient(x - radius * .32, y - radius * .38, 0, x, y, radius)
    colors.forEach((color, i) => gradient.addColorStop(i / (colors.length - 1), color))
    ctx.fillStyle = gradient
    ctx.beginPath()
    ctx.arc(x, y, radius, 0, TAU)
    ctx.fill()
  }

  function curve(pointAt, color, frontOnly = false) {
    ctx.beginPath()
    let visible = false
    for (let i = 0; i <= 96; i++) {
      const point = project(pointAt(i * TAU / 96))
      const nextVisible = !frontOnly || point.z >= 0
      if (nextVisible) {
        if (visible) ctx.lineTo(point.x, point.y)
        else ctx.moveTo(point.x, point.y)
      }
      visible = nextVisible
    }
    ctx.strokeStyle = color
    ctx.lineWidth = 2
    ctx.stroke()
  }

  function draw() {
    ctx.clearRect(0, 0, SIZE, SIZE)
    if (model.sphere) {
      sphere([0, 0, 0], 156, model.embedded
        ? ['#efaa6966', '#e1814277', '#a44a2866']
        : ['#fff6cc', '#efb942', '#89500e'])
      if (!model.embedded) {
        // A malha de superfície torna o giro visível em uma esfera uniforme.
        for (const latitude of [-.65, 0, .65]) {
          curve(angle => orbit(155 * Math.cos(latitude), angle).map((coord, axis) =>
            axis === 1 ? 155 * Math.sin(latitude) : coord), '#fff1ca35', true)
        }
        for (const longitude of [0, Math.PI / 3, 2 * Math.PI / 3]) {
          curve(angle => [155 * Math.sin(angle) * Math.cos(longitude), 155 * Math.cos(angle),
            155 * Math.sin(angle) * Math.sin(longitude)], '#fff1ca35', true)
        }
        return
      }
    }

    for (const radius of model.orbits ?? []) {
      curve(angle => orbit(radius, angle), '#91e5fa99')
    }
    const electrons = model.embedded
      ? [[-78, -54, 52], [83, -72, -27], [12, 28, 86], [50, 65, -62], [-53, 53, -62]]
      : model.electrons.map(([radius, angle]) => orbit(radius, angle))
    const particles = electrons.map(point => ({ point, electron: true }))
    if (!model.embedded) particles.push({ point: [0, 0, 0], electron: false })
    particles.sort((a, b) => project(a.point).z - project(b.point).z)
    for (const { point, electron } of particles) {
      sphere(point, electron ? 15 : 30, electron
        ? ['#e4fbff', '#37badc', '#116182']
        : ['#fff7c8', '#f4a851', '#9b472f'])
      const { x, y } = project(point)
      ctx.fillStyle = '#102436'
      ctx.font = 'bold 21px system-ui'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(electron ? '−' : '+', x, y)
    }
  }

  function rotate(dx, dy) {
    yaw += dx
    pitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, pitch + dy))
    draw()
  }

  canvas.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return
    canvas.setPointerCapture(event.pointerId)
    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY }
  })
  canvas.addEventListener('pointermove', event => {
    if (event.pointerId !== pointer?.id) return
    const bounds = canvas.getBoundingClientRect()
    const scale = TAU / Math.min(bounds.width, bounds.height)
    rotate((event.clientX - pointer.x) * scale, (event.clientY - pointer.y) * scale)
    pointer.x = event.clientX
    pointer.y = event.clientY
  })
  canvas.addEventListener('lostpointercapture', () => { pointer = null })
  canvas.addEventListener('keydown', event => {
    const deltas = { ArrowLeft: [-.15, 0], ArrowRight: [.15, 0], ArrowUp: [0, -.15], ArrowDown: [0, .15] }
    if (!Object.hasOwn(deltas, event.key)) return
    event.preventDefault()
    rotate(...deltas[event.key])
  })
  draw()
}
