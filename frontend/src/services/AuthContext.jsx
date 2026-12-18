import { useEffect, useMemo, useState } from 'react';
import { getAuthConfig, getAuthSession, logout as logoutRequest, startLogin } from './api';
import { AuthContext } from './authContext';

export function AuthProvider({ children }) {
  const [auth, setAuth] = useState({ status: 'loading', user: null, error: '' });

  useEffect(() => {
    let active = true;
    const refresh = async () => {
      try {
        const config = await getAuthConfig();
        if (!config.authenticationEnabled) {
          if (active) setAuth({ status: 'disabled', user: null, error: '' });
          return;
        }
        const user = await getAuthSession();
        if (active) setAuth({ status: 'authenticated', user, error: '' });
      } catch (error) {
        if (!active) return;
        if (error.status === 401) setAuth({ status: 'anonymous', user: null, error: '' });
        else setAuth({ status: 'error', user: null, error: error.message || 'Authentication service unavailable.' });
      }
    };
    const onUnauthorized = () => {
      if (active) setAuth({ status: 'anonymous', user: null, error: 'Your session expired. Sign in again.' });
    };
    window.addEventListener('nitisara:unauthorized', onUnauthorized);
    refresh();
    return () => {
      active = false;
      window.removeEventListener('nitisara:unauthorized', onUnauthorized);
    };
  }, []);

  const value = useMemo(() => ({
    ...auth,
    hasRole: (...roles) => Boolean(auth.user?.roles?.some((role) => roles.includes(role))),
    login: startLogin,
    logout: logoutRequest,
  }), [auth]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

