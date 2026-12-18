"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  BadgeCheck,
  Bell,
  BookOpen,
  BookOpenCheck,
  ChevronDown,
  ChevronRight,
  ChevronsUpDown,
  ClipboardCheck,
  GraduationCap,
  HelpCircle,
  Home,
  Inbox,
  Layers,
  ListTodo,
  LogOut,
  Mail,
  Menu,
  Search,
  Settings,
  User,
  X,
} from "lucide-react";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import NotificationDrawer from "@/components/notifications/NotificationDrawer";
import PipelineAlertModal from "@/components/notifications/PipelineAlertModal";
import SchoolSwitcher from "@/components/navigation/SchoolSwitcher";
import CoworkerDrawer from "@/components/coworker/CoworkerDrawer";
import CoworkerLauncher from "@/components/coworker/CoworkerLauncher";
import HenryWelcomeBubble from "@/components/coworker/HenryWelcomeBubble";
import { CoworkerProvider, useCoworker } from "@/components/coworker/CoworkerProvider";
import { NAV } from "@/lib/ui-copy";
import { canSeeAudit, isApproverRole, isReaderRole, roleLabel } from "@/lib/roles";

type NavItem = {
  href: string;
  label: string;
  icon: typeof Home;
  badge?: number;
};

const TRAINING_NAV: NavItem[] = [
  { href: "/training/programmes", label: "Programmes", icon: Layers },
  { href: "/training/assignments", label: "Assignments", icon: BadgeCheck },
  { href: "/training/forms", label: "Forms", icon: ListTodo },
  { href: "/training/signoffs", label: "Sign-offs", icon: GraduationCap },
  { href: "/training/acknowledgements", label: "Acknowledgements", icon: BookOpenCheck },
];

