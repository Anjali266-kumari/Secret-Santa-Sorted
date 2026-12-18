import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowRight,
  ArrowUpRight,
  Bell,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  Clipboard,
  Gift,
  Heart,
  LayoutDashboard,
  Link2,
  LockKeyhole,
  LogOut,
  Mail,
  Menu,
  Plus,
  RotateCcw,
  Settings,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type {
  AssignmentResponse,
  DemoUser,
  Exchange,
  GiftStatus,
  RecoveryPreview,
  Wish,
  WishlistData,
} from './model/types';
import { money, prettyDate } from './services/mock';
import {
  authService,
  FICTIONAL_PERSONAS,
  isLocalDevAuthEnabled,
  localDevAuth,
} from './services/auth';
import {
  ApiError,
  exchangeService,
  fetchDevPersonas,
  joinAsDevPersona,
  resetLocalDemoData,
} from './services/api';

const GIFT_STATUSES: GiftStatus[] = ['Not started', 'Shopping', 'Purchased', 'Sent'];
const WINTER_DEMO_UUID = '11111111-1111-4111-8111-111111111111';

interface NoticeItem {
  id: string;
  exchangeId: string;
  exchangeName: string;
  title: string;
  message: string;
  kind: 'assignment-updated' | 'draw-ready';
  versionKey: number;
  to: string;
}

type Store = {
  user: DemoUser | null;
  personas: DemoUser[];
  exchanges: Exchange[];
  loading: boolean;
  loadError: string;
  refresh: () => Promise<void>;
  refreshOne: (id: string) => Promise<Exchange | null>;
  signInDemo: (email: string, password: string) => Promise<void>;
  signUpDemo: (name: string, email: string, password: string, city?: string) => Promise<void>;
  exploreDemo: () => Promise<void>;
  switchPersona: (sub: string) => void;
  updateProfileName: (name: string) => void;
  signOut: () => void;
  resetDemo: () => Promise<void>;
  notices: NoticeItem[];
  unreadCount: number;
  markNoticesRead: () => void;
  markExchangeVersionSeen: (exchangeId: string, version: number) => void;
  toast: (s: string) => void;
  notice: string;
};

const Context = createContext<Store>(null!);
const useStore = () => useContext(Context);

function readSeenVersions(sub: string): Record<string, number> {
  try {
    const raw = window.sessionStorage.getItem(`sss_seen_versions_${sub}`);
    return raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    return {};
  }
}

function writeSeenVersions(sub: string, versions: Record<string, number>) {
  try {
    window.sessionStorage.setItem(`sss_seen_versions_${sub}`, JSON.stringify(versions));
  } catch {
    // Ignore storage errors in restricted contexts.
  }
}

function errMsg(err: unknown, fallback = 'Something went wrong.'): string {
  if (err instanceof ApiError || err instanceof Error) return err.message || fallback;
  return fallback;
}

function buildNotices(exchanges: Exchange[]): NoticeItem[] {
  const items: NoticeItem[] = [];
  for (const e of exchanges) {
    if (e.status === 'COMPLETED' || e.status === 'CANCELLED') continue;
    const v = e.myParticipant?.assignmentVersion ?? 0;
    if (e.drawn && e.myParticipant && v > 1) {
      items.push({
        id: `${e.id}-v${v}`,
        exchangeId: e.id,
        exchangeName: e.name,
        title: `Assignment updated in ${e.name}`,
        message: 'A participant dropped out and your secret recipient was reassigned.',
        kind: 'assignment-updated',
        versionKey: v,
        to: `/exchange/${e.id}/reveal`,
      });
    } else if (e.drawn && e.myParticipant && e.myParticipant.giftStatus === 'Not started') {
      items.push({
        id: `${e.id}-ready-${v}`,
        exchangeId: e.id,
        exchangeName: e.name,
        title: `The draw is ready for ${e.name}`,
        message: 'Open your reveal page to see your secret recipient.',
        kind: 'draw-ready',
        versionKey: v || 1,
        to: `/exchange/${e.id}/reveal`,
      });
    }
  }
  return items;
}

function Provider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<DemoUser | null>(() => authService.getCurrentUser());
  const [personas, setPersonas] = useState<DemoUser[]>(() =>
    isLocalDevAuthEnabled() ? localDevAuth.getPersonas() : [],
  );
  const [exchanges, setExchanges] = useState<Exchange[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState('');
  const [seenVersions, setSeenVersions] = useState<Record<string, number>>(() =>
    user ? readSeenVersions(user.sub) : {},
  );

  const syncPersonas = useCallback(async () => {
    if (!isLocalDevAuthEnabled()) return;
    try {
      const serverPersonas = await fetchDevPersonas();
      setPersonas(localDevAuth.syncServerPersonas(serverPersonas));
    } catch {
      setPersonas(localDevAuth.getPersonas());
    }
  }, []);

  useEffect(() => {
    void syncPersonas();
  }, [syncPersonas]);

  const toast = useCallback((s: string) => {
    setNotice(s);
    window.setTimeout(() => setNotice(''), 3500);
  }, []);

  const refresh = useCallback(async () => {
    if (!authService.getCurrentUser()) {
      setExchanges([]);
      setLoadError('');
      return;
    }
    setLoading(true);
    setLoadError('');
    try {
      const list = await exchangeService.list();
      setExchanges(list);
      void syncPersonas();
    } catch (err) {
      setLoadError(errMsg(err, 'Could not load exchanges from the local backend.'));
    } finally {
      setLoading(false);
    }
  }, [syncPersonas]);

  const refreshOne = useCallback(async (id: string): Promise<Exchange | null> => {
    if (!authService.getCurrentUser()) return null;
    try {
      const updated = await exchangeService.get(id);
      setExchanges((old) => {
        const exists = old.some((x) => x.id === updated.id);
        return exists ? old.map((x) => (x.id === updated.id ? updated : x)) : [updated, ...old];
      });
      return updated;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    if (user) {
      setSeenVersions(readSeenVersions(user.sub));
      void refresh();
    } else {
      setExchanges([]);
      setSeenVersions({});
    }
  }, [user, refresh]);

  const signInDemo = useCallback(async (email: string, password: string) => {
    const nextUser = await authService.signIn(email, password);
    if (isLocalDevAuthEnabled()) setPersonas(localDevAuth.getPersonas());
    setExchanges([]);
    setUser(nextUser);
  }, []);

  const signUpDemo = useCallback(
    async (name: string, email: string, password: string, city = '') => {
      const nextUser = await authService.signUp(name, email, password, city);
      if (isLocalDevAuthEnabled()) setPersonas(localDevAuth.getPersonas());
      setExchanges([]);
      setUser(nextUser);
    },
    [],
  );

  const exploreDemo = useCallback(async () => {
    if (!isLocalDevAuthEnabled()) {
      throw new Error('Development-only demo mode is disabled in production.');
    }
    const nextUser = localDevAuth.ensureDemoUser();
    setPersonas(localDevAuth.getPersonas());
    setExchanges([]);
    setUser(nextUser);
  }, []);

  const switchPersona = useCallback(
    (sub: string) => {
      if (!isLocalDevAuthEnabled()) return;
      const nextUser = localDevAuth.switchPersona(sub);
      // Immediately clear stale exchange/reveal state before loading the next user's data.
      setExchanges([]);
      setUser(nextUser);
      toast(`Switched demo user to ${nextUser.name}.`);
    },
    [toast],
  );

  const updateProfileName = useCallback((name: string) => {
    if (!isLocalDevAuthEnabled()) return;
    const updated = localDevAuth.updateDisplayName(name);
    setPersonas(localDevAuth.getPersonas());
    setUser(updated);
  }, []);

  const signOut = useCallback(() => {
    authService.signOut();
    setExchanges([]);
    setUser(null);
    setLoadError('');
  }, []);

  const resetDemo = useCallback(async () => {
    await resetLocalDemoData();
    if (user) {
      writeSeenVersions(user.sub, {});
      setSeenVersions({});
    }
    await refresh();
    toast('Demo data reset to fictional defaults.');
  }, [refresh, toast, user]);

  const notices = buildNotices(exchanges);
  const unreadCount = notices.filter(
    (n) => (seenVersions[n.exchangeId] ?? 0) < n.versionKey,
  ).length;

  const markExchangeVersionSeen = useCallback(
    (exchangeId: string, version: number) => {
      if (!user || !version) return;
      setSeenVersions((prev) => {
        if ((prev[exchangeId] ?? 0) >= version) return prev;
        const next = { ...prev, [exchangeId]: version };
        writeSeenVersions(user.sub, next);
        return next;
      });
    },
    [user],
  );

  const markNoticesRead = useCallback(() => {
    if (!user) return;
    const next = { ...seenVersions };
    for (const n of notices) {
      next[n.exchangeId] = Math.max(next[n.exchangeId] ?? 0, n.versionKey);
    }
    writeSeenVersions(user.sub, next);
    setSeenVersions(next);
  }, [notices, seenVersions, user]);

  return (
    <Context.Provider
      value={{
        user,
        personas,
        exchanges,
        loading,
        loadError,
        refresh,
        refreshOne,
        signInDemo,
        signUpDemo,
        exploreDemo,
        switchPersona,
        updateProfileName,
        signOut,
        resetDemo,
        notices,
        unreadCount,
        markNoticesRead,
        markExchangeVersionSeen,
        toast,
        notice,
      }}
    >
      {children}
      <AnimatePresence>
        {notice && (
          <motion.div
            className="toast"
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 15 }}
          >
            <CheckCircle2 size={18} />
            {notice}
          </motion.div>
        )}
      </AnimatePresence>
    </Context.Provider>
  );
}

