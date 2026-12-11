import type { FruitCatcherEngineState, ItemType, OrdinaryFruitType } from './FruitCatcher'

// 逻辑尺寸常量（与 FruitCatcher.tsx 物理坐标系严格一致）
const CANVAS_WIDTH = 400
const CANVAS_HEIGHT = 600
const BASKET_WIDTH = 80
const BASKET_HEIGHT = 60
const BASKET_Y = CANVAS_HEIGHT - BASKET_HEIGHT // 540

// 离屏精灵画布逻辑尺寸（预留充足外边距给叶片、果梗、引信火星与背光柔晕）
const ITEM_SPRITE_LOGICAL_SIZE = 64
const ITEM_SPRITE_HALF = ITEM_SPRITE_LOGICAL_SIZE * 0.5
const BASKET_SPRITE_LOGICAL_W = 112
const BASKET_SPRITE_LOGICAL_H = 80
// 果篮精灵内部参考锚点（使篮口上沿严格对齐 BASKET_Y + 6，篮底贝塞尔稳落 y <= 591）
const BASKET_PIVOT_OFFSET_X = 56
const BASKET_PIVOT_OFFSET_Y = 34

// 对象池固定容量（热路径零堆分配）
const PARTICLE_POOL_SIZE = 112
const FLOATING_TEXT_POOL_SIZE = 24
const SHOCKWAVE_POOL_SIZE = 10
const MISS_RIPPLE_POOL_SIZE = 10
const FIREFLY_COUNT = 18
const AMBIENT_SNOW_COUNT = 22
const AMBIENT_GOLD_COUNT = 22

// 动效时长参数
const BASKET_SQUASH_DURATION_MS = 220
const BASKET_MAX_TILT_RAD = (6 * Math.PI) / 180
const BOMB_SHAKE_DURATION_MS = 220
const DAMAGE_FLASH_DURATION_MS = 240

type ParticleKind = 'drop' | 'spark' | 'shard' | 'ember'

interface ParticleSlot {
  active: boolean
  kind: ParticleKind
  x: number
  y: number
  vx: number
  vy: number
  gravity: number
  size: number
  rotation: number
  spin: number
  life: number
  maxLife: number
  color: string
  highlight: string
}

interface FloatingTextSlot {
  active: boolean
  x: number
  y: number
  vy: number
  life: number
  maxLife: number
  text: string
  color: string
  strokeColor: string
  fontSize: number
}

interface ShockwaveSlot {
  active: boolean
  x: number
  y: number
  startR: number
  endR: number
  life: number
  maxLife: number
  color: string
  lineWidth: number
}

interface MissRippleSlot {
  active: boolean
  x: number
  life: number
  maxLife: number
  lifeLost: boolean
}

interface AmbientMote {
  x: number
  y: number
  size: number
  speedY: number
  driftAmp: number
  driftFreq: number
  phase: number
  tint: string
}

export interface FruitCatcherVfxState {
  lastCatchSeq: number
  lastBombSeq: number
  lastMissSeq: number
  basketTiltRad: number
  shakeUntil: number
  damageFlashAt: number
  particles: ParticleSlot[]
  floatingTexts: FloatingTextSlot[]
  shockwaves: ShockwaveSlot[]
  missRipples: MissRippleSlot[]
  fireflies: AmbientMote[]
  snowMotes: AmbientMote[]
  goldMotes: AmbientMote[]
}

interface EdgeVignetteGradients {
  freezeTop: CanvasGradient
  freezeBottom: CanvasGradient
  freezeLeft: CanvasGradient
  freezeRight: CanvasGradient
  doubleTop: CanvasGradient
  doubleBottom: CanvasGradient
  doubleLeft: CanvasGradient
  doubleRight: CanvasGradient
  damageRadial: CanvasGradient
}

interface SpriteAtlas {
  dpr: number
  background: HTMLCanvasElement
  basket: HTMLCanvasElement
  items: Record<ItemType, HTMLCanvasElement>
}

const FRUIT_JUICE_PALETTE: Record<Exclude<ItemType, 'bomb'>, readonly [string, string, string]> = {
  apple: ['#f43f5e', '#fb7185', '#fecdd3'],
  banana: ['#facc15', '#fde047', '#fef9c3'],
  orange: ['#f97316', '#fb923c', '#fed7aa'],
  grape: ['#a855f7', '#c084fc', '#e9d5ff'],
  watermelon: ['#ef4444', '#fb7185', '#4ade80'],
  star: ['#fbbf24', '#fde047', '#ffffff'],
  freeze: ['#38bdf8', '#67e8f9', '#e0f2fe'],
  double: ['#fbbf24', '#f472b6', '#fef08a'],
}

const FRUIT_SCORE_TEXT_COLOR: Record<OrdinaryFruitType, string> = {
  apple: '#fda4af',
  banana: '#fef08a',
  orange: '#fdba74',
  grape: '#d8b4fe',
  watermelon: '#fca5a5',
}

const vignetteCache = new WeakMap<CanvasRenderingContext2D, EdgeVignetteGradients>()
let cachedAtlas: SpriteAtlas | null = null

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value
}

/** 确定性伪随机（用于环境光尘分布，避免帧间抖动与无谓随机差异） */
function seededUnit(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453
  return x - Math.floor(x)
}

function createOffscreenCanvas(
  logicalW: number,
  logicalH: number,
  dpr: number
): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  if (typeof document === 'undefined') return null
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(logicalW * dpr))
  canvas.height = Math.max(1, Math.round(logicalH * dpr))
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  return { canvas, ctx }
}

/** 离屏预渲染：Obsidian Neon Harvest（暗夜霓虹果园 #881337 → #090b12）静态天幕与果林剪影 */
function buildBackgroundCanvas(dpr: number): HTMLCanvasElement | null {
  const created = createOffscreenCanvas(CANVAS_WIDTH, CANVAS_HEIGHT, dpr)
  if (!created) return null
  const { canvas, ctx } = created

  // 1. 深邃夜空基础纵渐变
  const baseGrad = ctx.createLinearGradient(0, 0, 0, CANVAS_HEIGHT)
  baseGrad.addColorStop(0, '#1c0816')
  baseGrad.addColorStop(0.42, '#130916')
  baseGrad.addColorStop(0.78, '#0c0b14')
  baseGrad.addColorStop(1, '#090b12')
  ctx.fillStyle = baseGrad
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)

  // 2. 顶部绯紫浆果径向天幕辉光（对齐大厅 FruitScene #881337 → #090b12）
  const berryGlow = ctx.createRadialGradient(
    CANVAS_WIDTH * 0.5,
    118,
    18,
    CANVAS_WIDTH * 0.5,
    170,
    310
  )
  berryGlow.addColorStop(0, 'rgba(136, 19, 55, 0.56)')
  berryGlow.addColorStop(0.38, 'rgba(88, 12, 42, 0.34)')
  berryGlow.addColorStop(0.72, 'rgba(38, 10, 30, 0.12)')
  berryGlow.addColorStop(1, 'rgba(9, 11, 18, 0)')
  ctx.fillStyle = berryGlow
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)

  // 3. 底部暖玫果园地坪柔光
  const groundAura = ctx.createRadialGradient(
    CANVAS_WIDTH * 0.5,
    CANVAS_HEIGHT - 16,
    12,
    CANVAS_WIDTH * 0.5,
    CANVAS_HEIGHT - 16,
    220
  )
  groundAura.addColorStop(0, 'rgba(190, 24, 93, 0.22)')
  groundAura.addColorStop(0.55, 'rgba(136, 19, 55, 0.08)')
  groundAura.addColorStop(1, 'rgba(9, 11, 18, 0)')
  ctx.fillStyle = groundAura
  ctx.fillRect(0, CANVAS_HEIGHT - 220, CANVAS_WIDTH, 220)

  // 4. 极轻薄星点与高空微芒（保持低对比度不抢水果视线）
  for (let i = 0; i < 34; i++) {
    const sx = seededUnit(i * 3.1 + 1) * CANVAS_WIDTH
    const sy = seededUnit(i * 5.7 + 2) * 355 + 14
    const sr = seededUnit(i * 7.3 + 3) * 1.15 + 0.45
    const alpha = seededUnit(i * 9.1 + 4) * 0.28 + 0.08
    ctx.fillStyle =
      i % 5 === 0
        ? `rgba(253, 164, 175, ${alpha.toFixed(2)})`
        : i % 7 === 0
          ? `rgba(254, 240, 138, ${alpha.toFixed(2)})`
          : `rgba(226, 232, 240, ${alpha.toFixed(2)})`
    ctx.beginPath()
    ctx.arc(sx, sy, sr, 0, Math.PI * 2)
    ctx.fill()
  }

  // 5. 极淡竖向霓虹氛围光线（呼应大厅 FruitScene 落果速度感）
  ctx.strokeStyle = 'rgba(251, 113, 133, 0.045)'
  ctx.lineWidth = 1
  for (let x = 44; x < CANVAS_WIDTH; x += 62) {
    ctx.beginPath()
    ctx.moveTo(x, 24)
    ctx.lineTo(x, 450)
    ctx.stroke()
  }

  // 6. 远景柔雾果林丘陵剪影（第一层远山与树冠）
  ctx.fillStyle = 'rgba(34, 11, 27, 0.72)'
  ctx.beginPath()
  ctx.moveTo(0, CANVAS_HEIGHT)
  ctx.lineTo(0, 468)
  ctx.quadraticCurveTo(58, 444, 116, 462)
  ctx.quadraticCurveTo(188, 484, 256, 454)
  ctx.quadraticCurveTo(332, 426, CANVAS_WIDTH, 458)
  ctx.lineTo(CANVAS_WIDTH, CANVAS_HEIGHT)
  ctx.closePath()
  ctx.fill()

  // 远景圆润果树冠剪影
  const farTrees: readonly [number, number, number][] = [
    [34, 454, 30],
    [82, 462, 24],
    [152, 474, 26],
    [238, 460, 28],
    [314, 446, 34],
    [372, 454, 28],
  ]
  ctx.fillStyle = 'rgba(42, 13, 32, 0.64)'
  for (let i = 0; i < farTrees.length; i++) {
    const [tx, ty, tr] = farTrees[i]
    ctx.beginPath()
    ctx.arc(tx, ty, tr, 0, Math.PI * 2)
    ctx.fill()
  }

  // 7. 近景果林轮廓（深黑曜石紫影 + 顶沿微弱绯红背光边）
  ctx.fillStyle = 'rgba(15, 9, 20, 0.92)'
  ctx.beginPath()
  ctx.moveTo(0, CANVAS_HEIGHT)
  ctx.lineTo(0, 514)
  ctx.quadraticCurveTo(70, 492, 138, 516)
  ctx.quadraticCurveTo(212, 540, 286, 510)
  ctx.quadraticCurveTo(352, 488, CANVAS_WIDTH, 512)
  ctx.lineTo(CANVAS_WIDTH, CANVAS_HEIGHT)
  ctx.closePath()
  ctx.fill()

  // 树冠与远坡微弱霓虹绯光描边
  ctx.strokeStyle = 'rgba(244, 63, 94, 0.16)'
  ctx.lineWidth = 1.2
  ctx.beginPath()
  ctx.moveTo(0, 514)
  ctx.quadraticCurveTo(70, 492, 138, 516)
  ctx.quadraticCurveTo(212, 540, 286, 510)
  ctx.quadraticCurveTo(352, 488, CANVAS_WIDTH, 512)
  ctx.stroke()

  // 近景两侧低矮果灌木剪影（让中间果篮活动区保持宽阔纯净）
  const nearBushes: readonly [number, number, number][] = [
    [12, 536, 28],
    [46, 548, 22],
    [358, 546, 24],
    [392, 534, 30],
  ]
  ctx.fillStyle = '#0b0a14'
  for (let i = 0; i < nearBushes.length; i++) {
    const [bx, by, br] = nearBushes[i]
    ctx.beginPath()
    ctx.arc(bx, by, br, 0, Math.PI * 2)
    ctx.fill()
  }

  // 8. 底部黑曜石暗夜地台（与果篮底边 y <= 594 自然承托）
  const floorGrad = ctx.createLinearGradient(0, 560, 0, CANVAS_HEIGHT)
  floorGrad.addColorStop(0, 'rgba(9, 11, 18, 0)')
  floorGrad.addColorStop(0.55, 'rgba(9, 11, 18, 0.78)')
  floorGrad.addColorStop(1, '#07080e')
  ctx.fillStyle = floorGrad
  ctx.fillRect(0, 560, CANVAS_WIDTH, 40)

  // 地台微光水平细线
  const horizonLine = ctx.createLinearGradient(16, 594, CANVAS_WIDTH - 16, 594)
  horizonLine.addColorStop(0, 'rgba(244, 63, 94, 0)')
  horizonLine.addColorStop(0.25, 'rgba(244, 63, 94, 0.24)')
  horizonLine.addColorStop(0.5, 'rgba(251, 191, 36, 0.3)')
  horizonLine.addColorStop(0.75, 'rgba(244, 63, 94, 0.24)')
  horizonLine.addColorStop(1, 'rgba(244, 63, 94, 0)')
  ctx.fillStyle = horizonLine
  ctx.fillRect(16, 593.5, CANVAS_WIDTH - 32, 1.2)

  return canvas
}

