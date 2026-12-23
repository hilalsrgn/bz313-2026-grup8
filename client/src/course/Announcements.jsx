import { Link } from 'react-router-dom';
import { Megaphone } from 'lucide-react';
import { useApi } from '../api';
import { AnnouncementCard, AnnouncementComposer } from '../components/AnnouncementTools';
import { Empty, ErrorBox, Spinner } from '../components/ui';

export default function Announcements({ course }) {
  const { data, error, loading, reload } = useApi(`/courses/${course.id}/announcements`);
  return (
    <div>
      {course.isTeacher && (
        <>
          <AnnouncementComposer course={course} onPosted={reload} />
          <p className="mb-4 text-sm text-slate-500">
            Sınıfa, birden çok derse ya da herkese duyuru için <Link to="/announcements" className="font-medium text-sky-700 hover:underline">Duyurular</Link> sayfasını kullan.
          </p>
        </>
      )}
      {loading ? (
        <Spinner />
      ) : (
        <>
          <ErrorBox error={error} />
          {data?.announcements.length === 0 && <Empty icon={Megaphone} title="Henüz duyuru yok" />}
          <div className="space-y-3">
            {data?.announcements.map((a) => <AnnouncementCard key={a.id} a={a} onDeleted={reload} showAudience={a.courses.length > 1} />)}
          </div>
        </>
      )}
    </div>
  );
}
