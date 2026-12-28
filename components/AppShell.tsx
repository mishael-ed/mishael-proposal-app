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
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-3 sm:px-6">
          <Link href="/" className="font-semibold tracking-tight">
            Koya Talent · <span className="text-stone-500">Proposals</span>
          </Link>
          <nav className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <Link href="/" className="text-stone-700 hover:text-stone-950">
              Proposal log
            </Link>
            {user?.role === "salesperson" && (
              <Link href="/new" className="rounded-md bg-stone-900 px-3 py-1.5 font-medium text-white hover:bg-stone-700">
                New proposal
              </Link>
            )}
            {user && (
              <span className="border-stone-200 text-stone-500 sm:border-l sm:pl-4">
                {user.name} · <span className="font-medium text-stone-800">{user.role === "manager" ? "Manager (approver)" : "Salesperson"}</span>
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
