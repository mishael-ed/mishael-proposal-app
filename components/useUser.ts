"use client";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import type { User } from "@/lib/types";

/** The signed-in account. For showing the right controls only: the API enforces the rules. */
export function useUser(): User | null {
  const [user, setUser] = useState<User | null>(null);
  useEffect(() => {
    api<{ user: User }>("/api/me").then((r) => r.ok && setUser(r.data.user));
  }, []);
  return user;
}
