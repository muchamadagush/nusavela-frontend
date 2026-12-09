import test from 'node:test'
import assert from 'node:assert/strict'
import {
  adminSyncStatusSchema,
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
    synced_places: 0,
    upstream_candidates: 0,
    sources_used: ['https://overpass.openstreetmap.fr/api/interpreter'],
    attribution_sources: ['OpenStreetMap Overpass API (ODbL)', 'Wikidata SPARQL (CC0 1.0)'],
    previous_places: 0,
    total_active_places: 0,
    sync_count: 1,
    status: 'empty',
    note: 'Upstream returned 0 candidates',
  })
  const warnFeedback = evaluateCitySyncResult(zeroRes, 'Kota Batam', txId)
  assert.equal(warnFeedback.tone, 'warning')
  assert.equal(warnFeedback.shouldInvalidate, false)
  assert.ok(warnFeedback.text.includes('Putaran #1'))

  const okRes = citySyncResultSchema.parse({
    ...zeroRes,
    synced_places: 24,
    upstream_candidates: 35,
    total_active_places: 24,
    sync_count: 2,
    status: 'success',
    note: null,
  })
  const okFeedback = evaluateCitySyncResult(okRes, 'Kota Batam', txId)
  assert.equal(okFeedback.tone, 'success')
  assert.equal(okFeedback.shouldInvalidate, true)
  assert.ok(okFeedback.text.includes('24 lokasi'))
  assert.ok(okFeedback.text.includes('Putaran #2'))

  const cachedRes = citySyncResultSchema.parse({
    ...zeroRes,
    synced_places: 0,
    previous_places: 12,
    total_active_places: 12,
  })
  const cachedFeedback = evaluateCitySyncResult(cachedRes, 'Kota Batam', txId)
  assert.equal(cachedFeedback.tone, 'success')
  assert.equal(cachedFeedback.shouldInvalidate, false)
  assert.ok(cachedFeedback.text.includes('12 tempat aktif'))
})

test('adminSyncStatusSchema parses summary and round-robin queue', () => {
  const parsed = adminSyncStatusSchema.parse({
    auto_sync_enabled: true,
    interval_seconds: 300,
    summary: {
      total_cities: 514,
      synced_cities: 12,
      never_synced_cities: 502,
      failed_cities: 0,
      min_sync_count: 0,
      max_sync_count: 1,
    },
    next_queue: [
      {
        id: '3517',
        name: 'Kabupaten Jombang',
        slug: 'kabupaten-jombang',
        tier: 2,
        sync_count: 0,
        last_synced_at: null,
        last_sync_status: null,
        last_sync_source: null,
        last_sync_error: null,
        active_places: 0,
      },
    ],
    recent_synced: [],
  })
  assert.equal(parsed.interval_seconds, 300)
  assert.equal(parsed.next_queue[0].sync_count, 0)
})

test('formatCitySyncError handles 401 auth, nginx 502, and upstream 503', () => {
  const timeoutErr = new Error('The operation was aborted due to timeout')
  timeoutErr.name = 'TimeoutError'
  assert.ok(
    formatCitySyncError(timeoutErr, 'Kota Batam', 'Kota Batam', 'http://localhost:8080', txId).includes(
      'Waktu sinkronisasi habis',
    ),
  )

  const authErr = { status: 401, message: 'Unauthorized' }
  assert.ok(
    formatCitySyncError(authErr, 'Kota Batam', 'Kota Batam', 'http://localhost:8080', txId).includes(
      'Sesi portal berakhir',
    ),
  )

  const upstreamErr = { status: 503, code: 'unavailable', message: 'Service unavailable' }
  assert.ok(
    formatCitySyncError(upstreamErr, 'Kota Batam', 'Kota Batam', 'http://localhost:8080', txId).includes(
      '503',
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
})
