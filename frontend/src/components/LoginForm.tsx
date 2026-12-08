import { useState } from 'react';
import { useNavigate, Link, useLocation } from 'react-router-dom';
import { loginUser } from '../api/api';
import { Eye, EyeOff } from 'lucide-react';
import { useLanguage } from '../i18n';
import AuthShell from './auth/AuthShell';
import HammerButton from './auth/HammerButton';

const EMBER = '#ffb35c';
const LABEL = 'rgba(242,236,226,0.6)';
/** Time for the success blow before the app opens. */
const BLOW_MS = 650;

function LoginFormInner() {
    const navigate = useNavigate();
    const location = useLocation();
    const justRegistered = (location.state as { registered?: boolean } | null)?.registered;
    const { t } = useLanguage();

    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [showPw, setShowPw] = useState(false);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const [strikes, setStrikes] = useState(0);
    const [won, setWon] = useState(false);
    const [shakes, setShakes] = useState(0);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault(); setError(''); setLoading(true); setStrikes((value) => value + 1);
        try {
            await loginUser(username, password);
            setLoading(false); setWon(true);
            try { navigator.vibrate?.([20, 40, 30]); } catch { /* unsupported */ }
            let next = '/dashboard';
            try { next = sessionStorage.getItem('forge-after-login') || next; sessionStorage.removeItem('forge-after-login'); } catch { /* private mode */ }
            window.setTimeout(() => navigate(next), BLOW_MS);
        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : 'Anmeldung fehlgeschlagen.');
            setShakes((value) => value + 1);
            setLoading(false);
        }
    };

    return (
        <form onSubmit={handleSubmit} className="space-y-4">
            {justRegistered && <Notice type="success" text={t('login.justRegistered')} />}
            {error && <Notice type="error" text={error} />}

            <div>
                <label className="mb-1.5 block text-[12px]" style={{ color: LABEL }}>{t('login.username')}</label>
                <input type="text" className="input-forge" autoComplete="username"
                    placeholder={t('login.usernamePlaceholder')}
                    value={username} onChange={e => setUsername(e.target.value)} required />
            </div>

            <div>
                <label className="mb-1.5 block text-[12px]" style={{ color: LABEL }}>{t('login.password')}</label>
                <div className="relative">
                    <input type={showPw ? 'text' : 'password'} className="input-forge pr-11" autoComplete="current-password"
                        placeholder={t('login.passwordPlaceholder')}
                        value={password} onChange={e => setPassword(e.target.value)} required />
                    <button type="button" onClick={() => setShowPw(s => !s)} aria-label={showPw ? 'Passwort verbergen' : 'Passwort zeigen'}
                        className="tap absolute right-1.5 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center" style={{ color: 'rgba(242,236,226,0.45)' }}>
                        {showPw ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                </div>
            </div>

            <HammerButton label={t('login.submit')} busyLabel={t('login.submitting')} busy={loading} strikes={strikes} won={won} shakes={shakes} />

            <p className="pt-1 text-center text-[13px]" style={{ color: 'rgba(242,236,226,0.5)' }}>
                {t('login.noAccount')}{' '}
                <Link to="/register" className="font-semibold" style={{ color: EMBER }}>{t('login.createOne')}</Link>
            </p>
        </form>
    );
}

export default function LoginForm() {
    return <AuthShell subtitle={(lang) => (lang === 'de' ? 'Melde dich an und schmiede weiter' : 'Sign in and keep forging')}><LoginFormInner /></AuthShell>;
}


function Notice({ type, text }: { type: 'success' | 'error'; text: string }) {
    return (
        <div className="rounded-xl px-4 py-2.5 text-[12.5px]"
            style={{
                background: type === 'success' ? 'rgba(255,211,143,0.1)' : 'rgba(248,113,113,0.1)',
                border: `1px solid ${type === 'success' ? 'rgba(255,211,143,0.35)' : 'rgba(248,113,113,0.3)'}`,
                color: type === 'success' ? '#ffd38f' : '#fca5a5',
            }}>
            {text}
        </div>
    );
}
