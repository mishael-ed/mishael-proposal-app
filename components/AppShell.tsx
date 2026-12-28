"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { StatusBanner } from "./StatusBanner";
import { useUser } from "./useUser";

export function AppShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const user = useUser();
  const signOut = async () => {
    await fetch("/api/login", { method: "DELETE" });
    router.push("/login");
    router.refresh();
  };
  return (
    <>
      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-3">
          <Link href="/" className="font-semibold tracking-tight">
            Koya Talent · <span className="text-stone-500">Proposals</span>
          </Link>
          <nav className="flex items-center gap-4 text-sm">
            <Link href="/" className="text-stone-700 hover:text-stone-950">
              Proposal log
            </Link>
            {user?.role === "salesperson" && (
              <Link href="/new" className="rounded-md bg-stone-900 px-3 py-1.5 font-medium text-white hover:bg-stone-700">
                New proposal
              </Link>
            )}
            {user && (
              <span className="border-l border-stone-200 pl-4 text-stone-500">
                {user.name} · <span className="font-medium text-stone-800">{user.role === "manager" ? "Manager" : "Sales"}</span>
              </span>
            )}
            <button onClick={signOut} className="text-stone-500 hover:text-stone-900">
              Sign out
            </button>
          </nav>
        </div>
      </header>
      <StatusBanner />
      <main className="mx-auto w-full max-w-7xl flex-1 px-6 py-6">{children}</main>
    </>
  );
}
