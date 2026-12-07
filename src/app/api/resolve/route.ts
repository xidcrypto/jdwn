import { NextResponse } from 'next/server';
import { extractWithFailover } from '@/lib/extractService';
import { getSettings, isUrlAllowed } from '@/lib/settings';
import type { ResolveSource } from '@/lib/extractor';

export const runtime = 'nodejs';
export const maxDuration = 120;

function guessSource(url: string): ResolveSource {
  try {
    const h = new URL(url).hostname.toLowerCase();
    if (h.includes('jwplyr')) return 'jwplyr';
    if (h.includes('aceimp')) return 'aceimp';
    if (h.includes('acemgi')) return 'acemgi';
    if (h.includes('slicedrivp')) return 'slicedrivp';
    if (h.includes('slicedrive')) return 'slicedrive';
    if (h.includes('videy')) return 'videy-floki';
  } catch {
    /* abaikan */
  }
  return 'unknown';
}

export async function POST(req: Request) {
  const raw = await req.text().catch(() => '');
  if (raw.length > 4096) {
    return NextResponse.json({ status: 'error', error: 'Permintaan terlalu besar.' }, { status: 413 });
  }
  let url: unknown;
  try {
    url = (JSON.parse(raw || '{}') as { url?: unknown }).url;
  } catch {
    return NextResponse.json({ status: 'error', error: 'Format JSON tidak valid.' }, { status: 400 });
  }
  const clean = String(url || '').trim().slice(0, 2048);
  if (!clean || !/^https?:\/\//i.test(clean)) {
    return NextResponse.json(
      { status: 'error', error: 'Field "url" wajib berupa URL http(s) yang valid.' },
      { status: 400 },
    );
  }

  const settings = await getSettings();
  if (!settings.publicEnabled) {
    return NextResponse.json(
      { status: 'error', error: 'Layanan publik sedang dinonaktifkan oleh admin.' },
      { status: 503 },
    );
  }
  if (!isUrlAllowed(clean, settings)) {
    return NextResponse.json(
      { status: 'error', input_url: clean, direct_url: null, error: 'Domain tidak diizinkan.' },
      { status: 400 },
    );
  }

  try {
    const r = await extractWithFailover(clean);
    return NextResponse.json({
      status: 'ok',
      source: r.source || guessSource(clean),
      input_url: clean,
      video_id: r.videoId,
      direct_url: r.videoUrl,
      content_type: r.contentType || 'video/mp4',
      size_bytes: r.sizeBytes ?? null,
      accept_ranges: r.acceptRanges ?? true,
      verified_at: new Date().toISOString(),
      method: r.method || 'resolver',
      warnings: r.warnings || [],
    });
  } catch (e) {
    const msg = (e as Error).message || 'Gagal me-resolve video.';
    const isNotFound = msg.includes('not_found:') || /\b404\b/.test(msg);
    const isCaptcha = msg.includes('captcha_required:') || /reCAPTCHA/i.test(msg);
    const status = isNotFound ? 404 : isCaptcha ? 403 : 502;
    return NextResponse.json(
      {
        status: isNotFound ? 'not_found' : isCaptcha ? 'captcha_required' : 'error',
        source: guessSource(clean),
        input_url: clean,
        direct_url: null,
        error: msg.replace(/^(not_found|captcha_required):\s*/i, ''),
      },
      { status },
    );
  }
}