/** 离屏预渲染：暖金立体编织果篮（含深色内腔、交叉竹编纹理、厚实圆角口沿高光箍与金属铆钉） */
function buildBasketCanvas(dpr: number): HTMLCanvasElement | null {
  const created = createOffscreenCanvas(BASKET_SPRITE_LOGICAL_W, BASKET_SPRITE_LOGICAL_H, dpr)
  if (!created) return null
  const { canvas, ctx } = created

  // 局部坐标原点设为果篮重心 (BASKET_PIVOT_OFFSET_X, BASKET_PIVOT_OFFSET_Y)
  // 对应世界坐标 (basketX + 40, BASKET_Y + 26 = 566)：
  //   篮口上沿 y = -20  -> 世界 y = 546（精准对齐 RIM_TOP = 546）
  //   篮底弧谷 y = +25  -> 世界 y = 591（即使接果下蹲 3px 仍稳落 y <= 594 < 600）
  ctx.save()
  ctx.translate(BASKET_PIVOT_OFFSET_X, BASKET_PIVOT_OFFSET_Y)

  // 1. 底部暖玫反光投影（与 FruitScene 呼应，整体稳落世界 y <= 593）
  const underGlow = ctx.createRadialGradient(0, 21.5, 4, 0, 21.5, 42)
  underGlow.addColorStop(0, 'rgba(244, 63, 94, 0.3)')
  underGlow.addColorStop(0.65, 'rgba(245, 158, 11, 0.12)')
  underGlow.addColorStop(1, 'rgba(0, 0, 0, 0)')
  ctx.fillStyle = underGlow
  ctx.beginPath()
  ctx.ellipse(0, 21.5, 42, 5.5, 0, 0, Math.PI * 2)
  ctx.fill()

  // 2. 篮口背壁与深色内腔景深（位于口沿后方，呈现立体容积感）
  const cavityGrad = ctx.createLinearGradient(0, -25, 0, -10)
  cavityGrad.addColorStop(0, '#5a2810')
  cavityGrad.addColorStop(0.5, '#331407')
  cavityGrad.addColorStop(1, '#1d0a04')
  ctx.fillStyle = cavityGrad
  ctx.beginPath()
  ctx.ellipse(0, -17.5, 37.5, 7.2, 0, 0, Math.PI * 2)
  ctx.fill()

  // 内腔后壁暖金内缘细高光
  ctx.strokeStyle = 'rgba(253, 224, 71, 0.42)'
  ctx.lineWidth = 1.2
  ctx.beginPath()
  ctx.ellipse(0, -18.2, 36.2, 5.6, 0, Math.PI, Math.PI * 2)
  ctx.stroke()

  // 3. 暖金立体篮身主体路径（上宽 78px，下收 64px，平滑弧底实际顶点 y = 21.8 -> 世界 y = 587.8，含下蹲 <= 591）
  const defineBodyPath = () => {
    ctx.beginPath()
    ctx.moveTo(-38.5, -15)
    ctx.lineTo(-32.2, 15.6)
    ctx.quadraticCurveTo(0, 28, 32.2, 15.6)
    ctx.lineTo(38.5, -15)
    ctx.quadraticCurveTo(0, -8.5, -38.5, -15)
    ctx.closePath()
  }

  // 圆柱体暖金主渐变（偏左高光带，两侧暖棕转折）
  const bodyGrad = ctx.createLinearGradient(-39, 0, 39, 0)
  bodyGrad.addColorStop(0, '#92400e')
  bodyGrad.addColorStop(0.18, '#d97706')
  bodyGrad.addColorStop(0.42, '#fbbf24')
  bodyGrad.addColorStop(0.56, '#fde68a')
  bodyGrad.addColorStop(0.76, '#f59e0b')
  bodyGrad.addColorStop(1, '#78350f')

  defineBodyPath()
  ctx.fillStyle = bodyGrad
  ctx.fill()

  // 4. 双层交叉竹编纹理（裁剪在篮身内部）
  ctx.save()
  defineBodyPath()
  ctx.clip()

  // 4a. 斜向交叉竹篾底纹（呈现手工编织层次）
  ctx.lineWidth = 2.6
  for (let x = -54; x <= 54; x += 11) {
    ctx.strokeStyle = 'rgba(120, 53, 15, 0.34)'
    ctx.beginPath()
    ctx.moveTo(x, -18)
    ctx.lineTo(x + 22, 26)
    ctx.stroke()

    ctx.strokeStyle = 'rgba(254, 243, 199, 0.22)'
    ctx.beginPath()
    ctx.moveTo(x + 2.2, -18)
    ctx.lineTo(x + 24.2, 26)
    ctx.stroke()

    ctx.strokeStyle = 'rgba(92, 38, 12, 0.3)'
    ctx.beginPath()
    ctx.moveTo(x + 20, -18)
    ctx.lineTo(x - 2, 26)
    ctx.stroke()
  }

  // 4b. 三道随篮身弯曲的横向编织箍带（交错明暗）
  const bandOffsets = [-6, 3.5, 13]
  for (let b = 0; b < bandOffsets.length; b++) {
    const by = bandOffsets[b]
    ctx.strokeStyle = 'rgba(120, 53, 15, 0.45)'
    ctx.lineWidth = 2.4
    ctx.beginPath()
    ctx.moveTo(-40, by)
    ctx.quadraticCurveTo(0, by + 6.5, 40, by)
    ctx.stroke()

    ctx.strokeStyle = 'rgba(254, 249, 195, 0.42)'
    ctx.lineWidth = 1.2
    ctx.beginPath()
    ctx.moveTo(-40, by - 1.5)
    ctx.quadraticCurveTo(0, by + 5, 40, by - 1.5)
    ctx.stroke()
  }

  // 4c. 纵向立体主骨肋（收腰透视感）
  const ribTops = [-28, -17, -6, 6, 17, 28]
  for (let r = 0; r < ribTops.length; r++) {
    const topX = ribTops[r]
    const botX = topX * 0.82
    ctx.strokeStyle = 'rgba(104, 42, 12, 0.42)'
    ctx.lineWidth = 1.6
    ctx.beginPath()
    ctx.moveTo(topX, -15)
    ctx.lineTo(botX, 24)
    ctx.stroke()
  }

  // 4d. 口沿下方环境遮蔽阴影 + 篮底压暗立体感
  const rimShadowGrad = ctx.createLinearGradient(0, -15, 0, -5)
  rimShadowGrad.addColorStop(0, 'rgba(69, 26, 3, 0.56)')
  rimShadowGrad.addColorStop(1, 'rgba(69, 26, 3, 0)')
  ctx.fillStyle = rimShadowGrad
  ctx.fillRect(-42, -16, 84, 12)

  const bottomShade = ctx.createLinearGradient(0, 12, 0, 27)
  bottomShade.addColorStop(0, 'rgba(69, 26, 3, 0)')
  bottomShade.addColorStop(1, 'rgba(54, 18, 4, 0.48)')
  ctx.fillStyle = bottomShade
  ctx.fillRect(-42, 12, 84, 16)

  ctx.restore()

  // 篮身暖金轮廓描边
  defineBodyPath()
  ctx.strokeStyle = 'rgba(254, 240, 138, 0.55)'
  ctx.lineWidth = 1.2
  ctx.stroke()

  // 5. 厚实圆角口沿高光箍（覆盖前缘，极具质感）
  const rimGrad = ctx.createLinearGradient(-43, -20, 43, -11)
  rimGrad.addColorStop(0, '#b45309')
  rimGrad.addColorStop(0.2, '#f59e0b')
  rimGrad.addColorStop(0.46, '#fef08a')
  rimGrad.addColorStop(0.68, '#fbbf24')
  rimGrad.addColorStop(1, '#92400e')

  ctx.beginPath()
  ctx.roundRect(-42.5, -20.5, 85, 8.6, 4.3)
  ctx.fillStyle = rimGrad
  ctx.fill()
  ctx.strokeStyle = 'rgba(255, 251, 235, 0.65)'
  ctx.lineWidth = 1
  ctx.stroke()

  // 口沿顶部珠光高光条
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)'
  ctx.lineWidth = 1.5
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(-31, -18.3)
  ctx.lineTo(22, -18.3)
  ctx.stroke()

  // 6. 两侧拉丝青铜金属扣板与圆头铆钉
  const drawRivetFlank = (side: -1 | 1) => {
    const rx = side * 36.2
    // 金属抱箍片
    const plateGrad = ctx.createLinearGradient(rx - 4, -19, rx + 4, -12)
    plateGrad.addColorStop(0, '#fef3c7')
    plateGrad.addColorStop(0.5, '#d97706')
    plateGrad.addColorStop(1, '#78350f')
    ctx.fillStyle = plateGrad
    ctx.strokeStyle = 'rgba(69, 26, 3, 0.75)'
    ctx.lineWidth = 0.9
    ctx.beginPath()
    ctx.roundRect(rx - 4.2, -19.6, 8.4, 7.2, 2.4)
    ctx.fill()
    ctx.stroke()

    // 立体圆铆钉帽
    ctx.fillStyle = '#451a03'
    ctx.beginPath()
    ctx.arc(rx, -16, 2.4, 0, Math.PI * 2)
    ctx.fill()

    const capGrad = ctx.createRadialGradient(rx - 0.7, -16.7, 0.3, rx, -16, 2.1)
    capGrad.addColorStop(0, '#ffffff')
    capGrad.addColorStop(0.45, '#fde68a')
    capGrad.addColorStop(1, '#b45309')
    ctx.fillStyle = capGrad
    ctx.beginPath()
    ctx.arc(rx, -16, 1.9, 0, Math.PI * 2)
    ctx.fill()
  }

  drawRivetFlank(-1)
  drawRivetFlank(1)

  ctx.restore()
  return canvas
}

