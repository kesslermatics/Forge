import { useState } from 'react';
import { UserPlus } from 'lucide-react';
import { approveUser, deleteWaitingUser, getPendingUsers } from '../../api/api';
import type { PendingUser } from '../../api/api';
import ConfirmDialog from '../ConfirmDialog';
import { DIM, EMBER } from '../forge/workshop';
import { Row, Section } from './ui';
import { dayMonth } from './format';

/** Only for admins, and only while somebody waits to be let in. */
export default function PendingAccounts({ users, onUsers }: { users: PendingUser[]; onUsers: (users: PendingUser[]) => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [removing, setRemoving] = useState<PendingUser | null>(null);

  const act = async (id: string, work: () => Promise<unknown>) => {
    setBusy(id); setError('');
    try { await work(); onUsers(await getPendingUsers().catch(() => users.filter((item) => item.id !== id))); }
    catch (caught: unknown) { setError(caught instanceof Error ? caught.message : 'Hat nicht geklappt.'); }
    setBusy(null);
  };

  if (!users.length) return null;
  return <Section title={users.length === 1 ? 'Ein neues Konto wartet' : `${users.length} neue Konten warten`}>
    {users.map((item, index) => <Row key={item.id} divider={index > 0} icon={<UserPlus size={18} />} label={item.first_name || item.username}
      detail={<>{item.first_name ? `${item.username} · ` : ''}registriert am {item.created_at ? dayMonth(item.created_at.slice(0, 10)) : '?'}</>}
      trailing={<span className="flex shrink-0 gap-2" style={{ opacity: busy === item.id ? 0.5 : 1, transition: 'opacity 0.2s ease-out' }}>
        <button type="button" disabled={busy === item.id} onClick={() => setRemoving(item)} className="tap hit relative h-9 rounded-xl px-3 text-[12.5px] font-semibold" style={{ color: DIM, background: 'rgba(255,247,235,0.06)' }}>Löschen</button>
        <button type="button" disabled={busy === item.id} onClick={() => void act(item.id, () => approveUser(item.id))} className="tap hit relative h-9 rounded-xl px-3 text-[12.5px] font-semibold" style={{ color: '#1d0f03', background: EMBER }}>Freischalten</button>
      </span>} />)}
    {error && <p role="alert" className="px-4 py-3 text-[13px]" style={{ color: '#f87171' }}>{error}</p>}
    <ConfirmDialog open={removing !== null} title="Konto löschen?" destructive confirmLabel="Löschen" busy={busy === removing?.id}
      description={`${removing?.username ?? ''} wird mit allem gelöscht, was das Konto angelegt hat.`}
      onCancel={() => setRemoving(null)}
      onConfirm={() => { const target = removing; setRemoving(null); if (target) void act(target.id, () => deleteWaitingUser(target.id)); }} />
  </Section>;
}
