import { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import PrivateRoute from './routes/PrivateRoute';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';

const ListeNominativePrint = lazy(() => import('./pages/ListeNominativePrint'));
const BulletinNotesPrint = lazy(() => import('./pages/BulletinNotesPrint'));

// anciennes adresses : elles ouvrent la même page dans le tableau de bord
const ANCIENNES = { reinscription: 'reinscription', versements: 'versement', notes: 'notes', note: 'notes', scolarite: 'frais', matieres: 'matieres', repartition: 'matieres', utilisateurs: 'utilisateur' };

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Suspense fallback={<p className="p-6 text-slate-500">Chargement…</p>}>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route element={<PrivateRoute />}>
              <Route path="/dashboard" element={<Dashboard />} />
              {Object.entries(ANCIENNES).map(([chemin, page]) => <Route key={chemin} path={`/${chemin}`} element={<Navigate to={`/dashboard?page=${page}`} replace />} />)}
              <Route path="/impression/liste-nominative" element={<ListeNominativePrint />} />
              <Route path="/impression/bulletin-notes" element={<BulletinNotesPrint />} />
            </Route>
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </AuthProvider>
  );
}
