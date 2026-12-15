import { periods, qualities, type Settings, type Period, type Quality } from '../core/lighting'
import { locations } from '../controls/MobileFpsController'
import './hud.css'

const glyphs = {
  sunrise: 'M3 17h18M5 21h14M7 17a5 5 0 0 1 10 0M12 9V2m-3 3 3-3 3 3M4 10l2 2m14-2-2 2',
  sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
  sunset: 'M2 17h20M6 20.5h12M6 17a6 6 0 0 1 12 0M12 4v3m-9 3 2 2m16-2-2 2',
  moon: 'M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11Z',
  adjust:
    'M3 7h3m5 0h10M3 17h10m5 0h3M11 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Zm7 10a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0Z',
  close: 'M6 6l12 12M6 18 18 6',
  pin: 'M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Zm-5.5 0a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0Z',
  layers: 'm2 8 10-5 10 5-10 5L2 8Zm0 4 10 5 10-5M2 16l10 5 10-5',
  bounce: 'm3 5 7 14 10-13m-6 0h6v6M4 21h16',
}
const icon = (name: keyof typeof glyphs) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${glyphs[name]}"/></svg>`
const symbols = { morning: icon('sunrise'), day: icon('sun'), dusk: icon('sunset'), night: icon('moon') }
const sliders = [
  ['altitude', '太陽高度', -18, 85, 1],
  ['azimuth', '太陽方位', 0, 360, 0.1],
  ['mist', '光芒の強さ', 0, 2, 0.01],
  ['wet', '路面の濡れ', 0, 1, 0.01],
] as const
const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
interface Handlers {
  light(): void
  quality(): void
  warp(i: number): void
}

export class Hud {
  private menu: HTMLElement
  private toggle: HTMLButtonElement
  readonly pad: HTMLElement
  constructor(
    private settings: Settings,
    private actions: Handlers,
  ) {
    const root = get('hud')
    root.innerHTML = `
      <div class="glass status"><span id="clock"></span><span id="period"></span></div>
      <button class="glass" id="toggle" aria-label="設定" aria-controls="menu" aria-expanded="false">${icon('adjust')}</button>
      <section id="menu" class="glass" aria-label="都市の設定" hidden>
        <div class="sun-controls"><h2>時間帯</h2>
        <div class="row periods">
          ${(Object.keys(periods) as Period[]).map((k) => `<button id="${k}">${symbols[k]}${periods[k].label}</button>`).join('')}
        </div>
        ${sliders
          .map(
            ([k, label, min, max, step]) => `<label class="slider">${label}
          <input type="range" id="${k}" min="${min}" max="${max}" step="${step}" aria-label="${label}">
          <output id="${k}Value" for="${k}"></output></label>`,
          )
          .join('')}
        <button id="gi" role="switch" aria-label="3バウンスGI">${icon('bounce')}<span id="giText"></span><i></i></button></div>
        <div class="travel"><h2>${icon('pin')}クイックワープ</h2>
        <div class="warps">${locations.map((p, i) => `<button id="warp${i}">${p.label}</button>`).join('')}</div>
        <h2>${icon('layers')}画質</h2>
        <div class="row">${(Object.keys(qualities) as Quality[]).map((q) => `<button id="${q}">${qualities[q].label}</button>`).join('')}</div>
        <div class="stats"><span>FPS <b id="fps">–</b></span><span>Draw Calls <b id="calls">–</b></span><span>GI <b id="timing">–</b> ms</span></div></div>
      </section>
      <div id="stick" aria-label="移動スティック"><span></span></div>`
    this.pad = get('stick')
    this.menu = get('menu')
    this.toggle = get('toggle')
    this.toggle.onclick = () => this.open(this.menu.hidden)
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.open(false)
    })
    for (const k of Object.keys(periods) as Period[]) get(k).onclick = () => this.period(k)
    for (const [k] of sliders) {
      const slider = get<HTMLInputElement>(k)
      slider.oninput = () => {
        settings[k] = Number(slider.value)
        this.refresh()
        if (k === 'altitude' || k === 'azimuth') actions.light()
      }
    }
    for (const q of Object.keys(qualities) as Quality[])
      get(q).onclick = () => {
        settings.quality = q
        this.refresh()
        actions.quality()
      }
    locations.forEach(
      (_, i) =>
        (get('warp' + i).onclick = () => {
          actions.warp(i)
          this.open(false)
        }),
    )
    get('gi').onclick = () => this.gi(!settings.gi)
    this.refresh()
  }
  period(k: Period) {
    const p = periods[k]
    Object.assign(this.settings, { period: k, altitude: p.altitude, azimuth: p.azimuth })
    this.refresh()
    this.actions.light()
  }
  gi(enabled: boolean) {
    this.settings.gi = enabled
    this.refresh()
  }
  open(open: boolean) {
    this.menu.hidden = !open
    this.toggle.setAttribute('aria-expanded', String(open))
    this.toggle.innerHTML = icon(open ? 'close' : 'adjust')
  }
  private refresh() {
    const s = this.settings
    get('clock').innerHTML = symbols[s.period] + periods[s.period].clock
    get('period').textContent = s.gi ? periods[s.period].label : '直射のみ'
    for (const k of Object.keys(periods)) get(k).setAttribute('aria-pressed', String(k === s.period))
    for (const q of Object.keys(qualities)) get(q).setAttribute('aria-pressed', String(q === s.quality))
    for (const [k, , min, max] of sliders) {
      const slider = get<HTMLInputElement>(k)
      slider.value = String(s[k])
      slider.style.setProperty('--fill', ((s[k] - min) * 100) / (max - min) + '%')
      get(k + 'Value').textContent = k === 'mist' || k === 'wet' ? Math.round(100 * s[k]) + '%' : s[k] + '°'
    }
    get('gi').setAttribute('aria-checked', String(s.gi))
    get('giText').textContent = s.gi ? 'GI ON（3バウンス）' : '直射のみ（比較用）'
  }
  stats(fps: number, calls: number, ms: number) {
    get('fps').textContent = fps === 0 ? '休止中' : fps < 1 ? fps.toFixed(1) : String(Math.round(fps))
    get('calls').textContent = String(calls)
    get('timing').textContent = ms.toFixed(1)
  }
}
