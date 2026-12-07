'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Film, Menu, X } from 'lucide-react';

const NAV_LINKS = [
  { href: '/about', label: 'Tentang' },
  { href: '/privacy', label: 'Privasi' },
  { href: '/contact', label: 'Kontak' },
];

export default function PublicNav({ siteName }: { siteName: string }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <header className="lz-nav">
      <div className="lz-nav-inner">
        <Link className="lz-brand" href="/" onClick={() => setOpen(false)}>
          <span className="lz-logo" aria-hidden="true">
            <Film size={18} />
          </span>
          <span className="lz-brand-text">
            <span className="lz-brand-name" aria-label={siteName}>
              {Array.from(siteName).map((ch, i) => (
                <span
                  key={i}
                  aria-hidden="true"
                  className="lz-brand-char"
                  style={{ '--ci': i } as React.CSSProperties}
                >
                  {ch === ' ' ? '\u00A0' : ch}
                </span>
              ))}
            </span>
            <span className="lz-brand-sub">Unduhan video</span>
          </span>
        </Link>

        <nav className="lz-nav-links" aria-label="Navigasi utama">
          {NAV_LINKS.map((item) => {
            const isActive =
              pathname === item.href ||
              (item.href === '/privacy' && (pathname === '/terms' || pathname === '/dmca'));
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`lz-nav-link ${isActive ? 'active' : ''}`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <button
          type="button"
          className={`lz-nav-toggle ${open ? 'is-open' : ''}`}
          onClick={() => setOpen((m) => !m)}
          aria-label={open ? 'Tutup menu' : 'Buka menu'}
          aria-expanded={open}
        >
          {open ? <X size={20} /> : <Menu size={20} />}
        </button>
      </div>

      {open ? (
        <>
          <div className="lz-mobile-backdrop" onClick={() => setOpen(false)} aria-hidden="true" />
          <nav className="lz-mobile-nav" aria-label="Navigasi mobile">
            <Link href="/" className={pathname === '/' ? 'active' : ''} onClick={() => setOpen(false)}>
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
              Privasi
            </Link>
            <Link
              href="/contact"
              className={pathname === '/contact' ? 'active' : ''}
              onClick={() => setOpen(false)}
            >
              Kontak
            </Link>
          </nav>
        </>
      ) : null}
    </header>
  );
}
