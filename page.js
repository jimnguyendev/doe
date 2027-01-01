const $ = s => document.querySelector(s)
const status = $('#status')

for (const button of document.querySelectorAll('[data-copy]')) {
  let back
  button.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(button.dataset.copy)
      button.textContent = 'Copied'
      status.textContent = 'Command copied.'
    } catch {
      getSelection().selectAllChildren(button.previousElementSibling)
      button.textContent = 'Selected'
      status.textContent = 'Could not copy. The command is selected, so you can copy it yourself.'
    }
    clearTimeout(back)
    back = setTimeout(() => { button.textContent = 'Copy' }, 1600)
  })
}

const night = $('#night')
const calls = night.querySelector('.calls')
const lamp = $('#lamp')
night.querySelector('.unlit').innerHTML = $('#rows').innerHTML

calls.addEventListener('pointermove', shine)
calls.addEventListener('pointerdown', shine)
function shine(e) {
  const box = calls.getBoundingClientRect()
  night.style.setProperty('--ox', `${calls.offsetLeft}px`)
  night.style.setProperty('--oy', `${calls.offsetTop}px`)
  night.style.setProperty('--x', `${e.clientX - box.left}px`)
  night.style.setProperty('--y', `${e.clientY - box.top}px`)
}
lamp.addEventListener('click', () => {
  const all = night.classList.toggle('all')
  lamp.textContent = all ? 'Hide them again' : 'Show all ten'
})

const themes = [...document.querySelectorAll('[data-theme]')]
const front = $('#theme-a')
const old = $('#theme-b')
const file = b => `img/theme-${b.dataset.theme}.webp`
let wanted
themes.forEach((button, i) => {
  button.tabIndex = i ? -1 : 0
  const fetchEarly = () => { new Image().src = file(button) }
  button.addEventListener('pointerenter', fetchEarly)
  button.addEventListener('click', () => wear(button))
  button.addEventListener('keydown', e => {
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
    if (!by) return
    e.preventDefault()
    const next = themes[(i + by + themes.length) % themes.length]
    next.focus()
    wear(next)
  })
})

async function wear(button) {
  for (const b of themes) {
    b.setAttribute('aria-checked', b === button)
    b.tabIndex = b === button ? 0 : -1
  }
  wanted = file(button)
  const next = new Image()
  next.src = wanted
  try { await next.decode() } catch { return }
  if (wanted !== next.getAttribute('src')) return
  old.src = front.getAttribute('src')
  old.hidden = false
  old.classList.remove('out')
  front.src = wanted
  old.offsetWidth
  old.classList.add('out')
}