/** 离屏预渲染辅助：绘制单个水果/炸弹/道具的矢量高清精灵（原点位于中心） */
function drawItemSpriteArt(ctx: CanvasRenderingContext2D, type: ItemType): void {
  if (type === 'apple') {
    // 柔和绯红微光底晕
    const aura = ctx.createRadialGradient(0, 1, 6, 0, 1, 24)
    aura.addColorStop(0, 'rgba(244, 63, 94, 0.24)')
    aura.addColorStop(1, 'rgba(244, 63, 94, 0)')
    ctx.fillStyle = aura
    ctx.beginPath()
    ctx.arc(0, 1, 24, 0, Math.PI * 2)
    ctx.fill()

    // 饱满心形红苹果轮廓（顶部双瓣凹窝 + 底部圆润微收）
    const bodyGrad = ctx.createRadialGradient(-5.5, -5.5, 2, 0, 1, 18.5)
    bodyGrad.addColorStop(0, '#ff9eb5')
    bodyGrad.addColorStop(0.28, '#f43f5e')
    bodyGrad.addColorStop(0.75, '#be123c')
    bodyGrad.addColorStop(1, '#7f1d1d')

    ctx.beginPath()
    ctx.moveTo(0, -10.5)
    ctx.bezierCurveTo(-5.5, -16.5, -16.5, -12, -16, -0.5)
    ctx.bezierCurveTo(-15.6, 10, -7.8, 17, -2.5, 16)
    ctx.quadraticCurveTo(0, 15.2, 2.5, 16)
    ctx.bezierCurveTo(7.8, 17, 15.6, 10, 16, -0.5)
    ctx.bezierCurveTo(16.5, -12, 5.5, -16.5, 0, -10.5)
    ctx.closePath()
    ctx.fillStyle = bodyGrad
    ctx.fill()

    ctx.strokeStyle = 'rgba(254, 205, 211, 0.65)'
    ctx.lineWidth = 1.2
    ctx.stroke()

    // 顶部果窝暗影折痕
    ctx.strokeStyle = 'rgba(110, 12, 36, 0.58)'
    ctx.lineWidth = 1.4
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.arc(0, -11.5, 4.2, 0.28 * Math.PI, 0.72 * Math.PI)
    ctx.stroke()

    // 棕色微弯短梗
    ctx.strokeStyle = '#78350f'
    ctx.lineWidth = 2.6
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(0, -10.5)
    ctx.quadraticCurveTo(-1, -16.5, 2.2, -20.5)
    ctx.stroke()

    ctx.strokeStyle = '#b45309'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(0.3, -11.2)
    ctx.quadraticCurveTo(-0.4, -16.2, 2.1, -19.8)
    ctx.stroke()

    // 翠绿嫩叶与叶脉
    const leafGrad = ctx.createLinearGradient(1, -15, 12, -21)
    leafGrad.addColorStop(0, '#16a34a')
    leafGrad.addColorStop(1, '#86efac')
    ctx.fillStyle = leafGrad
    ctx.beginPath()
    ctx.moveTo(1.5, -14.8)
    ctx.quadraticCurveTo(8, -22, 13.5, -17.2)
    ctx.quadraticCurveTo(8.2, -11.5, 1.5, -14.8)
    ctx.closePath()
    ctx.fill()
    ctx.strokeStyle = '#dcfce7'
    ctx.lineWidth = 0.7
    ctx.stroke()

    // 弧形通透白高光
    ctx.strokeStyle = 'rgba(255, 241, 242, 0.85)'
    ctx.lineWidth = 2.6
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.arc(-2, -1, 10.2, Math.PI * 1.07, Math.PI * 1.32)
    ctx.stroke()

    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)'
    ctx.beginPath()
    ctx.arc(-9.2, 3.8, 1.4, 0, Math.PI * 2)
    ctx.fill()
    return
  }

  if (type === 'banana') {
    // 暖金背光
    const aura = ctx.createRadialGradient(0, 0, 5, 0, 0, 24)
    aura.addColorStop(0, 'rgba(250, 204, 21, 0.24)')
    aura.addColorStop(1, 'rgba(250, 204, 21, 0)')
    ctx.fillStyle = aura
    ctx.beginPath()
    ctx.arc(0, 0, 24, 0, Math.PI * 2)
    ctx.fill()

    // 弯月香蕉造型（鲜明新月弯弧 + 两端棕褐果柄尖）
    const bananaGrad = ctx.createLinearGradient(-15, -14, 15, 16)
    bananaGrad.addColorStop(0, '#fef08a')
    bananaGrad.addColorStop(0.42, '#facc15')
    bananaGrad.addColorStop(0.82, '#eab308')
    bananaGrad.addColorStop(1, '#ca8a04')

    ctx.beginPath()
    // 外弧（饱满外弯）
    ctx.moveTo(10.5, -15.5)
    ctx.bezierCurveTo(18.5, -3.5, 13.5, 14.5, -12.5, 15.8)
    // 下尖过渡到内弧
    ctx.quadraticCurveTo(-15.2, 14.2, -13.2, 11.4)
    ctx.bezierCurveTo(2.5, 8.2, 6.8, -2.8, 5.8, -14.2)
    ctx.quadraticCurveTo(8, -17.2, 10.5, -15.5)
    ctx.closePath()
    ctx.fillStyle = bananaGrad
    ctx.fill()

    ctx.strokeStyle = 'rgba(254, 249, 195, 0.72)'
    ctx.lineWidth = 1.2
    ctx.stroke()

    // 弧面高光棱线（增强香蕉多面体体积感）
    ctx.strokeStyle = 'rgba(255, 253, 232, 0.88)'
    ctx.lineWidth = 2.1
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(9.2, -9.5)
    ctx.bezierCurveTo(12.2, 1.5, 7.2, 10.4, -7.2, 12.6)
    ctx.stroke()

    // 内侧柔和暗棱线
    ctx.strokeStyle = 'rgba(161, 98, 7, 0.45)'
    ctx.lineWidth = 1.3
    ctx.beginPath()
    ctx.moveTo(6.4, -9.8)
    ctx.bezierCurveTo(7.4, -0.5, 2.4, 7.2, -9.2, 10.8)
    ctx.stroke()

    // 顶部棕褐色果柄
    ctx.fillStyle = '#5c3317'
    ctx.beginPath()
    ctx.roundRect(6.2, -19.2, 4.4, 5.2, 1.6)
    ctx.fill()
    ctx.strokeStyle = '#a16207'
    ctx.lineWidth = 0.8
    ctx.stroke()

    // 底部棕褐花蒂尖
    ctx.fillStyle = '#451a03'
    ctx.beginPath()
    ctx.arc(-13.8, 13.8, 2.3, 0, Math.PI * 2)
    ctx.fill()
    return
  }

  if (type === 'orange') {
    // 暖橙柔光
    const aura = ctx.createRadialGradient(0, 0, 7, 0, 0, 24)
    aura.addColorStop(0, 'rgba(251, 146, 60, 0.25)')
    aura.addColorStop(1, 'rgba(251, 146, 60, 0)')
    ctx.fillStyle = aura
    ctx.beginPath()
    ctx.arc(0, 0, 24, 0, Math.PI * 2)
    ctx.fill()

    // 1. 亮橙果皮外圈
    const rindGrad = ctx.createRadialGradient(-4, -4, 3, 0, 0, 16.5)
    rindGrad.addColorStop(0, '#fdba74')
    rindGrad.addColorStop(0.55, '#fb923c')
    rindGrad.addColorStop(1, '#ea580c')
    ctx.fillStyle = rindGrad
    ctx.beginPath()
    ctx.arc(0, 0, 16.2, 0, Math.PI * 2)
    ctx.fill()
    ctx.strokeStyle = 'rgba(255, 237, 213, 0.72)'
    ctx.lineWidth = 1.2
    ctx.stroke()

    // 2. 浅黄白内皮圈（Pith）
    ctx.fillStyle = '#fef3c7'
    ctx.beginPath()
    ctx.arc(0, 0, 13.4, 0, Math.PI * 2)
    ctx.fill()

    // 3. 8 瓣辐射果肉扇区
    for (let s = 0; s < 8; s++) {
      const a0 = (s * Math.PI) / 4 + 0.085
      const a1 = ((s + 1) * Math.PI) / 4 - 0.085
      const mid = (a0 + a1) * 0.5
      const segGrad = ctx.createRadialGradient(0, 0, 1.5, 0, 0, 12.2)
      segGrad.addColorStop(0, '#fed7aa')
      segGrad.addColorStop(0.35, '#fb923c')
      segGrad.addColorStop(1, '#ea580c')
      ctx.fillStyle = segGrad
      ctx.beginPath()
      ctx.moveTo(Math.cos(mid) * 1.8, Math.sin(mid) * 1.8)
      ctx.arc(0, 0, 12.1, a0, a1)
      ctx.closePath()
      ctx.fill()

      // 果粒晶莹微高光
      ctx.fillStyle = 'rgba(255, 247, 237, 0.45)'
      ctx.beginPath()
      ctx.arc(Math.cos(mid) * 8.2, Math.sin(mid) * 8.2, 1.15, 0, Math.PI * 2)
      ctx.fill()
    }

    // 中心乳白芯点
    ctx.fillStyle = '#fffbeb'
    ctx.beginPath()
    ctx.arc(0, 0, 2.2, 0, Math.PI * 2)
    ctx.fill()
    return
  }

  if (type === 'grape') {
    // 紫晶微光底晕
    const aura = ctx.createRadialGradient(0, 2, 5, 0, 2, 24)
    aura.addColorStop(0, 'rgba(168, 85, 247, 0.28)')
    aura.addColorStop(1, 'rgba(168, 85, 247, 0)')
    ctx.fillStyle = aura
    ctx.beginPath()
    ctx.arc(0, 2, 24, 0, Math.PI * 2)
    ctx.fill()

    // 顶部短茎与嫩绿卷须叶
    ctx.strokeStyle = '#65a30d'
    ctx.lineWidth = 2.2
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(0, -10.5)
    ctx.lineTo(0, -18.5)
    ctx.stroke()

    // 卷须螺旋
    ctx.strokeStyle = '#86efac'
    ctx.lineWidth = 1.4
    ctx.beginPath()
    ctx.moveTo(0, -16)
    ctx.bezierCurveTo(6.5, -21.5, 11.5, -16.5, 7.8, -12.6)
    ctx.bezierCurveTo(5.8, -10.8, 4.2, -13.2, 6.2, -14.2)
    ctx.stroke()

    // 左侧嫩绿小葡萄叶
    const leafGrad = ctx.createLinearGradient(-12, -19, 0, -12)
    leafGrad.addColorStop(0, '#4ade80')
    leafGrad.addColorStop(1, '#15803d')
    ctx.fillStyle = leafGrad
    ctx.beginPath()
    ctx.moveTo(-0.5, -14)
    ctx.quadraticCurveTo(-8.5, -21, -12.5, -14.5)
    ctx.quadraticCurveTo(-7.5, -10, -0.5, -14)
    ctx.closePath()
    ctx.fill()

    // 6 颗错落叠排的晶莹紫罗兰果粒（每颗独立渐变与微高光）
    const berries: readonly [number, number, number][] = [
      [-8.2, -4.6, 5.9],
      [8.2, -4.6, 5.9],
      [0, -6.2, 6.2],
      [-5.2, 4.2, 6.0],
      [5.2, 4.2, 6.0],
      [0, 12.2, 5.9],
    ]

    for (let i = 0; i < berries.length; i++) {
      const [bx, by, br] = berries[i]
      const g = ctx.createRadialGradient(bx - br * 0.35, by - br * 0.35, 0.8, bx, by, br)
      g.addColorStop(0, '#f3e8ff')
      g.addColorStop(0.28, '#c084fc')
      g.addColorStop(0.72, '#9333ea')
      g.addColorStop(1, '#581c87')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(bx, by, br, 0, Math.PI * 2)
      ctx.fill()

      ctx.strokeStyle = 'rgba(233, 213, 255, 0.5)'
      ctx.lineWidth = 0.85
      ctx.stroke()

      // 独立晶莹高光点
      ctx.fillStyle = 'rgba(255, 255, 255, 0.86)'
      ctx.beginPath()
      ctx.arc(bx - br * 0.32, by - br * 0.34, br * 0.24, 0, Math.PI * 2)
      ctx.fill()
    }
    return
  }

  if (type === 'watermelon') {
    // 清爽西瓜底晕
    const aura = ctx.createRadialGradient(0, 1, 5, 0, 1, 24)
    aura.addColorStop(0, 'rgba(34, 197, 94, 0.2)')
    aura.addColorStop(0.55, 'rgba(239, 68, 68, 0.16)')
    aura.addColorStop(1, 'rgba(0, 0, 0, 0)')
    ctx.fillStyle = aura
    ctx.beginPath()
    ctx.arc(0, 1, 24, 0, Math.PI * 2)
    ctx.fill()

    // 1. 翠绿弧形外皮
    const rindGrad = ctx.createLinearGradient(-16, 8, 16, 15)
    rindGrad.addColorStop(0, '#15803d')
    rindGrad.addColorStop(0.5, '#22c55e')
    rindGrad.addColorStop(1, '#166534')
    ctx.fillStyle = rindGrad
    ctx.beginPath()
    ctx.moveTo(0, -15.5)
    ctx.lineTo(17.5, 7.5)
    ctx.quadraticCurveTo(0, 19.5, -17.5, 7.5)
    ctx.closePath()
    ctx.fill()

    ctx.strokeStyle = 'rgba(187, 247, 208, 0.72)'
    ctx.lineWidth = 1.1
    ctx.stroke()

    // 2. 浅绿白过渡边
    ctx.fillStyle = '#dcfce7'
    ctx.beginPath()
    ctx.moveTo(0, -13.6)
    ctx.lineTo(14.8, 5.6)
    ctx.quadraticCurveTo(0, 15.2, -14.8, 5.6)
    ctx.closePath()
    ctx.fill()

    // 3. 鲜红多汁三角瓜瓤
    const fleshGrad = ctx.createLinearGradient(0, -13, 0, 12)
    fleshGrad.addColorStop(0, '#ff6b81')
    fleshGrad.addColorStop(0.55, '#ef4444')
    fleshGrad.addColorStop(1, '#dc2626')
    ctx.fillStyle = fleshGrad
    ctx.beginPath()
    ctx.moveTo(0, -12.6)
    ctx.lineTo(12.6, 4.4)
    ctx.quadraticCurveTo(0, 12.6, -12.6, 4.4)
    ctx.closePath()
    ctx.fill()

    // 瓜瓤光泽高光线
    ctx.strokeStyle = 'rgba(255, 228, 230, 0.55)'
    ctx.lineWidth = 1.5
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(-1.8, -7.8)
    ctx.lineTo(-8.2, 1.8)
    ctx.stroke()

    // 4. 4 颗水滴形黑瓜籽
    const seeds: readonly [number, number, number][] = [
      [-6.2, 3.6, -0.42],
      [-2.1, 5.5, -0.14],
      [2.5, 5.2, 0.16],
      [6.2, 3.3, 0.44],
    ]
    for (let i = 0; i < seeds.length; i++) {
      const [sx, sy, rot] = seeds[i]
      ctx.save()
      ctx.translate(sx, sy)
      ctx.rotate(rot)
      ctx.fillStyle = '#18181b'
      ctx.beginPath()
      ctx.moveTo(0, -2.6)
      ctx.quadraticCurveTo(1.8, 0.6, 0, 2.3)
      ctx.quadraticCurveTo(-1.8, 0.6, 0, -2.6)
      ctx.closePath()
      ctx.fill()
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)'
      ctx.beginPath()
      ctx.arc(-0.4, -0.6, 0.5, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }
    return
  }

  if (type === 'bomb') {
    // 1. 暗红危险背光柔晕（确保暗色背景一眼辨识高危炸弹，零 shadowBlur）
    const dangerHalo = ctx.createRadialGradient(0, 1, 8, 0, 1, 27)
    dangerHalo.addColorStop(0, 'rgba(244, 63, 94, 0.44)')
    dangerHalo.addColorStop(0.58, 'rgba(225, 29, 72, 0.18)')
    dangerHalo.addColorStop(1, 'rgba(225, 29, 72, 0)')
    ctx.fillStyle = dangerHalo
    ctx.beginPath()
    ctx.arc(0, 1, 27, 0, Math.PI * 2)
    ctx.fill()

    // 2. 深铁灰金属球体（冷银反光面 + 暗铁阴影面）
    const ironGrad = ctx.createRadialGradient(-5.5, -5.5, 2, 0, 1, 16)
    ironGrad.addColorStop(0, '#64748b')
    ironGrad.addColorStop(0.32, '#334155')
    ironGrad.addColorStop(0.75, '#1e293b')
    ironGrad.addColorStop(1, '#090d16')

    ctx.fillStyle = ironGrad
    ctx.beginPath()
    ctx.arc(0, 1, 14.8, 0, Math.PI * 2)
    ctx.fill()

    // 清晰冷银金属描边（绝不在黑夜背景隐身）
    ctx.strokeStyle = '#cbd5e1'
    ctx.lineWidth = 1.9
    ctx.stroke()

    // 内圈绯红危险边光
    ctx.strokeStyle = 'rgba(251, 113, 133, 0.65)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.arc(0, 1, 12.8, 0, Math.PI * 2)
    ctx.stroke()

    // 金属球面反光月牙
    ctx.strokeStyle = 'rgba(241, 245, 249, 0.72)'
    ctx.lineWidth = 2.2
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.arc(0, 1, 10.2, Math.PI * 1.08, Math.PI * 1.36)
    ctx.stroke()

    // 警示交叉危险标志（高辨识度）
    ctx.strokeStyle = '#fb7185'
    ctx.lineWidth = 2.2
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(-4.2, -2.5)
    ctx.lineTo(4.2, 5.9)
    ctx.moveTo(4.2, -2.5)
    ctx.lineTo(-4.2, 5.9)
    ctx.stroke()

    // 顶部金属雷管盖帽
    const capGrad = ctx.createLinearGradient(-5, -17, 5, -12)
    capGrad.addColorStop(0, '#cbd5e1')
    capGrad.addColorStop(0.5, '#64748b')
    capGrad.addColorStop(1, '#334155')
    ctx.fillStyle = capGrad
    ctx.strokeStyle = '#e2e8f0'
    ctx.lineWidth = 0.9
    ctx.beginPath()
    ctx.roundRect(-4.8, -16.8, 9.6, 5, 1.8)
    ctx.fill()
    ctx.stroke()

    // 弯曲编织引信（动态火星在实时渲染层叠加于顶端 (9.5, -21.5)）
    ctx.strokeStyle = '#d6b48a'
    ctx.lineWidth = 2.4
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.moveTo(0, -16.8)
    ctx.quadraticCurveTo(3.5, -23.5, 9.5, -21.5)
    ctx.stroke()

    ctx.strokeStyle = '#fef3c7'
    ctx.lineWidth = 0.9
    ctx.beginPath()
    ctx.moveTo(0.4, -17.2)
    ctx.quadraticCurveTo(3.6, -22.8, 9.1, -21.2)
    ctx.stroke()
    return
  }

  if (type === 'star') {
    // 暖金背光环
    const halo = ctx.createRadialGradient(0, 0, 6, 0, 0, 27)
    halo.addColorStop(0, 'rgba(253, 224, 71, 0.45)')
    halo.addColorStop(0.55, 'rgba(245, 158, 11, 0.2)')
    halo.addColorStop(1, 'rgba(245, 158, 11, 0)')
    ctx.fillStyle = halo
    ctx.beginPath()
    ctx.arc(0, 0, 27, 0, Math.PI * 2)
    ctx.fill()

    // 外圈纤细光环
    ctx.strokeStyle = 'rgba(254, 240, 138, 0.38)'
    ctx.lineWidth = 1.2
    ctx.beginPath()
    ctx.arc(0, 0, 19.5, 0, Math.PI * 2)
    ctx.stroke()

    // 10 顶点锐利璀璨金星（5 外尖 + 5 内谷）
    const outerR = 17.5
    const innerR = 7.4
    const starGrad = ctx.createRadialGradient(-3, -4, 1.5, 0, 0, outerR)
    starGrad.addColorStop(0, '#ffffff')
    starGrad.addColorStop(0.28, '#fef08a')
    starGrad.addColorStop(0.68, '#fbbf24')
    starGrad.addColorStop(1, '#d97706')

    ctx.beginPath()
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? outerR : innerR
      const a = (i * Math.PI) / 5 - Math.PI * 0.5
      const px = Math.cos(a) * r
      const py = Math.sin(a) * r
      if (i === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
    ctx.closePath()
    ctx.fillStyle = starGrad
    ctx.fill()

    ctx.strokeStyle = '#fef9c3'
    ctx.lineWidth = 1.3
    ctx.lineJoin = 'round'
    ctx.stroke()

    // 晶体切面脊线（立体璀璨感）
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)'
    ctx.lineWidth = 0.9
    for (let i = 0; i < 5; i++) {
      const a = (i * 2 * Math.PI) / 5 - Math.PI * 0.5
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.lineTo(Math.cos(a) * (outerR - 2.2), Math.sin(a) * (outerR - 2.2))
      ctx.stroke()
    }

    // 中心璀璨白光点
    ctx.fillStyle = '#ffffff'
    ctx.beginPath()
    ctx.arc(0, 0, 2.6, 0, Math.PI * 2)
    ctx.fill()
    return
  }

  if (type === 'freeze') {
    // 冰青白晶霜背光
    const halo = ctx.createRadialGradient(0, 0, 5, 0, 0, 27)
    halo.addColorStop(0, 'rgba(103, 232, 249, 0.44)')
    halo.addColorStop(0.58, 'rgba(56, 189, 248, 0.18)')
    halo.addColorStop(1, 'rgba(56, 189, 248, 0)')
    ctx.fillStyle = halo
    ctx.beginPath()
    ctx.arc(0, 0, 27, 0, Math.PI * 2)
    ctx.fill()

    // 6 瓣精致分叉冰晶雪花（#67e8f9 / #e0f2fe）
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    for (let i = 0; i < 6; i++) {
      ctx.save()
      ctx.rotate((i * Math.PI) / 3)

      // 主轴冰蓝外层
      ctx.strokeStyle = '#67e8f9'
      ctx.lineWidth = 2.6
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.lineTo(0, -16.5)
      ctx.stroke()

      // 外段分叉
      ctx.lineWidth = 1.9
      ctx.beginPath()
      ctx.moveTo(-4.4, -13.6)
      ctx.lineTo(0, -10.2)
      ctx.lineTo(4.4, -13.6)
      ctx.stroke()

      // 内段分叉
      ctx.lineWidth = 1.6
      ctx.beginPath()
      ctx.moveTo(-3.4, -8.8)
      ctx.lineTo(0, -6.2)
      ctx.lineTo(3.4, -8.8)
      ctx.stroke()

      // 主轴亮白内芯
      ctx.strokeStyle = '#ecfeff'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.lineTo(0, -15.5)
      ctx.stroke()

      // 尖端小菱晶
      ctx.fillStyle = '#ffffff'
      ctx.beginPath()
      ctx.arc(0, -16.6, 1.35, 0, Math.PI * 2)
      ctx.fill()

      ctx.restore()
    }

    // 中心六边形冰晶核
    ctx.beginPath()
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 - Math.PI / 6
      const px = Math.cos(a) * 4.5
      const py = Math.sin(a) * 4.5
      if (i === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
    ctx.closePath()
    ctx.fillStyle = '#ecfeff'
    ctx.fill()
    ctx.strokeStyle = '#38bdf8'
    ctx.lineWidth = 1.1
    ctx.stroke()
    return
  }

  // type === 'double': 金粉流光六边形能量徽章底盘（醒目立体 2X 字样在实时层叠加，确保旋转时始终清晰可读）
  const halo = ctx.createRadialGradient(0, 0, 7, 0, 0, 27)
  halo.addColorStop(0, 'rgba(251, 191, 36, 0.44)')
  halo.addColorStop(0.55, 'rgba(244, 114, 182, 0.24)')
  halo.addColorStop(1, 'rgba(244, 114, 182, 0)')
  ctx.fillStyle = halo
  ctx.beginPath()
  ctx.arc(0, 0, 27, 0, Math.PI * 2)
  ctx.fill()

  const hexPath = (r: number) => {
    ctx.beginPath()
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 - Math.PI / 6
      const px = Math.cos(a) * r
      const py = Math.sin(a) * r
      if (i === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
    ctx.closePath()
  }

  // 外层金粉流光六边形框
  const outerGrad = ctx.createLinearGradient(-16, -16, 16, 16)
  outerGrad.addColorStop(0, '#fef08a')
  outerGrad.addColorStop(0.45, '#f59e0b')
  outerGrad.addColorStop(0.85, '#ec4899')
  outerGrad.addColorStop(1, '#f472b6')
  hexPath(17.2)
  ctx.fillStyle = outerGrad
  ctx.fill()
  ctx.strokeStyle = '#fef9c3'
  ctx.lineWidth = 1.4
  ctx.stroke()

  // 内层深紫金能量面板（高对比托底，彻底与紫葡萄区分）
  const innerGrad = ctx.createLinearGradient(-12, -12, 12, 12)
  innerGrad.addColorStop(0, '#3b0764')
  innerGrad.addColorStop(0.55, '#581c44')
  innerGrad.addColorStop(1, '#1f0b24')
  hexPath(13.2)
  ctx.fillStyle = innerGrad
  ctx.fill()
  ctx.strokeStyle = 'rgba(253, 224, 71, 0.72)'
  ctx.lineWidth = 1
  ctx.stroke()

  // 六边形顶点金粉微光点
  ctx.fillStyle = '#fef9c3'
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3 - Math.PI / 6
    ctx.beginPath()
    ctx.arc(Math.cos(a) * 16.5, Math.sin(a) * 16.5, 1.3, 0, Math.PI * 2)
    ctx.fill()
  }
}