function isActive(pathname: string, href: string) {
  if (href === "/dashboard") return pathname === "/dashboard";
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** The five main items, cut down to what this role can actually do. */
function primaryNav(role: string, inboxCount: number): NavItem[] {
  const items: NavItem[] = [];
  if (isApproverRole(role)) {
    items.push({ href: "/dashboard", label: NAV.home, icon: Home });
    items.push({ href: "/inbox", label: NAV.inbox, icon: Inbox, badge: inboxCount });
  }
  if (isReaderRole(role)) {
    items.push({ href: "/my-reading", label: NAV.myReading, icon: BookOpenCheck });
  }
  items.push({ href: "/manuals", label: NAV.manuals, icon: BookOpen });
  if (canSeeAudit(role)) {
    items.push({ href: "/audit", label: NAV.audit, icon: ClipboardCheck });
  }
  return items;
}

type AppShellProps = {
  organizationName: string;
  logoUrl?: string | null;
  websiteUrl?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  brandPrimaryColor?: string | null;
  brandSecondaryColor?: string | null;
  role: string;
  children: React.ReactNode;
};

export default function AppShell(props: AppShellProps) {
  return (
    <CoworkerProvider>
      <AppShellContent {...props} />
    </CoworkerProvider>
  );
}

function NavLink({ item, pathname, onNavigate }: { item: NavItem; pathname: string; onNavigate?: () => void }) {
  const active = isActive(pathname, item.href);
  const Icon = item.icon;
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
        active
          ? "bg-[var(--easa-color-accent-soft)] text-[var(--easa-color-text-primary)]"
          : "text-[var(--easa-color-text-secondary)] hover:bg-[var(--easa-color-surface-2)] hover:text-[var(--easa-color-text-primary)]"
      }`}
    >
      <Icon size={17} strokeWidth={active ? 2.2 : 1.8} className="shrink-0" />
      <span className="flex-1">{item.label}</span>
      {item.badge ? (
        <span className="min-w-5 rounded-full bg-[var(--easa-color-accent)] px-1.5 py-0.5 text-center text-[11px] font-semibold leading-none text-[var(--easa-color-on-accent)]">
          {item.badge > 99 ? "99+" : item.badge}
        </span>
      ) : null}
    </Link>
  );
}

function AppShellContent({ organizationName, logoUrl, role, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [trainingOpen, setTrainingOpen] = useState(() => isReaderRole(role));
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [notificationDrawerOpen, setNotificationDrawerOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [inboxCount, setInboxCount] = useState(0);
  const [query, setQuery] = useState("");
  const userMenuRef = useRef<HTMLDivElement>(null);
  const { closeCoworker } = useCoworker();
  const logoSrc = logoUrl?.startsWith("/") ? logoUrl : "/images/flight-lyceum-logo.png";
  const homeHref = isApproverRole(role) ? "/dashboard" : isReaderRole(role) ? "/my-reading" : "/manuals";

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setMobileOpen(false);
      setUserMenuOpen(false);
      if (pathname.startsWith("/training/")) setTrainingOpen(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [pathname]);

  // Inbox count: items with a draft waiting for a decision. Refreshed on every page change.
  useEffect(() => {
    if (!isApproverRole(role)) return;
    let cancelled = false;
    fetch("/api/updates?actionOnly=1&hasDraft=1&limit=10")
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (!cancelled && json && typeof json.total === "number") setInboxCount(json.total);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [pathname, role]);

  useEffect(() => {
    fetch("/api/notifications")
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (json && typeof json.unreadCount === "number") setUnreadCount(json.unreadCount);
      })
      .catch(() => {});
  }, []);

  // Realtime notification updates
  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;

    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    supabase.auth.getUser().then(({ data: { user } }) => {
      if (cancelled || !user) return;
      channel = supabase
        .channel(`appshell-notif:${user.id}`)
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "notifications", filter: `user_id=eq.${user.id}` },
          () => setUnreadCount((c) => c + 1),
        )
        .on(
          "postgres_changes",
          { event: "UPDATE", schema: "public", table: "notifications", filter: `user_id=eq.${user.id}` },
          () => {
            fetch("/api/notifications")
              .then((r) => (r.ok ? r.json() : null))
              .then((json) => {
                if (json && typeof json.unreadCount === "number") setUnreadCount(json.unreadCount);
              })
              .catch(() => {});
          },
        )
        .subscribe();
    });

    return () => {
      cancelled = true;
      if (channel) getSupabaseBrowserClient()?.removeChannel(channel);
    };
  }, []);

  // Close the user menu on outside click or Escape.
  useEffect(() => {
    if (!userMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) setUserMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setUserMenuOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [userMenuOpen]);

  const handleUnreadChange = useCallback((count: number) => setUnreadCount(count), []);

  const showNotifications = useCallback(() => {
    closeCoworker();
    setNotificationDrawerOpen(true);
  }, [closeCoworker]);

  const signOut = async () => {
    const supabase = getSupabaseBrowserClient();
    if (supabase) await supabase.auth.signOut();
    window.location.assign("/");
  };

  const submitSearch = (event: React.FormEvent) => {
    event.preventDefault();
    const q = query.trim();
    router.push(q ? `/search?q=${encodeURIComponent(q)}` : "/search");
  };

  const nav = primaryNav(role, inboxCount);
  const closeMobile = () => setMobileOpen(false);

  const navBody = (onNavigate?: () => void) => (
    <>
      <div className="space-y-0.5">
        {nav.map((item) => (
          <NavLink key={item.href} item={item} pathname={pathname} onNavigate={onNavigate} />
        ))}
      </div>

      <div className="mt-1">
        <button
          type="button"
          aria-expanded={trainingOpen}
          onClick={() => setTrainingOpen((open) => !open)}
          className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors hover:bg-[var(--easa-color-surface-2)] ${
            pathname.startsWith("/training") ? "text-[var(--easa-color-text-primary)]" : "text-[var(--easa-color-text-secondary)]"
          }`}
        >
          <GraduationCap size={17} strokeWidth={1.8} className="shrink-0" />
          <span className="flex-1">{NAV.training}</span>
          {trainingOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
        </button>
        {trainingOpen ? (
          <div className="ml-4 mt-0.5 space-y-0.5 border-l border-[var(--easa-color-border)] pl-2">
            {TRAINING_NAV.map((item) => (
              <NavLink key={item.href} item={item} pathname={pathname} onNavigate={onNavigate} />
            ))}
          </div>
        ) : null}
      </div>

      {role === "admin" ? (
        <div className="mt-3 border-t border-[var(--easa-color-border)] pt-3">
          <NavLink item={{ href: "/settings", label: NAV.settings, icon: Settings }} pathname={pathname} onNavigate={onNavigate} />
        </div>
      ) : null}
    </>
  );

  const userMenu = (
    <div ref={userMenuRef} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={userMenuOpen}
        onClick={() => setUserMenuOpen((o) => !o)}
        className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors hover:bg-[var(--easa-color-surface-2)]"
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--easa-color-surface-2)] text-[var(--easa-color-text-secondary)]">
          <User size={15} strokeWidth={1.9} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-[var(--easa-color-text-primary)]">{roleLabel(role)}</span>
          <span className="block truncate text-xs text-[var(--easa-color-text-muted)]">{organizationName || "Your school"}</span>
        </span>
        <ChevronsUpDown size={14} className="shrink-0 text-[var(--easa-color-text-muted)]" />
      </button>
      {userMenuOpen ? (
        <div role="menu" className="absolute bottom-full left-0 right-0 mb-2 rounded-xl border border-[var(--easa-color-border)] bg-[var(--easa-color-surface-1)] p-1 shadow-[var(--easa-shadow-2)]">
          {[
            { href: "/profile", label: NAV.profile, icon: User },
            { href: "/help", label: NAV.help, icon: HelpCircle },
            { href: "/contact", label: NAV.contact, icon: Mail },
          ].map((item) => (
            <Link
              key={item.href}
              role="menuitem"
              href={item.href}
              className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-[var(--easa-color-text-secondary)] hover:bg-[var(--easa-color-surface-2)] hover:text-[var(--easa-color-text-primary)]"
            >
              <item.icon size={15} strokeWidth={1.8} />
              {item.label}
            </Link>
          ))}
          <div className="my-1 border-t border-[var(--easa-color-border)]" />
          <button
            type="button"
            role="menuitem"
            onClick={signOut}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm text-[var(--easa-color-text-secondary)] hover:bg-[var(--easa-color-surface-2)] hover:text-[var(--easa-color-text-primary)]"
          >
            <LogOut size={15} strokeWidth={1.8} />
            {NAV.signOut}
          </button>
        </div>
      ) : null}
    </div>
  );

  const brand = (
    <Link href={homeHref} className="flex min-w-0 items-center gap-2.5 rounded-lg p-1 transition-opacity hover:opacity-80">
      <Image alt="Flight Lyceum" className="object-contain" height={28} priority src={logoSrc} style={{ width: 50, height: 28 }} width={50} />
      <span className="min-w-0">
        <span className="easa-page-title block truncate !text-[17px] leading-tight">Flight Lyceum</span>
        <span className="block truncate text-[11px] text-[var(--easa-color-text-muted)]">{organizationName || "Your school"}</span>
      </span>
    </Link>
  );

  const bell = (
    <button
      aria-label={unreadCount > 0 ? `${NAV.notifications}, ${unreadCount} unread` : NAV.notifications}
      type="button"
      onClick={showNotifications}
      className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--easa-color-text-secondary)] transition-colors hover:bg-[var(--easa-color-surface-2)] hover:text-[var(--easa-color-text-primary)]"
    >
      <Bell size={18} strokeWidth={1.85} />
      {unreadCount > 0 ? (
        <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-[var(--easa-color-danger)]" />
      ) : null}
    </button>
  );

  return (
    <div className="easa-quicken-app relative min-h-screen overflow-x-clip bg-[var(--easa-color-bg)]">
      {/* ─── Desktop sidebar ─────────────────────────────────────── */}
      <aside className="fixed inset-y-0 left-0 z-50 hidden w-[232px] flex-col border-r border-[var(--easa-color-border)] bg-[var(--easa-color-surface-1)] lg:flex">
        <div className="px-3 pb-2 pt-4">
          {brand}
          <SchoolSwitcher />
        </div>
        <nav aria-label="Main" className="flex flex-1 flex-col overflow-y-auto px-3 py-2">
          {navBody()}
        </nav>
        <div className="border-t border-[var(--easa-color-border)] p-3">{userMenu}</div>
      </aside>

      {/* ─── Top bar: search and notifications ───────────────────── */}
      <header className="sticky top-0 z-40 border-b border-[var(--easa-color-border)] bg-[var(--easa-color-surface-1)]/95 backdrop-blur lg:ml-[232px]">
        <div className="flex h-14 items-center gap-2 px-4 pr-16 lg:px-8 lg:pr-24">
          <button
            aria-expanded={mobileOpen}
            aria-label={mobileOpen ? "Close menu" : "Open menu"}
            type="button"
            onClick={() => setMobileOpen((o) => !o)}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[var(--easa-color-text-secondary)] hover:bg-[var(--easa-color-surface-2)] lg:hidden"
          >
            {mobileOpen ? <X size={18} /> : <Menu size={18} />}
          </button>
          <div className="lg:hidden">{brand}</div>
          <form role="search" onSubmit={submitSearch} className="ml-auto hidden max-w-md flex-1 sm:block lg:ml-0">
            <label className="relative block">
              <span className="sr-only">{NAV.search}</span>
              <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--easa-color-text-muted)]" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search manuals, EASA updates, review items"
                className="easa-input h-9 w-full !pl-9 text-sm"
              />
            </label>
          </form>
          <div className="ml-auto flex items-center gap-1 sm:ml-2 lg:ml-auto">
            <Link href="/search" aria-label={NAV.search} className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--easa-color-text-secondary)] hover:bg-[var(--easa-color-surface-2)] sm:hidden">
              <Search size={18} />
            </Link>
            {bell}
          </div>
        </div>

        {/* Mobile menu */}
        {mobileOpen ? (
          <div className="border-t border-[var(--easa-color-border)] bg-[var(--easa-color-surface-1)] px-3 pb-4 pt-3 lg:hidden">
            <nav aria-label="Main">{navBody(closeMobile)}</nav>
            <div className="mt-3 border-t border-[var(--easa-color-border)] pt-3">{userMenu}</div>
          </div>
        ) : null}
      </header>

      {/* ─── Main content ────────────────────────────────────────── */}
      <main className="min-w-0 px-4 pb-12 pt-6 lg:ml-[232px] lg:px-8 lg:pt-8">
        <div className="easa-page-enter mx-auto min-w-0 max-w-6xl">{children}</div>
      </main>

      <NotificationDrawer
        open={notificationDrawerOpen}
        onClose={() => setNotificationDrawerOpen(false)}
        onUnreadChange={handleUnreadChange}
      />
      <PipelineAlertModal />
      <CoworkerDrawer />
      <CoworkerLauncher variant="floating" />
      <HenryWelcomeBubble />
    </div>
  );
}
