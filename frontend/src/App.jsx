import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';

import { AuthProvider } from './contexts/AuthContext';
import PrivateRoute from './routes/PrivateRoute';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Reinscription from './pages/Reinscription';
import Versements from './pages/Versements';
import Notes from './pages/Notes';
import FraisScolarite from './pages/FraisScolarite';
import RepartitionCrud from './pages/RepartitionCrud';
import Utilisateurs from './pages/Utilisateurs';
import ListeNominativePrint from './pages/ListeNominativePrint';
import BulletinNotesPrint from './pages/BulletinNotesPrint';

function ModuleEnCours({ titre }) {
  return (
    <div className="min-h-screen bg-slate-50 p-6">
      <div className="mx-auto max-w-4xl rounded-xl border border-dashed border-slate-300 bg-white p-8 text-slate-600">
        Le module « {titre} » est en cours de création dans <code>src/pages/</code>.
      </div>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />

          <Route element={<PrivateRoute />}>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/reinscription" element={<Reinscription />} />
            <Route path="/versements" element={<Versements />} />
            <Route path="/notes" element={<Notes />} />
            <Route path="/scolarite" element={<FraisScolarite />} />
            <Route path="/matieres" element={<RepartitionCrud />} />
            <Route path="/repartition" element={<RepartitionCrud />} />
            <Route path="/utilisateurs" element={<Utilisateurs />} />
            <Route path="/impression/liste-nominative" element={<ListeNominativePrint />} />
            <Route path="/impression/bulletin-notes" element={<BulletinNotesPrint />} />
          </Route>

          <Route path="/" element={<Navigate to="/login" replace />} />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}