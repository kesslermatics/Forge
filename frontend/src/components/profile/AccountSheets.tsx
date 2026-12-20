import { useState } from 'react';
import { KeyRound, Loader2, Plus, Trash2, Unplug } from 'lucide-react';
import { createPersonalApiKey, disconnectGoogleHealth, revokePersonalApiKey, startGoogleHealthConnection, updateUserProfile } from '../../api/api';
import type { GoogleHealthStatus, PersonalApiKey, UserInfo } from '../../api/api';
import ApiKeyCreatedDialog from '../ApiKeyCreatedDialog';
import ConfirmDialog from '../ConfirmDialog';
import { DIM, EMBER, EMBER_BG, FAINT, TEXT } from '../forge/workshop';
import { EditSheet, Field, INPUT, INPUT_STYLE, LINE } from './ui';
import { parseNumber } from './format';
import type { Feedback } from './ui';

/** Name and height: the name greets you, the height feeds the energy estimates. */
export function PersonSheet({ user, onSaved, onClose }: { user: UserInfo; onSaved: () => Promise<unknown>; onClose: () => void }) {
  const [firstName, setFirstName] = useState(user.first_name ?? '');
  const [height, setHeight] = useState(user.height_cm?.toString() ?? '');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);

  const submit = async () => {
    const parsed = parseNumber(height);
    if (parsed !== null && (Number.isNaN(parsed) || parsed < 80 || parsed > 280)) { setFeedback({ type: 'error', text: 'Bitte eine Größe zwischen 80 und 280 cm.' }); return; }
    setSaving(true); setFeedback(null);
    try { await updateUserProfile({ first_name: firstName.trim() || null, height_cm: parsed }); await onSaved(); onClose(); }
    catch (caught: unknown) { setFeedback({ type: 'error', text: caught instanceof Error ? caught.message : 'Profil konnte nicht gespeichert werden.' }); setSaving(false); }
  };

  return <EditSheet label="Über dich" title="Über dich" onClose={onClose} onSave={() => void submit()} saving={saving} feedback={feedback}>
    <Field label="Vorname"><input value={firstName} maxLength={100} onChange={(event) => setFirstName(event.target.value)} placeholder="Wie soll dich Forge nennen?" className={INPUT} style={INPUT_STYLE} /></Field>
    <Field label="Größe" unit="cm" hint="Für den Kalorienbedarf."><input inputMode="decimal" value={height} onChange={(event) => setHeight(event.target.value)} placeholder="z. B. 180" className={INPUT} style={INPUT_STYLE} /></Field>
  </EditSheet>;
}

/** Recipes from Crave arrive in the Forge account with the same e-mail; this links one whose username is no e-mail. */
export function CraveSheet({ user, onSaved, onClose }: { user: UserInfo; onSaved: () => Promise<unknown>; onClose: () => void }) {
  const [email, setEmail] = useState(user.crave_email ?? '');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const viaUsername = user.username.includes('@');

  const submit = async () => {
    setSaving(true); setFeedback(null);
    try { await updateUserProfile({ crave_email: email.trim() || null }); await onSaved(); onClose(); }
    catch (caught: unknown) { setFeedback({ type: 'error', text: caught instanceof Error ? caught.message : 'Die E-Mail konnte nicht gespeichert werden.' }); setSaving(false); }
  };

  return <EditSheet label="Crave" title="Crave" onClose={onClose} onSave={() => void submit()} saving={saving} feedback={feedback}
    intro={'In Crave gibt es bei jedem Rezept unter „Zutaten kopieren“ den Button „An Forge senden“. Das Rezept wartet dann hier auf Home, bis du es trackst.'}>
    <Field label="E-Mail deines Crave-Kontos" hint={viaUsername
      ? `Leer lassen, wenn es ${user.username} ist: Dann passt es schon.`
      : 'Nur nötig, weil dein Forge-Benutzername keine E-Mail ist.'}>
      <input type="email" inputMode="email" autoComplete="email" value={email} maxLength={320} onChange={(event) => setEmail(event.target.value)}
        placeholder={viaUsername ? user.username : 'name@beispiel.de'} className={INPUT} style={INPUT_STYLE} />
    </Field>
  </EditSheet>;
}

