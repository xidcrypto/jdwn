'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  CircleAlert,
  ClipboardPaste,
  Clock,
  Download,
  Film,
  Link2,
  Loader2,
  Play,
  ShieldCheck,
  Sparkles,
  Wand2,
  X,
  Zap,
} from 'lucide-react';
import AdSlot from './AdSlot';
import DevGuard from './DevGuard';
import PublicNav from './PublicNav';
import { Reveal, ScrollProgress } from './ScrollReveal';
import SiteFooter from './SiteFooter';
import VideoPlayer from './VideoPlayer';
import { homeFaq } from '@/lib/seo';

interface PublicResult {
  source?: string;
  videoId: string;
  title: string;
  thumb: string | null;
  expiresAt: string | null;
  sizeBytes?: number | null;
  streamUrl: string;
  downloadUrl: string;
}

function formatBytes(bytes?: number | null): string | null {
  if (!bytes || bytes <= 0) return null;
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

interface PublicSettings {
  siteName: string;
  publicEnabled: boolean;
  allowAllDomains: boolean;
  allowedDomains: string[];
  allowedLinks: string[];
  adsEnabled: boolean;
  adDownloadCode: string;
  adPlayerCode: string;
  smartlinkEnabled: boolean;
  smartlinkUrl: string;
  smartlinkDownload: boolean;
  smartlinkPlayer: boolean;
  devGuardEnabled: boolean;
  vpnBlockEnabled: boolean;
}

const BENEFITS = [
  {
    icon: Zap,
    title: 'Proses dalam hitungan detik',
    body: 'Tautan diproses seketika sehingga kamu tidak perlu menunggu lama untuk mulai mengunduh.',
  },
  {
    icon: ShieldCheck,
    title: 'Aman dan menjaga privasi',
    body: 'Video diteruskan langsung ke perangkatmu. Kami tidak menyimpan berkas apa pun di server.',
  },
  {
    icon: Sparkles,
    title: 'Hasil bersih, tanpa watermark',
    body: 'Unduhan disimpan apa adanya—tanpa logo tambahan maupun tanda air yang mengganggu.',
  },
  {
    icon: Clock,
    title: 'Gratis sepenuhnya',
    body: 'Tanpa biaya, tanpa langganan, dan tanpa pendaftaran akun yang memberatkan.',
  },
];

export default function PublicApp({
  initialSiteName,
  initialAllowAll = true,
  initialDomainHint = 'website apa pun',
}: {
  initialSiteName?: string;
  initialAllowAll?: boolean;
  initialDomainHint?: string;
} = {}) {
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<PublicResult | null>(null);
  const [showPlayer, setShowPlayer] = useState(false);
  const [vpnBlocked, setVpnBlocked] = useState(false);
  const [cfg, setCfg] = useState<PublicSettings | null>(null);
  const [thumb, setThumb] = useState<'none' | 'portrait' | 'landscape'>('none');
  const resultRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    fetch('/api/public/visit', { method: 'POST' }).catch(() => undefined);
    fetch('/api/public/settings')
      .then((r) => r.json())
      .then((d: PublicSettings) => setCfg(d))
      .catch(() => undefined);
  }, []);

  // Ekstrak sukses -> arahkan layar ke hasil agar user langsung tahu.
  useEffect(() => {
    if (result) resultRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [result]);

  const disabled = cfg?.publicEnabled === false;
  const allowAll = cfg ? cfg.allowAllDomains : initialAllowAll;
  const domainHint = allowAll
    ? 'website apa pun'
    : cfg?.allowedDomains?.length
      ? cfg.allowedDomains.join(', ')
      : initialDomainHint;
  const sample = cfg?.allowedDomains?.[0] || 'contoh.com';

  const submit = async () => {
    const clean = url.trim();
    if (!clean) {
      setError('Tempel dulu tautan video yang ingin diunduh.');
      return;
    }
    setBusy(true);
    setError('');
    setVpnBlocked(false);
    setResult(null);
    setShowPlayer(false);
    setThumb('none');
    try {
      const r = await fetch('/api/public/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: clean }),
      });
      const data = (await r.json().catch(() => ({}))) as PublicResult & {
        error?: string;
        vpn?: boolean;
      };
      if (!r.ok || !data.downloadUrl) {
        if (data.vpn) setVpnBlocked(true);
        throw new Error(data.error || 'Tidak dapat memproses tautan ini.');
      }
      setResult(data);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const reset = () => {
    setResult(null);
    setError('');
    setUrl('');
    setShowPlayer(false);
    setThumb('none');
  };

  const pasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text && text.trim()) {
        setUrl(text.trim());
        setError('');
        setVpnBlocked(false);
      }
    } catch {
      setError('Tidak bisa membaca clipboard. Tekan lama kolom ini lalu pilih "Tempel".');
    }
  };

  const siteName = cfg?.siteName || initialSiteName || 'Video Downloader';
  const showAds = cfg?.adsEnabled === true;
  const smartlinkOnDownload = cfg?.smartlinkEnabled === true && cfg?.smartlinkDownload === true;
  const smartlinkOnPlay = cfg?.smartlinkEnabled === true && cfg?.smartlinkPlayer === true;

  const openSmartlink = () => {
    const link = cfg?.smartlinkUrl;
    if (!link) return;
    window.open(link, '_blank', 'noopener,noreferrer');
  };

  const handleDownload = () => {
    if (smartlinkOnDownload) openSmartlink();
    if (!result) return;
    const a = document.createElement('a');
    a.href = result.downloadUrl;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const togglePlayer = () => {
    const next = !showPlayer;
    if (next && smartlinkOnPlay) openSmartlink();
    setShowPlayer(next);
  };

  return (
    <div className="pub theme-light">
      <ScrollProgress />
      <DevGuard enabled={cfg?.devGuardEnabled === true} />

      <PublicNav siteName={siteName} />

      <main className="lz-main">
        <section className="lz-hero">
          <span className="lz-eyebrow">
            <span className="lz-dot" aria-hidden="true" />
            Tanpa aplikasi &middot; tanpa registrasi
          </span>
          <h1 className="lz-title">
            Unduh video favoritmu, <span className="lz-grad">cepat dan mudah.</span>
          </h1>
          <p className="lz-lede">
            Tempel tautan dari platform populer, lalu simpan videonya dalam kualitas terbaik—langsung
            ke perangkatmu. Satu halaman, selesai dalam sekejap.
          </p>

          {!result ? (
            <div className="lz-tool" id="unduh">
            <form
              className="lz-form"
              onSubmit={(e) => {
                e.preventDefault();
                submit();
              }}
            >
              <div className="lz-field">
                <Link2 className="lz-field-icon" size={19} />
                <input
                  className="lz-input"
                  type="url"
                  inputMode="url"
                  enterKeyHint="go"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  value={url}
                  disabled={disabled}
                  placeholder={`Tempel tautan video, mis. https://${sample}/…`}
                  onChange={(e) => setUrl(e.target.value)}
                  aria-label="Tautan video"
                />
                {url && !disabled ? (
                  <button
                    type="button"
                    className="lz-inline lz-clear"
                    onClick={() => setUrl('')}
                    aria-label="Bersihkan"
                  >
                    <X size={16} />
                  </button>
                ) : null}
                {!url && !disabled ? (
                  <button type="button" className="lz-inline lz-paste" onClick={pasteFromClipboard}>
                    <ClipboardPaste size={15} />
                    <span>Tempel</span>
                  </button>
                ) : null}
              </div>
              <button className="lz-submit" type="submit" disabled={busy || disabled}>
                {busy ? <Loader2 className="spinner" size={18} /> : <Download size={18} />}
                <span>{busy ? 'Memproses…' : 'Unduh'}</span>
              </button>
            </form>

            <div className="lz-foot">
              {disabled ? (
                <span className="lz-msg lz-msg-warn">
                  <CircleAlert size={14} /> Layanan sedang tidak tersedia. Silakan coba lagi nanti.
                </span>
              ) : vpnBlocked ? (
                <span className="lz-msg lz-msg-warn">
                  <ShieldCheck size={14} /> VPN/proxy terdeteksi. Matikan VPN lalu coba lagi.
                </span>
              ) : error ? (
                <span className="lz-msg lz-msg-err">
                  <CircleAlert size={14} /> {error}
                </span>
              ) : (
                <span className="lz-msg">
                  <ShieldCheck size={14} /> Video tidak disimpan di server kami &middot; tautan
                  bersifat sementara
                </span>
              )}
              </div>
            </div>
          ) : (
            <div className="lz-result lz-result-inline" id="unduh" ref={resultRef} style={{ scrollMarginTop: 76 }}>
              <article className={`lz-media ${showPlayer ? 'playing' : ''}`}>
                <div className={`lz-media-thumb lz-thumb-${thumb}`}>
                  {showPlayer ? (
                    <VideoPlayer
                      src={result.streamUrl}
                      poster={result.thumb}
                      title={result.title || result.videoId}
                    />
                  ) : (
                    <>
                      {result.thumb ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={result.thumb}
                          alt={result.title ? `Pratinjau: ${result.title}` : 'Pratinjau video'}
                          onLoad={(e) => {
                            const img = e.currentTarget;
                            setThumb(img.naturalHeight > img.naturalWidth ? 'portrait' : 'landscape');
                          }}
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).style.display = 'none';
                            setThumb('none');
                          }}
                        />
                      ) : null}
                      {!result.thumb || thumb === 'none' ? <Film className="ph" size={44} /> : null}
                      <button
                        type="button"
                        className="lz-thumb-play"
                        onClick={togglePlayer}
                        aria-label="Putar pratinjau video"
                        title="Putar pratinjau video"
                      >
                        <Play size={22} fill="currentColor" />
                      </button>
                    </>
                  )}
                </div>
                <div className="lz-media-body">
                  <span className="lz-media-tag">
                    <CheckCircle2 size={13} /> Siap diunduh
                  </span>
                  <h3 className="lz-media-title">{result.title || result.videoId}</h3>
                  <div className="lz-media-meta">
                    <span>
                      <Clock size={13} />
                      {result.expiresAt
                        ? 'Berlaku hingga ' + new Date(result.expiresAt).toLocaleString('id-ID')
                        : 'Tautan sementara'}
                    </span>
                    <span>
                      <ShieldCheck size={13} /> Tidak disimpan di server
                    </span>
                    {formatBytes(result.sizeBytes) ? (
                      <span>
                        <Film size={13} /> {formatBytes(result.sizeBytes)}
                      </span>
                    ) : null}
                  </div>
                  <div className="lz-media-actions">
                    <button className="btn" onClick={handleDownload}>
                      <Download size={17} /> Unduh MP4
                    </button>
                    <button className="btn ghost" onClick={togglePlayer}>
                      {showPlayer ? <Film size={17} /> : <Play size={17} />}
                      {showPlayer ? 'Sembunyikan' : 'Pratinjau'}
                    </button>
                    <button className="btn ghost" onClick={reset}>
                      <Wand2 size={17} /> Video lain
                    </button>
                  </div>

                  {showAds && cfg?.adDownloadCode ? (
                    <div className="ad-slot ad-download" aria-label="Iklan">
                      <span className="ad-tag">Iklan</span>
                      <AdSlot html={cfg.adDownloadCode} />
                    </div>
                  ) : null}
                  {showPlayer && showAds && cfg?.adPlayerCode ? (
                    <div className="ad-slot ad-player" aria-label="Iklan">
                      <span className="ad-tag">Iklan</span>
                      <AdSlot html={cfg.adPlayerCode} />
                    </div>
                  ) : null}
                </div>
              </article>
            </div>
          )}

          <ul className="lz-trust">
            <li>
              <Zap size={14} /> Proses instan
            </li>
            <li>
              <ShieldCheck size={14} /> Privasi terjaga
            </li>
            <li>
              <Sparkles size={14} /> Tanpa watermark
            </li>
            <li>
              <Clock size={14} /> Gratis
            </li>
          </ul>
        </section>

        <section className="lz-sources" aria-label="Sumber yang didukung">
          <span className="lz-sources-label">Format &amp; sumber yang didukung</span>
          <div className="lz-sources-row">
            {allowAll ? (
              <>
                <span className="lz-source-chip">Semua URL Publik</span>
                <span className="lz-source-chip">MP4 Langsung</span>
                <span className="lz-source-chip">HLS / M3U8</span>
                <span className="lz-source-chip">WebM</span>
                <span className="lz-source-chip">Embed Player</span>
              </>
            ) : (
              <span className="lz-sources-more">{domainHint}</span>
            )}
          </div>
        </section>

        <section className="lz-block">
          <Reveal effect="fade-up">
            <header className="lz-head">
              <span className="lz-kicker">Alur kerja</span>
              <h2 className="lz-h2">Tiga langkah, selesai.</h2>
              <p className="lz-sub">Dirancang seminimal mungkin—tanpa langkah yang membingungkan.</p>
            </header>
          </Reveal>
          <ol className="lz-flow">
            <Reveal effect="fade-up" delay={0}>
              <li className="lz-flow-item">
                <span className="lz-flow-num">01</span>
                <h3>Salin tautan</h3>
                <p>Buka video di aplikasi atau browser, lalu salin tautannya.</p>
              </li>
            </Reveal>
            <Reveal effect="fade-up" delay={90}>
              <li className="lz-flow-item">
                <span className="lz-flow-num">02</span>
                <h3>Tempel &amp; proses</h3>
                <p>Letakkan tautan pada kolom di atas, lalu tunggu beberapa saat.</p>
              </li>
            </Reveal>
            <Reveal effect="fade-up" delay={180}>
              <li className="lz-flow-item">
                <span className="lz-flow-num">03</span>
                <h3>Simpan video</h3>
                <p>Tekan tombol unduh untuk menyimpan video ke perangkatmu.</p>
              </li>
            </Reveal>
          </ol>
        </section>

        <section className="lz-block">
          <Reveal effect="fade-up">
            <header className="lz-head">
              <span className="lz-kicker">Kenapa memilih kami</span>
              <h2 className="lz-h2">Cepat, bersih, dan aman.</h2>
              <p className="lz-sub">
                Fokus pada satu hal—membuat proses mengunduh video menjadi semudah mungkin.
              </p>
            </header>
          </Reveal>
          <div className="lz-cards">
            {BENEFITS.map((b, i) => {
              const Icon = b.icon;
              return (
                <Reveal key={b.title} effect="zoom-in" delay={i * 75}>
                  <article className="lz-card">
                    <span className="lz-card-icon">
                      <Icon size={19} />
                    </span>
                    <h3>{b.title}</h3>
                    <p>{b.body}</p>
                  </article>
                </Reveal>
              );
            })}
          </div>
        </section>

        <section className="lz-block">
          <Reveal effect="fade-up">
            <header className="lz-head">
              <span className="lz-kicker">Pertanyaan umum</span>
              <h2 className="lz-h2">Hal yang sering ditanyakan.</h2>
            </header>
          </Reveal>
          <div className="lz-qa">
            {homeFaq({ domainHint }).map((item, i) => (
              <Reveal key={item.q} effect="fade-up" delay={i * 60}>
                <details open={i === 0}>
                  <summary>{item.q}</summary>
                  <div className="lz-qa-body">{item.a}</div>
                </details>
              </Reveal>
            ))}
          </div>
        </section>
      </main>

      <Reveal effect="fade-up">
        <SiteFooter siteName={siteName} />
      </Reveal>
    </div>
  );
}
