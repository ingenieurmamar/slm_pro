import axios from 'axios';

// Session expirée : retour à la connexion, quelle que soit la page.
axios.interceptors.response.use(
  (r) => r,
  (err) => {
    if (err.response?.status === 401 && !String(err.config?.url).includes('/auth/login')) {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      if (!location.pathname.startsWith('/login')) location.assign('/login?expire=1');
    }
    return Promise.reject(err);
  }
);

async function appel(method, url, { data, params } = {}) {
  const r = await axios({ method, url: `/api${url}`, data, params, headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
  return r.data;
}

export const api = {
  get: (url, params) => appel('get', url, { params }),
  post: (url, data) => appel('post', url, { data }),
  put: (url, data) => appel('put', url, { data }),
  del: (url, params) => appel('delete', url, { params }),
};

export const messageErreur = (err, defaut = 'Une erreur est survenue.') =>
  err?.response?.data?.message || (err?.response ? defaut : 'Serveur injoignable : vérifiez votre connexion internet.');

export const nombre = (n) => Number(n || 0).toLocaleString('fr-FR');
export const fcfa = (n) => `${nombre(n)} F`;
export const dateFr = (d) => (d ? String(d).slice(0, 10).split('-').reverse().join('/') : '—');
/** Date de naissance : champ libre dans la base, on ne met en forme que « 2008-03-02 ». */
export const dateNaissance = (d) => (/^\d{4}-\d{2}-\d{2}/.test(d || '') ? dateFr(d) : String(d || '').trim());
export const sansAccent = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
