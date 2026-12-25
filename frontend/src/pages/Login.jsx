import { useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { CircleAlert, Eye, EyeOff, LockKeyhole, LogIn, UserRound } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { Bouton } from '../components/ui';
import { messageErreur } from '../utils/api';
import logo from '../assets/Logo_CPFPT_HINDA.jpg';

const ANNEE = new Date().getFullYear();

export default function Login() {
  const [params] = useSearchParams();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [erreur, setErreur] = useState(params.has('expire') ? 'Votre session a expiré : reconnectez-vous.' : '');
  const [attente, setAttente] = useState(false);
  const { login, isAuth, loading } = useAuth();
  const navigate = useNavigate();

  if (!loading && isAuth) return <Navigate to="/dashboard" replace />;

  const envoyer = async (e) => {
    e.preventDefault();
    setErreur('');
    setAttente(true);
    try {
      await login(username.trim(), password);
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setErreur(messageErreur(err, 'Erreur de connexion.'));
      setAttente(false);
    }
  };

  return (
    <div className="grid min-h-screen bg-white lg:grid-cols-[1.1fr_1fr]">
      <div className="relative hidden overflow-hidden bg-gradient-to-br from-nuit via-marine to-azur p-14 text-white lg:flex lg:flex-col lg:justify-end">
        <div className="absolute -right-32 -top-32 size-[30rem] rounded-full border-[3rem] border-white/5" />
        <div className="absolute -right-10 top-20 size-72 rounded-full border-[2rem] border-white/5" />
        <img src={logo} alt="" className="mb-8 size-32 rounded-full shadow-2xl ring-8 ring-white/15" />
        <h1 className="text-5xl font-extrabold tracking-tight">CPFPT HINDA</h1>
        <p className="mt-3 max-w-md text-lg text-sky-100">Centre privé de formation professionnelle et technique</p>
        <p className="mt-10 text-sm text-sky-200">SLM Pro · inscriptions, versements, notes et bulletins</p>
      </div>
      <div className="grid place-items-center p-6">
        <form onSubmit={envoyer} className="page-entree w-full max-w-sm space-y-5">
          <div className="text-center lg:text-left">
            <img src={logo} alt="Logo CPFPT HINDA" className="mx-auto mb-5 size-24 rounded-full shadow-lg ring-4 ring-azur/20 lg:hidden" />
            <h2 className="text-2xl font-extrabold tracking-tight text-slate-900">Connexion</h2>
            <p className="mt-1 text-sm text-slate-500">Entrez vos identifiants pour continuer</p>
          </div>
          {erreur && <p role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"><CircleAlert className="mt-0.5 size-4 shrink-0" />{erreur}</p>}
          <label className="block"><span className="mb-1.5 block text-sm font-semibold text-slate-700">Nom d'utilisateur</span>
            <span className="relative block"><UserRound className="absolute left-3.5 top-3.5 size-4.5 text-slate-400" /><input className="champ py-3 pl-10" autoComplete="username" autoFocus required value={username} onChange={(e) => setUsername(e.target.value)} /></span>
          </label>
          <label className="block"><span className="mb-1.5 block text-sm font-semibold text-slate-700">Mot de passe</span>
            <span className="relative block"><LockKeyhole className="absolute left-3.5 top-3.5 size-4.5 text-slate-400" /><input type={visible ? 'text' : 'password'} className="champ px-10 py-3" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
              <button type="button" onClick={() => setVisible(!visible)} aria-label={visible ? 'Masquer le mot de passe' : 'Afficher le mot de passe'} className="absolute right-2 top-1.5 rounded-lg p-2 text-slate-400 hover:text-marine">{visible ? <EyeOff className="size-4.5" /> : <Eye className="size-4.5" />}</button></span>
          </label>
          <Bouton type="submit" ton="primaire" icone={LogIn} attente={attente} className="w-full py-3">Se connecter</Bouton>
          <p className="text-center text-xs text-slate-400">© {ANNEE} CPFPT HINDA</p>
        </form>
      </div>
    </div>
  );
}
