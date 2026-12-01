"use client";

import { useCallback, useEffect, useState } from "react";
import type { LoginInput, RegisterInput, UserProfile } from "@fintrack/shared-contracts";
import {
  clearAuthSession,
  fintrackApi,
  getStoredAccessToken,
  getStoredUser,
} from "@/lib/api-client";

export function useAuthSession() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isCheckingSession, setIsCheckingSession] = useState(true);

  useEffect(() => {
    let active = true;

    async function hydrateSession() {
      const token = getStoredAccessToken();
      if (!token) {
        if (active) {
          setUser(null);
          setIsCheckingSession(false);
        }
        return;
      }

      const cachedUser = getStoredUser();
      if (cachedUser && active) {
        setUser(cachedUser);
      }

      try {
        const { user: freshUser } = await fintrackApi.getMe();
        if (active) {
          setUser(freshUser);
        }
      } catch {
        clearAuthSession();
        if (active) {
          setUser(null);
        }
      } finally {
        if (active) {
          setIsCheckingSession(false);
        }
      }
    }

    void hydrateSession();
    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (input: LoginInput) => {
    const auth = await fintrackApi.login(input);
    setUser(auth.user);
    return auth.user;
  }, []);

  const register = useCallback(async (input: RegisterInput) => {
    const auth = await fintrackApi.register(input);
    setUser(auth.user);
    return auth.user;
  }, []);

  const logout = useCallback(async () => {
    await fintrackApi.logout();
    setUser(null);
  }, []);

  return {
    user,
    isCheckingSession,
    login,
    register,
    logout,
  };
}
