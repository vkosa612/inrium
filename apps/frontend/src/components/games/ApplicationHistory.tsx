import { formatKyivDateTime } from '@inrium/shared';
import type { ApplicationEvent } from '@/lib/api';
import { APPLICATION_EVENT_LABEL } from '@/lib/game-labels';

/** Хід заявки від подання до останнього рішення. Одну подію не показуємо: вона повторює саму картку. */
export default function ApplicationHistory({ events }: { events?: ApplicationEvent[] }) {
  if (!events || events.length < 2) return null;

  return (
    <details style={{ marginTop: 12, fontSize: 13, color: 'var(--text-dim)' }}>
      <summary style={{ cursor: 'pointer' }}>Історія заявки ({events.length})</summary>
      <ol style={{ margin: '10px 0 0', paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 8 }}>
        {events.map((event) => (
          <li key={event.id}>
            <strong style={{ color: 'var(--text)' }}>{APPLICATION_EVENT_LABEL[event.type] ?? event.type}</strong>
            {event.actorRole === 'ADMIN' && ' (адміністратор)'}
            {' · '}
            <span style={{ color: 'var(--text-muted)' }}>{formatKyivDateTime(event.createdAt)}</span>
            {event.note && <div style={{ fontStyle: 'italic', overflowWrap: 'anywhere' }}>«{event.note}»</div>}
          </li>
        ))}
      </ol>
    </details>
  );
}
