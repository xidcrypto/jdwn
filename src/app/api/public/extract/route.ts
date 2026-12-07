import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { extractWithFailover } from '@/lib/extractService';
import { signPayload } from '@/lib/sign';
import { getSettings, isUrlAllowed } from '@/lib/settings';
import { recordExtract, recordBlocked } from '@/lib/stats';
import { checkVpnForRequest } from '@/lib/vpn';

export const runtime = 'nodejs';
export const maxDuration = 120;

const LINK_TTL_MS = 60 * 60 * 1000; // 1 jam

export async function POST(req: Request) {
  const raw = await req.text().catch(() => '');
  if (raw.length > 4096) {
    return NextResponse.json({ error: 'Permintaan terlalu besar.' }, { status: 413 });
  }
  let url: unknown;
  try {
    url = (JSON.parse(raw || '{}') as { url?: unknown }).url;
  } catch {
    return NextResponse.json({ error: 'Format permintaan tidak valid.' }, { status: 400 });
  }
  const clean = String(url || '').trim().slice(0, 2048);

  const settings = await getSettings();

  if (!settings.publicEnabled) {
    return NextResponse.json(
      { error: 'Layanan publik sedang dinonaktifkan oleh admin.' },
      { status: 503 },
    );
  }

  if (!clean || !/^https?:\/\//i.test(clean)) {
    return NextResponse.json(
      { error: 'Masukkan URL video yang valid (contoh: https://jwplyr.com/e/xxxx).' },
      { status: 400 },
    );
  }

  // Layanan ini hanya memproses tautan yang diizinkan via parser jwplyr.
  if (!isUrlAllowed(clean, settings)) {
    const list = settings.allowedDomains.join(', ') || '-';
    return NextResponse.json(
      {
        error: settings.allowAllDomains
          ? 'URL tidak valid atau tidak didukung.'
          : `Domain tidak didukung. Hanya: ${list}`,
      },
      { status: 400 },
    );
  }

  // Blokir VPN/proxy/datacenter. Admin yang login di-bypass.
  const vpn = await checkVpnForRequest(req);
  const sess = settings.vpnBlockEnabled && vpn.isVpn ? await getSession(req).catch(() => null) : null;
  if (settings.vpnBlockEnabled && vpn.isVpn && !sess) {
    await recordBlocked(req, `VPN/proxy ditolak: ${clean}`, vpn).catch(() => undefined);
    return NextResponse.json(
      {
        error:
          'VPN/proxy terdeteksi. Matikan VPN lalu coba lagi, atau gunakan koneksi internet biasa.',
        vpn: true,
      },
      { status: 403 },
    );
  }

  const referer = clean;

  // Parser halaman embed jwplyr.
  try {
    const r = await extractWithFailover(clean);
    await recordExtract(req, true, clean, vpn);
    const token = signPayload(
      { u: r.videoUrl, t: r.title || r.videoId, r: referer },
      LINK_TTL_MS,
    );
    const base = '/d/' + encodeURIComponent(token);
    return NextResponse.json({
      ok: true,
      source: r.source || 'jwplyr',
      videoId: r.videoId,
      title: r.title,
      thumb: r.thumb,
      expiresAt: r.expiresAt,
      sizeBytes: r.sizeBytes ?? null,
      streamUrl: base,
      downloadUrl: base + '?download=1&name=' + encodeURIComponent(r.title || r.videoId),
    });
  } catch (e) {
    await recordExtract(req, false, clean, vpn);
    const msg = (e as Error).message || 'Gagal mengekstrak video.';
    const status = msg.includes('not_found:') ? 404 : msg.includes('captcha_required:') ? 403 : 502;
    return NextResponse.json(
      { error: msg.replace(/^(not_found|captcha_required):\s*/i, '') },
      { status },
    );
  }
}
