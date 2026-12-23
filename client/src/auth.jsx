import { createContext, useContext, useEffect, useState } from 'react';
import { api } from './api';
import { getSubscription, withTimeout } from './push';

const AuthCtx = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(undefined); // undefined = yükleniyor

  useEffect(() => {
    api('/auth/me')
      .then((d) => setUser(d.user))
      .catch(() => setUser(null));
  }, []);

  const login = async (email, password) => {
    const d = await api('/auth/login', { method: 'POST', body: { email, password } });
    setUser(d.user);
    // Bu cihaz daha önce bildirime abone olduysa aboneliği yeni kullanıcıya bağla
    getSubscription()
      .then((sub) => sub && api('/push/subscribe', { method: 'POST', body: sub.toJSON() }))
      .catch(() => {});
  };

  const register = async (payload) => {
    const d = await api('/auth/register', { method: 'POST', body: payload });
    setUser(d.user);
  };

  const logout = async () => {
    try {
      // Bu cihazın bildirim aboneliğini hesaptan kopar; ama asla çıkışı bekletme
      const sub = await withTimeout(getSubscription(), 3000);
      if (sub) await withTimeout(api('/push/unsubscribe', { method: 'POST', body: { endpoint: sub.endpoint } }), 3000);
    } catch {
      /* bildirim aboneliği kopmasa da çıkış devam eder */
    }
    try {
      await api('/auth/logout', { method: 'POST' });
    } catch {
      /* sunucuya ulaşılamasa da yerel oturumu kapat */
    }
    setUser(null);
  };

  return <AuthCtx.Provider value={{ user, setUser, login, register, logout }}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => useContext(AuthCtx);