function getOrBuildAtlas(dpr: number): SpriteAtlas | null {
  const quantizedDpr = clamp(Math.round(dpr * 2) / 2, 1, 2.5)
  if (cachedAtlas && cachedAtlas.dpr === quantizedDpr) {
    return cachedAtlas
  }

  const background = buildBackgroundCanvas(quantizedDpr)
  const basket = buildBasketCanvas(quantizedDpr)
  if (!background || !basket) return null

  const itemTypes: readonly ItemType[] = [
    'apple',
    'banana',
    'orange',
    'grape',
    'watermelon',
    'bomb',
    'star',
    'freeze',
    'double',
  ]

  const items = {} as Record<ItemType, HTMLCanvasElement>
  for (let i = 0; i < itemTypes.length; i++) {
    const t = itemTypes[i]
    const created = createOffscreenCanvas(
      ITEM_SPRITE_LOGICAL_SIZE,
      ITEM_SPRITE_LOGICAL_SIZE,
      quantizedDpr
    )
    if (!created) return null
    created.ctx.save()
    created.ctx.translate(ITEM_SPRITE_HALF, ITEM_SPRITE_HALF)
    drawItemSpriteArt(created.ctx, t)
    created.ctx.restore()
    items[t] = created.canvas
  }

  cachedAtlas = { dpr: quantizedDpr, background, basket, items }
  return cachedAtlas
}

