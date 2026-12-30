/** Pure geometry for the home "imán": where logos float and where they land. */

export const TILE_SIZE = 124
/** Two lines of name under each result, in screen pixels. */
export const LABEL_HEIGHT = 46

export interface Box {
  left: number
  top: number
  right: number
  bottom: number
}

export interface Spot {
  x: number
  y: number
  scale: number
}

/** Deterministic noise in [0, 1), so the field looks loose but never reshuffles. */
export function noise(index: number, channel: number): number {
  const value = Math.sin(index * 91.7 + channel * 37.3) * 43758.5
  return value - Math.floor(value)
}

function overlaps(a: Box, b: Box): boolean {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
}

/** One spot per grid cell, minus the cells that would touch any `avoid` box. */
export function fieldSpots(width: number, height: number, avoid: Box[]): Spot[] {
  const columns = width < 720 ? 4 : width < 1050 ? 7 : width < 1700 ? 9 : 11
  const rows = Math.max(4, Math.round(height / (width < 720 ? 92 : 124)))
  const cellWidth = width / columns
  const cellHeight = height / rows
  const spots: Spot[] = []

  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const seed = row * columns + column
      const size = Math.min(cellWidth, cellHeight, 150) * (0.56 + noise(seed, 1) * 0.32)
      const x = column * cellWidth + (cellWidth - size) * (0.15 + noise(seed, 2) * 0.7)
      const y = row * cellHeight + (cellHeight - size) * (0.1 + noise(seed, 3) * 0.8)
      const box = { left: x, top: y, right: x + size, bottom: y + size }
      if (avoid.some((other) => overlaps(box, other))) continue
      spots.push({ x, y, scale: size / TILE_SIZE })
    }
  }
  return spots
}

export interface ResultsGrid {
  spots: Spot[]
  labelScale: number
  bottom: number
}

/** Centered rows starting at `top`; the last row is centered too. */
export function resultsGrid(width: number, top: number, count: number): ResultsGrid {
  const small = width < 720
  const tile = small ? 92 : TILE_SIZE
  const gap = small ? 16 : 26
  const available = Math.min(width - 32, 1120)
  const perRow = Math.max(
    1,
    Math.min(count || 1, Math.floor((available + gap) / (tile + gap))),
  )
  const rows = Math.ceil(count / perRow)
  const rowHeight = tile + LABEL_HEIGHT + 14

  const spots = Array.from({ length: count }, (_, index) => {
    const row = Math.floor(index / perRow)
    const inRow = row === rows - 1 ? count - row * perRow : perRow
    const rowWidth = inRow * (tile + gap) - gap
    return {
      x: (width - rowWidth) / 2 + (index % perRow) * (tile + gap),
      y: top + row * rowHeight,
      scale: tile / TILE_SIZE,
    }
  })
  return { spots, labelScale: TILE_SIZE / tile, bottom: top + rows * rowHeight }
}

/** Pushes a spot away from the center: >1 leaves the stage, slightly >1 is an entrance. */
export function pushOut(spot: Spot, width: number, height: number, factor: number): Spot {
  const centerX = width / 2 - TILE_SIZE / 2
  const centerY = height / 2 - TILE_SIZE / 2
  return {
    x: centerX + (spot.x - centerX) * factor,
    y: centerY + (spot.y - centerY) * factor,
    scale: spot.scale * 0.85,
  }
}
