"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { StatusBanner } from "./StatusBanner";
import { useUser } from "./useUser";

/** One header on every signed-in page: brand and navigation on the left, the account on the right. */
export function AppShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const user = useUser();
  const signOut = async () => {
    await fetch("/api/login", { method: "DELETE" });
    router.push("/login");
    router.refresh();
  };
  const role = user?.role === "manager" ? "Manager" : "Salesperson";
  const link = (active: boolean) => `rounded-md px-2.5 py-1.5 text-sm font-medium ${active ? "bg-stone-100 text-stone-950" : "text-stone-600 hover:bg-stone-50 hover:text-stone-950"}`;
  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-md focus:bg-white focus:px-3 focus:py-2 focus:text-sm focus:shadow">
        Skip to the content
      </a>
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-2.5 sm:gap-5 sm:px-6">
          <Link href="/" className="shrink-0 font-semibold tracking-tight">
            Koya Talent<span className="hidden text-stone-500 sm:inline"> · Proposals</span>
          </Link>
          <nav aria-label="Main" className="flex items-center gap-1">
            <Link href="/" aria-current={path === "/" ? "page" : undefined} className={link(path === "/")}>
              Proposals
            </Link>
          </nav>
          <div className="ml-auto flex items-center gap-2 sm:gap-4">
            {user?.role === "salesperson" && (
              <Link href="/new" aria-current={path === "/new" ? "page" : undefined} className="rounded-md bg-stone-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-stone-700">
                <span aria-hidden="true">+ </span>New<span className="hidden sm:inline"> proposal</span>
              </Link>
            )}
            {user && (
              <div className="hidden text-right text-xs leading-tight sm:block">
                <p className="font-medium text-stone-900">{user.name}</p>
                <p className="text-stone-500">{role}</p>
              </div>
            )}
            <button onClick={signOut} className="rounded-md border border-stone-300 px-2.5 py-1.5 text-sm text-stone-700 hover:bg-stone-50">
              Sign out
            </button>
          </div>
        </div>
        {user && <p className="border-t border-stone-100 px-4 py-1 text-center text-xs text-stone-500 sm:hidden">{user.name} · {role}</p>}
      </header>
      <StatusBanner />
      <main id="main" className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
        {children}
      </main>
    </>
  );
}