function getOrBuildVignetteGradients(ctx: CanvasRenderingContext2D): EdgeVignetteGradients {
  const existing = vignetteCache.get(ctx)
  if (existing) return existing

  const makeEdge = (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    rgb: string,
    innerAlpha: number
  ) => {
    const g = ctx.createLinearGradient(x0, y0, x1, y1)
    g.addColorStop(0, `rgba(${rgb}, ${innerAlpha})`)
    g.addColorStop(0.55, `rgba(${rgb}, ${(innerAlpha * 0.35).toFixed(3)})`)
    g.addColorStop(1, `rgba(${rgb}, 0)`)
    return g
  }

  const damageRadial = ctx.createRadialGradient(
    CANVAS_WIDTH * 0.5,
    CANVAS_HEIGHT * 0.5,
    110,
    CANVAS_WIDTH * 0.5,
    CANVAS_HEIGHT * 0.5,
    360
  )
  damageRadial.addColorStop(0, 'rgba(244, 63, 94, 0)')
  damageRadial.addColorStop(0.55, 'rgba(244, 63, 94, 0.24)')
  damageRadial.addColorStop(1, 'rgba(225, 29, 72, 0.64)')

  const bundle: EdgeVignetteGradients = {
    freezeTop: makeEdge(0, 0, 0, 58, '103, 232, 249', 0.34),
    freezeBottom: makeEdge(0, CANVAS_HEIGHT, 0, CANVAS_HEIGHT - 58, '56, 189, 248', 0.34),
    freezeLeft: makeEdge(0, 0, 44, 0, '103, 232, 249', 0.3),
    freezeRight: makeEdge(CANVAS_WIDTH, 0, CANVAS_WIDTH - 44, 0, '103, 232, 249', 0.3),
    doubleTop: makeEdge(0, 0, 0, 52, '251, 191, 36', 0.3),
    doubleBottom: makeEdge(0, CANVAS_HEIGHT, 0, CANVAS_HEIGHT - 52, '245, 158, 11', 0.3),
    doubleLeft: makeEdge(0, 0, 40, 0, '253, 224, 71', 0.28),
    doubleRight: makeEdge(CANVAS_WIDTH, 0, CANVAS_WIDTH - 40, 0, '253, 224, 71', 0.28),
    damageRadial,
  }

  vignetteCache.set(ctx, bundle)
  return bundle
}

/** 创建零分配对象池特效状态（组件挂载时一次性分配） */
export function createFruitCatcherVfxState(): FruitCatcherVfxState {
  const particles: ParticleSlot[] = new Array(PARTICLE_POOL_SIZE)
  for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
    particles[i] = {
      active: false,
      kind: 'drop',
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      gravity: 540,
      size: 4,
      rotation: 0,
      spin: 0,
      life: 0,
      maxLife: 0.5,
      color: '#ffffff',
      highlight: '#ffffff',
    }
  }

  const floatingTexts: FloatingTextSlot[] = new Array(FLOATING_TEXT_POOL_SIZE)
  for (let i = 0; i < FLOATING_TEXT_POOL_SIZE; i++) {
    floatingTexts[i] = {
      active: false,
      x: 0,
      y: 0,
      vy: -60,
      life: 0,
      maxLife: 0.78,
      text: '',
      color: '#ffffff',
      strokeColor: '#120816',
      fontSize: 15,
    }
  }

  const shockwaves: ShockwaveSlot[] = new Array(SHOCKWAVE_POOL_SIZE)
  for (let i = 0; i < SHOCKWAVE_POOL_SIZE; i++) {
    shockwaves[i] = {
      active: false,
      x: 0,
      y: 0,
      startR: 10,
      endR: 80,
      life: 0,
      maxLife: 0.32,
      color: '#fb923c',
      lineWidth: 4,
    }
  }

  const missRipples: MissRippleSlot[] = new Array(MISS_RIPPLE_POOL_SIZE)
  for (let i = 0; i < MISS_RIPPLE_POOL_SIZE; i++) {
    missRipples[i] = {
      active: false,
      x: 0,
      life: 0,
      maxLife: 0.58,
      lifeLost: false,
    }
  }

  const fireflies: AmbientMote[] = new Array(FIREFLY_COUNT)
  for (let i = 0; i < FIREFLY_COUNT; i++) {
    fireflies[i] = {
      x: seededUnit(i * 4.1 + 11) * (CANVAS_WIDTH - 24) + 12,
      y: seededUnit(i * 6.3 + 23) * 440 + 70,
      size: seededUnit(i * 2.7 + 31) * 1.4 + 1.1,
      speedY: -(seededUnit(i * 5.9 + 41) * 7 + 4),
      driftAmp: seededUnit(i * 8.1 + 53) * 14 + 6,
      driftFreq: seededUnit(i * 3.3 + 61) * 0.9 + 0.55,
      phase: seededUnit(i * 9.7 + 71) * Math.PI * 2,
      tint: i % 3 === 0 ? '253, 164, 175' : '254, 240, 138',
    }
  }

  const snowMotes: AmbientMote[] = new Array(AMBIENT_SNOW_COUNT)
  for (let i = 0; i < AMBIENT_SNOW_COUNT; i++) {
    snowMotes[i] = {
      x: seededUnit(i * 3.7 + 101) * CANVAS_WIDTH,
      y: seededUnit(i * 5.1 + 113) * CANVAS_HEIGHT,
      size: seededUnit(i * 7.3 + 127) * 1.8 + 1.2,
      speedY: seededUnit(i * 2.9 + 139) * 34 + 26,
      driftAmp: seededUnit(i * 4.7 + 149) * 16 + 8,
      driftFreq: seededUnit(i * 6.1 + 157) * 1.4 + 0.8,
      phase: seededUnit(i * 8.3 + 167) * Math.PI * 2,
      tint: i % 2 === 0 ? '224, 242, 254' : '103, 232, 249',
    }
  }

  const goldMotes: AmbientMote[] = new Array(AMBIENT_GOLD_COUNT)
  for (let i = 0; i < AMBIENT_GOLD_COUNT; i++) {
    goldMotes[i] = {
      x: seededUnit(i * 4.3 + 211) * CANVAS_WIDTH,
      y: seededUnit(i * 6.7 + 223) * CANVAS_HEIGHT,
      size: seededUnit(i * 2.3 + 239) * 1.6 + 1.0,
      speedY: -(seededUnit(i * 5.3 + 251) * 42 + 28),
      driftAmp: seededUnit(i * 7.9 + 263) * 12 + 5,
      driftFreq: seededUnit(i * 3.1 + 277) * 1.6 + 0.9,
      phase: seededUnit(i * 8.9 + 283) * Math.PI * 2,
      tint: i % 3 === 0 ? '251, 113, 133' : '253, 224, 71',
    }
  }

  return {
    lastCatchSeq: 0,
    lastBombSeq: 0,
    lastMissSeq: 0,
    basketTiltRad: 0,
    shakeUntil: 0,
    damageFlashAt: -10000,
    particles,
    floatingTexts,
    shockwaves,
    missRipples,
    fireflies,
    snowMotes,
    goldMotes,
  }
}

/** 重开对局时清空活跃特效槽位（零重新分配） */
export function resetFruitCatcherVfx(vfx: FruitCatcherVfxState): void {
  vfx.lastCatchSeq = 0
  vfx.lastBombSeq = 0
  vfx.lastMissSeq = 0
  vfx.basketTiltRad = 0
  vfx.shakeUntil = 0
  vfx.damageFlashAt = -10000

  for (let i = 0; i < vfx.particles.length; i++) vfx.particles[i].active = false
  for (let i = 0; i < vfx.floatingTexts.length; i++) vfx.floatingTexts[i].active = false
  for (let i = 0; i < vfx.shockwaves.length; i++) vfx.shockwaves[i].active = false
  for (let i = 0; i < vfx.missRipples.length; i++) vfx.missRipples[i].active = false
}