function Brand({ light = false }: { light?: boolean }) {
  return (
    <Link className={'brand ' + (light ? 'brand-light' : '')} to="/">
      <span className="brand-icon">
        <Gift size={18} strokeWidth={1.8} />
      </span>
      <span>
        secret santa<span className="brand-dot">.</span>
        <small>SORTED</small>
      </span>
    </Link>
  );
}

function ButtonLink({ to, children, kind = 'primary' }: { to: string; children: ReactNode; kind?: string }) {
  return (
    <Link to={to} className={'btn ' + kind}>
      {children}
    </Link>
  );
}

const FOCUSABLE_SELECTOR =
  'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => el.offsetParent !== null || el === document.activeElement,
  );
}

function trapFocus(container: HTMLElement, e: KeyboardEvent) {
  if (e.key !== 'Tab') return;
  const focusables = getFocusableElements(container);
  if (focusables.length === 0) {
    e.preventDefault();
    container.focus();
    return;
  }
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  const active = document.activeElement as HTMLElement | null;
  if (e.shiftKey) {
    if (!active || !container.contains(active) || active === first || active === container) {
      e.preventDefault();
      last.focus();
    }
  } else if (!active || !container.contains(active) || active === last) {
    e.preventDefault();
    first.focus();
  }
}

function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const modalRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    const container = modalRef.current;
    if (container) {
      const focusables = getFocusableElements(container);
      (focusables[0] || container).focus();
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseRef.current();
        return;
      }
      if (modalRef.current) trapFocus(modalRef.current, e);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (previousFocus && document.contains(previousFocus)) {
        previousFocus.focus();
      }
    };
  }, []);

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div
        ref={modalRef}
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
        tabIndex={-1}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="modal-head">
          <h2 id="modal-title">{title}</h2>
          <button className="icon-button" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function Avatar({ name, index = 0 }: { name: string; index?: number }) {
  return (
    <span className={'avatar avatar-' + (index % 5)}>
      {name
        .split(' ')
        .map((x) => x[0])
        .slice(0, 2)
        .join('')}
    </span>
  );
}

function PageTitle({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="page-title">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {action}
    </div>
  );
}

function RequireDemoUser({ children }: { children: ReactNode }) {
  const { user, personas, exploreDemo, switchPersona, toast } = useStore();
  const location = useLocation();
  const navigate = useNavigate();

  if (user) return <>{children}</>;

  return (
    <div className="narrow-panel panel">
      <div className="round-icon">
        <LockKeyhole />
      </div>
      <h2>Sign in to continue</h2>
      <p>
        Choose a fictional demo persona or sign in to access your local Secret Santa exchanges.
      </p>
      {isLocalDevAuthEnabled() ? (
        <>
          <button
            className="btn primary full"
            onClick={async () => {
              await exploreDemo();
              toast('Signed in as Alex Morgan (Demo).');
            }}
          >
            Continue as Alex Morgan (Demo) <ArrowRight size={16} />
          </button>
          <div className="persona-grid">
            {personas.map((p) => (
              <button
                key={p.sub}
                type="button"
                className="persona-chip"
                onClick={() => switchPersona(p.sub)}
              >
                <b>{p.name}</b>
                <small>{p.city || 'Custom demo account'}</small>
              </button>
            ))}
          </div>
          <p className="form-hint">
            Development-only fictional authentication. Cannot be enabled in production.
          </p>
        </>
      ) : (
        <button
          className="btn primary full"
          onClick={() => navigate(`/login?redirect=${encodeURIComponent(location.pathname + location.search)}`)}
        >
          Go to login <ArrowRight size={16} />
        </button>
      )}
    </div>
  );
}

