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
    let isMounted = true;

    async function hydrateSession() {
      const accessToken = getStoredAccessToken();
      if (!accessToken) {
        if (isMounted) {
          setUser(null);
          setIsCheckingSession(false);
        }
        return;
      }

      const cachedUser = getStoredUser();
      if (cachedUser && isMounted) {
        setUser(cachedUser);
      }

      try {
        const { user: verifiedUser } = await fintrackApi.getMe();
        if (isMounted) {
          setUser(verifiedUser);
        }
      } catch {
        clearAuthSession();
        if (isMounted) {
          setUser(null);
        }
      } finally {
        if (isMounted) {
          setIsCheckingSession(false);
        }
      }
    }

    void hydrateSession();
    return () => {
      isMounted = false;
    };
  }, []);

  const login = useCallback(async (credentials: LoginInput) => {
    const authSession = await fintrackApi.login(credentials);
    setUser(authSession.user);
    return authSession.user;
  }, []);

  const register = useCallback(async (registrationInput: RegisterInput) => {
    const authSession = await fintrackApi.register(registrationInput);
    setUser(authSession.user);
    return authSession.user;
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