function allocParticle(vfx: FruitCatcherVfxState): ParticleSlot {
  const pool = vfx.particles
  let oldestIdx = 0
  let oldestRatio = -1
  for (let i = 0; i < pool.length; i++) {
    if (!pool[i].active) return pool[i]
    const ratio = pool[i].life / pool[i].maxLife
    if (ratio > oldestRatio) {
      oldestRatio = ratio
      oldestIdx = i
    }
  }
  return pool[oldestIdx]
}

function spawnParticle(
  vfx: FruitCatcherVfxState,
  kind: ParticleKind,
  x: number,
  y: number,
  vx: number,
  vy: number,
  gravity: number,
  size: number,
  maxLife: number,
  color: string,
  highlight: string,
  spin = 0
): void {
  const p = allocParticle(vfx)
  p.active = true
  p.kind = kind
  p.x = x
  p.y = y
  p.vx = vx
  p.vy = vy
  p.gravity = gravity
  p.size = size
  p.rotation = Math.atan2(vy, vx)
  p.spin = spin
  p.life = 0
  p.maxLife = maxLife
  p.color = color
  p.highlight = highlight
}

function spawnFloatingText(
  vfx: FruitCatcherVfxState,
  x: number,
  y: number,
  text: string,
  color: string,
  strokeColor: string,
  fontSize: number,
  maxLife = 0.78
): void {
  const pool = vfx.floatingTexts
  let slot: FloatingTextSlot | null = null
  let oldestIdx = 0
  let oldestRatio = -1
  for (let i = 0; i < pool.length; i++) {
    if (!pool[i].active) {
      slot = pool[i]
      break
    }
    const r = pool[i].life / pool[i].maxLife
    if (r > oldestRatio) {
      oldestRatio = r
      oldestIdx = i
    }
  }
  if (!slot) slot = pool[oldestIdx]

  slot.active = true
  slot.x = clamp(x, 46, CANVAS_WIDTH - 46)
  slot.y = y
  slot.vy = -66
  slot.life = 0
  slot.maxLife = maxLife
  slot.text = text
  slot.color = color
  slot.strokeColor = strokeColor
  slot.fontSize = fontSize
}

function spawnShockwave(
  vfx: FruitCatcherVfxState,
  x: number,
  y: number,
  startR: number,
  endR: number,
  maxLife: number,
  color: string,
  lineWidth: number
): void {
  const pool = vfx.shockwaves
  let slot = pool[0]
  for (let i = 0; i < pool.length; i++) {
    if (!pool[i].active) {
      slot = pool[i]
      break
    }
  }
  slot.active = true
  slot.x = x
  slot.y = y
  slot.startR = startR
  slot.endR = endR
  slot.life = 0
  slot.maxLife = maxLife
  slot.color = color
  slot.lineWidth = lineWidth
}

function spawnMissRipple(vfx: FruitCatcherVfxState, x: number, lifeLost: boolean): void {
  const pool = vfx.missRipples
  let slot = pool[0]
  for (let i = 0; i < pool.length; i++) {
    if (!pool[i].active) {
      slot = pool[i]
      break
    }
  }
  slot.active = true
  slot.x = clamp(x, 34, CANVAS_WIDTH - 34)
  slot.life = 0
  slot.maxLife = 0.62
  slot.lifeLost = lifeLost
}

/** 消费 engineRef 事件钩子并推进粒子/氛围/形变状态（零堆分配） */
function consumeEventsAndAdvanceVfx(
  vfx: FruitCatcherVfxState,
  engine: FruitCatcherEngineState,
  dt: number,
  now: number,
  reducedMotion: boolean
): void {
  // 1. 消费接果事件：6~10 滴主题色果汁飞溅 + 霓虹得分飘字
  const catchEv = engine.lastCatchEvent
  if (catchEv && catchEv.seq !== vfx.lastCatchSeq) {
    vfx.lastCatchSeq = catchEv.seq
    const palette = FRUIT_JUICE_PALETTE[catchEv.itemType]
    const burstY = BASKET_Y + 12
    const isSpecial =
      catchEv.itemType === 'star' || catchEv.itemType === 'freeze' || catchEv.itemType === 'double'
    const dropCount = reducedMotion ? 4 : isSpecial ? 10 : 8

    for (let i = 0; i < dropCount; i++) {
      const spread = (i / Math.max(1, dropCount - 1)) * 2 - 1
      const jitter = (Math.random() - 0.5) * 0.35
      const angle = -Math.PI * 0.5 + (spread * 0.85 + jitter) * 0.95
      const speed = (reducedMotion ? 85 : 135) + Math.random() * (reducedMotion ? 50 : 120)
      const vx = Math.cos(angle) * speed
      const vy = Math.sin(angle) * speed - 25
      const color = palette[i % palette.length]
      const kind: ParticleKind = isSpecial ? 'spark' : 'drop'
      const size = isSpecial ? 3.2 + Math.random() * 2.2 : 3.4 + Math.random() * 2.4
      spawnParticle(
        vfx,
        kind,
        catchEv.x + spread * 10,
        burstY,
        vx,
        vy,
        isSpecial ? 320 : 580,
        size,
        0.38 + Math.random() * 0.2,
        color,
        palette[2],
        (Math.random() - 0.5) * 8
      )
    }

    // 霓虹得分/道具飘字
    if (catchEv.itemType === 'freeze') {
      spawnFloatingText(
        vfx,
        catchEv.x,
        BASKET_Y - 4,
        '❄ 时间减速 +5s',
        '#67e8f9',
        '#082f49',
        14,
        0.9
      )
    } else if (catchEv.itemType === 'double') {
      spawnFloatingText(
        vfx,
        catchEv.x,
        BASKET_Y - 4,
        '2X 双倍 +8s',
        '#fde047',
        '#4a044e',
        14.5,
        0.9
      )
    } else if (catchEv.itemType === 'star') {
      const label = catchEv.isDouble ? `+${catchEv.points} · 2X!` : `+${catchEv.points} ★`
      spawnFloatingText(vfx, catchEv.x, BASKET_Y - 4, label, '#fde047', '#451a03', 16.5, 0.85)
    } else {
      const label = catchEv.isDouble
        ? `+${catchEv.points} · 2X!`
        : catchEv.multiplier > 1
          ? `+${catchEv.points} ×${catchEv.multiplier}`
          : `+${catchEv.points}`
      const textColor = catchEv.isDouble ? '#fde047' : FRUIT_SCORE_TEXT_COLOR[catchEv.itemType]
      spawnFloatingText(
        vfx,
        catchEv.x,
        BASKET_Y - 4,
        label,
        textColor,
        '#140615',
        catchEv.isDouble ? 16 : 14.5,
        0.78
      )
    }

    if (catchEv.recoveredMiss) {
      spawnFloatingText(
        vfx,
        catchEv.x,
        BASKET_Y - 24,
        '漏果容错 +1',
        '#4ade80',
        '#052e16',
        12.5,
        0.95
      )
    }
  }

  // 2. 消费炸弹受击事件：橙红冲击波环 + 炭黑火光飞片 + 220ms 微震 + 玫瑰红瞬闪
  const bombEv = engine.lastBombEvent
  if (bombEv && bombEv.seq !== vfx.lastBombSeq) {
    vfx.lastBombSeq = bombEv.seq
    vfx.damageFlashAt = now
    if (!reducedMotion) {
      vfx.shakeUntil = now + BOMB_SHAKE_DURATION_MS
    }

    spawnShockwave(vfx, bombEv.x, bombEv.y, 10, 92, 0.34, '#fb923c', 4.5)
    spawnShockwave(vfx, bombEv.x, bombEv.y, 6, 62, 0.24, '#fda4af', 2.4)

    const fragCount = reducedMotion ? 8 : 18
    for (let i = 0; i < fragCount; i++) {
      const angle = (i / fragCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.28
      const isCharcoal = i % 3 === 0
      const speed = (reducedMotion ? 80 : 130) + Math.random() * (reducedMotion ? 70 : 185)
      spawnParticle(
        vfx,
        isCharcoal ? 'shard' : 'ember',
        bombEv.x,
        bombEv.y,
        Math.cos(angle) * speed,
        Math.sin(angle) * speed - 40,
        isCharcoal ? 640 : 410,
        isCharcoal ? 3.8 + Math.random() * 2.5 : 2.8 + Math.random() * 2.4,
        0.34 + Math.random() * 0.24,
        isCharcoal ? '#1e293b' : i % 2 === 0 ? '#fb923c' : '#f43f5e',
        isCharcoal ? '#64748b' : '#fef08a',
        (Math.random() - 0.5) * 14
      )
    }

    spawnFloatingText(
      vfx,
      bombEv.x,
      Math.min(bombEv.y - 12, BASKET_Y - 12),
      'BOOM -1 ♥',
      '#fb7185',
      '#2a0411',
      16,
      0.92
    )
  }

  // 3. 消费漏果事件：底沿珊瑚红弧形波纹 + MISS 微标
  const missEv = engine.lastMissEvent
  if (missEv && missEv.seq !== vfx.lastMissSeq) {
    vfx.lastMissSeq = missEv.seq
    spawnMissRipple(vfx, missEv.x, missEv.lifeLost)
    if (missEv.lifeLost) {
      vfx.damageFlashAt = now
      spawnFloatingText(
        vfx,
        missEv.x,
        CANVAS_HEIGHT - 30,
        '漏满 5 颗 -1 ♥',
        '#fb7185',
        '#2a0411',
        13.5,
        0.92
      )
    }
  }

  // 4. 推进果篮惯性微倾角（±6° 平滑阻尼）
  if (reducedMotion || engine.status !== 'playing') {
    vfx.basketTiltRad = 0
  } else if (dt > 0) {
    const targetTilt = clamp(engine.basketVx / 700, -1, 1) * BASKET_MAX_TILT_RAD
    const blend = Math.min(1, dt * 16)
    vfx.basketTiltRad += (targetTilt - vfx.basketTiltRad) * blend
  }

  if (dt <= 0) return

  // 5. 推进粒子对象池
  const particles = vfx.particles
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i]
    if (!p.active) continue
    p.life += dt
    if (p.life >= p.maxLife) {
      p.active = false
      continue
    }
    p.vy += p.gravity * dt
    p.x += p.vx * dt
    p.y += p.vy * dt
    if (p.kind === 'drop') {
      p.rotation = Math.atan2(p.vy, p.vx)
    } else {
      p.rotation += p.spin * dt
    }
  }

  // 6. 推进飘字对象池
  const texts = vfx.floatingTexts
  for (let i = 0; i < texts.length; i++) {
    const t = texts[i]
    if (!t.active) continue
    t.life += dt
    if (t.life >= t.maxLife) {
      t.active = false
      continue
    }
    t.y += t.vy * dt
    t.vy *= Math.max(0.82, 1 - dt * 2.2)
  }

  // 7. 推进冲击波对象池
  const rings = vfx.shockwaves
  for (let i = 0; i < rings.length; i++) {
    const r = rings[i]
    if (!r.active) continue
    r.life += dt
    if (r.life >= r.maxLife) {
      r.active = false
    }
  }

  // 8. 推进漏果底沿波纹对象池
  const ripples = vfx.missRipples
  for (let i = 0; i < ripples.length; i++) {
    const rp = ripples[i]
    if (!rp.active) continue
    rp.life += dt
    if (rp.life >= rp.maxLife) {
      rp.active = false
    }
  }

  // 9. 推进环境萤火与 Buff 光尘
  if (!reducedMotion) {
    for (let i = 0; i < vfx.fireflies.length; i++) {
      const m = vfx.fireflies[i]
      m.y += m.speedY * dt
      if (m.y < 36) m.y = 515
    }
    if (engine.freezeRemainingSec > 0) {
      for (let i = 0; i < vfx.snowMotes.length; i++) {
        const m = vfx.snowMotes[i]
        m.y += m.speedY * dt
        if (m.y > CANVAS_HEIGHT + 8) m.y = -8
      }
    }
    if (engine.doubleRemainingSec > 0) {
      for (let i = 0; i < vfx.goldMotes.length; i++) {
        const m = vfx.goldMotes[i]
        m.y += m.speedY * dt
        if (m.y < -8) m.y = CANVAS_HEIGHT + 8
      }
    }
  }
}

