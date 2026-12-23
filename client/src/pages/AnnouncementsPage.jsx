import { useState } from 'react';
import { Megaphone } from 'lucide-react';
import { useApi } from '../api';
import { useAuth } from '../auth';
import { AnnouncementCard, AnnouncementComposer } from '../components/AnnouncementTools';
import { CLASS_YEARS, Empty, ErrorBox, Select, Spinner, classLabel } from '../components/ui';

/** Tüm duyurular: öğrenci kendisine gelenleri görür, öğretim elemanı ve yönetici hedef seçerek yayınlar */
export default function AnnouncementsPage({ title = 'Duyurular' }) {
  const { user } = useAuth();
  const staff = user.role !== 'student';
  const { data, error, loading, reload } = useApi('/announcements');
  const courses = useApi('/courses');
  const [filter, setFilter] = useState('');
  const list = (data?.announcements ?? []).filter((a) => {
    if (!filter) return true;
    if (filter === 'all') return !a.courses.length && !a.years;
    const [kind, id] = filter.split(':');
    return kind === 'c' ? a.courses.some((c) => c.id === Number(id)) : a.years?.includes(Number(id));
  });
  return (
    <div>
      {title && <h1 className="mb-4 text-xl font-semibold">{title}</h1>}
      {staff && <AnnouncementComposer courses={courses.data?.courses ?? []} onPosted={reload} />}
      <Select value={filter} onChange={(e) => setFilter(e.target.value)} className="mb-4 sm:w-72" aria-label="Duyuruları filtrele">
        <option value="">Tüm duyurular</option>
        <option value="all">Herkese yapılanlar</option>
        {(staff ? CLASS_YEARS : user.classYear != null ? [user.classYear] : []).map((y) => (
          <option key={y} value={`y:${y}`}>{classLabel(y)}</option>
        ))}
        {courses.data?.courses.map((c) => (
          <option key={c.id} value={`c:${c.id}`}>{c.name}</option>
        ))}
      </Select>
      {loading ? (
        <Spinner />
      ) : (
        <>
          <ErrorBox error={error} />
          {data && list.length === 0 && <Empty icon={Megaphone} title={filter ? 'Bu filtreye uyan duyuru yok' : 'Henüz duyuru yok'} />}
          <div className="space-y-3">
            {list.map((a) => <AnnouncementCard key={a.id} a={a} onDeleted={reload} />)}
          </div>
        </>
      )}
    </div>
  );
}
