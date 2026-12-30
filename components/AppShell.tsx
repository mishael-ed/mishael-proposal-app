"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { StatusBanner } from "./StatusBanner";
import { startActivity } from "@/lib/activity";
import { useUser } from "./useUser";
import type { User } from "@/lib/types";

// ---- icons (outline, 20px)
const Svg = ({ children }: { children: ReactNode }) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
    {children}
  </svg>
);
const ListIcon = () => (
  <Svg>
    <path d="M8 6h12M8 12h12M8 18h12M3.5 6h.01M3.5 12h.01M3.5 18h.01" />
  </Svg>
);
const PlusIcon = () => (
  <Svg>
    <path d="M12 5v14M5 12h14" />
  </Svg>
);
const MenuIcon = () => (
  <Svg>
    <path d="M4 7h16M4 12h16M4 17h16" />
  </Svg>
);
const CloseIcon = () => (
  <Svg>
    <path d="M6 6l12 12M18 6L6 18" />
  </Svg>
);
const CollapseIcon = ({ flip }: { flip: boolean }) => (
  <Svg>
    <path d={flip ? "M13 7l5 5-5 5M6 7l5 5-5 5" : "M11 7l-5 5 5 5M18 7l-5 5 5 5"} />
  </Svg>
);
const SignOutIcon = () => (
  <Svg>
    <path d="M9 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h4M16 8l4 4-4 4M20 12H9" />
  </Svg>
);
const UpDownIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 text-stone-400">
    <path d="M8 9l4-4 4 4M8 15l4 4 4-4" />
  </svg>
);

