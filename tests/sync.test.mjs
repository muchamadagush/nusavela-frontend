import test from 'node:test'
import assert from 'node:assert/strict'
import {
  citySyncResultSchema,
  evaluateCitySyncResult,
  formatCitySyncError,
} from '../src/lib/sync.ts'

const txId = (id, _en) => id

test('evaluateCitySyncResult distinguishes success vs 0-result warning', () => {
  const zeroRes = citySyncResultSchema.parse({
    city_id: '2176',
    city_slug: 'kota-batam',
    city_name: 'Kota Batam',
    synced_from_overpass: 0,
    upstream_elements: 0,
    endpoint_used: 'https://overpass-api.de/api/interpreter',
    previous_places: 0,
    total_active_places: 0,
    note: 'Overpass returned 0 elements',
    sources: ['OpenStreetMap Overpass API (ODbL)'],
  })
  const warnFeedback = evaluateCitySyncResult(zeroRes, 'Kota Batam', txId)
  assert.equal(warnFeedback.tone, 'warning')
  assert.equal(warnFeedback.shouldInvalidate, false)
  assert.ok(warnFeedback.text.includes('0 elemen mentah'))

  const okRes = citySyncResultSchema.parse({
    ...zeroRes,
    synced_from_overpass: 14,
    upstream_elements: 20,
    total_active_places: 14,
    note: null,
  })
  const okFeedback = evaluateCitySyncResult(okRes, 'Kota Batam', txId)
  assert.equal(okFeedback.tone, 'success')
  assert.equal(okFeedback.shouldInvalidate, true)
  assert.ok(okFeedback.text.includes('14 titik lokasi'))

  const cachedRes = citySyncResultSchema.parse({
    ...zeroRes,
    synced_from_overpass: 0,
    previous_places: 12,
    total_active_places: 12,
  })
  const cachedFeedback = evaluateCitySyncResult(cachedRes, 'Kota Batam', txId)
  assert.equal(cachedFeedback.tone, 'success')
  assert.equal(cachedFeedback.shouldInvalidate, false)
  assert.ok(cachedFeedback.text.includes('12 tempat aktif'))
})

test('formatCitySyncError distinguishes nginx 502 backend down vs Axum 503 upstream failures', () => {
  const timeoutErr = new Error('The operation was aborted due to timeout')
  timeoutErr.name = 'TimeoutError'
  assert.ok(
    formatCitySyncError(timeoutErr, 'Kota Batam', 'Kota Batam', 'http://localhost:8080', txId).includes(
      'Waktu sinkronisasi habis',
    ),
  )

  const upstreamErr = { status: 503, code: 'unavailable', message: 'Service unavailable' }
  assert.ok(
    formatCitySyncError(upstreamErr, 'Kota Batam', 'Kota Batam', 'http://localhost:8080', txId).includes(
      'Overpass',
    ),
  )

  const badGatewayErr = { status: 502, message: 'API tidak tersedia (502)' }
  const badGatewayMsg = formatCitySyncError(
    badGatewayErr,
    'Kabupaten Jombang',
    'Kabupaten Jombang',
    'https://api-dev.nusavela.com',
    txId,
  )
  assert.ok(badGatewayMsg.includes('502 Bad Gateway'))
  assert.ok(badGatewayMsg.includes('https://api-dev.nusavela.com'))

  const rateLimitErr = { status: 429, message: 'Too many requests' }
  assert.ok(
    formatCitySyncError(rateLimitErr, 'Kota Batam', 'Kota Batam', 'http://localhost:8080', txId).includes(
      'rate limit',
    ),
  )
})