function Layout({ children }: { children: ReactNode }) {
  const { user, personas, unreadCount, switchPersona, resetDemo, toast } = useStore();
  const [menu, setMenu] = useState(false);
  const sidebarRef = useRef<HTMLElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const wasMenuOpenRef = useRef(false);
  const devEnabled = isLocalDevAuthEnabled();
  const displayName = user?.name || 'Guest';

  useEffect(() => {
    if (mainRef.current) {
      mainRef.current.inert = menu;
    }
    if (!menu) {
      if (wasMenuOpenRef.current) {
        wasMenuOpenRef.current = false;
        menuBtnRef.current?.focus();
      }
      return;
    }
    wasMenuOpenRef.current = true;
    const rafId = window.requestAnimationFrame(() => {
      closeBtnRef.current?.focus();
    });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenu(false);
        return;
      }
      if (sidebarRef.current) trapFocus(sidebarRef.current, e);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [menu]);

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      {menu && (
        <button
          type="button"
          className="sidebar-backdrop"
          aria-label="Close navigation menu"
          onClick={() => setMenu(false)}
        />
      )}
      <aside ref={sidebarRef} id="app-sidebar" className={'sidebar ' + (menu ? 'sidebar-open' : '')}>
        <div className="sidebar-head">
          <Brand />
          <button
            ref={closeBtnRef}
            type="button"
            className="icon-button sidebar-close"
            onClick={() => setMenu(false)}
            aria-label="Close navigation"
          >
            <X size={20} />
          </button>
        </div>
        <div className="side-label">WORKSPACE</div>
        <nav className="side-nav" aria-label="Primary navigation">
          <NavLink to="/dashboard" onClick={() => setMenu(false)}>
            <LayoutDashboard size={19} /> Overview
          </NavLink>
          <NavLink to="/create" onClick={() => setMenu(false)}>
            <Plus size={19} /> Create exchange
          </NavLink>
          <NavLink to="/join" onClick={() => setMenu(false)}>
            <Link2 size={19} /> Join exchange
          </NavLink>
          <div className="side-label">YOUR ACCOUNT</div>
          <NavLink to="/notifications" onClick={() => setMenu(false)}>
            <Bell size={19} /> Notifications{unreadCount > 0 ? ` (${unreadCount})` : ''}
          </NavLink>
          <NavLink to="/settings" onClick={() => setMenu(false)}>
            <Settings size={19} /> Settings
          </NavLink>
        </nav>
        <div className="sidebar-bottom">
          <div className="side-note">
            <Sparkles size={17} />
            <p>
              <b>A little magic goes a long way.</b>
              <br />
              Make someone's season brighter.
            </p>
          </div>
          <Link className="side-user" to="/settings" onClick={() => setMenu(false)}>
            <Avatar name={displayName} />
            <span>
              <b>{displayName}</b>
              <small>{devEnabled ? 'Dev demo account' : 'My account'}</small>
            </span>
            <ChevronDown size={16} />
          </Link>
        </div>
      </aside>
      <main ref={mainRef} className="app-main">
        <header className="topbar">
          <button
            ref={menuBtnRef}
            type="button"
            className="mobile-menu icon-button"
            onClick={() => setMenu(!menu)}
            aria-label="Open navigation"
            aria-expanded={menu}
            aria-controls="app-sidebar"
          >
            <Menu />
          </button>
          <div className="top-crumb">
            YOUR SPACE <span>/</span> <b>THE GOOD STUFF</b>
          </div>
          <div className="top-actions">
            {devEnabled && user ? (
              <div className="dev-bar">
                <span className="dev-pill">DEV DEMO</span>
                <select
                  aria-label="Switch fictional demo user"
                  className="dev-select"
                  value={user.sub}
                  onChange={(e) => {
                    if (e.target.value) switchPersona(e.target.value);
                  }}
                >
                  {!personas.some((p) => p.sub === user.sub) && (
                    <option value={user.sub}>{user.name} (custom)</option>
                  )}
                  {personas.map((p) => (
                    <option key={p.sub} value={p.sub}>
                      {p.name}
                      {FICTIONAL_PERSONAS.some((b) => b.sub === p.sub) ? '' : ' (custom)'}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  className="btn outline small"
                  onClick={() => {
                    void resetDemo().catch((err) => toast(errMsg(err)));
                  }}
                  title="Reset DynamoDB Local demo data"
                >
                  <RotateCcw size={13} /> Reset demo
                </button>
              </div>
            ) : (
              <span>Making spirits bright, together.</span>
            )}
            <Link to="/notifications" className="icon-button bell" aria-label="Notifications">
              <Bell size={19} />
              {unreadCount > 0 && <i />}
            </Link>
            <button
              className="top-avatar"
              onClick={() => toast(`Signed in as ${displayName} (fictional dev account).`)}
              aria-label="Demo account"
            >
              <Avatar name={displayName} />
            </button>
          </div>
        </header>
        <div id="main-content" className="content" tabIndex={-1}>
          <RequireDemoUser>{children}</RequireDemoUser>
        </div>
      </main>
    </div>
  );
}

function Landing() {
  return (
    <div className="landing">
      <a className="skip-link" href="#landing-main">
        Skip to content
      </a>
      <header className="landing-nav">
        <Brand />
        <nav aria-label="Landing navigation">
          <a href="#how">How it works</a>
          <a href="#features">Why Sorted</a>
          <Link to="/login">Log in</Link>
          <ButtonLink to="/signup">
            Get started <ArrowRight size={16} />
          </ButtonLink>
        </nav>
      </header>
      <main id="landing-main" tabIndex={-1}>
      <section className="hero">
        <div className="hero-copy">
          <div className="hero-kicker">
            <span /> A LITTLE MAGIC, MADE SIMPLE
          </div>
          <h1>
            Thoughtful giving,
            <br />
            <em>beautifully</em> sorted.
          </h1>
          <p>
            Bring your favorite people together, wherever they are. We’ll take care of the details;
            you make the season memorable.
          </p>
          <div className="hero-buttons">
            <ButtonLink to="/create">
              Create an exchange <ArrowRight size={17} />
            </ButtonLink>
            <ButtonLink to="/join" kind="outline">
              Join an exchange
            </ButtonLink>
          </div>
          <div className="hero-foot">
            <div className="avatar-stack">
              <Avatar name="Sophie Chen" />
              <Avatar name="Maya Patel" index={1} />
              <Avatar name="James Wilson" index={2} />
            </div>
            <span>
              <strong>Made for moments that matter</strong>
              <br />A little joy goes a long way.
            </span>
          </div>
        </div>
        <div className="hero-image">
          <div className="hero-image-label">
            <span>THE SEASON OF GIVING</span>
            <b>
              Make it
              <br />
              <i>meaningful.</i>
            </b>
          </div>
          <div className="image-number">01 / 03</div>
        </div>
        <div className="hero-side">
          THE MOST WONDERFUL TIME OF THE YEAR <span>✳</span>
        </div>
      </section>
      <div className="marquee">
        <span>LESS PLANNING, MORE MAGIC</span>
        <i>✳</i>
        <span>FOR FRIENDS NEAR & FAR</span>
        <i>✳</i>
        <span>THOUGHTFUL BY DESIGN</span>
        <i>✳</i>
        <span>GIVE A LITTLE JOY</span>
      </div>
      <section className="landing-section how" id="how">
        <div>
          <div className="eyebrow">THE LITTLE DETAILS</div>
          <h2>
            All the joy.
            <br />
            <em>None of the juggling.</em>
          </h2>
          <p>
            From the first invitation to the final surprise, we make getting together feel
            wonderfully simple.
          </p>
          <Link to="/signup" className="text-link">
            Let’s get started <ArrowRight size={16} />
          </Link>
        </div>
        <div className="steps">
          {[
            ['01', 'Gather your people', 'Create an exchange, set a budget, and invite everyone in.'],
            ['02', 'Make a little wishlist', 'Share a few things you love, just for your secret Santa.'],
            ['03', 'Let the magic happen', 'We’ll take care of the draw. All that’s left is the giving.'],
          ].map(([n, t, d]) => (
            <div className="step" key={n}>
              <span>{n}</span>
              <div>
                <h3>{t}</h3>
                <p>{d}</p>
              </div>
              <ArrowUpRight size={18} />
            </div>
          ))}
        </div>
      </section>
      <section className="feature-banner" id="features">
        <div>
          <div className="eyebrow light">A BETTER WAY TO GIVE</div>
          <h2>
            Good surprises start
            <br />
            <em>with good planning.</em>
          </h2>
          <p>
            Private wishlists, thoughtful restrictions, and a little help when plans change.
            Everything you need, wrapped up in one place.
          </p>
          <ButtonLink to="/signup" kind="cream">
            Start your exchange <ArrowRight size={17} />
          </ButtonLink>
        </div>
        <div className="feature-list">
          <div>
            <LockKeyhole />
            <span>
              <b>Secrets stay secret</b>
              <small>Everyone only sees what they need to.</small>
            </span>
          </div>
          <div>
            <Heart />
            <span>
              <b>Gifts they’ll actually love</b>
              <small>Wishlists make thoughtful giving easy.</small>
            </span>
          </div>
          <div>
            <ShieldCheck />
            <span>
              <b>Plans change. We’ve got you.</b>
              <small>Handle dropouts without spoiling the fun.</small>
            </span>
          </div>
        </div>
      </section>
      <footer className="landing-footer">
        <Brand />
        <p>Made for giving, wherever you are.</p>
        <span>© 2026 Secret Santa, Sorted.</span>
      </footer>
      </main>
    </div>
  );
}

function Auth({ signup = false }: { signup?: boolean }) {
  const nav = useNavigate();
  const { signInDemo, signUpDemo, exploreDemo, switchPersona, toast } = useStore();
  const [error, setError] = useState('');
  const devEnabled = isLocalDevAuthEnabled();

  return (
    <div className="auth-layout">
      <div className="auth-left">
        <Brand />
        <div className="auth-form">
          <Link className="back" to="/">
            <ChevronLeft size={16} /> Back to home
          </Link>
          <div className="eyebrow">A LITTLE HOLIDAY MAGIC</div>
          <h1>{signup ? 'Come on in.' : 'Welcome back.'}</h1>
          <p>
            {signup
              ? 'Create your fictional demo account and get the good stuff started.'
              : 'Your people and your presents are waiting.'}
          </p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setError('');
              const f = new FormData(e.currentTarget);
              try {
                if (signup) {
                  await signUpDemo(
                    String(f.get('name')),
                    String(f.get('email')),
                    String(f.get('password')),
                    String(f.get('city') || ''),
                  );
                } else {
                  await signInDemo(String(f.get('email')), String(f.get('password')));
                }
                toast('Welcome to your local demo workspace.');
                nav('/dashboard');
              } catch (err) {
                setError(errMsg(err));
              }
            }}
          >
            {signup && (
              <>
                <label>
                  Full name
                  <input name="name" placeholder="Your name" required />
                </label>
                <label>
                  City <span className="optional">OPTIONAL</span>
                  <input name="city" placeholder="e.g. Brooklyn, NY" />
                </label>
              </>
            )}
            <label>
              Email address
              <input name="email" type="email" placeholder="alex@example.com" required />
            </label>
            <label>
              Password
              <input
                name="password"
                type="password"
                minLength={6}
                placeholder="At least 6 characters"
                required
              />
            </label>
            <p className="form-hint">
              {devEnabled
                ? 'Development-only demo auth: fictional users only, not enabled in production.'
                : 'Production Cognito authentication is required.'}
            </p>
            {error && <div className="error">{error}</div>}
            <button className="btn primary full">
              {signup ? 'Create account' : 'Log in'} <ArrowRight size={17} />
            </button>
          </form>
          <p className="auth-switch">
            {signup ? 'Already part of the fun?' : 'New around here?'}{' '}
            <Link to={signup ? '/login' : '/signup'}>
              {signup ? 'Log in' : 'Create an account'}
            </Link>
          </p>
          {devEnabled && (
            <>
              <button
                type="button"
                className="text-link muted-link button-link"
                onClick={async () => {
                  try {
                    await exploreDemo();
                    nav('/dashboard');
                  } catch (err) {
                    setError(errMsg(err));
                  }
                }}
              >
                Explore the demo instead <ArrowRight size={15} />
              </button>
              <div className="persona-grid">
                {FICTIONAL_PERSONAS.slice(0, 4).map((p) => (
                  <button
                    key={p.sub}
                    type="button"
                    className="persona-chip"
                    onClick={() => {
                      switchPersona(p.sub);
                      nav('/dashboard');
                    }}
                  >
                    <b>{p.name}</b>
                    <small>{p.email}</small>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
      <div className="auth-image">
        <div>
          <span>THE BEST GIFTS ARE THE THOUGHTFUL ONES.</span>
          <h2>
            A little joy,
            <br />
            <em>wherever you are.</em>
          </h2>
        </div>
      </div>
    </div>
  );
}

function Dashboard() {
  const { exchanges, user, loading, loadError, refresh, notices } = useStore();
  const active = exchanges.filter((e) => e.status === 'OPEN' || e.status === 'DRAWN');
  const completed = exchanges.filter((e) => e.status === 'COMPLETED' || e.status === 'CANCELLED');
  const assignmentAlerts = notices.filter((n) => n.kind === 'assignment-updated');

  return (
    <>
      <Link className="back" to="/">
        <ChevronLeft size={16} /> Back to home
      </Link>
      <div className="dashboard-heading">
        <div>
          <div className="eyebrow">YOUR HOLIDAY HOME</div>
          <h1>
            Good to see you, {(user?.name || 'Friend').split(' ')[0]}
            <span className="heading-dot">.</span>
          </h1>
          <p>Let’s make the season a little more meaningful.</p>
        </div>
        <ButtonLink to="/create">
          <Plus size={17} /> Create exchange
        </ButtonLink>
      </div>
      {assignmentAlerts.map((alert) => (
        <div className="info" key={alert.id}>
          <b>{alert.title}:</b> {alert.message}{' '}
          <Link to={alert.to} className="text-link">
            View updated recipient <ArrowRight size={14} />
          </Link>
        </div>
      ))}
      {loadError && (
        <div className="error">
          {loadError}{' '}
          <button type="button" className="btn outline small" onClick={() => void refresh()}>
            Retry
          </button>
        </div>
      )}
      <div className="welcome-banner">
        <div className="welcome-copy">
          <div className="welcome-kicker">
            <Sparkles size={14} /> THE JOY IS IN THE GIVING
          </div>
          <h2>
            Good people.
            <br />
            <em>Great surprises.</em>
          </h2>
          <p>All your exchanges, wishlists, and little moments of magic, in one place.</p>
          <Link to="/join">
            Have an invite link or UUID? <b>Join an exchange</b> <ArrowRight size={15} />
          </Link>
        </div>
        <div className="banner-image" />
        <div className="banner-star">✳</div>
      </div>
      <div className="section-heading">
        <div>
          <div className="eyebrow">LET THE FESTIVITIES BEGIN</div>
          <h2>
            Your exchanges <span>{String(active.length).padStart(2, '0')}</span>
          </h2>
        </div>
        <Link className="text-link" to="/create">
          Create new <Plus size={15} />
        </Link>
      </div>
      {loading && !exchanges.length ? (
        <div className="panel empty">
          <p>Loading your exchanges…</p>
        </div>
      ) : (
        <div className="exchange-grid">
          {active.map((e, i) => (
            <ExchangeCard e={e} index={i} key={e.id} />
          ))}
          <Link to="/create" className="new-exchange">
            <span>
              <Plus size={22} />
            </span>
            <b>Start something special</b>
            <p>Bring your favorite people together.</p>
            <strong>
              Create an exchange <ArrowRight size={15} />
            </strong>
          </Link>
        </div>
      )}
      <div className="section-heading completed-heading">
        <div>
          <div className="eyebrow">A LITTLE NOSTALGIA</div>
          <h2>Past exchanges</h2>
        </div>
      </div>
      {completed.length ? (
        completed.map((e) => (
          <Link className="past-row" key={e.id} to={`/exchange/${e.id}`}>
            <div className="past-icon">
              <Gift size={19} />
            </div>
            <div>
              <b>{e.name}</b>
              <small>
                {prettyDate(e.date)} · {e.participants.length} participants
              </small>
            </div>
            <span>{e.status === 'CANCELLED' ? 'Cancelled' : 'Completed'}</span>
            <ArrowUpRight size={18} />
          </Link>
        ))
      ) : (
        <div className="empty">No past exchanges just yet.</div>
      )}
    </>
  );
}

function ExchangeCard({ e, index }: { e: Exchange; index: number }) {
  const joined = e.participants.filter((p) => p.joined);
  return (
    <Link to={`/exchange/${e.id}`} className="exchange-card">
      <div className={'card-art art-' + (index % 3)}>
        <div className="card-art-top">
          <span>{e.role === 'organiser' ? 'YOU’RE ORGANISING' : 'YOU’RE PARTICIPATING'}</span>
          <ArrowUpRight size={18} />
        </div>
        <div className="art-symbol">✳</div>
        <div className="art-caption">
          {index % 2 ? 'A LITTLE SOMETHING FOR EVERYONE' : 'THE MOST WONDERFUL TIME'}
        </div>
      </div>
      <div className="card-content">
        <div className="card-title">
          <div>
            <h3>{e.name}</h3>
            <p>{e.description}</p>
          </div>
        </div>
        <div className="card-meta">
          <span>
            <CalendarDays size={15} /> {prettyDate(e.date)}
          </span>
          <span>
            <Gift size={15} /> {money(e.budget, e.currency)} budget
          </span>
        </div>
        <div className="card-bottom">
          <div className="avatar-stack">
            {joined.slice(0, 4).map((p, i) => (
              <Avatar key={p.id} name={p.name} index={i} />
            ))}
            {joined.length > 4 && (
              <span className="avatar avatar-count">+{joined.length - 4}</span>
            )}
          </div>
          <span className={'status ' + (e.drawn ? 'ready' : 'planning')}>
            <i />
            {e.drawn ? 'Draw complete' : 'Planning'}
          </span>
        </div>
      </div>
    </Link>
  );
}

function ExchangeForm() {
  const nav = useNavigate();
  const { refresh, toast, user } = useStore();
  const [error, setError] = useState('');
  const [participate, setParticipate] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  return (
    <>
      <Link className="back" to="/dashboard">
        <ChevronLeft size={16} /> Back to overview
      </Link>
      <PageTitle
        eyebrow="LET’S MAKE IT HAPPEN"
        title="Create an exchange"
        description="A few little details and you’re on your way to something special."
      />
      <div className="form-layout">
        <form
          className="panel form-panel"
          onSubmit={async (ev) => {
            ev.preventDefault();
            setError('');
            const f = new FormData(ev.currentTarget);
            const date = String(f.get('date'));
            const deadline = String(f.get('deadline'));
            const today = new Date().toISOString().slice(0, 10);
            if (deadline < today) {
              setError('The joining deadline must be today or later.');
              return;
            }
            if (deadline > date) {
              setError('The joining deadline must be on or before the exchange date.');
              return;
            }
            setSubmitting(true);
            try {
              const created = await exchangeService.create({
                name: String(f.get('name')),
                description: String(f.get('description') || ''),
                budget: Number(f.get('budget')),
                currency: String(f.get('currency')),
                date,
                deadline,
                participate,
                participantName: user?.name || 'Santa',
                city: participate ? String(f.get('city') || '') : '',
              });
              await refresh();
              toast('Your exchange is ready to set up.');
              nav(`/exchange/${created.id}`);
            } catch (err) {
              setError(errMsg(err));
            } finally {
              setSubmitting(false);
            }
          }}
        >
          <h3>The essentials</h3>
          <p className="panel-sub">Let’s start with the basics. You can always make plans together.</p>
          <label>
            Exchange name <span>*</span>
            <input name="name" required maxLength={100} placeholder="e.g. The Winter Circle" />
          </label>
          <label>
            Description <span className="optional">OPTIONAL</span>
            <textarea
              name="description"
              maxLength={500}
              placeholder="What makes this exchange special?"
              rows={3}
            />
          </label>
          <div className="form-row">
            <label>
              Gift budget <span>*</span>
              <input name="budget" type="number" min="1" step="0.01" required placeholder="50" />
            </label>
            <label>
              Currency
              <select name="currency" defaultValue="USD">
                <option value="USD">USD ($)</option>
                <option value="INR">INR (₹)</option>
                <option value="GBP">GBP (£)</option>
                <option value="EUR">EUR (€)</option>
              </select>
            </label>
          </div>
          <div className="form-row">
            <label>
              Exchange date <span>*</span>
              <input name="date" type="date" required />
            </label>
            <label>
              Joining deadline <span>*</span>
              <input name="deadline" type="date" required />
            </label>
          </div>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={participate}
              onChange={(e) => setParticipate(e.target.checked)}
            />
            I’m participating in this exchange
          </label>
          {participate && (
            <label>
              Your city <span className="optional">OPTIONAL</span>
              <input
                name="city"
                maxLength={80}
                defaultValue={user?.city || ''}
                placeholder="e.g. Brooklyn, NY"
              />
            </label>
          )}
          {error && <div className="error">{error}</div>}
          <button className="btn primary" disabled={submitting}>
            {submitting ? 'Creating…' : 'Create exchange'} <ArrowRight size={16} />
          </button>
        </form>
        <aside className="tip-panel">
          <Sparkles size={20} />
          <h3>A little tip</h3>
          <p>Choose a budget that feels comfortable for everyone. Thoughtfulness is what counts.</p>
          <div className="tip-line" />
          <b>What happens next?</b>
          <p>
            Share the UUID invitation link, set any restrictions, and run the draw when everyone is
            ready. Uncheck participation if you want to organise without drawing a gift.
          </p>
        </aside>
      </div>
    </>
  );
}

function Join() {
  const nav = useNavigate();
  const { user, refresh, toast } = useStore();
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  return (
    <>
      <Link className="back" to="/dashboard">
        <ChevronLeft size={16} /> Back to overview
      </Link>
      <PageTitle
        eyebrow="YOU’RE INVITED"
        title="Join the good stuff."
        description="Got an invitation link or UUID code? Your exchange is just a click away."
      />
      <div className="narrow-panel panel">
        <div className="round-icon">
          <Link2 />
        </div>
        <h2>Join an exchange</h2>
        <p>Paste the invitation UUID or full invitation link shared by your organiser.</p>
        <form
          onSubmit={async (ev) => {
            ev.preventDefault();
            setError('');
            const f = new FormData(ev.currentTarget);
            const rawCode = String(f.get('code') || '');
            const name = String(f.get('name') || user?.name || '');
            const city = String(f.get('city') || '');
            setSubmitting(true);
            try {
              const joined = await exchangeService.join(rawCode, { name, city });
              await refresh();
              toast('You have joined the exchange. Welcome in!');
              nav(`/exchange/${joined.id}`);
            } catch (err) {
              setError(errMsg(err));
            } finally {
              setSubmitting(false);
            }
          }}
        >
          <label>
            Invitation UUID or link
            <input
              name="code"
              placeholder="e.g. 11111111-1111-4111-8111-111111111111"
              defaultValue={new URLSearchParams(window.location.search).get('code') || ''}
              required
            />
          </label>
          <label>
            Your display name
            <input name="name" defaultValue={user?.name || ''} maxLength={80} required />
          </label>
          <label>
            Your city <span className="optional">OPTIONAL</span>
            <input name="city" defaultValue={user?.city || ''} maxLength={80} placeholder="City" />
          </label>
          {error && <div className="error">{error}</div>}
          <button className="btn primary full" disabled={submitting}>
            {submitting ? 'Joining…' : 'Join exchange'} <ArrowRight size={16} />
          </button>
        </form>
        {isLocalDevAuthEnabled() && (
          <div className="demo-hint">
            TRY DEMO UUID <b>{WINTER_DEMO_UUID}</b>
          </div>
        )}
      </div>
    </>
  );
}

function useExchange() {
  const { id } = useParams();
  const store = useStore();
  const cached = store.exchanges.find((e) => e.id === id);
  const [fetched, setFetched] = useState<Exchange | null>(null);
  const [fetching, setFetching] = useState(!cached);

  useEffect(() => {
    let active = true;
    setFetched(null);
    if (!id || !store.user) {
      setFetching(false);
      return;
    }
    setFetching(true);
    store.refreshOne(id).then((res) => {
      if (!active) return;
      setFetched(res);
      setFetching(false);
    });
    return () => {
      active = false;
    };
  }, [id, store.user?.sub, store.refreshOne]);

  return { e: cached || fetched || undefined, fetching, ...store };
}

function Missing() {
  return (
    <div className="empty">
      <h2>We couldn’t find that exchange.</h2>
      <p>You may not be a participant, or it has been removed or reset.</p>
      <ButtonLink to="/dashboard">Back to overview</ButtonLink>
    </div>
  );
}

function Exchange() {
  const { e, fetching, user, personas, refresh, refreshOne, toast } = useExchange();
  const [modal, setModal] = useState<'invite' | 'draw' | 'remove' | 'leave' | null>(null);
  const [selected, setSelected] = useState('');
  const [devPersonaSub, setDevPersonaSub] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (fetching && !e) {
    return (
      <div className="panel empty">
        <p>Loading exchange…</p>
      </div>
    );
  }
  if (!e) return <Missing />;

  const active = e.participants.filter((p) => p.joined);
  const complete = active.filter((p) => p.wishlistReady).length;
  const inviteLink = `${window.location.origin}/join?code=${e.code}`;
  const availableDevPersonas = personas.filter(
    (p) => !active.some((m) => m.id === p.sub),
  );
  const assignmentChanged = e.drawn && (e.myParticipant?.assignmentVersion ?? 0) > 1;

  function copy() {
    navigator.clipboard
      ?.writeText(inviteLink)
      .then(() => toast('Invitation link copied.'))
      .catch(() => toast(`Invitation UUID: ${e!.code}`));
  }

  async function draw() {
    setBusy(true);
    setError('');
    try {
      await exchangeService.runDraw(e!.id);
      await refresh();
      await refreshOne(e!.id);
      setModal(null);
      toast('The draw is complete. Assignments remain private.');
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Link className="back" to="/dashboard">
        <ChevronLeft size={16} /> All exchanges
      </Link>
      <PageTitle
        eyebrow={e.role === 'organiser' ? 'ORGANISER’S SPACE' : 'YOUR EXCHANGE'}
        title={e.name}
        description={e.description}
        action={
          <div className="title-actions">
            <button className="btn outline" onClick={() => setModal('invite')}>
              <Link2 size={16} /> Invite people
            </button>
            {e.role === 'organiser' && !e.drawn && e.status === 'OPEN' && (
              <button
                className="btn primary"
                onClick={() => {
                  setError('');
                  setModal('draw');
                }}
              >
                <Sparkles size={16} /> Run the draw
              </button>
            )}
          </div>
        }
      />
      {assignmentChanged && (
        <div className="info">
          <b>Your secret assignment was updated</b> after a participant dropped out.{' '}
          <Link to={`/exchange/${e.id}/reveal`} className="text-link">
            Reveal updated recipient <ArrowRight size={14} />
          </Link>
        </div>
      )}
      <div className="event-summary">
        <div>
          <span>EXCHANGE DATE</span>
          <b>
            <CalendarDays size={17} /> {prettyDate(e.date)}
          </b>
        </div>
        <div>
          <span>GIFT BUDGET</span>
          <b>
            <Gift size={17} /> {money(e.budget, e.currency)}
          </b>
        </div>
        <div>
          <span>JOINING DEADLINE</span>
          <b>{prettyDate(e.deadline)}</b>
        </div>
        <div>
          <span>DRAW STATUS</span>
          <b className="summary-status">
            <i /> {e.drawn ? 'Complete' : 'Not drawn yet'}
          </b>
        </div>
      </div>
      <div className="exchange-layout">
        <div>
          <div className="section-heading inside">
            <div>
              <div className="eyebrow">THE PEOPLE THAT MAKE IT SPECIAL</div>
              <h2>
                Participants <span>{String(active.length).padStart(2, '0')}</span>
              </h2>
            </div>
            {e.role === 'organiser' && e.status === 'OPEN' && (
              <button className="text-link button-link" onClick={() => setModal('invite')}>
                Invite someone <Plus size={15} />
              </button>
            )}
          </div>
          <div className="panel participants">
            <div className="table-head">
              <span>NAME</span>
              <span>WISHLIST</span>
              <span>STATUS</span>
              <span />
            </div>
            {e.participants.length ? (
              e.participants.map((p, i) => (
                <div className="participant-row" key={p.id}>
                  <div className="person">
                    <Avatar name={p.name} index={i} />
                    <span>
                      <b>
                        {p.name}
                        {p.id === user?.sub ? ' (you)' : ''}
                      </b>
                      <small>{p.city || 'No city listed'}</small>
                    </span>
                  </div>
                  <span className="row-muted">{p.wishlistReady ? 'Ready' : 'Not added'}</span>
                  <span className={'status ' + (p.joined ? 'ready' : 'planning')}>
                    <i />
                    {p.joined ? 'Joined' : 'Invited'}
                  </span>
                  {e.role === 'organiser' && p.id !== user?.sub && !e.drawn && e.status === 'OPEN' ? (
                    <button
                      className="icon-button"
                      aria-label={`Remove ${p.name}`}
                      onClick={() => {
                        setSelected(p.id);
                        setError('');
                        setModal('remove');
                      }}
                    >
                      <Trash2 size={16} />
                    </button>
                  ) : (
                    <span />
                  )}
                </div>
              ))
            ) : (
              <div className="empty">
                <p>No participants have joined yet. Share your invitation link!</p>
              </div>
            )}
          </div>
          <div className="section-heading inside">
            <div>
              <div className="eyebrow">MAKE IT PERSONAL</div>
              <h2>Your wishlist</h2>
            </div>
            {e.myParticipant && (
              <Link className="text-link" to={`/exchange/${e.id}/wishlist`}>
                Edit wishlist <ArrowRight size={15} />
              </Link>
            )}
          </div>
          {e.myParticipant ? (
            <div className="wishlist-preview panel">
              <div className="round-icon">
                <Heart size={19} />
              </div>
              <div>
                <b>A little hint goes a long way</b>
                <p>
                  {e.myParticipant.wishlistReady
                    ? 'Your wishlist is saved. Only your assigned Santa can see it.'
                    : 'Add a few gift ideas so your assigned Santa knows what you love.'}
                </p>
              </div>
              <Link
                to={`/exchange/${e.id}/wishlist`}
                className="icon-button"
                aria-label="Edit wishlist"
              >
                <ArrowUpRight size={19} />
              </Link>
            </div>
          ) : (
            <div className="wishlist-preview panel">
              <div className="round-icon">
                <ShieldCheck size={19} />
              </div>
              <div>
                <b>Organiser-only mode</b>
                <p>You created this exchange without participating in the gift draw.</p>
              </div>
            </div>
          )}
        </div>
        <aside className="exchange-aside">
          <div className="panel progress-panel">
            <div className="eyebrow">A LITTLE PROGRESS</div>
            <h3>Getting ready</h3>
            <div className="progress-line">
              <span>Wishlists added</span>
              <b>
                {complete} of {active.length}
              </b>
            </div>
            <div className="progress-track">
              <div style={{ width: `${active.length ? (complete / active.length) * 100 : 0}%` }} />
            </div>
            <p>Encourage everyone to add a few things they love.</p>
          </div>
          <div className="quick-links">
            <div className="eyebrow">THE DETAILS</div>
            {e.role === 'organiser' && (
              <>
                <Link to={`/exchange/${e.id}/restrictions`}>
                  <span>
                    <LockKeyhole size={18} /> Restricted pairs
                  </span>
                  <ArrowUpRight size={17} />
                </Link>
                <Link to={`/exchange/${e.id}/recovery`}>
                  <span>
                    <Users size={18} /> Dropout recovery
                  </span>
                  <ArrowUpRight size={17} />
                </Link>
              </>
            )}
            {e.myParticipant && (
              <>
                <Link to={`/exchange/${e.id}/reveal`}>
                  <span>
                    <Gift size={18} /> My secret recipient
                  </span>
                  <ArrowUpRight size={17} />
                </Link>
                <Link to={`/exchange/${e.id}/wishlist`}>
                  <span>
                    <Heart size={18} /> My wishlist
                  </span>
                  <ArrowUpRight size={17} />
                </Link>
                {e.role === 'participant' && (e.status === 'OPEN' || e.status === 'DRAWN') && (
                  <button
                    type="button"
                    className="text-link button-link"
                    style={{ padding: '15px 0' }}
                    onClick={() => {
                      setError('');
                      setModal('leave');
                    }}
                  >
                    <LogOut size={16} /> Leave exchange
                  </button>
                )}
              </>
            )}
          </div>
          <div className="side-quote">
            “The best way to spread holiday cheer is a little thoughtfulness.” <span>✳</span>
          </div>
        </aside>
      </div>
      {modal === 'invite' && (
        <Modal title="Invite your people" onClose={() => setModal(null)}>
          <p>Share this invitation UUID or link with the people you’d love to include.</p>
          <div className="copy-box">
            <span>{e.code}</span>
            <button className="btn outline small" onClick={copy}>
              <Clipboard size={15} /> Copy link
            </button>
          </div>
          <p className="form-hint">
            Anyone signed in can join using this link before {prettyDate(e.deadline)}.
          </p>
          {isLocalDevAuthEnabled() &&
            e.role === 'organiser' &&
            e.status === 'OPEN' &&
            availableDevPersonas.length > 0 && (
              <form
                onSubmit={async (ev) => {
                  ev.preventDefault();
                  const persona = availableDevPersonas.find((p) => p.sub === devPersonaSub);
                  if (!persona) return;
                  setBusy(true);
                  setError('');
                  try {
                    await joinAsDevPersona(e.id, persona);
                    await refreshOne(e.id);
                    setDevPersonaSub('');
                    setModal(null);
                    toast(`${persona.name} joined via local dev API.`);
                  } catch (err) {
                    setError(errMsg(err));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <div className="divider" />
                <h3>Quick-join a fictional persona (Dev)</h3>
                <p className="form-hint">
                  Calls the real join endpoint as a fictional participant for local testing.
                </p>
                <label>
                  Fictional participant
                  <select
                    value={devPersonaSub}
                    onChange={(ev) => setDevPersonaSub(ev.target.value)}
                    required
                  >
                    <option value="">Select a fictional person</option>
                    {availableDevPersonas.map((p) => (
                      <option key={p.sub} value={p.sub}>
                        {p.name} ({p.city})
                      </option>
                    ))}
                  </select>
                </label>
                {error && <div className="error">{error}</div>}
                <button className="btn primary full" disabled={busy || !devPersonaSub}>
                  <Plus size={16} /> Join as persona
                </button>
              </form>
            )}
        </Modal>
      )}
      {modal === 'draw' && (
        <Modal
          title="Ready for a little magic?"
          onClose={() => {
            setModal(null);
            setError('');
          }}
        >
          <p>
            The draw will assign each joined participant one recipient, while respecting your
            restricted pairs. Assignments stay private on the server.
          </p>
          {error && <div className="error">{error}</div>}
          <div className="modal-actions">
            <button className="btn outline" onClick={() => setModal(null)}>
              Not yet
            </button>
            <button className="btn primary" disabled={busy} onClick={() => void draw()}>
              {busy ? 'Running draw…' : 'Run the draw'} <Sparkles size={16} />
            </button>
          </div>
        </Modal>
      )}
      {modal === 'remove' && (
        <Modal title="Remove participant?" onClose={() => setModal(null)}>
          <p>This person will be removed from the exchange and any associated restrictions.</p>
          {error && <div className="error">{error}</div>}
          <div className="modal-actions">
            <button className="btn outline" onClick={() => setModal(null)}>
              Cancel
            </button>
            <button
              className="btn danger"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError('');
                try {
                  await exchangeService.confirmDropout(e.id, selected);
                  await refreshOne(e.id);
                  setModal(null);
                  toast('Participant removed.');
                } catch (err) {
                  setError(errMsg(err));
                } finally {
                  setBusy(false);
                }
              }}
            >
              Remove participant
            </button>
          </div>
        </Modal>
      )}
      {modal === 'leave' && (
        <Modal title="Leave this exchange?" onClose={() => setModal(null)}>
          <p>
            {e.drawn
              ? 'Leaving after the draw triggers minimum-change recovery for the remaining participants.'
              : 'You will be removed from this exchange before the draw.'}
          </p>
          {error && <div className="error">{error}</div>}
          <div className="modal-actions">
            <button className="btn outline" onClick={() => setModal(null)}>
              Cancel
            </button>
            <button
              className="btn danger"
              disabled={busy}
              onClick={async () => {
                if (!user) return;
                setBusy(true);
                setError('');
                try {
                  await exchangeService.confirmDropout(
                    e.id,
                    user.sub,
                    e.drawn ? e.version : undefined,
                  );
                  await refresh();
                  setModal(null);
                  toast('You have left the exchange.');
                } catch (err) {
                  setError(errMsg(err));
                } finally {
                  setBusy(false);
                }
              }}
            >
              Confirm leave
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}

function Restrictions() {
  const { e, fetching, refreshOne, toast } = useExchange();
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  if (fetching && !e) return <div className="panel empty"><p>Loading restrictions…</p></div>;
  if (!e || e.role !== 'organiser') return <Missing />;

  const active = e.participants.filter((p) => p.joined);
  const restrictions = e.restrictions || [];
  const name = (id: string) => active.find((p) => p.id === id)?.name || 'Former participant';

  async function savePairs(pairs: [string, string][], successMessage: string) {
    setSaving(true);
    setError('');
    try {
      await exchangeService.saveRestrictions(e!.id, pairs);
      await refreshOne(e!.id);
      toast(successMessage);
      return true;
    } catch (err) {
      setError(errMsg(err));
      return false;
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Link className="back" to={`/exchange/${e.id}`}>
        <ChevronLeft size={16} /> Back to exchange
      </Link>
      <PageTitle
        eyebrow="KEEP IT THOUGHTFUL"
        title="Restricted pairs"
        description="Keep certain people from drawing each other, like partners or family members."
      />
      <div className="form-layout">
        <div className="panel form-panel">
          <h3>Add a restriction</h3>
          <p className="panel-sub">Restrictions work both ways: neither person can draw the other.</p>
          {e.drawn || e.status !== 'OPEN' ? (
            <div className="info">The draw is complete. Restrictions are locked.</div>
          ) : (
            <form
              onSubmit={async (ev) => {
                ev.preventDefault();
                if (a === b) {
                  setError('Choose two different participants.');
                  return;
                }
                if (
                  restrictions.some(([x, y]) => (x === a && y === b) || (x === b && y === a))
                ) {
                  setError('This pair is already restricted.');
                  return;
                }
                const ok = await savePairs([...restrictions, [a, b]], 'Restriction added.');
                if (ok) {
                  setA('');
                  setB('');
                }
              }}
            >
              <div className="form-row">
                <label>
                  First participant
                  <select value={a} onChange={(ev) => setA(ev.target.value)} required>
                    <option value="">Select a person</option>
                    {active.map((p) => (
                      <option value={p.id} key={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Second participant
                  <select value={b} onChange={(ev) => setB(ev.target.value)} required>
                    <option value="">Select a person</option>
                    {active.map((p) => (
                      <option value={p.id} key={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {error && <div className="error">{error}</div>}
              <button className="btn primary" disabled={saving}>
                <Plus size={16} /> Add restriction
              </button>
            </form>
          )}
          <div className="divider" />
          <h3>
            Restricted pairs <span className="count">{restrictions.length}</span>
          </h3>
          {restrictions.length ? (
            restrictions.map(([x, y]) => (
              <div className="restriction-row" key={x + y}>
                <span>
                  <LockKeyhole size={16} /> {name(x)} <small>and</small> {name(y)}
                </span>
                {!e.drawn && e.status === 'OPEN' && (
                  <button
                    className="icon-button"
                    aria-label="Remove restriction"
                    disabled={saving}
                    onClick={() =>
                      void savePairs(
                        restrictions.filter((pair) => !(pair[0] === x && pair[1] === y)),
                        'Restriction removed.',
                      )
                    }
                  >
                    <Trash2 size={16} />
                  </button>
                )}
              </div>
            ))
          ) : (
            <p className="empty-inline">No restrictions yet. Everyone can draw anyone else.</p>
          )}
        </div>
        <aside className="tip-panel">
          <ShieldCheck size={20} />
          <h3>Good to know</h3>
          <p>
            Too many restrictions can make a valid draw impossible. The backend will report an
            error if no valid draw exists.
          </p>
        </aside>
      </div>
    </>
  );
}

function Wishlist() {
  const { e, fetching, refreshOne, toast } = useExchange();
  const [wishlist, setWishlist] = useState<WishlistData>({ items: [], delivery: '', city: '' });
  const [loadingList, setLoadingList] = useState(true);
  const [editing, setEditing] = useState<Wish | null>(null);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    if (!e || !e.myParticipant) {
      setLoadingList(false);
      return;
    }
    setLoadingList(true);
    exchangeService
      .getWishlist(e.id)
      .then((data) => {
        if (!active) return;
        setWishlist(data);
        setError('');
      })
      .catch((err) => {
        if (!active) return;
        setError(errMsg(err));
      })
      .finally(() => {
        if (active) setLoadingList(false);
      });
    return () => {
      active = false;
    };
  }, [e?.id, e?.myParticipant?.id]);

  if (fetching && !e) return <div className="panel empty"><p>Loading wishlist…</p></div>;
  if (!e) return <Missing />;
  if (!e.myParticipant) {
    return (
      <>
        <Link className="back" to={`/exchange/${e.id}`}>
          <ChevronLeft size={16} /> Back to exchange
        </Link>
        <div className="panel empty">
          <ShieldCheck />
          <h2>Organiser-only exchange</h2>
          <p>You created this exchange without participating, so you don’t have a wishlist.</p>
          <ButtonLink to={`/exchange/${e.id}`} kind="outline">
            Back to exchange
          </ButtonLink>
        </div>
      </>
    );
  }

  async function persist(next: WishlistData, successMessage: string) {
    setSaving(true);
    setError('');
    try {
      const saved = await exchangeService.saveWishlist(e!.id, next);
      setWishlist(saved);
      await refreshOne(e!.id);
      toast(successMessage);
      return true;
    } catch (err) {
      setError(errMsg(err));
      return false;
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <Link className="back" to={`/exchange/${e.id}`}>
        <ChevronLeft size={16} /> Back to exchange
      </Link>
      <PageTitle
        eyebrow="A FEW OF YOUR FAVORITE THINGS"
        title="Your wishlist"
        description="Give your secret Santa a little inspiration. Only your assigned Santa can see this."
        action={
          <button
            className="btn primary"
            onClick={() => {
              setEditing(null);
              setError('');
              setOpen(true);
            }}
          >
            <Plus size={16} /> Add an idea
          </button>
        }
      />
      {error && !open && <div className="error">{error}</div>}
      <div className="wishlist-layout">
        <div>
          {loadingList ? (
            <div className="panel empty">
              <p>Loading your wishlist…</p>
            </div>
          ) : wishlist.items.length ? (
            wishlist.items.map((w) => (
              <div className="wish-row panel" key={w.id}>
                <div className="wish-icon">
                  {w.image ? <img src={w.image} alt="" /> : <Gift size={22} />}
                </div>
                <div className="wish-info">
                  <span className="priority">{w.priority}</span>
                  <h3>{w.name}</h3>
                  <p>
                    {money(w.price, e.currency)}{' '}
                    {w.url && (
                      <a href={w.url} target="_blank" rel="noreferrer">
                        View product <ArrowUpRight size={13} />
                      </a>
                    )}
                  </p>
                </div>
                <button
                  className="btn outline small"
                  onClick={() => {
                    setEditing(w);
                    setError('');
                    setOpen(true);
                  }}
                >
                  Edit
                </button>
                <button
                  className="icon-button"
                  aria-label={`Delete ${w.name}`}
                  disabled={saving}
                  onClick={() =>
                    void persist(
                      { ...wishlist, items: wishlist.items.filter((x) => x.id !== w.id) },
                      'Wishlist idea removed.',
                    )
                  }
                >
                  <Trash2 size={17} />
                </button>
              </div>
            ))
          ) : (
            <div className="panel empty">
              <Heart />
              <h3>Your wishlist is a blank canvas.</h3>
              <p>Add a few ideas to help your Santa choose something thoughtful.</p>
              <button className="btn primary" onClick={() => setOpen(true)}>
                <Plus size={16} /> Add an idea
              </button>
            </div>
          )}
        </div>
        <aside className="tip-panel">
          <LockKeyhole size={20} />
          <h3>Just between us</h3>
          <p>Your wishlist and delivery note are private to you and your assigned Santa.</p>
          <div className="tip-line" />
          <h3>Delivery notes & city</h3>
          <p>Use fictional demo details only.</p>
          <form
            onSubmit={async (ev) => {
              ev.preventDefault();
              const f = new FormData(ev.currentTarget);
              await persist(
                {
                  ...wishlist,
                  city: String(f.get('city') || ''),
                  delivery: String(f.get('delivery') || ''),
                },
                'Delivery note saved.',
              );
            }}
          >
            <input
              name="city"
              defaultValue={wishlist.city}
              key={`city-${wishlist.city}`}
              maxLength={80}
              placeholder="City (optional)"
              style={{ marginBottom: 10 }}
            />
            <textarea
              name="delivery"
              defaultValue={wishlist.delivery}
              key={`del-${wishlist.delivery}`}
              maxLength={350}
              placeholder="e.g. Leave with building concierge (demo)"
              rows={3}
            />
            <button className="btn outline small" style={{ marginTop: 10 }} disabled={saving}>
              Save note
            </button>
          </form>
        </aside>
      </div>
      {open && (
        <Modal title={editing ? 'Edit your idea' : 'Add a little inspiration'} onClose={() => setOpen(false)}>
          <form
            onSubmit={async (ev) => {
              ev.preventDefault();
              const f = new FormData(ev.currentTarget);
              const item: Wish = {
                id: editing?.id || '',
                name: String(f.get('name')),
                price: Number(f.get('price')),
                url: String(f.get('url') || ''),
                priority: String(f.get('priority')) as Wish['priority'],
                image: String(f.get('image') || ''),
              };
              const nextItems = editing
                ? wishlist.items.map((w) => (w.id === editing.id ? item : w))
                : [...wishlist.items, item];
              const ok = await persist({ ...wishlist, items: nextItems }, 'Wishlist saved.');
              if (ok) setOpen(false);
            }}
          >
            <label>
              Product or idea
              <input
                name="name"
                required
                maxLength={100}
                defaultValue={editing?.name}
                placeholder="e.g. A beautiful journal"
              />
            </label>
            <div className="form-row">
              <label>
                Estimated price
                <input
                  type="number"
                  name="price"
                  min="0"
                  step="0.01"
                  required
                  defaultValue={editing?.price}
                  placeholder="25"
                />
              </label>
              <label>
                Priority
                <select name="priority" defaultValue={editing?.priority || 'Nice to have'}>
                  <option>Most wanted</option>
                  <option>Nice to have</option>
                  <option>Surprise me</option>
                </select>
              </label>
            </div>
            <label>
              Product link <span className="optional">OPTIONAL</span>
              <input name="url" type="url" defaultValue={editing?.url} placeholder="https://" />
            </label>
            <label>
              Image URL <span className="optional">OPTIONAL</span>
              <input name="image" type="url" defaultValue={editing?.image} placeholder="https://" />
            </label>
            {error && <div className="error">{error}</div>}
            <button className="btn primary full" disabled={saving}>
              {saving ? 'Saving…' : 'Save idea'} <Check size={16} />
            </button>
          </form>
        </Modal>
      )}
    </>
  );
}

function Reveal() {
  const { e, fetching, user, refreshOne, markExchangeVersionSeen, toast } = useExchange();
  const [revealed, setRevealed] = useState(false);
  const [assignment, setAssignment] = useState<AssignmentResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadAssignment = useCallback(async () => {
    if (!e?.id || !user) {
      setAssignment(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const data = await exchangeService.getMyAssignment(e.id);
      setAssignment(data);
      if (data.state === 'ready' && data.assignmentVersion > 1) {
        markExchangeVersionSeen(e.id, data.assignmentVersion);
      }
    } catch (err) {
      setAssignment(null);
      setError(errMsg(err));
    } finally {
      setLoading(false);
    }
  }, [e?.id, markExchangeVersionSeen, user]);

  useEffect(() => {
    setRevealed(false);
    setAssignment(null);
    void loadAssignment();
  }, [loadAssignment, user?.sub]);

  useEffect(() => {
    const onFocus = () => {
      void loadAssignment();
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [loadAssignment]);

  if (fetching && !e) return <div className="panel empty"><p>Loading exchange…</p></div>;
  if (!e) return <Missing />;

  return (
    <>
      <Link className="back" to={`/exchange/${e.id}`}>
        <ChevronLeft size={16} /> Back to exchange
      </Link>
      <div className="reveal-wrap">
        {loading ? (
          <div className="panel empty">
            <p>Checking your assignment…</p>
          </div>
        ) : error ? (
          <div className="panel empty">
            <h2>No assignment available.</h2>
            <p>{error}</p>
            <ButtonLink to={`/exchange/${e.id}`} kind="outline">
              Back to exchange
            </ButtonLink>
          </div>
        ) : !assignment || assignment.state === 'pending' ? (
          <div className="panel empty">
            <div className="round-icon">
              <Gift />
            </div>
            <h2>The secret is still a secret.</h2>
            <p>The organiser hasn’t run the draw yet. Check back when everyone’s ready.</p>
            <ButtonLink to={`/exchange/${e.id}`} kind="outline">
              Back to exchange
            </ButtonLink>
          </div>
        ) : !revealed ? (
          <motion.div
            className="reveal-intro"
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
          >
            <div className="eyebrow">THE MOMENT YOU’VE BEEN WAITING FOR</div>
            {assignment.assignmentVersion > 1 && (
              <div className="info">
                Your secret recipient was updated after a participant dropped out (v
                {assignment.assignmentVersion}).
              </div>
            )}
            <motion.div
              className="big-gift"
              animate={{ rotate: [0, -5, 5, 0] }}
              transition={{ repeat: Infinity, repeatDelay: 2, duration: 0.6 }}
            >
              <Gift size={52} />
            </motion.div>
            <h1>
              Ready for your
              <br />
              <em>secret recipient?</em>
            </h1>
            <p>Find a quiet corner. This little surprise is just for you.</p>
            <button className="btn primary" onClick={() => setRevealed(true)}>
              Reveal my recipient <Sparkles size={16} />
            </button>
          </motion.div>
        ) : (
          <motion.div initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }}>
            {assignment.assignmentVersion > 1 && (
              <div className="info">
                Updated assignment (v{assignment.assignmentVersion}): a participant dropped out and
                your match was reassigned.
              </div>
            )}
            <div className="reveal-result">
              <div className="eyebrow light">YOU’RE THE SECRET SANTA FOR</div>
              <Avatar name={assignment.recipient.name} index={1} />
              <h1>{assignment.recipient.name}</h1>
              <p>
                {assignment.recipient.city || 'No city listed'} · Gift budget{' '}
                {money(assignment.budget, assignment.currency)}
              </p>
            </div>
            <div className="panel form-panel">
              <h2>Their wishlist</h2>
              <p className="panel-sub">A little inspiration, just for you.</p>
              {assignment.recipient.wishes.length ? (
                assignment.recipient.wishes.map((w) => (
                  <div className="restriction-row" key={w.id}>
                    {w.image && <img className="wish-thumb" src={w.image} alt="" />}
                    <span>
                      <b>{w.name}</b> <small>· {w.priority}</small>
                    </span>
                    <b>{money(w.price, assignment.currency)}</b>
                    {w.url && (
                      <a href={w.url} target="_blank" rel="noreferrer">
                        View <ArrowUpRight size={14} />
                      </a>
                    )}
                  </div>
                ))
              ) : (
                <p className="empty-inline">They haven’t added any wishes yet.</p>
              )}
              {assignment.recipient.delivery && (
                <div className="info" style={{ marginTop: 18 }}>
                  <b>Delivery note:</b> {assignment.recipient.delivery}
                </div>
              )}
              <label>
                My gift progress
                <select
                  value={assignment.giftStatus}
                  onChange={async (ev) => {
                    const nextStatus = ev.target.value as GiftStatus;
                    try {
                      await exchangeService.updateGiftStatus(
                        e.id,
                        nextStatus,
                        assignment.assignmentVersion,
                      );
                      setAssignment({ ...assignment, giftStatus: nextStatus });
                      await refreshOne(e.id);
                      toast('Gift progress updated.');
                    } catch (err) {
                      toast(errMsg(err));
                      void loadAssignment();
                    }
                  }}
                >
                  {GIFT_STATUSES.map((statusOption, idx) => (
                    <option
                      key={statusOption}
                      value={statusOption}
                      disabled={idx < GIFT_STATUSES.indexOf(assignment.giftStatus)}
                    >
                      {statusOption}
                    </option>
                  ))}
                </select>
              </label>
              <p className="form-hint">
                Marking Purchased or Sent locks your assignment during dropout recovery.
              </p>
            </div>
          </motion.div>
        )}
      </div>
    </>
  );
}

function Recovery() {
  const { e, fetching, refresh, refreshOne, toast } = useExchange();
  const [selected, setSelected] = useState('');
  const [preview, setPreview] = useState<RecoveryPreview | null>(null);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  if (fetching && !e) return <div className="panel empty"><p>Loading recovery…</p></div>;
  if (!e || e.role !== 'organiser') return <Missing />;

  const active = e.participants.filter((p) => p.joined);

  async function check() {
    if (!selected) return;
    setBusy(true);
    setError('');
    setPreview(null);
    try {
      const result = await exchangeService.previewRecovery(e!.id, selected);
      setPreview(result);
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Link className="back" to={`/exchange/${e.id}`}>
        <ChevronLeft size={16} /> Back to exchange
      </Link>
      <PageTitle
        eyebrow="WHEN PLANS CHANGE"
        title="Dropout recovery"
        description="Keep the exchange going while changing as few assignments as possible and keeping everyone’s match private."
      />
      <div className="form-layout">
        <div className="panel form-panel">
          <div className="round-icon">
            <ShieldCheck />
          </div>
          <h3>Let’s get things back on track.</h3>
          <p className="panel-sub">
            Choose the participant who can no longer take part. The backend calculates the
            minimum-change recovery and locks Purchased or Sent gifts.
          </p>
          {!e.drawn ? (
            <div className="info">
              Run the draw first. Before the draw, participants can be removed directly from your
              exchange.
            </div>
          ) : (
            <>
              <label>
                Participant dropping out
                <select
                  value={selected}
                  onChange={(ev) => {
                    setSelected(ev.target.value);
                    setPreview(null);
                    setError('');
                  }}
                >
                  <option value="">Select a participant</option>
                  {active.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                      {['Purchased', 'Sent'].includes(p.giftStatus)
                        ? ` (${p.giftStatus} — committed)`
                        : ''}
                    </option>
                  ))}
                </select>
              </label>
              <button
                disabled={!selected || busy}
                className="btn outline"
                onClick={() => void check()}
              >
                {busy ? 'Checking…' : 'Check recovery'} <ArrowRight size={16} />
              </button>
              {error && <div className="error">{error}</div>}
              {preview && (
                <div className="recovery-result">
                  <div className="status ready">
                    <i /> VALID RECOVERY FOUND
                  </div>
                  <h3>Everyone still has a match.</h3>
                  <div>
                    <span>Remaining participants</span>
                    <b>{preview.participants}</b>
                  </div>
                  <div>
                    <span>Assignments changed</span>
                    <b>{preview.affected}</b>
                  </div>
                  <p>
                    Every remaining participant gives and receives exactly one gift. Individual
                    assignments stay private on the server.
                  </p>
                  <button className="btn primary" onClick={() => setConfirm(true)}>
                    Continue to confirmation <ArrowRight size={16} />
                  </button>
                </div>
              )}
            </>
          )}
        </div>
        <aside className="tip-panel">
          <LockKeyhole size={20} />
          <h3>Secrets stay secret</h3>
          <p>You’ll only see aggregate counts, never who has whom or whose recipient changed.</p>
          <p>
            Participants who have marked their gift Purchased or Sent remain locked to their current
            recipient.
          </p>
        </aside>
      </div>
      {confirm && preview && (
        <Modal title="Confirm recovery?" onClose={() => setConfirm(false)}>
          <p>
            This will remove the selected participant and update {preview.affected} remaining
            assignment(s). Affected participants will be notified on refresh.
          </p>
          {error && <div className="error">{error}</div>}
          <div className="modal-actions">
            <button className="btn outline" onClick={() => setConfirm(false)}>
              Cancel
            </button>
            <button
              className="btn primary"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                setError('');
                try {
                  await exchangeService.confirmDropout(e.id, selected, preview.version);
                  await refresh();
                  await refreshOne(e.id);
                  setConfirm(false);
                  setPreview(null);
                  setSelected('');
                  toast('Recovery complete. Assignments remain private.');
                } catch (err) {
                  setError(errMsg(err));
                  setConfirm(false);
                } finally {
                  setBusy(false);
                }
              }}
            >
              Confirm recovery
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}

function Notifications() {
  const { notices, unreadCount, markNoticesRead } = useStore();

  return (
    <>
      <Link className="back" to="/dashboard">
        <ChevronLeft size={16} /> Back to overview
      </Link>
      <PageTitle
        eyebrow="A LITTLE UPDATE"
        title="Notifications"
        description="Assignment updates and exchange reminders for your account."
        action={
          notices.length > 0 && unreadCount > 0 ? (
            <button className="btn outline" onClick={markNoticesRead}>
              <Check size={16} /> Mark all as read
            </button>
          ) : undefined
        }
      />
      {notices.length === 0 ? (
        <div className="panel empty">
          <Bell />
          <h3>You’re all caught up.</h3>
          <p>New draw and assignment-change updates will appear here.</p>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: 12 }}>
          {notices.map((n) => (
            <Link key={n.id} to={n.to} className="panel notification">
              <div className="round-icon">
                {n.kind === 'assignment-updated' ? <ShieldCheck size={18} /> : <Gift size={18} />}
              </div>
              <div style={{ flex: 1 }}>
                <b>{n.title}</b>
                <p>{n.message}</p>
                <small>
                  {n.kind === 'assignment-updated'
                    ? `ASSIGNMENT UPDATED · V${n.versionKey}`
                    : 'DRAW COMPLETE'}
                </small>
              </div>
              <ArrowUpRight size={17} />
            </Link>
          ))}
        </div>
      )}
    </>
  );
}

function SettingsPage() {
  const { user, personas, updateProfileName, switchPersona, signOut, resetDemo, toast } = useStore();
  const nav = useNavigate();
  const devEnabled = isLocalDevAuthEnabled();

  return (
    <>
      <Link className="back" to="/dashboard">
        <ChevronLeft size={16} /> Back to overview
      </Link>
      <PageTitle
        eyebrow="MAKE YOURSELF AT HOME"
        title="Account settings"
        description="Your fictional demo profile and local reset controls."
      />
      <div className="form-layout">
        <form
          className="panel form-panel"
          onSubmit={(ev) => {
            ev.preventDefault();
            updateProfileName(String(new FormData(ev.currentTarget).get('name')));
            toast('Demo profile updated.');
          }}
        >
          <h3>Profile details</h3>
          <p className="panel-sub">
            {devEnabled
              ? 'Development-only fictional session. Not enabled in production.'
              : 'Managed by production authentication.'}
          </p>
          <div className="profile-avatar">
            <Avatar name={user?.name || 'Demo'} />
            <div>
              <b>{user?.name}</b>
              <small>{user?.sub}</small>
            </div>
          </div>
          <label>
            Display name
            <input name="name" defaultValue={user?.name || ''} key={user?.name} required />
          </label>
          <label>
            Email address
            <input type="email" value={user?.email || ''} disabled />
          </label>
          <button className="btn primary">
            Save changes <Check size={16} />
          </button>
          {devEnabled && (
            <>
              <div className="divider" />
              <h3>Switch fictional persona (Dev Only)</h3>
              <div className="persona-grid">
                {personas.map((p) => (
                  <button
                    key={p.sub}
                    type="button"
                    className="persona-chip"
                    onClick={() => switchPersona(p.sub)}
                  >
                    <b>
                      {p.name}
                      {FICTIONAL_PERSONAS.some((b) => b.sub === p.sub) ? '' : ' (custom)'}
                    </b>
                    <small>{p.city || p.email}</small>
                  </button>
                ))}
              </div>
            </>
          )}
        </form>
        <aside className="tip-panel">
          <Mail size={20} />
          <h3>Local demo controls</h3>
          <p>
            Email/password delivery and SES/SNS notifications are deferred until AWS Cognito
            deployment.
          </p>
          {devEnabled && (
            <>
              <div className="tip-line" />
              <b>Reset local database</b>
              <p>Clear DynamoDB Local exchanges and restore the fictional seed dataset.</p>
              <button
                type="button"
                className="btn outline small"
                onClick={() => {
                  void resetDemo().catch((err) => toast(errMsg(err)));
                }}
              >
                <RotateCcw size={14} /> Reset demo data
              </button>
            </>
          )}
          <div className="tip-line" />
          <button
            type="button"
            className="text-link button-link"
            onClick={() => {
              signOut();
              toast('Demo session ended.');
              nav('/');
            }}
          >
            <LogOut size={16} /> Sign out
          </button>
        </aside>
      </div>
    </>
  );
}

function App() {
  return (
    <Provider>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<Auth />} />
        <Route path="/signup" element={<Auth signup />} />
        <Route
          path="/dashboard"
          element={
            <Layout>
              <Dashboard />
            </Layout>
          }
        />
        <Route
          path="/create"
          element={
            <Layout>
              <ExchangeForm />
            </Layout>
          }
        />
        <Route
          path="/join"
          element={
            <Layout>
              <Join />
            </Layout>
          }
        />
        <Route
          path="/exchange/:id"
          element={
            <Layout>
              <Exchange />
            </Layout>
          }
        />
        <Route
          path="/exchange/:id/restrictions"
          element={
            <Layout>
              <Restrictions />
            </Layout>
          }
        />
        <Route
          path="/exchange/:id/wishlist"
          element={
            <Layout>
              <Wishlist />
            </Layout>
          }
        />
        <Route
          path="/exchange/:id/reveal"
          element={
            <Layout>
              <Reveal />
            </Layout>
          }
        />
        <Route
          path="/exchange/:id/recovery"
          element={
            <Layout>
              <Recovery />
            </Layout>
          }
        />
        <Route
          path="/notifications"
          element={
            <Layout>
              <Notifications />
            </Layout>
          }
        />
        <Route
          path="/settings"
          element={
            <Layout>
              <SettingsPage />
            </Layout>
          }
        />
        <Route
          path="*"
          element={
            <Layout>
              <Missing />
            </Layout>
          }
        />
      </Routes>
    </Provider>
  );
}

export default App;