// ---- whether the desktop sidebar is collapsed to icons, remembered between visits
const KEY = "sidebar-collapsed";
const subscribe = (notify: () => void) => {
  window.addEventListener("storage", notify);
  window.addEventListener("sidebar-change", notify);
  return () => {
    window.removeEventListener("storage", notify);
    window.removeEventListener("sidebar-change", notify);
  };
};
const readCollapsed = () => {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
};
function useCollapsed() {
  const collapsed = useSyncExternalStore(subscribe, readCollapsed, () => false);
  const toggle = () => {
    try {
      localStorage.setItem(KEY, collapsed ? "0" : "1");
    } catch {}
    window.dispatchEvent(new Event("sidebar-change"));
  };
  return [collapsed, toggle] as const;
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");

/** The Koya mark: a plain dark tile, so there is no image to load. */
const Logo = () => <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-stone-900 text-base font-bold text-white">K</span>;

function NavItem({ href, label, icon, active, collapsed, primary, onNavigate }: { href: string; label: string; icon: ReactNode; active: boolean; collapsed: boolean; primary?: boolean; onNavigate?: () => void }) {
  return (
    <Link
      href={href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      aria-label={collapsed ? label : undefined}
      className={`group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-semibold ${collapsed ? "justify-center px-0" : ""} ${
        active ? "bg-stone-100 text-stone-950" : primary ? "text-stone-700 hover:bg-stone-50 hover:text-stone-950" : "text-stone-600 hover:bg-stone-50 hover:text-stone-950"
      }`}
    >
      <span className={active ? "text-stone-900" : "text-stone-500 group-hover:text-stone-800"}>{icon}</span>
      {!collapsed && <span>{label}</span>}
      {collapsed && <span className="pointer-events-none absolute left-full z-50 ml-3 hidden whitespace-nowrap rounded-md bg-stone-900 px-2.5 py-1.5 text-xs font-medium text-white shadow group-hover:block group-focus-visible:block">{label}</span>}
    </Link>
  );
}

function AccountCard({ user, collapsed, signOut }: { user: User; collapsed: boolean; signOut: () => void }) {
  const [open, setOpen] = useState(false);
  const role = user.role === "manager" ? "Manager" : "Salesperson";
  return (
    <div className="relative">
      {open && <button type="button" aria-label="Close the account menu" className="no-press fixed inset-0 z-40 cursor-default" onClick={() => setOpen(false)} />}
      {open && (
        <div role="menu" className={`anim-menu-pop absolute bottom-full z-50 mb-2 rounded-lg border border-stone-200 bg-white p-1 shadow-lg ${collapsed ? "left-0 w-44" : "inset-x-0"}`}>
          <p className="px-3 py-2 text-xs text-stone-500">
            Signed in as {user.name}
            <span className="block break-all">{user.email}</span>
          </p>
          <button type="button" role="menuitem" onClick={signOut} className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50">
            <SignOutIcon /> Sign out
          </button>
        </div>
      )}
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={collapsed ? `${user.name}, ${role}. Account menu` : undefined}
        onClick={() => setOpen(!open)}
        className={`flex w-full items-center gap-3 rounded-lg border border-stone-200 bg-white p-2 text-left shadow-sm hover:bg-stone-50 ${collapsed ? "justify-center border-0 p-1 shadow-none" : ""}`}
      >
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-stone-200 text-xs font-semibold text-stone-700">{initials(user.name)}</span>
        {!collapsed && (
          <>
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block truncate text-sm font-semibold text-stone-900">{user.name}</span>
              <span className="block truncate text-xs text-stone-500">{role}</span>
            </span>
            <UpDownIcon />
          </>
        )}
      </button>
    </div>
  );
}

function SidebarBody({ user, path, collapsed, onToggle, signOut, onNavigate }: { user: User | null; path: string; collapsed: boolean; onToggle?: () => void; signOut: () => void; onNavigate?: () => void }) {
  return (
    <div className="flex h-full flex-col gap-4 p-3">
      <Link href="/" onClick={onNavigate} className={`flex items-center gap-3 rounded-lg p-1 ${collapsed ? "justify-center" : ""}`} aria-label="Koya Talent Proposals, home">
        <Logo />
        {!collapsed && (
          <span className="min-w-0 leading-tight">
            <span className="block truncate text-sm font-bold text-stone-900">Koya Talent</span>
            <span className="block truncate text-xs text-stone-500">Proposals</span>
          </span>
        )}
      </Link>

      <nav aria-label="Main" className="flex flex-col gap-1">
        <NavItem href="/" label="Proposals" icon={<ListIcon />} active={path === "/" || path.startsWith("/proposals")} collapsed={collapsed} onNavigate={onNavigate} />
        {user?.role === "salesperson" && <NavItem href="/new" label="New proposal" icon={<PlusIcon />} active={path === "/new"} collapsed={collapsed} onNavigate={onNavigate} />}
      </nav>

      <div className="mt-auto flex flex-col gap-3">
        {onToggle && (
          <button
            type="button"
            onClick={onToggle}
            aria-label={collapsed ? "Expand the sidebar" : "Collapse the sidebar"}
            className={`group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-semibold text-stone-500 hover:bg-stone-50 hover:text-stone-900 ${collapsed ? "justify-center px-0" : ""}`}
          >
            <CollapseIcon flip={collapsed} />
            {!collapsed && <span>Collapse</span>}
            {collapsed && <span className="pointer-events-none absolute left-full z-50 ml-3 hidden whitespace-nowrap rounded-md bg-stone-900 px-2.5 py-1.5 text-xs font-medium text-white shadow group-hover:block group-focus-visible:block">Expand</span>}
          </button>
        )}
        {user && <AccountCard user={user} collapsed={collapsed} signOut={signOut} />}
      </div>
    </div>
  );
}

/** Every signed-in page: a sidebar on the left (a slide-out menu on a phone) and the page beside it. */
export function AppShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const user = useUser();
  const [collapsed, toggle] = useCollapsed();
  // The menu closes by itself when the page changes, because it only counts as open for the page it was opened on.
  const [openAt, setOpenAt] = useState<string | null>(null);
  const menuOpen = openAt === path;

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpenAt(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  const signOut = async () => {
    const done = startActivity();
    await fetch("/api/login", { method: "DELETE" }).finally(done);
    router.push("/login");
    router.refresh();
  };

  return (
    <div className="flex min-h-screen flex-1">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-white focus:px-3 focus:py-2 focus:text-sm focus:shadow">
        Skip to the content
      </a>

      <aside className={`sticky top-0 hidden h-screen shrink-0 overflow-x-clip border-r border-stone-200 bg-white/70 backdrop-blur-md transition-[width] duration-300 ease-out lg:block ${collapsed ? "w-[72px]" : "w-60"}`}>
        <SidebarBody user={user} path={path} collapsed={collapsed} onToggle={toggle} signOut={signOut} />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex items-center gap-3 border-b border-stone-200 bg-white px-4 py-2 lg:hidden">
          <button type="button" aria-label="Open the menu" aria-expanded={menuOpen} onClick={() => setOpenAt(path)} className="rounded-md p-2 text-stone-700 hover:bg-stone-100">
            <MenuIcon />
          </button>
          <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
            <Logo /> Koya Talent
          </Link>
          {user?.role === "salesperson" && (
            <Link href="/new" className="ml-auto rounded-md bg-stone-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-stone-700">
              + New
            </Link>
          )}
        </header>

        {menuOpen && (
          <div className="fixed inset-0 z-40 lg:hidden">
            <button type="button" aria-label="Close the menu" className="no-press anim-fade-in absolute inset-0 bg-stone-900/40" onClick={() => setOpenAt(null)} />
            <div role="dialog" aria-modal="true" aria-label="Menu" className="anim-slide-right absolute inset-y-0 left-0 w-72 max-w-[85vw] bg-white shadow-xl">
              <button type="button" aria-label="Close the menu" onClick={() => setOpenAt(null)} className="absolute right-2 top-3 rounded-md p-2 text-stone-500 hover:bg-stone-100">
                <CloseIcon />
              </button>
              <SidebarBody user={user} path={path} collapsed={false} signOut={signOut} onNavigate={() => setOpenAt(null)} />
            </div>
          </div>
        )}

        <StatusBanner />
        <main id="main" className="anim-fade-up mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
          {children}
        </main>
      </div>
    </div>
  );
}
