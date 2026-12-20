import { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { registerUser } from '../api/api';
import { Eye, EyeOff } from 'lucide-react';
import { useLanguage } from '../i18n';
import AuthShell from './auth/AuthShell';
import HammerButton from './auth/HammerButton';

const EMBER = '#ffb35c';
const LABEL = 'rgba(242,236,226,0.6)';
const BLOW_MS = 650;

function RegisterFormInner() {
    const navigate = useNavigate();
    const { t } = useLanguage();

    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [confirm, setConfirm] = useState('');
    const [showPw, setShowPw] = useState(false);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);
    const [strikes, setStrikes] = useState(0);
    const [won, setWon] = useState(false);
    const [shakes, setShakes] = useState(0);

    const fail = (message: string) => { setError(message); setShakes((value) => value + 1); };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault(); setError('');
        setStrikes((value) => value + 1);
        if (password !== confirm) { fail(t('register.passwordMismatch')); return; }
        if (password.length < 8) { fail(t('register.passwordTooShort')); return; }
        setLoading(true);
        try {
            await registerUser(username, password);
            setLoading(false); setWon(true);
            try { navigator.vibrate?.([20, 40, 30]); } catch { /* unsupported */ }
            window.setTimeout(() => navigate('/login', { state: { registered: true } }), BLOW_MS);
        } catch (err: unknown) {
            setLoading(false);
            fail(err instanceof Error ? err.message : 'Registrierung fehlgeschlagen.');
        }
    };

    return (
        <form onSubmit={handleSubmit} className="space-y-4">
            {error && <div className="rounded-xl px-4 py-2.5 text-[12.5px]" style={{ background: 'rgba(248,113,113,0.1)', border: '1px solid rgba(248,113,113,0.3)', color: '#fca5a5' }}>{error}</div>}

            <div>
                <label className="mb-1.5 block text-[12px]" style={{ color: LABEL }}>{t('register.username')}</label>
                <input type="text" className="input-forge" autoComplete="username"
                    placeholder={t('register.usernamePlaceholder')}
                    value={username} onChange={e => setUsername(e.target.value)} required minLength={3} maxLength={50} />
            </div>

            <div>
                <label className="mb-1.5 block text-[12px]" style={{ color: LABEL }}>{t('register.password')}</label>
                <div className="relative">
                    <input type={showPw ? 'text' : 'password'} className="input-forge pr-11" autoComplete="new-password"
                        placeholder={t('register.passwordPlaceholder')}
                        value={password} onChange={e => setPassword(e.target.value)} required minLength={8} />
                    <button type="button" onClick={() => setShowPw(s => !s)} aria-label={showPw ? 'Passwort verbergen' : 'Passwort zeigen'}
                        className="tap absolute right-1.5 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center hit" style={{ color: 'rgba(242,236,226,0.45)' }}>
                        {showPw ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                </div>
            </div>

            <div>
                <label className="mb-1.5 block text-[12px]" style={{ color: LABEL }}>{t('register.confirm')}</label>
                <input type="password" className="input-forge" autoComplete="new-password"
                    placeholder={t('register.confirmPlaceholder')}
                    value={confirm} onChange={e => setConfirm(e.target.value)} required />
            </div>

            <HammerButton label={t('register.submit')} busyLabel={t('register.submitting')} busy={loading} strikes={strikes} won={won} shakes={shakes} />

            <p className="pt-1 text-center text-[13px]" style={{ color: 'rgba(242,236,226,0.5)' }}>
                {t('register.hasAccount')}{' '}
                <Link to="/login" className="font-semibold" style={{ color: EMBER }}>{t('register.signIn')}</Link>
            </p>
        </form>
    );
}

export default function RegisterForm() {
    return <AuthShell subtitle={(lang) => (lang === 'de' ? 'Erstelle dein Konto und leg los' : 'Create your account and get going')}><RegisterFormInner /></AuthShell>;
}
