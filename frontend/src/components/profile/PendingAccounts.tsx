import { useEffect, useState } from 'react';
import { UserPlus } from 'lucide-react';
import { approveUser, deleteWaitingUser, getPendingUsers } from '../../api/api';
import type { PendingUser } from '../../api/api';
import ConfirmDialog from '../ConfirmDialog';
import { DIM, EMBER, FAINT } from '../forge/workshop';
import { Row, Section } from './ui';
import { dayMonth } from './format';

/** Only for admins: accounts that registered and wait to be let in. */
export default function PendingAccounts() {
  const [users, setUsers] = useState<PendingUser[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [removing, setRemoving] = useState<PendingUser | null>(null);
  const load = () => getPendingUsers().then(setUsers).catch((err: unknown) => setError(err instanceof Error ? err.message : 'Konnte nicht laden.'));
  useEffect(() => { void load(); }, []);

  const act = async (id: string, work: () => Promise<unknown>) => {
    setBusy(id); setError('');
    try { await work(); await load(); } catch (err: unknown) { setError(err instanceof Error ? err.message : 'Hat nicht geklappt.'); }
    setBusy(null);
  };

  return <Section title="Neue Konten">
    {users === null && !error && <Row divider={false} icon={<UserPlus size={18} />} label="Lädt …" />}
    {users?.length === 0 && <Row divider={false} icon={<UserPlus size={18} />} label="Niemand wartet" detail="Neue Konten erscheinen hier und können sich erst einloggen, wenn du sie freischaltest." />}
    {users?.map((item, index) => <Row key={item.id} divider={index > 0} icon={<UserPlus size={18} />} label={item.first_name || item.username}
      detail={<span style={{ color: FAINT }}>{item.first_name ? `${item.username} · ` : ''}registriert am {item.created_at ? dayMonth(item.created_at.slice(0, 10)) : '?'}</span>}
      trailing={<span className="flex shrink-0 gap-2">
        <button type="button" disabled={busy === item.id} onClick={() => setRemoving(item)} className="tap h-8 rounded-xl px-3 text-[12.5px] font-semibold disabled:opacity-50 relative hit"
          style={{ color: DIM, background: 'rgba(255,247,235,0.06)' }}>Löschen</button>
        <button type="button" disabled={busy === item.id} onClick={() => void act(item.id, () => approveUser(item.id))} className="tap h-8 rounded-xl px-3 text-[12.5px] font-semibold disabled:opacity-50 relative hit"
          style={{ color: '#1d0f03', background: EMBER }}>Freischalten</button>
      </span>} />)}
    {error && <p className="px-4 py-3 text-[13px]" style={{ color: '#f87171' }}>{error}</p>}
    <ConfirmDialog open={removing !== null} title="Konto löschen?" destructive confirmLabel="Löschen" busy={busy === removing?.id}
      description={`${removing?.username ?? ''} wird mit allem gelöscht, was das Konto angelegt hat.`}
      onCancel={() => setRemoving(null)}
      onConfirm={() => { const target = removing; setRemoving(null); if (target) void act(target.id, () => deleteWaitingUser(target.id)); }} />
  </Section>;
}
