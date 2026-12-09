import { z } from 'zod'

export const citySyncResultSchema = z.object({
  city_id: z.string(),
  city_slug: z.string(),
  city_name: z.string(),
  synced_from_overpass: z.number(),
  upstream_elements: z.number().optional(),
  endpoint_used: z.string().optional(),
  previous_places: z.number(),
  total_active_places: z.number(),
  note: z.string().nullable().optional(),
  sources: z.array(z.string()),
})

export type CitySyncResult = z.infer<typeof citySyncResultSchema>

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
  if (res.synced_from_overpass > 0) {
    return {
      tone: 'success',
      shouldInvalidate: true,
      text: tx(
        `✓ Berhasil menyinkronkan ${res.synced_from_overpass} titik lokasi (Total aktif di ${displayCityName}: ${res.total_active_places} tempat).`,
        `✓ Successfully synced ${res.synced_from_overpass} POIs (Total active in ${displayCityName}: ${res.total_active_places} places).`,
      ),
    }
  }

  if (res.total_active_places > 0) {
    return {
      tone: 'success',
      shouldInvalidate: false,
      text: tx(
        `✓ Data ${displayCityName} sudah termuat (${res.total_active_places} tempat aktif). Tidak ada lokasi baru dari Overpass.`,
        `✓ ${displayCityName} already has ${res.total_active_places} active places. No new POIs returned from Overpass.`,
      ),
    }
  }

  const rawCount = res.upstream_elements ?? 0
  return {
    tone: 'warning',
    shouldInvalidate: false,
    text: tx(
      `⚠ Sinkronisasi selesai tanpa hasil (${rawCount} elemen mentah dari Overpass di sekitar koordinat ${displayCityName}). Pastikan koordinat kota akurat atau jalankan seeder PBF.`,
      `⚠ Sync completed with 0 places (${rawCount} raw Overpass elements near ${displayCityName} coordinates). Verify city coordinates or run PBF seeder.`,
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
      'Waktu sinkronisasi habis (server publik OpenStreetMap Overpass sedang padat). Silakan coba beberapa saat lagi.',
      'Sync timed out (public OpenStreetMap Overpass server is busy). Please try again shortly.',
    )
  }

  const { status, code } = extractHttpError(err)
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
      'Server upstream OpenStreetMap Overpass sedang sibuk atau gagal merespons (503). Silakan coba beberapa saat lagi.',
      'Upstream OpenStreetMap Overpass server is busy or failed to respond (503). Please try again shortly.',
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
    'Sinkronisasi API publik sedang sibuk atau offline. Silakan coba beberapa saat lagi.',
    'Public API sync is busy or offline. Please try again shortly.',
  )
}
