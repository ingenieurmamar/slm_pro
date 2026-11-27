import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import logo from '../assets/Logo_CPFPT_HINDA.jpg';

export default function Login() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { login } = useAuth();
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      // Envoi du mot de passe tel quel (sans hachage côté client)
      await login(username.trim(), password);
      navigate('/dashboard');
    } catch (err) {
      setError(err.response?.data?.message || 'Erreur de connexion');
    } finally {
      setLoading(false);
    }
  };

  const inputClass =
    'w-full rounded-lg border border-slate-300 bg-white px-4 py-3 text-slate-800 placeholder-slate-400 ' +
    'transition duration-200 focus:border-[#3f86d0] focus:outline-none focus:ring-4 focus:ring-[#3f86d0]/20';

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 px-6 py-12">
      <form
        onSubmit={handleSubmit}
        className="login-card-enter w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-8 shadow-lg"
      >
        {/* Logo circulaire en tête de la fenêtre de connexion */}
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="login-logo-pop rounded-full p-1 ring-4 ring-[#3f86d0]/20 shadow-md">
            <img
              src={logo}
              alt="Logo CPFPT HINDA"
              className="h-24 w-24 rounded-full object-cover"
            />
          </div>
          <h1 className="mt-4 text-2xl font-bold text-[#17406b]">Connexion</h1>
          <p className="mt-1 text-sm text-slate-500">CPFPT HINDA</p>
        </div>

        {error && (
          <p
            role="alert"
            className="login-shake mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
          >
            {error}
          </p>
        )}

        <label htmlFor="username" className="mb-1.5 block text-sm font-semibold text-slate-700">
          Nom d&apos;utilisateur
        </label>
        <input
          id="username"
          className={`${inputClass} mb-5`}
          autoComplete="username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          required
          autoFocus
        />

        <label htmlFor="password" className="mb-1.5 block text-sm font-semibold text-slate-700">
          Mot de passe
        </label>
        <div className="relative mb-8">
          <input
            id="password"
            type={showPassword ? 'text' : 'password'}
            className={`${inputClass} pr-24`}
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <button
            type="button"
            onClick={() => setShowPassword(!showPassword)}
            className="absolute inset-y-0 right-3 my-auto h-fit rounded px-2 py-1 text-sm font-semibold text-[#3f86d0] transition hover:bg-blue-50 hover:text-[#17406b] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#3f86d0]"
          >
            {showPassword ? 'Masquer' : 'Afficher'}
          </button>
        </div>

        <button
          className="w-full rounded-lg bg-[#17406b] px-4 py-3 font-semibold text-white shadow-sm transition duration-200 hover:-translate-y-0.5 hover:bg-[#10304f] hover:shadow active:translate-y-0 focus:outline-none focus-visible:ring-4 focus-visible:ring-[#c4923a]/50 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:translate-y-0"
          disabled={loading}
        >
          {loading ? 'Connexion en cours…' : 'Se connecter'}
        </button>

        <p className="mt-8 text-center text-xs text-slate-400">
          © {new Date().getFullYear()} CPFPT HINDA
        </p>
      </form>

      <style>{`
        @keyframes loginCardEnter {
          from {
            opacity: 0;
            transform: translateY(14px) scale(0.985);
          }
          to {
            opacity: 1;
            transform: translateY(0) scale(1);
          }
        }
        @keyframes loginLogoPop {
          0% {
            opacity: 0;
            transform: scale(0.75);
          }
          70% {
            transform: scale(1.04);
          }
          100% {
            opacity: 1;
            transform: scale(1);
          }
        }
        @keyframes loginShake {
          0%, 100% { transform: translateX(0); }
          25% { transform: translateX(-5px); }
          75% { transform: translateX(5px); }
        }

        .login-card-enter {
          animation: loginCardEnter 0.45s cubic-bezier(0.22, 1, 0.36, 1) both;
        }
        .login-logo-pop {
          animation: loginLogoPop 0.55s cubic-bezier(0.22, 1, 0.36, 1) 0.08s both;
        }
        .login-shake {
          animation: loginShake 0.28s ease-in-out;
        }

        @media (prefers-reduced-motion: reduce) {
          .login-card-enter,
          .login-logo-pop,
          .login-shake {
            animation: none !important;
          }
        }
      `}</style>
    </div>
  );
}