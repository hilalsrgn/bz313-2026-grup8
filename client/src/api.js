import { useCallback, useEffect, useState } from 'react';

export async function api(path, { method = 'GET', body, form } = {}) {
  const opts = { method, credentials: 'same-origin', headers: {} };
  if (form) opts.body = form;
  else if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch('/api' + path, opts);
  } catch {
    throw new Error('Sunucuya ulaşılamadı. İnternet bağlantını kontrol et.');
  }
  const data = res.headers.get('content-type')?.includes('json') ? await res.json() : null;
  if (!res.ok) {
    const err = new Error(data?.error || `İstek başarısız (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

/** GET isteği + yükleniyor/hata durumu + yeniden yükleme */
export function useApi(path) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const reload = useCallback(async () => {
    if (!path) return;
    try {
      const data = await api(path);
      setState({ data, error: null, loading: false });
    } catch (error) {
      setState((s) => ({ ...s, error, loading: false }));
    }
  }, [path]);
  useEffect(() => {
    setState({ data: null, error: null, loading: true });
    reload();
  }, [reload]);
  return { ...state, reload };
}

export const fileUrl = (name) => (name ? `/api/files/${name}` : null);

/** Bu tarayıcıya özgü kalıcı kimlik (aynı telefondan birden çok öğrencinin yoklama vermesini engellemek için) */
export function getDeviceId() {
  try {
    let id = localStorage.getItem('rb_device');
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem('rb_device', id);
    }
    return id;
  } catch {
    return 'no-storage';
  }
}
