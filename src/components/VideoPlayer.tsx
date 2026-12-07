'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Loader2,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  RotateCw,
  Volume2,
  VolumeX,
} from 'lucide-react';

interface VideoPlayerProps {
  src: string;
  poster?: string | null;
  title?: string;
}

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];

function fmtTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const s = Math.floor(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

export default function VideoPlayer({ src, poster, title }: VideoPlayerProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const hideTimerRef = useRef<number | null>(null);

  const [playing, setPlaying] = useState(false);
  const [buffering, setBuffering] = useState(true);
  const [error, setError] = useState('');
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [speedOpen, setSpeedOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [pipSupported, setPipSupported] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [hoverTime, setHoverTime] = useState<{ pct: number; time: number } | null>(null);

  useEffect(() => {
    setPipSupported(
      typeof document !== 'undefined' &&
        'pictureInPictureEnabled' in document &&
        Boolean(document.pictureInPictureEnabled),
    );
  }, []);

  const scheduleHide = useCallback(() => {
    if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    setControlsVisible(true);
    if (videoRef.current && !videoRef.current.paused) {
      hideTimerRef.current = window.setTimeout(() => {
        setControlsVisible(false);
        setSpeedOpen(false);
      }, 2500);
    }
  }, []);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      if (hideTimerRef.current) window.clearTimeout(hideTimerRef.current);
    };
  }, []);

  const togglePlay = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused || v.ended) {
      v.play().catch(() => undefined);
    } else {
      v.pause();
    }
    scheduleHide();
  }, [scheduleHide]);

  const seekBy = useCallback(
    (delta: number) => {
      const v = videoRef.current;
      if (!v) return;
      const next = Math.min(Math.max(0, v.currentTime + delta), v.duration || Infinity);
      v.currentTime = next;
      setCurrentTime(next);
      scheduleHide();
    },
    [scheduleHide],
  );

  const toggleMute = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    v.muted = !v.muted;
    setMuted(v.muted);
    scheduleHide();
  }, [scheduleHide]);

  const changeVolume = (val: number) => {
    const v = videoRef.current;
    if (!v) return;
    v.volume = val;
    v.muted = val === 0;
    setVolume(val);
    setMuted(val === 0);
    scheduleHide();
  };

  const changeSpeed = (rate: number) => {
    const v = videoRef.current;
    if (!v) return;
    v.playbackRate = rate;
    setSpeed(rate);
    setSpeedOpen(false);
    scheduleHide();
  };

  const toggleFullscreen = useCallback(() => {
    const wrap = wrapRef.current;
    const v = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (!wrap) return;
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => undefined);
    } else if (wrap.requestFullscreen) {
      wrap.requestFullscreen().catch(() => {
        v?.webkitEnterFullscreen?.();
      });
    } else if (v?.webkitEnterFullscreen) {
      v.webkitEnterFullscreen();
    }
    scheduleHide();
  }, [scheduleHide]);

  const togglePip = async () => {
    const v = videoRef.current;
    if (!v || !pipSupported) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await v.requestPictureInPicture();
      }
    } catch {
      /* abaikan */
    }
  };

  const seekToPointer = (clientX: number) => {
    const bar = barRef.current;
    const v = videoRef.current;
    if (!bar || !v || !duration) return;
    const rect = bar.getBoundingClientRect();
    const pct = Math.min(Math.max(0, (clientX - rect.left) / rect.width), 1);
    const next = pct * duration;
    v.currentTime = next;
    setCurrentTime(next);
  };

  const retryLoad = () => {
    const v = videoRef.current;
    if (!v) return;
    setError('');
    setBuffering(true);
    v.load();
    v.play().catch(() => undefined);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement) return;
    switch (e.key.toLowerCase()) {
      case ' ':
      case 'k':
        e.preventDefault();
        togglePlay();
        break;
      case 'arrowleft':
      case 'j':
        e.preventDefault();
        seekBy(-10);
        break;
      case 'arrowright':
      case 'l':
        e.preventDefault();
        seekBy(10);
        break;
      case 'm':
        e.preventDefault();
        toggleMute();
        break;
      case 'f':
        e.preventDefault();
        toggleFullscreen();
        break;
    }
  };

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const bufferedPct = duration > 0 ? Math.min(100, (bufferedEnd / duration) * 100) : 0;

  return (
    <div
      ref={wrapRef}
      className={`vp-wrap ${controlsVisible || !playing ? 'vp-show' : ''}`}
      tabIndex={0}
      role="region"
      aria-label={title ? `Pemutar video: ${title}` : 'Pemutar video'}
      onMouseMove={scheduleHide}
      onTouchStart={scheduleHide}
      onKeyDown={onKeyDown}
    >
      <video
        ref={videoRef}
        className="vp-video"
        src={src}
        poster={poster || undefined}
        playsInline
        preload="metadata"
        autoPlay
        onClick={togglePlay}
        onDoubleClick={toggleFullscreen}
        onPlay={() => {
          setPlaying(true);
          setBuffering(false);
          scheduleHide();
        }}
        onPause={() => {
          setPlaying(false);
          setControlsVisible(true);
        }}
        onEnded={() => {
          setPlaying(false);
          setControlsVisible(true);
        }}
        onWaiting={() => setBuffering(true)}
        onCanPlay={() => setBuffering(false)}
        onLoadedMetadata={(e) => {
          const v = e.currentTarget;
          if (Number.isFinite(v.duration)) setDuration(v.duration);
          setBuffering(false);
        }}
        onTimeUpdate={(e) => {
          const v = e.currentTarget;
          setCurrentTime(v.currentTime);
          if (v.buffered.length > 0) {
            setBufferedEnd(v.buffered.end(v.buffered.length - 1));
          }
        }}
        onProgress={(e) => {
          const v = e.currentTarget;
          if (v.buffered.length > 0) {
            setBufferedEnd(v.buffered.end(v.buffered.length - 1));
          }
        }}
        onError={() => {
          setBuffering(false);
          setError('Gagal memuat video. Coba muat ulang atau unduh langsung.');
        }}
      />

      {buffering && !error ? (
        <div className="vp-center-overlay" aria-hidden="true">
          <div className="vp-spinner-box">
            <Loader2 className="spinner" size={32} />
          </div>
        </div>
      ) : null}

      {!playing && !buffering && !error ? (
        <button
          type="button"
          className="vp-center-play"
          onClick={togglePlay}
          aria-label="Putar video"
        >
          <Play size={30} fill="currentColor" />
        </button>
      ) : null}

      {error ? (
        <div className="vp-error-overlay" role="alert">
          <AlertCircle size={28} />
          <p>{error}</p>
          <button type="button" className="btn sm" onClick={retryLoad}>
            <RotateCcw size={15} /> Coba lagi
          </button>
        </div>
      ) : null}

      <div className="vp-controls" onClick={(e) => e.stopPropagation()}>
        <div
          ref={barRef}
          className="vp-progress"
          role="slider"
          aria-label="Posisi video"
          aria-valuemin={0}
          aria-valuemax={Math.floor(duration)}
          aria-valuenow={Math.floor(currentTime)}
          onClick={(e) => seekToPointer(e.clientX)}
          onMouseMove={(e) => {
            if (!barRef.current || !duration) return;
            const rect = barRef.current.getBoundingClientRect();
            const pct = Math.min(Math.max(0, (e.clientX - rect.left) / rect.width), 1);
            setHoverTime({ pct: pct * 100, time: pct * duration });
          }}
          onMouseLeave={() => setHoverTime(null)}
        >
          <div className="vp-progress-track">
            <div className="vp-progress-buf" style={{ width: `${bufferedPct}%` }} />
            <div className="vp-progress-fill" style={{ width: `${progressPct}%` }} />
            <div className="vp-progress-thumb" style={{ left: `${progressPct}%` }} />
          </div>
          {hoverTime ? (
            <div className="vp-tooltip" style={{ left: `${hoverTime.pct}%` }}>
              {fmtTime(hoverTime.time)}
            </div>
          ) : null}
        </div>

        <div className="vp-row">
          <div className="vp-left">
            <button
              type="button"
              className="vp-btn"
              onClick={togglePlay}
              aria-label={playing ? 'Jeda' : 'Putar'}
              title={playing ? 'Jeda (Space)' : 'Putar (Space)'}
            >
              {playing ? <Pause size={18} /> : <Play size={18} fill="currentColor" />}
            </button>
            <button
              type="button"
              className="vp-btn vp-hide-xs"
              onClick={() => seekBy(-10)}
              aria-label="Mundur 10 detik"
              title="Mundur 10 detik (J)"
            >
              <RotateCcw size={16} />
            </button>
            <button
              type="button"
              className="vp-btn vp-hide-xs"
              onClick={() => seekBy(10)}
              aria-label="Maju 10 detik"
              title="Maju 10 detik (L)"
            >
              <RotateCw size={16} />
            </button>

            <div className="vp-vol">
              <button
                type="button"
                className="vp-btn"
                onClick={toggleMute}
                aria-label={muted ? 'Aktifkan suara' : 'Bisukan'}
                title="Bisukan (M)"
              >
                {muted || volume === 0 ? <VolumeX size={18} /> : <Volume2 size={18} />}
              </button>
              <input
                type="range"
                className="vp-vol-slider"
                min={0}
                max={1}
                step={0.05}
                value={muted ? 0 : volume}
                onChange={(e) => changeVolume(parseFloat(e.target.value))}
                aria-label="Volume"
              />
            </div>

            <span className="vp-time">
              {fmtTime(currentTime)} <span className="vp-time-sep">/</span> {fmtTime(duration)}
            </span>
          </div>

          <div className="vp-right">
            <div className="vp-speed-wrap">
              <button
                type="button"
                className="vp-btn vp-speed-btn"
                onClick={() => setSpeedOpen((s) => !s)}
                aria-label="Kecepatan putar"
                title="Kecepatan putar"
              >
                {speed}x
              </button>
              {speedOpen ? (
                <div className="vp-speed-menu" role="menu">
                  {SPEEDS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      className={`vp-speed-opt ${s === speed ? 'active' : ''}`}
                      onClick={() => changeSpeed(s)}
                    >
                      {s}x
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            {pipSupported ? (
              <button
                type="button"
                className="vp-btn vp-hide-xs"
                onClick={togglePip}
                aria-label="Picture-in-Picture"
                title="Picture-in-Picture"
              >
                <PictureInPicture2 size={17} />
              </button>
            ) : null}

            <button
              type="button"
              className="vp-btn"
              onClick={toggleFullscreen}
              aria-label={isFullscreen ? 'Keluar layar penuh' : 'Layar penuh'}
              title="Layar penuh (F)"
            >
              {isFullscreen ? <Minimize size={18} /> : <Maximize size={18} />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
