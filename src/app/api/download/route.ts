import { NextResponse } from 'next/server';
import { getSessionByToken } from '@/lib/auth';
import { extractWithFailover } from '@/lib/extractService';
import { buildLocalFileResponse, buildVideoResponse } from '@/lib/videoResponse';
import { getSettings, isUrlAllowed } from '@/lib/settings';
import { isHls, remuxHlsToFile } from '@/lib/hlsRemux';

export const runtime = 'nodejs';
export const maxDuration = 300;

async function handle(req: Request) {
  const u = new URL(req.url);
  const embedUrl = u.searchParams.get('url');
  if (!embedUrl) return NextResponse.json({ error: 'Parameter "url" wajib diisi' }, { status: 400 });

  const token = u.searchParams.get('token');
  if (token) {
    const sess = await getSessionByToken(token);
    if (!sess) {
      return NextResponse.json({ error: 'Token tidak valid (parameter ?token=)' }, { status: 401 });
    }
  } else {
    const settings = await getSettings();
    if (!settings.publicEnabled) {
      return NextResponse.json(
        { error: 'Layanan publik sedang dinonaktifkan oleh admin.' },
        { status: 503 },
      );
    }
    if (!isUrlAllowed(embedUrl, settings)) {
      return NextResponse.json({ error: 'Domain tidak diizinkan.' }, { status: 400 });
    }
  }

  let info;
  try {
    info = await extractWithFailover(embedUrl);
  } catch (e) {
    const msg = (e as Error).message || 'Ekstraksi gagal';
    const status = msg.includes('not_found:') ? 404 : msg.includes('captcha_required:') ? 403 : 502;
    return NextResponse.json(
      { error: 'Ekstraksi gagal: ' + msg.replace(/^(not_found|captcha_required):\s*/i, '') },
      { status },
    );
  }

  let referer: string | null = null;
  try {
    referer = embedUrl;
  } catch {
    referer = null;
  }

  const download = u.searchParams.get('download') === '1';
  const name = u.searchParams.get('name') || info.title || info.videoId;

  if (isHls(info.videoUrl)) {
    try {
      const file = await remuxHlsToFile(info.videoUrl, referer);
      return buildLocalFileResponse({
        req,
        filePath: file,
        contentType: 'video/mp4',
        download,
        name,
      });
    } catch (e) {
      return NextResponse.json(
        { error: (e as Error).message || 'Gagal memproses video HLS.' },
        { status: 502 },
      );
    }
  }

  return buildVideoResponse({
    req,
    videoUrl: info.videoUrl,
    referer,
    download,
    name,
  });
}

export async function GET(req: Request) {
  return handle(req);
}

export async function HEAD(req: Request) {
  return handle(req);
}