/** Finished workouts go to Google Health on their own once connected. */
export function GoogleHealthSheet({ status, onChanged, onClose }: { status: GoogleHealthStatus; onChanged: (status: GoogleHealthStatus) => void; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);

  const connect = async () => {
    setBusy(true); setFeedback(null);
    try { window.location.assign((await startGoogleHealthConnection()).authorization_url); }
    catch (caught: unknown) { setFeedback({ type: 'error', text: caught instanceof Error ? caught.message : 'Google Health konnte nicht gestartet werden.' }); setBusy(false); }
  };
  const disconnect = async () => {
    setBusy(true); setFeedback(null);
    try { onChanged(await disconnectGoogleHealth()); setFeedback({ type: 'success', text: 'Getrennt. Bereits exportierte Workouts bleiben in Google Health.' }); }
    catch (caught: unknown) { setFeedback({ type: 'error', text: caught instanceof Error ? caught.message : 'Google Health konnte nicht getrennt werden.' }); }
    finally { setBusy(false); }
  };

  const reauth = status.status === 'reauthorization_required';
  return <EditSheet label="Google Health" title="Google Health" onClose={onClose} feedback={feedback}
    onSave={!status.configured ? undefined : status.connected ? undefined : () => void connect()} saving={busy} saveLabel={reauth ? 'Erneut verbinden' : 'Mit Google verbinden'}
    intro={!status.configured
      ? 'Im Backend fehlen noch die OAuth-Zugangsdaten für Google.'
      : status.connected ? 'Abgeschlossene Workouts werden automatisch als Training in Google Health eingetragen.' : 'Verbinde dein Google-Konto, dann landen abgeschlossene Workouts automatisch in Google Health.'}>
    {status.connected && <div className="space-y-1.5 text-[13px]" style={{ color: DIM }}>
      {status.last_exported_at && <p>Letzter Export: <span style={{ color: TEXT }}>{new Date(status.last_exported_at).toLocaleString('de-DE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span></p>}
      {status.failed_exports > 0 && <p style={{ color: '#fbbf24' }}>{status.failed_exports} {status.failed_exports === 1 ? 'Export ist' : 'Exporte sind'} fehlgeschlagen.</p>}
    </div>}
    {reauth && <p className="text-[12.5px]" style={{ color: '#fbbf24' }}>{status.last_error ?? 'Die Google-Freigabe muss erneuert werden.'}</p>}
    {status.connected && <button type="button" onClick={() => void disconnect()} disabled={busy} className="tap flex h-12 w-full items-center justify-center gap-2 rounded-2xl text-[14px] font-semibold disabled:opacity-60" style={{ color: '#fca5a5', background: 'rgba(248,113,113,0.08)' }}>
      {busy ? <Loader2 size={16} className="animate-spin" /> : <Unplug size={16} />}Trennen
    </button>}
  </EditSheet>;
}

const when = (iso: string) => new Date(iso).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' });

/** Personal keys for MCP and other agents: create one, see when each was used, revoke it. */
export function ApiKeysSheet({ keys, onKeys, onClose }: { keys: PersonalApiKey[]; onKeys: (keys: PersonalApiKey[]) => void; onClose: () => void }) {
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);
  const [created, setCreated] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<PersonalApiKey | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);

  const create = async () => {
    if (!name.trim()) return;
    setCreating(true); setFeedback(null);
    try {
      const { api_key, ...summary } = await createPersonalApiKey(name.trim());
      onKeys([summary, ...keys]); setName(''); setCreated(api_key);
    } catch (caught: unknown) { setFeedback({ type: 'error', text: caught instanceof Error ? caught.message : 'Schlüssel konnte nicht erstellt werden.' }); }
    finally { setCreating(false); }
  };
  const revoke = async (key: PersonalApiKey) => {
    setBusyId(key.id); setFeedback(null);
    try { await revokePersonalApiKey(key.id); onKeys(keys.map((item) => item.id === key.id ? { ...item, revoked_at: new Date().toISOString() } : item)); }
    catch (caught: unknown) { setFeedback({ type: 'error', text: caught instanceof Error ? caught.message : 'Schlüssel konnte nicht widerrufen werden.' }); }
    finally { setBusyId(null); }
  };

  const live = keys.filter((key) => !key.revoked_at);
  const revoked = keys.filter((key) => key.revoked_at);
  return <>
    <EditSheet label="API-Schlüssel" title="API-Schlüssel" onClose={onClose} feedback={feedback}
      intro="Für MCP-Clients und andere Agenten. Ein Schlüssel hat vollen Zugriff auf deine Daten und läuft nicht ab.">
      <div className="flex gap-2">
        <input value={name} maxLength={100} onChange={(event) => setName(event.target.value)} placeholder="Name, z. B. Claude Desktop" aria-label="Name des Schlüssels" className={`${INPUT} min-w-0 flex-1`} style={INPUT_STYLE}
          onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void create(); } }} />
        <button type="button" onClick={() => void create()} disabled={creating || !name.trim()} aria-label="Schlüssel erstellen" className="tap flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl disabled:opacity-40" style={{ color: EMBER, background: EMBER_BG }}>
          {creating ? <Loader2 size={17} className="animate-spin" /> : <Plus size={18} />}
        </button>
      </div>
      {keys.length > 0 && <div className="overflow-hidden rounded-2xl" style={{ border: `1px solid ${LINE}` }}>
        {[...live, ...revoked].map((key, index) => <div key={key.id} className="flex items-center gap-3 px-3.5 py-3" style={{ borderTop: index ? `1px solid ${LINE}` : 'none', opacity: key.revoked_at ? 0.5 : 1 }}>
          <KeyRound size={16} className="shrink-0" style={{ color: key.revoked_at ? FAINT : EMBER }} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14px]" style={{ color: TEXT }}>{key.name}</p>
            <p className="truncate text-[11.5px]" style={{ color: FAINT }}><span className="font-mono">{key.prefix}…</span> · {key.revoked_at ? 'widerrufen' : key.last_used_at ? `zuletzt ${when(key.last_used_at)}` : 'noch nie benutzt'}</p>
          </div>
          {!key.revoked_at && <button type="button" onClick={() => setRevoking(key)} disabled={busyId === key.id} aria-label={`${key.name} widerrufen`} className="tap flex h-10 w-10 items-center justify-center rounded-xl disabled:opacity-40 relative hit" style={{ color: '#fca5a5' }}>
            {busyId === key.id ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} />}
          </button>}
        </div>)}
      </div>}
    </EditSheet>
    <ApiKeyCreatedDialog apiKey={created} onClose={() => setCreated(null)} />
    <ConfirmDialog open={revoking !== null} destructive busy={busyId !== null} title="Schlüssel widerrufen?" confirmLabel="Widerrufen"
      description={revoking ? `„${revoking.name}“ funktioniert danach sofort nicht mehr.` : ''}
      onCancel={() => setRevoking(null)} onConfirm={() => { const key = revoking; setRevoking(null); if (key) void revoke(key); }} />
  </>;
}
