import { useEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
import { initHeroCanvas } from './webgl/heroCanvas';
import { initSpecsCanvas } from './webgl/specsCanvas';

gsap.registerPlugin(ScrollTrigger);

type FinishId = 'sage' | 'basalt' | 'glacier';
type SizeLabel = '750 ml' | '950 ml' | '1.2 L';

interface BagItem {
  finish: FinishId;
  size: SizeLabel;
  price: number;
  qty: number;
}

const FINISH_META: Record<FinishId, { name: string; dot: string }> = {
  sage: { name: 'Alpine Sage', dot: '#48634B' },
  basalt: { name: 'Basalt Black', dot: '#222624' },
  glacier: { name: 'Glacier Silver', dot: '#B4BDB8' },
};

const SIZE_OPTIONS: { size: SizeLabel; price: number; scale: number }[] = [
  { size: '750 ml', price: 42, scale: 0.94 },
  { size: '950 ml', price: 48, scale: 1.0 },
  { size: '1.2 L', price: 54, scale: 1.06 },
];

const FEATURE_VIDEO_SRC = '/assets/videos/rb20-motion.mp4';
const VIDEO_DB_NAME = 'rb20-media-db';
const VIDEO_STORE_NAME = 'videos';
const VIDEO_KEY = 'feature-mp4';

function openVideoDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(VIDEO_DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(VIDEO_STORE_NAME)) {
        req.result.createObjectStore(VIDEO_STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function loadSavedFeatureVideo(): Promise<Blob | null> {
  try {
    const db = await openVideoDb();
    return await new Promise((resolve) => {
      const tx = db.transaction(VIDEO_STORE_NAME, 'readonly');
      const req = tx.objectStore(VIDEO_STORE_NAME).get(VIDEO_KEY);
      req.onsuccess = () =>
        resolve(req.result instanceof Blob ? req.result : null);
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

async function saveFeatureVideo(file: Blob): Promise<void> {
  try {
    const db = await openVideoDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(VIDEO_STORE_NAME, 'readwrite');
      tx.objectStore(VIDEO_STORE_NAME).put(file, VIDEO_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore storage quota/privacy mode errors
  }
}

export default function App() {
  // Always open in light mode regardless of browser dark-mode preference
  const [theme, setTheme] = useState<'dark' | 'light'>('light');
  const [finish, setFinish] = useState<FinishId>('sage');
  const [size, setSize] = useState<SizeLabel>('950 ml');
  const [price, setPrice] = useState<number>(48);
  const [splitPct, setSplitPct] = useState<number>(50);
  const [splitAnimate, setSplitAnimate] = useState<boolean>(false);
  const [bag, setBag] = useState<BagItem[]>([]);
  const [drawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [checkedOut, setCheckedOut] = useState<boolean>(false);
  const [orderTab, setOrderTab] = useState<'specs' | 'about'>('specs');
  const [bannerPlaying, setBannerPlaying] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? !window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : true
  );
  const [featureVideoSrc, setFeatureVideoSrc] = useState<string>(
    FEATURE_VIDEO_SRC
  );
  const [hasFeatureVideo, setHasFeatureVideo] = useState<boolean>(false);

  const heroCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const specsCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const heroStageRef = useRef<HTMLDivElement | null>(null);
  const tiltWrapRef = useRef<HTMLDivElement | null>(null);
  const shadowRef = useRef<HTMLDivElement | null>(null);
  const bentoGridRef = useRef<HTMLDivElement | null>(null);
  const compWrapRef = useRef<HTMLDivElement | null>(null);
  const featureVideoRef = useRef<HTMLVideoElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const isDraggingRef = useRef<boolean>(false);
  const checkoutTimerRef = useRef<number | null>(null);
  const selectedConfigRef = useRef<{
    finish: FinishId;
    size: SizeLabel;
    price: number;
  }>({ finish: 'sage', size: '950 ml', price: 48 });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  useEffect(() => {
    let active = true;
    loadSavedFeatureVideo().then((blob) => {
      if (!active || !blob) return;
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
      const savedUrl = URL.createObjectURL(blob);
      objectUrlRef.current = savedUrl;
      setFeatureVideoSrc(savedUrl);
      setHasFeatureVideo(true);
    });

    return () => {
      active = false;
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    const video = featureVideoRef.current;
    if (!video || !hasFeatureVideo) return;
    if (bannerPlaying) {
      video.play().catch(() => {});
    } else {
      video.pause();
    }
  }, [bannerPlaying, hasFeatureVideo, featureVideoSrc]);

  useEffect(() => {
    const prefersReduced = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches;

    const cleanupHeroGl = initHeroCanvas(heroCanvasRef.current);
    const cleanupSpecsGl = initSpecsCanvas(specsCanvasRef.current);

    let lenis: InstanceType<typeof Lenis> | null = null;
    let lenisTicker: ((time: number) => void) | null = null;
    if (!prefersReduced) {
      lenis = new Lenis({
        duration: 1.05,
        easing: (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
        smoothWheel: true,
      });
      lenis.on('scroll', ScrollTrigger.update);
      lenisTicker = (time: number) => {
        lenis?.raf(time * 1000);
      };
      gsap.ticker.add(lenisTicker);
      gsap.ticker.lagSmoothing(0);
    }

    let targetRotX = 0;
    let targetRotY = 0;
    let curRotX = 0;
    let curRotY = 0;
    let velX = 0;
    let velY = 0;
    let tiltTicker: (() => void) | null = null;

    const heroStage = heroStageRef.current;
    const onHeroMove = (e: PointerEvent) => {
      if (!heroStage) return;
      const rect = heroStage.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
      targetRotY = nx * 14;
      targetRotX = -ny * 10;
    };
    const onHeroLeave = () => {
      targetRotX = 0;
      targetRotY = 0;
    };

    if (heroStage && tiltWrapRef.current && !prefersReduced) {
      heroStage.addEventListener('pointermove', onHeroMove);
      heroStage.addEventListener('pointerleave', onHeroLeave);
      tiltTicker = () => {
        const ax = (targetRotX - curRotX) * 0.08;
        const ay = (targetRotY - curRotY) * 0.08;
        velX = (velX + ax) * 0.82;
        velY = (velY + ay) * 0.82;
        curRotX += velX;
        curRotY += velY;
        if (tiltWrapRef.current) {
          tiltWrapRef.current.style.transform = `rotateX(${curRotX.toFixed(2)}deg) rotateY(${curRotY.toFixed(2)}deg)`;
        }
        if (shadowRef.current) {
          shadowRef.current.style.transform = `translateX(${(-curRotY * 1.4).toFixed(1)}px) scale(${1 - Math.abs(curRotX) * 0.01})`;
        }
      };
      gsap.ticker.add(tiltTicker);
    }

    const gsapCtx = gsap.context(() => {
      if (prefersReduced) return;

      if (bentoGridRef.current) {
        gsap.from('.reveal-tile', {
          y: 28,
          scale: 0.96,
          opacity: 0,
          duration: 0.65,
          stagger: 0.08,
          ease: 'power3.out',
          clearProps: 'transform,opacity',
          scrollTrigger: {
            trigger: bentoGridRef.current,
            start: 'top 82%',
            once: true,
          },
        });
      }
    });

    return () => {
      if (checkoutTimerRef.current !== null) {
        window.clearTimeout(checkoutTimerRef.current);
        checkoutTimerRef.current = null;
      }
      cleanupHeroGl();
      cleanupSpecsGl();
      gsapCtx.revert();
      if (tiltTicker) gsap.ticker.remove(tiltTicker);
      if (lenisTicker) gsap.ticker.remove(lenisTicker);
      lenis?.destroy();
      heroStage?.removeEventListener('pointermove', onHeroMove);
      heroStage?.removeEventListener('pointerleave', onHeroLeave);
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && drawerOpen) {
        setDrawerOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  const updateSplit = (pct: number, animate: boolean) => {
    const clamped = Math.max(0, Math.min(100, pct));
    setSplitAnimate(animate);
    setSplitPct(clamped);
  };

  const handleCompPointerDown = (e: {
    currentTarget: HTMLDivElement;
    pointerId: number;
    clientX: number;
  }) => {
    isDraggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    updateSplit(((e.clientX - rect.left) / rect.width) * 100, false);
  };

  const handleCompPointerMove = (e: {
    currentTarget: HTMLDivElement;
    clientX: number;
  }) => {
    if (!isDraggingRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    updateSplit(((e.clientX - rect.left) / rect.width) * 100, false);
  };

  const handleCompPointerUp = () => {
    isDraggingRef.current = false;
  };

  const selectFinish = (nextFinish: FinishId) => {
    selectedConfigRef.current.finish = nextFinish;
    setFinish(nextFinish);
  };

  const selectSize = (nextSize: SizeLabel, nextPrice: number) => {
    selectedConfigRef.current.size = nextSize;
    selectedConfigRef.current.price = nextPrice;
    setSize(nextSize);
    setPrice(nextPrice);
  };

  const cancelPendingCheckout = () => {
    if (checkoutTimerRef.current !== null) {
      window.clearTimeout(checkoutTimerRef.current);
      checkoutTimerRef.current = null;
      setCheckedOut(false);
    }
  };

  const addToBag = () => {
    cancelPendingCheckout();
    const activeCfg = selectedConfigRef.current;
    setBag((prev) => {
      const idx = prev.findIndex(
        (item) =>
          item.finish === activeCfg.finish && item.size === activeCfg.size
      );
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], qty: next[idx].qty + 1 };
        return next;
      }
      return [
        ...prev,
        {
          finish: activeCfg.finish,
          size: activeCfg.size,
          price: activeCfg.price,
          qty: 1,
        },
      ];
    });
    setDrawerOpen(true);
  };

  const updateBagQty = (idx: number, delta: number) => {
    cancelPendingCheckout();
    setBag((prev) => {
      const next = [...prev];
      const updatedQty = next[idx].qty + delta;
      if (updatedQty <= 0) {
        next.splice(idx, 1);
      } else {
        next[idx] = { ...next[idx], qty: updatedQty };
      }
      return next;
    });
  };

  const handleCheckout = () => {
    if (checkedOut) return;
    if (checkoutTimerRef.current !== null) {
      window.clearTimeout(checkoutTimerRef.current);
    }
    setCheckedOut(true);
    checkoutTimerRef.current = window.setTimeout(() => {
      checkoutTimerRef.current = null;
      setBag([]);
      setCheckedOut(false);
      setDrawerOpen(false);
    }, 1100);
  };

  const totalQty = bag.reduce((sum, item) => sum + item.qty, 0);
  const totalPrice = bag.reduce((sum, item) => sum + item.price * item.qty, 0);
  const activeScale =
    SIZE_OPTIONS.find((s) => s.size === size)?.scale ?? 1.0;

  return (
    <>
      <div className="grain-overlay" aria-hidden="true" />

      <header className="site-header" id="site-header">
        <div className="container header-inner">
          <a href="#hero" className="brand-lockup" aria-label="Material Flask Home">
            <svg
              className="brand-mark"
              width="24"
              height="15"
              viewBox="0 0 28 18"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M2 16L10.5 3L16 11.5L19.5 6.5L26 16H2Z"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinejoin="round"
              />
            </svg>
            <span className="brand-wordmark">Gypsy Shop</span>
          </a>

          <nav className="header-nav" aria-label="Primary">
            <a href="#product-features" className="nav-link">
              Showcase
            </a>
            <a href="#craft" className="nav-link">
              Specs
            </a>
            <button
              type="button"
              className="icon-btn theme-toggle"
              id="theme-toggle"
              aria-label="Toggle color theme"
              title="Switch light or dark theme"
              onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
            >
              <svg
                id="theme-icon-sun"
                width="19"
                height="19"
                viewBox="0 0 256 256"
                fill="none"
                aria-hidden="true"
              >
                <circle cx="128" cy="128" r="56" stroke="currentColor" strokeWidth="18" />
                <line x1="128" y1="24" x2="128" y2="44" stroke="currentColor" strokeWidth="18" strokeLinecap="round" />
                <line x1="128" y1="212" x2="128" y2="232" stroke="currentColor" strokeWidth="18" strokeLinecap="round" />
                <line x1="24" y1="128" x2="44" y2="128" stroke="currentColor" strokeWidth="18" strokeLinecap="round" />
                <line x1="212" y1="128" x2="232" y2="128" stroke="currentColor" strokeWidth="18" strokeLinecap="round" />
                <line x1="54" y1="54" x2="68" y2="68" stroke="currentColor" strokeWidth="18" strokeLinecap="round" />
                <line x1="188" y1="188" x2="202" y2="202" stroke="currentColor" strokeWidth="18" strokeLinecap="round" />
                <line x1="54" y1="202" x2="68" y2="188" stroke="currentColor" strokeWidth="18" strokeLinecap="round" />
                <line x1="188" y1="68" x2="202" y2="54" stroke="currentColor" strokeWidth="18" strokeLinecap="round" />
              </svg>
              <svg
                id="theme-icon-moon"
                width="19"
                height="19"
                viewBox="0 0 256 256"
                fill="none"
                aria-hidden="true"
              >
                <path
                  d="M210.69 158.18A96.78 96.78 0 0 1 192 160 96.11 96.11 0 0 1 96 64a96.78 96.78 0 0 1 1.82-18.69A96.04 96.04 0 1 0 210.69 158.18Z"
                  stroke="currentColor"
                  strokeWidth="18"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
            <a
              href="https://l.kaspi.kz/shop/BisnnoQUtc61pmA"
              target="_blank"
              rel="noopener noreferrer"
              className="icon-btn bag-trigger"
              id="bag-trigger"
              aria-label="Open Kaspi shop"
              title="Kaspi Shop"
            >
              <svg
                width="19"
                height="19"
                viewBox="0 0 256 256"
                fill="none"
                aria-hidden="true"
              >
                <rect
                  x="32"
                  y="72"
                  width="192"
                  height="144"
                  rx="16"
                  stroke="currentColor"
                  strokeWidth="18"
                />
                <path
                  d="M88 72V64a40 40 0 0 1 80 0v8"
                  stroke="currentColor"
                  strokeWidth="18"
                  strokeLinecap="round"
                />
              </svg>
            </a>
          </nav>
        </div>
      </header>

      <main>
        {/* SECTION 1: Asymmetric Split Hero */}
        <section id="hero" className="hero">
          <canvas
            ref={heroCanvasRef}
            id="hero-gl-canvas"
            className="hero-canvas"
            aria-hidden="true"
          />

          <div className="container hero-grid">
            <div className="hero-copy">
              <div className="hero-eyebrow">
                <span className="hero-eyebrow-dot" aria-hidden="true" />
                Коллекционная модель F1
              </div>

              <h1 className="hero-title">Конструктор F1 Oracle Red Bull Racing RB20</h1>
              <p className="hero-sub">
                Детализированная сборная модель гоночного болида из 1 639 деталей:
                двигатель V6 с подвижными поршнями, двухступенчатая коробка передач,
                дифференциал, передняя и задняя подвеска и регулируемый спойлер.
              </p>

              <div className="hero-specs-strip">
                <div className="hero-spec-item">
                  <span className="hero-spec-val">1 639 шт</span>
                  <span className="hero-spec-lbl">деталей</span>
                </div>
                <div className="hero-spec-item">
                  <span className="hero-spec-val">63 × 24 см</span>
                  <span className="hero-spec-lbl">габариты болида</span>
                </div>
                <div className="hero-spec-item">
                  <span className="hero-spec-val">★ 5.0</span>
                  <span className="hero-spec-lbl">68 отзывов на Kaspi</span>
                </div>
              </div>

              <div className="hero-actions">
                <a href="#order" className="btn btn-primary magnetic-btn">
                  Купить — 18 262 ₸
                </a>
                <a href="#product-features" className="btn btn-ghost">
                  Обзор модели
                  <svg
                    width="17"
                    height="17"
                    viewBox="0 0 256 256"
                    fill="none"
                    aria-hidden="true"
                  >
                    <line
                      x1="64"
                      y1="64"
                      x2="192"
                      y2="192"
                      stroke="currentColor"
                      strokeWidth="20"
                      strokeLinecap="round"
                    />
                    <polyline
                      points="88 192 192 192 192 88"
                      stroke="currentColor"
                      strokeWidth="20"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </a>
              </div>
            </div>

            <div className="hero-stage" ref={heroStageRef} id="hero-stage">
              <div
                className="flask-tilt-wrap"
                ref={tiltWrapRef}
                id="flask-tilt-wrap"
              >
                <img
                  src="/assets/aistudio/42206_Prod_en-gb_8b6dff37.png"
                  alt="Конструктор F1 Oracle Red Bull Racing RB20 — модель болида в трёхчетвертном ракурсе"
                  className="flask-hero-img"
                  id="hero-flask-img"
                  data-finish={finish}
                />
              </div>
              <div className="flask-shadow" ref={shadowRef} aria-hidden="true" />
            </div>
          </div>
        </section>

        {/* Collapsible Features + MotionBannerVideo AnimationPlayer */}
        <div className="pdp-features-section" data-pdp-section="features">
          <div className="container">
            <details
              className="pdp-accordion"
              open
              onToggle={() => ScrollTrigger.refresh()}
            >
              <summary className="pdp-accordion-summary">
                <span>
                  Модель RB20, украшенная узнаваемой ливреей команды-чемпиона
                  мира Oracle Red Bull Racing, тщательно проработана, чтобы
                  процесс её сборки доставил истинное удовольствие поклонникам.
                </span>
                <svg
                  className="pdp-accordion-chevron"
                  width="20"
                  height="20"
                  viewBox="0 0 256 256"
                  fill="none"
                  aria-hidden="true"
                >
                  <polyline
                    points="48 96 128 176 208 96"
                    stroke="currentColor"
                    strokeWidth="20"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </summary>

              <section
                id="product-features"
                className="collapsible-content"
                aria-label="Особенности модели"
              >
                <div
                  className={`motion-banner-section${
                    bannerPlaying ? '' : ' is-paused'
                  }`}
                >
                  <div
                    className="motion-banner-container"
                    data-test="motion-banner"
                  >
                    <div className="motion-banner-media-wrapper">
                      <picture className="motion-banner-bg-picture">
                        <img
                          src="/assets/aistudio/42206-2025-PDP-ImageTransition-Back_44ba81da.jpg"
                          alt="Болид F1 Oracle Red Bull Racing на трассе"
                          className="motion-banner-bg-img"
                        />
                      </picture>

                      <div className="animation-player">
                        <video
                          ref={featureVideoRef}
                          data-test="video"
                          className="animation-player-video"
                          src={featureVideoSrc}
                          poster="/assets/aistudio/42206-2025-PDP-ImageTransition-Back_44ba81da.jpg"
                          loop
                          playsInline
                          autoPlay={bannerPlaying}
                          muted
                          preload="auto"
                          hidden={!hasFeatureVideo}
                          onLoadedData={() => setHasFeatureVideo(true)}
                          onError={() => setHasFeatureVideo(false)}
                        />

                        {!hasFeatureVideo && (
                          <div
                            className="animation-player-stage"
                            aria-hidden="true"
                          >
                            <img
                              src="/assets/aistudio/42206-2025-PDP-ImageTransition-Back_44ba81da.jpg"
                              alt=""
                              className="animation-player-frame animation-player-frame-1"
                            />
                            <img
                              src="/assets/aistudio/42206-2025-PDP-ImageTransition-Front_ffa4f417.jpg"
                              alt=""
                              className="animation-player-frame animation-player-frame-2"
                            />
                            <img
                              src="/assets/images/rb20-4.jpg"
                              alt=""
                              className="animation-player-frame animation-player-frame-3"
                            />
                            <div className="animation-player-speedlines" />
                          </div>
                        )}

                        <a
                          href="#order"
                          className="animation-player-click-panel"
                          aria-label="Перейти к характеристикам конструктора F1 Oracle Red Bull Racing RB20"
                        />

                        <div className="animation-player-controls">
                          <label
                            className="animation-player-toggle"
                            title="Выбрать .mp4 видео"
                            aria-label="Загрузить MP4 видео"
                          >
                            <input
                              type="file"
                              accept="video/mp4"
                              hidden
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                if (!file) return;
                                if (objectUrlRef.current) {
                                  URL.revokeObjectURL(objectUrlRef.current);
                                }
                                const nextUrl = URL.createObjectURL(file);
                                objectUrlRef.current = nextUrl;
                                setHasFeatureVideo(true);
                                setBannerPlaying(true);
                                setFeatureVideoSrc(nextUrl);
                                void saveFeatureVideo(file);
                              }}
                            />
                            <svg
                              width="16"
                              height="16"
                              viewBox="0 0 256 256"
                              fill="none"
                              aria-hidden="true"
                            >
                              <rect
                                x="24"
                                y="56"
                                width="144"
                                height="144"
                                rx="16"
                                stroke="currentColor"
                                strokeWidth="20"
                              />
                              <polygon
                                points="168 112 232 76 232 180 168 144 168 112"
                                stroke="currentColor"
                                strokeWidth="20"
                                strokeLinejoin="round"
                              />
                            </svg>
                          </label>
                          <button
                            type="button"
                            className="animation-player-toggle"
                            aria-label={
                              bannerPlaying
                                ? 'Приостановить анимацию'
                                : 'Воспроизвести анимацию'
                            }
                            aria-pressed={!bannerPlaying}
                            onClick={() => setBannerPlaying((prev) => !prev)}
                          >
                            {bannerPlaying ? (
                              <svg
                                width="16"
                                height="16"
                                viewBox="0 0 256 256"
                                fill="currentColor"
                                aria-hidden="true"
                              >
                                <rect x="64" y="48" width="44" height="160" rx="8" />
                                <rect x="148" y="48" width="44" height="160" rx="8" />
                              </svg>
                            ) : (
                              <svg
                                width="16"
                                height="16"
                                viewBox="0 0 256 256"
                                fill="currentColor"
                                aria-hidden="true"
                              >
                                <path d="M72 48.8a12 12 0 0 1 18.2-10.3l124 79.2a12 12 0 0 1 0 20.6l-124 79.2A12 12 0 0 1 72 207.2Z" />
                              </svg>
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </section>
            </details>
          </div>
        </div>

        {/* SECTION 3: Interactive Thermal Comparison Slider */}
        <section id="thermal" className="thermal-section">
          <div className="container thermal-grid">
            <div
              className="comparison-wrap"
              ref={compWrapRef}
              id="comparison-wrap"
              onPointerDown={handleCompPointerDown}
              onPointerMove={handleCompPointerMove}
              onPointerUp={handleCompPointerUp}
              onPointerCancel={handleCompPointerUp}
            >
              <div className="comparison-layer comparison-hot">
                <img
                  src="/assets/aistudio/42206-2025-PDP-ImageTransition-Back_44ba81da.jpg"
                  alt="F1 Oracle Red Bull Racing race car in motion on track"
                  className="comparison-img"
                />
              </div>

              <div
                className="comparison-layer comparison-cold"
                id="comparison-cold"
                style={{
                  clipPath: `inset(0 ${100 - splitPct}% 0 0)`,
                  transition: splitAnimate
                    ? 'clip-path 380ms var(--ease-out)'
                    : 'none',
                }}
              >
                <img
                  src="/assets/aistudio/42206-2025-PDP-ImageTransition-Front_ffa4f417.jpg"
                  alt="Конструктор F1 Oracle Red Bull Racing RB20 в профиль"
                  className="comparison-img"
                />
              </div>

              <div
                className={`comparison-handle${
                  splitPct <= 2 || splitPct >= 98 ? ' is-edge' : ''
                }`}
                id="comparison-handle"
                role="slider"
                tabIndex={0}
                aria-label="Сравнить модель конструктора и реальный болид F1"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(splitPct)}
                style={{
                  left: `clamp(22px, ${splitPct}%, calc(100% - 22px))`,
                  transition: splitAnimate
                    ? 'left 380ms var(--ease-out)'
                    : 'none',
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowLeft') updateSplit(splitPct - 8, true);
                  if (e.key === 'ArrowRight') updateSplit(splitPct + 8, true);
                }}
              >
                <div className="handle-line" />
                <div className="handle-knob">
                  <svg
                    width="19"
                    height="19"
                    viewBox="0 0 256 256"
                    fill="none"
                    aria-hidden="true"
                  >
                    <polyline
                      points="176 144 208 176 176 208"
                      stroke="currentColor"
                      strokeWidth="20"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <line
                      x1="48"
                      y1="176"
                      x2="208"
                      y2="176"
                      stroke="currentColor"
                      strokeWidth="20"
                      strokeLinecap="round"
                    />
                    <polyline
                      points="80 112 48 80 80 48"
                      stroke="currentColor"
                      strokeWidth="20"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <line
                      x1="208"
                      y1="80"
                      x2="48"
                      y2="80"
                      stroke="currentColor"
                      strokeWidth="20"
                      strokeLinecap="round"
                    />
                  </svg>
                </div>
              </div>
            </div>

            <div className="thermal-copy">
              <h2 className="section-title">От трассы F1 к модели.</h2>
              <p className="section-sub">
                Это сотрудничество с командой дизайнеров Oracle Red Bull Racing
                должно покорить сердца как поклонников конструкторов, так и
                фанатов «Формулы-1».
              </p>

              <div
                className="segmented-control"
                role="tablist"
                aria-label="Сравнение модели и болида"
              >
                <button
                  type="button"
                  role="tab"
                  className={`seg-btn${splitPct >= 98 ? ' is-active' : ''}`}
                  aria-selected={splitPct >= 98}
                  onClick={() => updateSplit(100, true)}
                >
                  Модель конструктора
                </button>
                <button
                  type="button"
                  role="tab"
                  className={`seg-btn${splitPct <= 2 ? ' is-active' : ''}`}
                  aria-selected={splitPct <= 2}
                  onClick={() => updateSplit(0, true)}
                >
                  Болид на трассе
                </button>
              </div>

              <div className="thermal-metrics">
                <div className="metric-item">
                  <span className="metric-value">1 639</span>
                  <span className="metric-label">Деталей в наборе</span>
                </div>
                <div className="metric-item">
                  <span className="metric-value">63 см</span>
                  <span className="metric-label">Длина собранного болида</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* SECTION 4: Asymmetric 3-Tile Editorial Bento */}
        <section id="craft" className="bento-section">
          <div className="container">
            <div className="section-header-stack">
              <h2 className="section-title">Engineered to endure.</h2>
            </div>

            <div className="bento-grid" ref={bentoGridRef}>
              <article className="bento-tile bento-tall reveal-tile">
                <img
                  src="/assets/images/rb20-4.jpg"
                  alt="Close-up of F1 Oracle Red Bull Racing rear suspension and engine assembly"
                  className="bento-img"
                />
                <div className="bento-footer">
                  <h3 className="bento-title">Leakproof Chug Lid</h3>
                  <p className="bento-sub">
                    Dual-threaded seal with integrated carry loop
                  </p>
                </div>
              </article>

              <article className="bento-tile bento-top reveal-tile">
                <img
                  src="/assets/images/rb20-2.jpeg"
                  alt="Top-down view of F1 Oracle Red Bull Racing front wing and livery"
                  className="bento-img"
                />
                <div className="bento-footer">
                  <h3 className="bento-title">Powder Coat</h3>
                  <p className="bento-sub">
                    Tactile matte grip that never slips wet
                  </p>
                </div>
              </article>

              <article className="bento-tile bento-bottom reveal-tile">
                <canvas
                  ref={specsCanvasRef}
                  id="specs-gl-canvas"
                  className="specs-canvas"
                  aria-hidden="true"
                />
                <div className="bento-footer bento-footer-specs">
                  <div>
                    <h3 className="bento-title">950 ml</h3>
                    <p className="bento-sub">520 g empty weight</p>
                  </div>
                  <span className="spec-badge">18/8 Steel</span>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* SECTION 5: Interactive Finish & Size Configurator + Order */}
        <section id="order" className="order-section">
          <div className="container order-grid">
            <div className="order-preview" id="order-preview">
              <div className="order-plinth" aria-hidden="true" />
              <img
                src="/assets/images/rb20-1.jpeg"
                alt="F1 Oracle Red Bull Racing constructor kit with box"
                className="order-flask-img"
                id="order-flask-img"
                data-finish={finish}
                width={1194}
                height={1080}
                style={{ transform: `scale(${activeScale})` }}
              />
            </div>

            <div className="order-panel">
              <div className="order-meta-row">
                <span className="order-badge">Technic · Сборная модель</span>
                <span className="order-rating" aria-label="Рейтинг 5 из 5, 68 отзывов">
                  <span className="order-stars" aria-hidden="true">★★★★★</span>
                  5.0 · 68 отзывов
                </span>
              </div>

              <h2 className="section-title order-product-title">
                Конструктор F1 Oracle Red Bull Racing RB20
              </h2>
              <p className="order-product-sub">
                Арт. 15653110_089261582 · Код Kaspi 141135405 · В наличии
              </p>

              <div className="order-price-row">
                <p className="order-price" id="order-price">
                  18 262 ₸
                </p>
                <span className="order-kaspi-note">
                  Kaspi Магазин · Доставка и рассрочка
                </span>
              </div>

              <div className="order-highlights">
                <div className="order-highlight-item">
                  <span className="order-highlight-val">1 639</span>
                  <span className="order-highlight-lbl">деталей</span>
                </div>
                <div className="order-highlight-item">
                  <span className="order-highlight-val">63 см</span>
                  <span className="order-highlight-lbl">длина модели</span>
                </div>
                <div className="order-highlight-item">
                  <span className="order-highlight-val">V6 + КПП</span>
                  <span className="order-highlight-lbl">рабочий привод</span>
                </div>
              </div>

              <div
                className="segmented-control order-tabs"
                role="tablist"
                aria-label="Информация о модели"
              >
                <button
                  type="button"
                  role="tab"
                  className={`seg-btn${orderTab === 'specs' ? ' is-active' : ''}`}
                  aria-selected={orderTab === 'specs'}
                  onClick={() => setOrderTab('specs')}
                >
                  Характеристики
                </button>
                <button
                  type="button"
                  role="tab"
                  className={`seg-btn${orderTab === 'about' ? ' is-active' : ''}`}
                  aria-selected={orderTab === 'about'}
                  onClick={() => setOrderTab('about')}
                >
                  О модели
                </button>
              </div>

              {orderTab === 'specs' ? (
                <div className="spec-list order-spec-list">
                  <div className="spec-row">
                    <span className="spec-key">Количество деталей</span>
                    <span className="spec-val">1 639 шт · 1 мини-фигурка</span>
                  </div>
                  <div className="spec-row">
                    <span className="spec-key">Габариты модели</span>
                    <span className="spec-val">63 × 24 × 14 см</span>
                  </div>
                  <div className="spec-row">
                    <span className="spec-key">Двигатель и трансмиссия</span>
                    <span className="spec-val">V6 с поршнями, 2-ст. КПП, дифференциал</span>
                  </div>
                  <div className="spec-row">
                    <span className="spec-key">Подвеска и руль</span>
                    <span className="spec-val">Передняя / задняя, регулируемый спойлер</span>
                  </div>
                  <div className="spec-row">
                    <span className="spec-key">Материал и возраст</span>
                    <span className="spec-val">ABS-пластик · от 14–18 лет</span>
                  </div>
                  <div className="spec-row">
                    <span className="spec-key">Размер упаковки</span>
                    <span className="spec-val">420 × 320 × 90 мм</span>
                  </div>
                </div>
              ) : (
                <div className="order-about">
                  <p>
                    Коллекционный набор Technic для сборки болида F1 Oracle
                    Red Bull Racing RB20. Модель воспроизводит ключевые
                    инженерные узлы гоночного автомобиля: переднюю и заднюю
                    подвеску, рулевое управление, широкие слики и регулируемый
                    задний спойлер.
                  </p>
                  <p>
                    Под съёмным кожухом расположен детализированный двигатель V6
                    с движущимися поршнями, соединённый с двухступенчатой
                    коробкой передач и дифференциалом. В собранном виде болид
                    достигает 63 см в длину и станет выразительным экспонатом
                    для дома, офиса или коллекции фаната Формулы-1.
                  </p>
                </div>
              )}

              <a
                href="https://l.kaspi.kz/shop/DanMYSwJoVT3VHY?sessionId=45d756ea-bfcc-4c4d-8204-d8f51f312c121796815985"
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-primary btn-full magnetic-btn"
                id="add-to-bag-btn"
              >
                <span className="btn-label" id="add-to-bag-label">
                  Купить на Kaspi.kz — 18 262 ₸
                </span>
                <svg
                  width="17"
                  height="17"
                  viewBox="0 0 256 256"
                  fill="none"
                  aria-hidden="true"
                >
                  <line
                    x1="64"
                    y1="192"
                    x2="192"
                    y2="64"
                    stroke="currentColor"
                    strokeWidth="22"
                    strokeLinecap="round"
                  />
                  <polyline
                    points="88 64 192 64 192 168"
                    stroke="currentColor"
                    strokeWidth="22"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </a>
            </div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="container footer-inner">
          <span className="footer-brand">Material</span>
          <span className="footer-tag">Built for altitude.</span>
          <span className="footer-copy">© 2026 Material</span>
        </div>
      </footer>

      {/* Slide-Over Order Bag Drawer */}
      <div
        className="drawer-backdrop"
        id="drawer-backdrop"
        hidden={!drawerOpen}
        onClick={() => setDrawerOpen(false)}
      />
      <aside
        className="bag-drawer"
        id="bag-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="drawer-title"
        hidden={!drawerOpen}
      >
        <div className="drawer-header">
          <h2 id="drawer-title" className="drawer-title">
            Bag
          </h2>
          <button
            type="button"
            className="icon-btn"
            id="drawer-close"
            aria-label="Close bag"
            onClick={() => setDrawerOpen(false)}
          >
            <svg
              width="19"
              height="19"
              viewBox="0 0 256 256"
              fill="none"
              aria-hidden="true"
            >
              <line
                x1="200"
                y1="56"
                x2="56"
                y2="200"
                stroke="currentColor"
                strokeWidth="20"
                strokeLinecap="round"
              />
              <line
                x1="200"
                y1="200"
                x2="56"
                y2="56"
                stroke="currentColor"
                strokeWidth="20"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>

        <div className="drawer-body" id="drawer-body">
          <div className="drawer-empty" id="drawer-empty" hidden={bag.length > 0}>
            <p>Your bag is empty.</p>
            <a
              href="#order"
              className="btn btn-primary btn-sm"
              id="drawer-empty-cta"
              onClick={() => setDrawerOpen(false)}
            >
              Select Flask
            </a>
          </div>

          <div className="drawer-items" id="drawer-items" hidden={bag.length === 0}>
            {bag.map((item, idx) => (
              <div key={`${item.finish}-${item.size}`} className="bag-item">
                <img
                  src="/assets/images/rb20-1.jpeg"
                  alt="F1 Oracle Red Bull Racing"
                  className="bag-item-thumb"
                  data-finish={item.finish}
                />
                <div className="bag-item-info">
                  <div className="bag-item-name">Material Flask</div>
                  <div className="bag-item-meta">
                    {FINISH_META[item.finish].name} - {item.size} (${item.price})
                  </div>
                  <div className="bag-qty-row">
                    <button
                      type="button"
                      className="qty-btn"
                      aria-label="Decrease quantity"
                      onClick={() => updateBagQty(idx, -1)}
                    >
                      -
                    </button>
                    <span className="bag-qty">{item.qty}</span>
                    <button
                      type="button"
                      className="qty-btn"
                      aria-label="Increase quantity"
                      onClick={() => updateBagQty(idx, 1)}
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="drawer-footer" id="drawer-footer" hidden={bag.length === 0}>
          <div className="drawer-total-row">
            <span>Total</span>
            <span className="drawer-total" id="drawer-total">
              ${totalPrice}
            </span>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-full"
            id="checkout-btn"
            disabled={checkedOut}
            onClick={handleCheckout}
          >
            {checkedOut ? 'Order Confirmed' : 'Checkout'}
          </button>
        </div>
      </aside>
    </>
  );
}
