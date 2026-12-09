import { z } from 'zod'

export const citySyncResultSchema = z.object({
  city_id: z.string(),
  city_slug: z.string(),
  city_name: z.string(),
  synced_places: z.number(),
  upstream_candidates: z.number(),
  sources_used: z.array(z.string()),
  attribution_sources: z.array(z.string()),
  previous_places: z.number(),
  total_active_places: z.number(),
  sync_count: z.number(),
  status: z.string(),
  note: z.string().nullable().optional(),
})

export type CitySyncResult = z.infer<typeof citySyncResultSchema>

export const syncQueueCitySchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  tier: z.number(),
  sync_count: z.number(),
  last_synced_at: z.string().nullable().optional(),
  last_sync_status: z.string().nullable().optional(),
  last_sync_source: z.string().nullable().optional(),
  last_sync_error: z.string().nullable().optional(),
  active_places: z.number(),
})

export type SyncQueueCity = z.infer<typeof syncQueueCitySchema>

export const adminSyncStatusSchema = z.object({
  auto_sync_enabled: z.boolean(),
  interval_seconds: z.number(),
  summary: z.object({
    total_cities: z.number(),
    synced_cities: z.number(),
    never_synced_cities: z.number(),
    failed_cities: z.number(),
    min_sync_count: z.number(),
    max_sync_count: z.number(),
  }),
  next_queue: syncQueueCitySchema.array(),
  recent_synced: syncQueueCitySchema.array(),
})

export type AdminSyncStatus = z.infer<typeof adminSyncStatusSchema>

export type SyncFeedbackTone = 'success' | 'warning' | 'error'

export interface SyncFeedback {
  tone: SyncFeedbackTone
  text: string
  shouldInvalidate: boolean
}

export type TranslateFn = (id: string, en: string) => string

export function evaluateCitySyncResult(
  res: CitySyncResult,
  displayCityName: string,
  tx: TranslateFn,
): SyncFeedback {
  const sourceLabel = res.attribution_sources.join(', ') || 'Multi-Source Open Data'
  if (res.synced_places > 0) {
    return {
      tone: 'success',
      shouldInvalidate: true,
      text: tx(
        `✓ Berhasil menyinkronkan ${res.synced_places} lokasi di ${displayCityName} (Putaran #${res.sync_count}, Total aktif: ${res.total_active_places}, Sumber: ${sourceLabel}).`,
        `✓ Synced ${res.synced_places} POIs in ${displayCityName} (Cycle #${res.sync_count}, Active total: ${res.total_active_places}, Sources: ${sourceLabel}).`,
      ),
    }
  }

  if (res.total_active_places > 0) {
    return {
      tone: 'success',
      shouldInvalidate: false,
      text: tx(
        `✓ Data ${displayCityName} termuat (${res.total_active_places} tempat aktif, Putaran #${res.sync_count}). Tidak ada pembaruan baru dari ${sourceLabel}.`,
        `✓ ${displayCityName} has ${res.total_active_places} active places (Cycle #${res.sync_count}). No new updates from ${sourceLabel}.`,
      ),
    }
  }

  return {
    tone: 'warning',
    shouldInvalidate: false,
    text: tx(
      `⚠ Sinkronisasi selesai tanpa lokasi baru (${res.upstream_candidates} kandidat mentah dari ${sourceLabel} di sekitar ${displayCityName}, Putaran #${res.sync_count}).`,
      `⚠ Sync finished with 0 new places (${res.upstream_candidates} raw candidates from ${sourceLabel} near ${displayCityName}, Cycle #${res.sync_count}).`,
    ),
  }
}

function extractHttpError(err: unknown): { status?: number; code?: string } {
  if (typeof err === 'object' && err !== null) {
    const status =
      'status' in err && typeof (err as { status: unknown }).status === 'number'
        ? (err as { status: number }).status
        : undefined
    const code =
      'code' in err && typeof (err as { code: unknown }).code === 'string'
        ? (err as { code: string }).code
        : undefined
    return { status, code }
  }
  return {}
}

export function formatCitySyncError(
  err: unknown,
  cityName: string,
  displayCityName: string,
  apiBase: string,
  tx: TranslateFn,
): string {
  if (
    err instanceof Error &&
    (err.name === 'TimeoutError' ||
      err.name === 'AbortError' ||
      err.message.toLowerCase().includes('timeout') ||
      err.message.toLowerCase().includes('aborted'))
  ) {
    return tx(
      'Waktu sinkronisasi habis saat menghubungi sumber data eksternal. Silakan coba beberapa saat lagi.',
      'Sync timed out while contacting external data providers. Please try again shortly.',
    )
  }

  const { status, code } = extractHttpError(err)
  if (status === 401 || status === 403) {
    return tx(
      'Sesi portal berakhir atau tidak memiliki izin sinkronisasi. Silakan login kembali.',
      'Portal session expired or unauthorized for sync. Please log in again.',
    )
  }
  if (status === 404) {
    return tx(
      `Data kota "${cityName}" belum terdaftar di database backend. Jalankan seeder wilayah terlebih dahulu.`,
      `City data for "${displayCityName}" not found in database. Please run wilayah seeder first.`,
    )
  }
  if (status === 429) {
    return tx(
      'Terlalu banyak permintaan sinkronisasi (rate limit). Tunggu 1 menit sebelum mencoba lagi.',
      'Too many sync requests (rate limit). Please wait 1 minute before trying again.',
    )
  }
  if (
    status === 503 &&
    (code === 'unavailable' || code === 'dependency_unavailable')
  ) {
    return tx(
      'Seluruh sumber data upstream (Overpass, Wikidata, Nominatim, Photon) sedang sibuk atau gagal merespons (503).',
      'All upstream data providers (Overpass, Wikidata, Nominatim, Photon) are busy or unavailable (503).',
    )
  }
  if (status === 502 || status === 503 || status === 504) {
    return tx(
      `Backend API (${apiBase}) sedang tidak dapat dijangkau (${status} Bad Gateway). Pastikan service/container backend aktif.`,
      `Backend API (${apiBase}) is unreachable (${status} Bad Gateway). Please ensure the backend service/container is running.`,
    )
  }

  if (
    err instanceof TypeError ||
    (err instanceof Error &&
      (err.message.toLowerCase().includes('failed to fetch') ||
        err.message.toLowerCase().includes('networkerror') ||
        err.message.toLowerCase().includes('connection refused')))
  ) {
    return tx(
      `Tidak dapat terhubung ke Backend API (${apiBase} offline/unreachable). Pastikan service backend aktif di port tersebut.`,
      `Cannot connect to Backend API (${apiBase} offline/unreachable). Please ensure backend service is active on that port.`,
    )
  }

  return tx(
    'Sinkronisasi data kota gagal dijalankan. Silakan coba beberapa saat lagi.',
    'City data sync failed. Please try again shortly.',
  )
}
