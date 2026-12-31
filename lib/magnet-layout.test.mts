import assert from "node:assert/strict"
import { test } from "node:test"
import {
  fieldSpots,
  LABEL_HEIGHT,
  resultsGrid,
  TILE_SIZE,
  type Box,
  type Spot,
} from "./magnet-layout.ts"

function box(spot: Spot, extraBottom = 0): Box {
  const size = spot.scale * TILE_SIZE
  return {
    left: spot.x,
    top: spot.y,
    right: spot.x + size,
    bottom: spot.y + size + extraBottom,
  }
}

function overlap(a: Box, b: Box): boolean {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
}

function assertNoOverlap(boxes: Box[], label: string) {
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      assert.ok(!overlap(boxes[i]!, boxes[j]!), `${label}: ${i} overlaps ${j}`)
    }
  }
}

for (const width of [320, 390, 719, 720, 1024, 1280, 1920]) {
  test(`results never overlap and stay inside at ${width}px`, () => {
    for (const count of [1, 2, 7, 38, 96]) {
      const { spots, bottom } = resultsGrid(width, 240, count)
      const boxes = spots.map((spot) => box(spot, LABEL_HEIGHT))
      assertNoOverlap(boxes, `${count} results`)
      for (const item of boxes) {
        assert.ok(item.left >= 0 && item.right <= width)
        assert.ok(item.top >= 240 && item.bottom <= bottom)
      }
    }
  })

  test(`floating logos avoid the search box and each other at ${width}px`, () => {
    const avoid = [{ left: width / 2 - 150, top: 200, right: width / 2 + 150, bottom: 480 }]
    const boxes = fieldSpots(width, 700, avoid).map((spot) => box(spot))
    assert.ok(boxes.length >= 8)
    assertNoOverlap([...avoid, ...boxes], "field")
  })
}
