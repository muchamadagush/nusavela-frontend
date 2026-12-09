import test from 'node:test'
import assert from 'node:assert/strict'
import { DEFAULT_CATEGORIES, DEFAULT_CITIES } from '../src/lib/default-cities.ts'

test('DEFAULT_CITIES covers 514 unique Indonesian cities with valid distinct coordinates', () => {
  assert.equal(DEFAULT_CITIES.length, 514)
  assert.equal(DEFAULT_CATEGORIES.length, 5)

  const ids = new Set()
  const slugs = new Set()
  const coords = new Set()
  const provinces = new Set()

  for (const city of DEFAULT_CITIES) {
    assert.ok(!ids.has(city.id), `Duplicate city id: ${city.id}`)
    ids.add(city.id)

    assert.ok(!slugs.has(city.slug), `Duplicate city slug: ${city.slug}`)
    slugs.add(city.slug)

    assert.ok(city.province_id)
    provinces.add(city.province_id)

    assert.ok(
      Number.isFinite(city.latitude) && city.latitude >= -11.2 && city.latitude <= 6.2,
      `Latitude out of Indonesia bounds for ${city.id} (${city.name}): ${city.latitude}`,
    )
    assert.ok(
      Number.isFinite(city.longitude) && city.longitude >= 94.8 && city.longitude <= 141.2,
      `Longitude out of Indonesia bounds for ${city.id} (${city.name}): ${city.longitude}`,
    )

    const coordKey = `${city.latitude.toFixed(4)},${city.longitude.toFixed(4)}`
    assert.ok(
      !coords.has(coordKey),
      `Duplicate coordinate ${coordKey} at ${city.id} (${city.name})`,
    )
    coords.add(coordKey)
  }

  assert.equal(provinces.size, 38)
})
