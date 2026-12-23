import { PlainDoc, useKvkk } from '../components/Kvkk';
import { Card, ErrorBox, Spinner } from '../components/ui';
import { PublicShell } from './Guide';

export default function KvkkPage() {
  const kvkk = useKvkk();
  return (
    <PublicShell>
      {kvkk.loading ? <Spinner /> : kvkk.error ? <ErrorBox error={kvkk.error} /> : <Card><PlainDoc text={kvkk.data.text} /></Card>}
    </PublicShell>
  );
}
