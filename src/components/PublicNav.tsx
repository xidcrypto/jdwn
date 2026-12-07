'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  ArrowDownToLine,
  Film,
  Home,
  Info,
  Mail,
  Menu,
  ShieldCheck,
  X,
} from 'lucide-react';

const NAV_LINKS = [
  { href: '/', label: 'Beranda', icon: Home },
  { href: '/about', label: 'Tentang', icon: Info },
  { href: '/privacy', label: 'Privasi', icon: ShieldCheck },
  { href: '/contact', label: 'Kontak', icon: Mail },
];

export default function PublicNav({ siteName }: { siteName: string }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [hoverHref, setHoverHref] = useState<string | null>(null);
  const [glider, setGlider] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false,
  });

  const pillRef = useRef<HTMLElement | null>(null);
  const linkRefs = useRef<Record<string, HTMLAnchorElement | null>>({});

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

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

  const activeHref =
    NAV_LINKS.find((l) => l.href === pathname)?.href ??
    (pathname === '/terms' || pathname === '/dmca' ? '/privacy' : '/');

  const targetHref = hoverHref ?? activeHref;

  const updateGlider = useCallback(() => {
    const pill = pillRef.current;
    const el = linkRefs.current[targetHref];
    if (!pill || !el) return;
    setGlider({
      left: el.offsetLeft,
      width: el.offsetWidth,
      ready: true,
    });
  }, [targetHref]);

  useLayoutEffect(() => {
    updateGlider();
    let cancelled = false;
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(() => {
        if (!cancelled) updateGlider();
      });
    }
    return () => {
      cancelled = true;
    };
  }, [updateGlider]);

  useEffect(() => {
    window.addEventListener('resize', updateGlider);
    return () => window.removeEventListener('resize', updateGlider);
  }, [updateGlider]);

  return (
    <header className={`lz-nav ${scrolled ? 'is-scrolled' : ''}`}>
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

        <nav
          ref={pillRef}
          className="lz-nav-pill"
          aria-label="Navigasi utama"
          onMouseLeave={() => setHoverHref(null)}
        >
          {glider.ready ? (
            <span
              className="lz-nav-glider"
              aria-hidden="true"
              style={{
                transform: `translateX(${glider.left}px)`,
                width: `${glider.width}px`,
              }}
            />
          ) : null}
          {NAV_LINKS.map((item) => {
            const Icon = item.icon;
            const isActive = pathname === item.href;
            const isTargeted = targetHref === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                ref={(el) => {
                  linkRefs.current[item.href] = el;
                }}
                onMouseEnter={() => setHoverHref(item.href)}
                onFocus={() => setHoverHref(item.href)}
                onBlur={() => setHoverHref(null)}
                className={`lz-nav-link ${isActive ? 'active' : ''} ${isTargeted ? 'targeted' : ''}`}
              >
                <Icon size={14} className="lz-nav-ico" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="lz-nav-actions">
          <Link href={pathname === '/' ? '#unduh' : '/#unduh'} className="lz-nav-cta">
            <ArrowDownToLine size={15} className="lz-cta-ico" />
            <span>Mulai Unduh</span>
          </Link>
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
      </div>

      {open ? (
        <>
          <div className="lz-mobile-backdrop" onClick={() => setOpen(false)} aria-hidden="true" />
          <nav className="lz-mobile-nav" aria-label="Navigasi mobile">
            <Link
              href="/"
              className={pathname === '/' ? 'active' : ''}
              onClick={() => setOpen(false)}
            >
              <Home size={16} /> Beranda
            </Link>
            <Link
              href="/about"
              className={pathname === '/about' ? 'active' : ''}
              onClick={() => setOpen(false)}
            >
              <Info size={16} /> Tentang
            </Link>
            <Link
              href="/privacy"
              className={pathname === '/privacy' ? 'active' : ''}
              onClick={() => setOpen(false)}
            >
              <ShieldCheck size={16} /> Kebijakan Privasi
            </Link>
            <Link
              href="/terms"
              className={pathname === '/terms' ? 'active' : ''}
              onClick={() => setOpen(false)}
            >
              <ShieldCheck size={16} /> Syarat &amp; Ketentuan
            </Link>
            <Link
              href="/dmca"
              className={pathname === '/dmca' ? 'active' : ''}
              onClick={() => setOpen(false)}
            >
              <ShieldCheck size={16} /> DMCA
            </Link>
            <Link
              href="/contact"
              className={pathname === '/contact' ? 'active' : ''}
              onClick={() => setOpen(false)}
            >
              <Mail size={16} /> Kontak
            </Link>
            <Link
              href={pathname === '/' ? '#unduh' : '/#unduh'}
              className="lz-mobile-cta"
              onClick={() => setOpen(false)}
            >
              <ArrowDownToLine size={16} /> Mulai Unduh Video
            </Link>
          </nav>
        </>
      ) : null}
    </header>
  );
}
