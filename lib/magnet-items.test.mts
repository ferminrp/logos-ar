import assert from "node:assert/strict"
import { test } from "node:test"
import { fieldItems, findMagnetItems } from "./magnet-items.ts"

test("the floating field has enough known brands", () => {
  assert.ok(fieldItems.length >= 36, `only ${fieldItems.length} field slugs are in the catalog`)
})

test("search ranks the exact name first and covers domain, aliases and flags", () => {
  assert.equal(findMagnetItems("base", null)[0]?.key, "base")
  assert.ok(findMagnetItems("galicia.ar", null).some((item) => item.key === "banco-galicia"))
  assert.ok(findMagnetItems("afip", null).some((item) => item.key === "arca-ex-afip"))
  assert.ok(findMagnetItems("brasil", null).some((item) => item.key === "bandera-BR"))
  assert.deepEqual(findMagnetItems("   ", null), [])
})

test("a category lists only its own logos", () => {
  const banks = findMagnetItems("", "bancos")
  assert.ok(banks.length > 20)
  assert.ok(banks.every((item) => item.categoryId === "bancos"))
})
