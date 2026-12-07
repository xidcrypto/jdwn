'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowDownToLine, Film, Menu, X } from 'lucide-react';

const NAV_LINKS = [
  { href: '/', label: 'Beranda' },
  { href: '/about', label: 'Tentang' },
  { href: '/privacy', label: 'Privasi' },
  { href: '/contact', label: 'Kontak' },
];

export default function PublicNav({ siteName }: { siteName: string }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  return (
    <header className="lz-nav">
      <div className="lz-nav-inner">
        <Link className="lz-brand" href="/" onClick={() => setOpen(false)}>
          <span className="lz-logo" aria-hidden="true">
            <Film size={18} />
          </span>
          <span className="lz-brand-text">
            <span className="lz-brand-name">{siteName}</span>
            <span className="lz-brand-sub">Video Downloader</span>
          </span>
        </Link>

        <nav className="lz-nav-pill" aria-label="Navigasi utama">
          {NAV_LINKS.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`lz-nav-link ${active ? 'active' : ''}`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="lz-nav-actions">
          <Link href={pathname === '/' ? '#unduh' : '/#unduh'} className="lz-nav-cta">
            <ArrowDownToLine size={15} />
            <span>Mulai Unduh</span>
          </Link>
          <button
            type="button"
            className="lz-nav-toggle"
            onClick={() => setOpen((m) => !m)}
            aria-label={open ? 'Tutup menu' : 'Buka menu'}
            aria-expanded={open}
          >
            {open ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>

      {open ? (
        <nav className="lz-mobile-nav" aria-label="Navigasi mobile">
          <Link
            href="/"
            className={pathname === '/' ? 'active' : ''}
            onClick={() => setOpen(false)}
          >
            Beranda
          </Link>
          <Link
            href="/about"
            className={pathname === '/about' ? 'active' : ''}
            onClick={() => setOpen(false)}
          >
            Tentang
          </Link>
          <Link
            href="/privacy"
            className={pathname === '/privacy' ? 'active' : ''}
            onClick={() => setOpen(false)}
          >
            Kebijakan Privasi
          </Link>
          <Link
            href="/terms"
            className={pathname === '/terms' ? 'active' : ''}
            onClick={() => setOpen(false)}
          >
            Syarat &amp; Ketentuan
          </Link>
          <Link
            href="/dmca"
            className={pathname === '/dmca' ? 'active' : ''}
            onClick={() => setOpen(false)}
          >
            DMCA
          </Link>
          <Link
            href="/contact"
            className={pathname === '/contact' ? 'active' : ''}
            onClick={() => setOpen(false)}
          >
            Kontak
          </Link>
          <Link
            href={pathname === '/' ? '#unduh' : '/#unduh'}
            className="lz-mobile-cta"
            onClick={() => setOpen(false)}
          >
            <ArrowDownToLine size={16} /> Mulai Unduh Video
          </Link>
        </nav>
      ) : null}
    </header>
  );
}
