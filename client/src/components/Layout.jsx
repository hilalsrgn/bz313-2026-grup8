import { Link, NavLink, Outlet } from 'react-router-dom';
import { BookOpen, CircleHelp, LayoutDashboard, Megaphone, Plane, QrCode, UserRound } from 'lucide-react';
import { useAuth } from '../auth';
import { cx } from './ui';

const ROLE = { admin: 'Yönetici', teacher: 'Öğretim Elemanı', student: 'Öğrenci' };

export default function Layout() {
  const { user } = useAuth();
  const items = [
    ...(user.role === 'admin'
      ? [
          { to: '/admin', label: 'Yönetim', icon: LayoutDashboard },
          { to: '/courses', label: 'Dersler', icon: BookOpen, end: true },
        ]
      : [{ to: '/', label: 'Derslerim', icon: BookOpen, end: true }]),
    ...(user.role === 'student' ? [{ to: '/scan', label: 'QR Yoklama', icon: QrCode }] : []),
    { to: '/announcements', label: 'Duyurular', icon: Megaphone },
    { to: '/profile', label: 'Profil', icon: UserRound },
  ];
  return (
    <div className="min-h-dvh pb-24">
      <header className="sticky top-0 z-30 bg-sky-900 pt-[env(safe-area-inset-top)] text-white shadow">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3">
          <div className="grid size-9 place-items-center rounded-lg bg-white/10">
            <Plane className="size-5" />
          </div>
          <div className="min-w-0">
            <div className="font-semibold leading-tight">ERÜ Havacılık Fakültesi</div>
            <div className="truncate text-xs text-sky-200">
              {user.role === 'admin' ? 'Yönetici Paneli' : user.role === 'teacher' ? 'Öğretim Elemanı Paneli' : 'Öğrenci Paneli'}
            </div>
          </div>
          <div className="ml-auto text-right text-xs leading-tight">
            <div className="font-medium">{user.name}</div>
            <div className="text-sky-200">{ROLE[user.role]}</div>
          </div>
          <Link to="/kilavuz" title="Kullanım kılavuzu" aria-label="Kullanım kılavuzu" className="-mr-1 rounded-lg p-1.5 text-sky-100 hover:bg-white/10">
            <CircleHelp className="size-5" />
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-5">
        <Outlet />
      </main>
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
        <div className="mx-auto flex max-w-md">
          {items.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                cx('flex flex-1 flex-col items-center gap-0.5 py-2.5 text-xs font-medium', isActive ? 'text-sky-700' : 'text-slate-500')
              }
            >
              <Icon className="size-6" />
              {label}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
