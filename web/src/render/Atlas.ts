import * as T from 'three'

// All signage and foliage coverage are drawn locally; no image requests.
export function makeAtlas() {
  const map = document.createElement('canvas')
  map.width = map.height = 2048
  const ctx = map.getContext('2d')!
  const signs = [
    'A U R A',
    '丸の内書店',
    'LE  MARCHÉ',
    'C A Ş A',
    'ATELIER  07',
    '珈琲と菓子',
    'G A L E R I E',
    'MIZU  HOTEL',
    '青山花店',
    'B R A S S',
    'Maison  Lumière',
    '東京駅前通り',
  ]
  for (let i = 0; i < signs.length; i++) {
    const x = (i % 2) * 1024,
      y = (i >> 1) * 208
    ctx.fillStyle = ['#101922', '#17221f', '#261c18'][i % 3]
    ctx.fillRect(x, y, 1024, 208)
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = ['#ffe1ad', '#fffbef', '#ffc790'][i % 3]
    ctx.font = i % 2 ? '500 88px serif' : '600 80px sans-serif'
    ctx.fillText(signs[i], x + 512, y + 109, 910)
  }
  // Two textile street banners and the blue bilingual wayfinding board.
  for (let i = 0; i < 2; i++) {
    const x = 808 + i * 242
    ctx.fillStyle = i ? '#8f3423' : '#12353d'
    ctx.fillRect(x, 1280, 236, 730)
    ctx.strokeStyle = '#efc992'
    ctx.lineWidth = 3
    ctx.strokeRect(x + 14, 1294, 208, 702)
    ctx.fillStyle = '#f9e6be'
    ctx.font = '500 76px serif'
    for (let j = 0; j < 4; j++) ctx.fillText((i ? '並木通り' : '丸の内通')[j], x + 118, 1430 + j * 105)
    ctx.font = 'bold 29px sans-serif'
    ctx.fillText('A K A R I', x + 118, 1911)
  }
  ctx.fillStyle = '#16376a'
  ctx.fillRect(1300, 1280, 736, 246)
  ctx.strokeStyle = '#f1ffff'
  ctx.lineWidth = 6
  ctx.strokeRect(1312, 1292, 712, 222)
  ctx.fillStyle = '#fff'
  ctx.font = 'bold 81px sans-serif'
  ctx.fillText('中央広場  ↑', 1668, 1366)
  ctx.font = '500 47px sans-serif'
  ctx.fillText('Central Plaza', 1668, 1461)
  let state = 734
  const random = () => (state = (state * 16807) % 2147483647) / 2147483647
  for (let i = 0; i < 2350; i++) {
    const a = random() * 2 * Math.PI,
      r = Math.sqrt(random()) * (0.88 + 0.074 * Math.sin(7 * a) + 0.04 * Math.cos(11 * a))
    const x = 390 + Math.cos(a) * r * 363,
      y = 1650 + Math.sin(a) * r * 355
    const l = 4 + random() * 11
    const value = Math.floor(80 + random() * 154)
    ctx.fillStyle = 'rgb(' + value + ',' + value + ',' + value + ')'
    ctx.beginPath()
    ctx.ellipse(x, y, l, l * 0.44, a + random() * 3, 0, Math.PI * 2)
    ctx.fill()
  }
  const texture = new T.CanvasTexture(map)
  texture.flipY = false
  texture.anisotropy = 4
  return texture
}