/** 实时绘制炸弹引信顶端高频跳动十字火星 */
function drawLiveBombSpark(
  ctx: CanvasRenderingContext2D,
  now: number,
  seed: number,
  reducedMotion: boolean
): void {
  const tipX = 9.8
  const tipY = -21.8
  const pulse = reducedMotion ? 0.85 : 0.65 + 0.35 * Math.sin(now * 0.048 + seed * 3.1)
  const crossLen = reducedMotion ? 5.6 : 5.4 + 3.4 * pulse
  const spinAngle = reducedMotion ? 0.3 : now * 0.018 + seed

  ctx.save()
  ctx.translate(tipX, tipY)
  ctx.rotate(spinAngle)

  // 外层橙金十字闪芒
  ctx.strokeStyle = `rgba(251, 146, 60, ${(0.72 + 0.25 * pulse).toFixed(2)})`
  ctx.lineWidth = 2.4
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(-crossLen, 0)
  ctx.lineTo(crossLen, 0)
  ctx.moveTo(0, -crossLen)
  ctx.lineTo(0, crossLen)
  ctx.stroke()

  // 内层亮金白尖锐十字
  const innerLen = crossLen * 0.68
  ctx.strokeStyle = '#fef9c3'
  ctx.lineWidth = 1.4
  ctx.beginPath()
  ctx.moveTo(-innerLen, 0)
  ctx.lineTo(innerLen, 0)
  ctx.moveTo(0, -innerLen)
  ctx.lineTo(0, innerLen)
  ctx.stroke()

  // 对角次星芒
  const diagLen = crossLen * 0.48
  ctx.strokeStyle = '#fde047'
  ctx.lineWidth = 1.1
  ctx.beginPath()
  ctx.moveTo(-diagLen, -diagLen)
  ctx.lineTo(diagLen, diagLen)
  ctx.moveTo(diagLen, -diagLen)
  ctx.lineTo(-diagLen, diagLen)
  ctx.stroke()

  // 炽白核心
  ctx.fillStyle = '#ffffff'
  ctx.beginPath()
  ctx.arc(0, 0, 2.2 + pulse * 0.7, 0, Math.PI * 2)
  ctx.fill()

  // 飞溅火星微点
  if (!reducedMotion) {
    const f1 = ((now * 0.012 + seed) % 1) * 7.5 + 3.2
    const f2 = ((now * 0.015 + seed + 0.5) % 1) * 6.8 + 2.8
    ctx.fillStyle = '#fbbf24'
    ctx.beginPath()
    ctx.arc(f1, -f1 * 0.5, 1.15, 0, Math.PI * 2)
    ctx.arc(-f2 * 0.6, -f2, 0.95, 0, Math.PI * 2)
    ctx.fill()
  }

  ctx.restore()
}

/** 绘制醒目立体 2X 徽章字样（保证在道具流光旋转时清晰易读） */
function drawDoubleBadgeLabel(ctx: CanvasRenderingContext2D, tiltRad: number): void {
  ctx.save()
  ctx.rotate(tiltRad)
  ctx.font = '800 13px system-ui, -apple-system, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'

  // 深色立体挤出底影
  ctx.fillStyle = '#3b0764'
  ctx.fillText('2X', 0, 1.8)
  ctx.strokeStyle = 'rgba(88, 28, 68, 0.9)'
  ctx.lineWidth = 2.6
  ctx.lineJoin = 'round'
  ctx.strokeText('2X', 0, 0.6)

  // 亮金白渐变前景字
  ctx.fillStyle = '#fef9c3'
  ctx.fillText('2X', 0, 0.6)
  ctx.restore()
}

