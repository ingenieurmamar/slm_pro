import { useEffect, useState } from 'react';
import axios from 'axios';
import Toast from '../components/Toast';

const API = '/api';

export default function Notes() {
  const token = localStorage.getItem('token');
  const auth = { headers: { Authorization: `Bearer ${token}` } };

  const [toast, setToast] = useState(null);
  const showToast = (message, type = 'info') => setToast({ message, type });

  const [notes, setNotes] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setLoading(true);
    axios
      .get(`${API}/inscription/notes`, auth)
      .then((res) => setNotes(Array.isArray(res.data) ? res.data : []))
      .catch(() => showToast('Erreur lors du chargement des notes', 'error'))
      .finally(() => setLoading(false));
    // eslint-disable-next-line
  }, []);

  return (
    <div className="min-h-screen bg-slate-50 p-4 md:p-6">
      <Toast
        message={toast?.message}
        type={toast?.type}
        onClose={() => setToast(null)}
      />

      <div className="mx-auto max-w-6xl rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h1 className="mb-4 text-xl font-bold text-[#17406b]">Gestion des notes</h1>

        {loading ? (
          <p className="text-sm text-slate-500">Chargement des notes…</p>
        ) : notes.length === 0 ? (
          <p className="text-sm text-slate-500">Aucune note disponible pour le moment.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-bold uppercase text-slate-700">
                  <th className="px-3 py-2">Matricule</th>
                  <th className="px-3 py-2">Nom</th>
                  <th className="px-3 py-2">Classe</th>
                  <th className="px-3 py-2">Matière</th>
                  <th className="px-3 py-2">Semestre</th>
                  <th className="px-3 py-2">Note/20</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {notes.map((n, i) => (
                  <tr key={`${n.matricule}-${n.matiere}-${i}`}>
                    <td className="px-3 py-2">{n.matricule}</td>
                    <td className="px-3 py-2">{n.nom || '—'}</td>
                    <td className="px-3 py-2">{n.classe || '—'}</td>
                    <td className="px-3 py-2">{n.matiere}</td>
                    <td className="px-3 py-2">{n.semestre}</td>
                    <td className="px-3 py-2 font-semibold">
                      {n.note_finale ?? n.note_semestre ?? '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}