/** 绘制全屏 Buff 氛围边缘与飘雪/金尘 */
function drawBuffAtmosphere(
  ctx: CanvasRenderingContext2D,
  engine: FruitCatcherEngineState,
  vfx: FruitCatcherVfxState,
  now: number,
  reducedMotion: boolean
): void {
  const grads = getOrBuildVignetteGradients(ctx)
  const tSec = now * 0.001

  // 1. 冰冻时间：冰蓝晶霜暗角边框 + 四角冰晶纹饰 + 飘落微雪粒
  if (engine.freezeRemainingSec > 0) {
    const fade = Math.min(1, engine.freezeRemainingSec / 0.85)
    const breathe = reducedMotion ? 0.92 : 0.84 + 0.16 * Math.sin(tSec * 4.2)
    const alpha = fade * breathe

    ctx.save()
    ctx.globalAlpha = alpha
    ctx.fillStyle = grads.freezeTop
    ctx.fillRect(0, 0, CANVAS_WIDTH, 58)
    ctx.fillStyle = grads.freezeBottom
    ctx.fillRect(0, CANVAS_HEIGHT - 58, CANVAS_WIDTH, 58)
    ctx.fillStyle = grads.freezeLeft
    ctx.fillRect(0, 0, 44, CANVAS_HEIGHT)
    ctx.fillStyle = grads.freezeRight
    ctx.fillRect(CANVAS_WIDTH - 44, 0, 44, CANVAS_HEIGHT)

    // 冰晶边框细线与四角冰棱角标
    ctx.strokeStyle = 'rgba(103, 232, 249, 0.45)'
    ctx.lineWidth = 2
    ctx.strokeRect(1.5, 1.5, CANVAS_WIDTH - 3, CANVAS_HEIGHT - 3)

    ctx.strokeStyle = 'rgba(224, 242, 254, 0.62)'
    ctx.lineWidth = 1.5
    ctx.lineCap = 'round'
    const corners: readonly [number, number, number, number][] = [
      [10, 10, 1, 1],
      [CANVAS_WIDTH - 10, 10, -1, 1],
      [10, CANVAS_HEIGHT - 10, 1, -1],
      [CANVAS_WIDTH - 10, CANVAS_HEIGHT - 10, -1, -1],
    ]
    for (let i = 0; i < corners.length; i++) {
      const [cx, cy, dx, dy] = corners[i]
      ctx.beginPath()
      ctx.moveTo(cx, cy + dy * 16)
      ctx.lineTo(cx, cy)
      ctx.lineTo(cx + dx * 16, cy)
      ctx.moveTo(cx + dx * 4, cy + dy * 4)
      ctx.lineTo(cx + dx * 11, cy + dy * 11)
      ctx.stroke()
    }

    // 飘落微雪粒
    for (let i = 0; i < vfx.snowMotes.length; i++) {
      const m = vfx.snowMotes[i]
      const mx = reducedMotion ? m.x : m.x + Math.sin(tSec * m.driftFreq + m.phase) * m.driftAmp
      const twinkle = reducedMotion ? 0.55 : 0.35 + 0.45 * Math.sin(tSec * 2.5 + m.phase)
      ctx.fillStyle = `rgba(${m.tint}, ${(twinkle * fade).toFixed(2)})`
      ctx.beginPath()
      ctx.arc(mx, m.y, m.size, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
  }

  // 2. 双倍得分：鎏金呼吸光晕边 + 上升金尘光点
  if (engine.doubleRemainingSec > 0) {
    const fade = Math.min(1, engine.doubleRemainingSec / 0.85)
    const breathe = reducedMotion ? 0.92 : 0.78 + 0.22 * Math.sin(tSec * 5.8)
    const alpha = fade * breathe

    ctx.save()
    ctx.globalAlpha = alpha
    ctx.fillStyle = grads.doubleTop
    ctx.fillRect(0, 0, CANVAS_WIDTH, 52)
    ctx.fillStyle = grads.doubleBottom
    ctx.fillRect(0, CANVAS_HEIGHT - 52, CANVAS_WIDTH, 52)
    ctx.fillStyle = grads.doubleLeft
    ctx.fillRect(0, 0, 40, CANVAS_HEIGHT)
    ctx.fillStyle = grads.doubleRight
    ctx.fillRect(CANVAS_WIDTH - 40, 0, 40, CANVAS_HEIGHT)

    // 鎏金呼吸内发光细框（当与冰冻并存时微缩 3px 形成双层能量边框）
    const inset = engine.freezeRemainingSec > 0 ? 4.5 : 1.5
    ctx.strokeStyle = 'rgba(253, 224, 71, 0.58)'
    ctx.lineWidth = 2
    ctx.strokeRect(inset, inset, CANVAS_WIDTH - inset * 2, CANVAS_HEIGHT - inset * 2)

    // 上升金尘光点
    for (let i = 0; i < vfx.goldMotes.length; i++) {
      const m = vfx.goldMotes[i]
      const mx = reducedMotion ? m.x : m.x + Math.sin(tSec * m.driftFreq + m.phase) * m.driftAmp
      const twinkle = reducedMotion
        ? 0.6
        : 0.32 + 0.58 * (0.5 + 0.5 * Math.sin(tSec * 4.5 + m.phase))
      ctx.fillStyle = `rgba(${m.tint}, ${(twinkle * fade).toFixed(2)})`
      ctx.beginPath()
      ctx.arc(mx, m.y, m.size, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
  }
}

/**
 * 暗夜霓虹果园 60fps 零分配渲染主入口（零 shadowBlur、零热路径堆分配）。
 */
export function renderFruitCatcherFrame(
  ctx: CanvasRenderingContext2D,
  engine: FruitCatcherEngineState,
  vfx: FruitCatcherVfxState,
  dt: number,
  now: number,
  dpr: number,
  reducedMotion: boolean
): void {
  // 1. 消费引擎事件钩子并推进粒子/氛围/形变状态
  consumeEventsAndAdvanceVfx(vfx, engine, dt, now, reducedMotion)

  const atlas = getOrBuildAtlas(dpr)
  const tSec = now * 0.001

  // 2. 屏幕微震变换（仅炸弹受击后 220ms 且局内触发，完整兼容 prefers-reduced-motion）
  let shakeX = 0
  let shakeY = 0
  if (!reducedMotion && engine.status === 'playing' && now < vfx.shakeUntil) {
    const remainRatio = clamp((vfx.shakeUntil - now) / BOMB_SHAKE_DURATION_MS, 0, 1)
    const amp = 5.5 * remainRatio * remainRatio
    shakeX = Math.sin(now * 0.095) * amp
    shakeY = Math.cos(now * 0.13) * amp * 0.85
  }

  ctx.save()
  if (shakeX !== 0 || shakeY !== 0) {
    ctx.translate(shakeX, shakeY)
  }

  // 3. Obsidian Neon Harvest 静态暗夜果园天幕（离屏缓存单次 drawImage）
  if (atlas) {
    ctx.drawImage(atlas.background, 0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)
  } else {
    ctx.fillStyle = '#090b12'
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)
  }

  // 4. 果林微烁萤火光尘（零分配）
  for (let i = 0; i < vfx.fireflies.length; i++) {
    const m = vfx.fireflies[i]
    const fx = reducedMotion ? m.x : m.x + Math.sin(tSec * m.driftFreq + m.phase) * m.driftAmp
    const glow = reducedMotion ? 0.36 : 0.16 + 0.42 * (0.5 + 0.5 * Math.sin(tSec * 2.1 + m.phase))
    // 外柔光环
    ctx.fillStyle = `rgba(${m.tint}, ${(glow * 0.28).toFixed(3)})`
    ctx.beginPath()
    ctx.arc(fx, m.y, m.size * 2.7, 0, Math.PI * 2)
    ctx.fill()
    // 萤火核点
    ctx.fillStyle = `rgba(${m.tint}, ${glow.toFixed(3)})`
    ctx.beginPath()
    ctx.arc(fx, m.y, m.size, 0, Math.PI * 2)
    ctx.fill()
  }

  // 5. 全屏 Buff 边缘氛围（冰冻晶霜 / 双倍鎏金呼吸光晕）
  drawBuffAtmosphere(ctx, engine, vfx, now, reducedMotion)

  // 6. 漏果底沿珊瑚红弧形波纹与 MISS 微标
  const ripples = vfx.missRipples
  for (let i = 0; i < ripples.length; i++) {
    const rp = ripples[i]
    if (!rp.active) continue
    const prog = rp.life / rp.maxLife
    const easeOut = 1 - (1 - prog) * (1 - prog)
    const alpha = 1 - prog
    const radius = 10 + easeOut * 42

    ctx.save()
    ctx.strokeStyle = `rgba(251, 113, 133, ${(alpha * 0.82).toFixed(3)})`
    ctx.lineWidth = 2.6 * (1 - prog * 0.45)
    ctx.beginPath()
    ctx.arc(rp.x, CANVAS_HEIGHT - 2, radius, Math.PI, Math.PI * 2)
    ctx.stroke()

    ctx.fillStyle = `rgba(244, 63, 94, ${(alpha * 0.18).toFixed(3)})`
    ctx.beginPath()
    ctx.arc(rp.x, CANVAS_HEIGHT - 2, radius * 0.72, Math.PI, Math.PI * 2)
    ctx.closePath()
    ctx.fill()

    // 淡出上浮 MISS 微标
    const badgeY = CANVAS_HEIGHT - 12 - easeOut * 18
    ctx.globalAlpha = Math.min(1, alpha * 1.35)
    ctx.font = '700 10.5px system-ui, -apple-system, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.strokeStyle = 'rgba(24, 5, 14, 0.9)'
    ctx.lineWidth = 2.4
    ctx.strokeText('MISS', rp.x, badgeY)
    ctx.fillStyle = '#fda4af'
    ctx.fillText('MISS', rp.x, badgeY)
    ctx.restore()
  }

  // 7. 暖金立体编织果篮（±6° 惯性微倾角 + 接果弹性下蹲挤压回弹）
  const basketCx = engine.basketX + BASKET_WIDTH * 0.5
  const basketCy = BASKET_Y + 26 // 566
  const catchElapsed = now - engine.basketCatchAt
  let scaleX = 1
  let scaleY = 1
  let dipY = 0
  let rimFlashAlpha = 0

  if (catchElapsed >= 0 && catchElapsed < BASKET_SQUASH_DURATION_MS) {
    const p = catchElapsed / BASKET_SQUASH_DURATION_MS
    rimFlashAlpha = (1 - p) * 0.72
    if (!reducedMotion) {
      if (p < 0.28) {
        // 下蹲挤压段
        const k = Math.sin((p / 0.28) * Math.PI * 0.5)
        scaleX = 1 + 0.11 * k
        scaleY = 1 - 0.12 * k
        dipY = 2.8 * k
      } else {
        // 弹性回弹段（阻尼余弦归位）
        const r = (p - 0.28) / 0.72
        const damp = Math.exp(-r * 3.8) * Math.cos(r * Math.PI * 1.55)
        scaleX = 1 + 0.11 * damp
        scaleY = 1 - 0.12 * damp
        dipY = Math.max(-1.2, 2.8 * damp)
      }
    }
  }

  ctx.save()
  ctx.translate(basketCx, basketCy + dipY)
  if (vfx.basketTiltRad !== 0) {
    ctx.rotate(vfx.basketTiltRad)
  }
  if (scaleX !== 1 || scaleY !== 1) {
    ctx.scale(scaleX, scaleY)
  }

  if (atlas) {
    ctx.drawImage(
      atlas.basket,
      -BASKET_PIVOT_OFFSET_X,
      -BASKET_PIVOT_OFFSET_Y,
      BASKET_SPRITE_LOGICAL_W,
      BASKET_SPRITE_LOGICAL_H
    )
  }

  // 接果瞬间篮口暖金受击高光环
  if (rimFlashAlpha > 0.01) {
    ctx.strokeStyle = `rgba(254, 249, 195, ${rimFlashAlpha.toFixed(3)})`
    ctx.lineWidth = 2.4
    ctx.beginPath()
    ctx.ellipse(0, -17.2, 38.5, 6.2, 0, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.restore()

  // 8. 自转矢量水果、高危火星炸弹与 3 类差异化特殊道具
  const items = engine.items
  for (let i = 0; i < items.length; i++) {
    const item = items[i]
    ctx.save()
    ctx.translate(item.x, item.y)

    if (item.type === 'double') {
      // 双倍六边形底盘随 rotation 自转，立体 2X 字样微幅摇摆保持 100% 瞬间可读
      ctx.save()
      ctx.rotate(item.rotation)
      if (atlas) {
        ctx.drawImage(
          atlas.items.double,
          -ITEM_SPRITE_HALF,
          -ITEM_SPRITE_HALF,
          ITEM_SPRITE_LOGICAL_SIZE,
          ITEM_SPRITE_LOGICAL_SIZE
        )
      } else {
        drawItemSpriteArt(ctx, 'double')
      }
      ctx.restore()
      drawDoubleBadgeLabel(ctx, reducedMotion ? 0 : Math.sin(item.rotation) * 0.2)
    } else {
      ctx.rotate(item.rotation)
      if (atlas) {
        ctx.drawImage(
          atlas.items[item.type],
          -ITEM_SPRITE_HALF,
          -ITEM_SPRITE_HALF,
          ITEM_SPRITE_LOGICAL_SIZE,
          ITEM_SPRITE_LOGICAL_SIZE
        )
      } else {
        drawItemSpriteArt(ctx, item.type)
      }

      if (item.type === 'bomb') {
        drawLiveBombSpark(ctx, now, item.id, reducedMotion)
      }
    }

    ctx.restore()
  }

  // 9. 炸弹扩散冲击波环
  const rings = vfx.shockwaves
  for (let i = 0; i < rings.length; i++) {
    const r = rings[i]
    if (!r.active) continue
    const prog = r.life / r.maxLife
    const easeOut = 1 - (1 - prog) * (1 - prog)
    const radius = r.startR + (r.endR - r.startR) * easeOut
    ctx.save()
    ctx.globalAlpha = 1 - prog
    ctx.strokeStyle = r.color
    ctx.lineWidth = Math.max(1, r.lineWidth * (1 - prog * 0.7))
    ctx.beginPath()
    ctx.arc(r.x, r.y, radius, 0, Math.PI * 2)
    ctx.stroke()
    ctx.restore()
  }

  // 10. 果汁水滴粒子 & 火花/炭片粒子（固定容量对象池）
  const particles = vfx.particles
  for (let i = 0; i < particles.length; i++) {
    const p = particles[i]
    if (!p.active) continue
    const prog = p.life / p.maxLife
    const alpha = 1 - prog * prog
    const sz = p.size * (1 - prog * 0.45)

    ctx.save()
    ctx.globalAlpha = alpha
    ctx.translate(p.x, p.y)
    ctx.rotate(p.rotation)

    if (p.kind === 'drop') {
      // 抛物线水滴形果汁粒子（沿速度方向拉伸）
      ctx.fillStyle = p.color
      ctx.beginPath()
      ctx.moveTo(sz * 1.35, 0)
      ctx.quadraticCurveTo(0, sz * 0.95, -sz * 1.1, 0)
      ctx.quadraticCurveTo(0, -sz * 0.95, sz * 1.35, 0)
      ctx.closePath()
      ctx.fill()

      ctx.fillStyle = p.highlight
      ctx.beginPath()
      ctx.arc(sz * 0.25, -sz * 0.16, sz * 0.3, 0, Math.PI * 2)
      ctx.fill()
    } else if (p.kind === 'spark') {
      // 道具四芒星闪粒
      ctx.fillStyle = p.color
      ctx.beginPath()
      ctx.moveTo(0, -sz * 1.4)
      ctx.lineTo(sz * 0.45, -sz * 0.45)
      ctx.lineTo(sz * 1.4, 0)
      ctx.lineTo(sz * 0.45, sz * 0.45)
      ctx.lineTo(0, sz * 1.4)
      ctx.lineTo(-sz * 0.45, sz * 0.45)
      ctx.lineTo(-sz * 1.4, 0)
      ctx.lineTo(-sz * 0.45, -sz * 0.45)
      ctx.closePath()
      ctx.fill()
    } else if (p.kind === 'shard') {
      // 炸弹炭黑飞片
      ctx.fillStyle = p.color
      ctx.strokeStyle = p.highlight
      ctx.lineWidth = 0.8
      ctx.beginPath()
      ctx.moveTo(-sz, -sz * 0.5)
      ctx.lineTo(sz * 0.9, -sz * 0.8)
      ctx.lineTo(sz * 0.6, sz * 0.9)
      ctx.lineTo(-sz * 0.7, sz * 0.7)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
    } else {
      // 火光火星
      ctx.fillStyle = p.color
      ctx.beginPath()
      ctx.ellipse(0, 0, sz * 1.25, sz * 0.65, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = p.highlight
      ctx.beginPath()
      ctx.arc(0, 0, sz * 0.45, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.restore()
  }

  // 11. 上浮淡出霓虹得分飘字
  const texts = vfx.floatingTexts
  for (let i = 0; i < texts.length; i++) {
    const t = texts[i]
    if (!t.active) continue
    const prog = t.life / t.maxLife
    const alpha = prog < 0.14 ? prog / 0.14 : 1 - (prog - 0.14) / 0.86
    const popScale = reducedMotion
      ? 1
      : prog < 0.16
        ? 0.82 + (prog / 0.16) * 0.28
        : 1.1 - Math.min(0.1, (prog - 0.16) * 0.25)

    ctx.save()
    ctx.globalAlpha = clamp(alpha, 0, 1)
    ctx.translate(t.x, t.y)
    if (popScale !== 1) ctx.scale(popScale, popScale)
    ctx.font = `800 ${t.fontSize}px system-ui, -apple-system, sans-serif`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = t.strokeColor
    ctx.lineWidth = 3.6
    ctx.strokeText(t.text, 0, 0)
    ctx.fillStyle = t.color
    ctx.fillText(t.text, 0, 0)
    ctx.restore()
  }

  // 12. 受击玫瑰红瞬闪（炸弹引爆 / 漏满 5 颗扣命）
  const flashElapsed = now - vfx.damageFlashAt
  if (flashElapsed >= 0 && flashElapsed < DAMAGE_FLASH_DURATION_MS) {
    const ratio = 1 - flashElapsed / DAMAGE_FLASH_DURATION_MS
    const grads = getOrBuildVignetteGradients(ctx)
    ctx.save()
    ctx.globalAlpha = ratio * (reducedMotion ? 0.45 : 0.85)
    ctx.fillStyle = grads.damageRadial
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)
    ctx.restore()
  }

  ctx.restore()
}
