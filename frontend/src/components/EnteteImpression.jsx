import { useEffect, useMemo, useState } from 'react';
import axios from 'axios';
import logoCpfpt from '../assets/Logo_CPFPT_HINDA.jpg';

const API = '/api';

const ENTETE_DEFAUT = {
  ministere_pays: "Région d'Agadez\nDépartement d'Arlit\nIEFPT/ARLIT",
  devise_ecole: 'CPFPT/HINDA',
  ouverture_ecole: '',
  device_pays: '',
};

function nettoyerTexte(val = '') {
  return String(val)
    .replace(/d&Arlit/gi, "d'Arlit")
    .replace(/&apos;/gi, "'");
}

function splitLignes(texte = '') {
  return String(texte || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}

function filtrerOuverture(texte = '') {
  return splitLignes(texte)
    .filter((ligne) => {
      const norm = ligne
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
      return norm !== "departement d'arlit";
    })
    .join('\n');
}

function extraireEntete(data = {}) {
  const ministereRaw = data.ministere_pays;
  const deviseEcoleRaw =
    data.devise_ecole !== undefined && data.devise_ecole !== null && data.devise_ecole !== ''
      ? data.devise_ecole
      : data.nom_ecole;
  const ouvertureRaw = data.ouverture_ecole;
  const devicePaysRaw =
    data.device_pays !== undefined && data.device_pays !== null && data.device_pays !== ''
      ? data.device_pays
      : data.devis_pays;

  return {
    ministere_pays:
      ministereRaw !== undefined && ministereRaw !== null && String(ministereRaw).trim() !== ''
        ? nettoyerTexte(ministereRaw)
        : null,
    devise_ecole:
      deviseEcoleRaw !== undefined &&
      deviseEcoleRaw !== null &&
      String(deviseEcoleRaw).trim() !== ''
        ? nettoyerTexte(deviseEcoleRaw)
        : null,
    ouverture_ecole:
      ouvertureRaw !== undefined && ouvertureRaw !== null
        ? filtrerOuverture(nettoyerTexte(ouvertureRaw))
        : null,
    device_pays:
      devicePaysRaw !== undefined && devicePaysRaw !== null
        ? nettoyerTexte(devicePaysRaw)
        : null,
  };
}

export default function EnteteImpression({
  idSite = '',
  titre = '',
  logoMaxHeight = '96px',
  className = '',
  forcerNouvelEntete = false,
}) {
  const token = localStorage.getItem('token');
  const auth = useMemo(
    () => ({ headers: { Authorization: `Bearer ${token}` } }),
    [token]
  );

  const [entete, setEntete] = useState(ENTETE_DEFAUT);

  useEffect(() => {
    if (forcerNouvelEntete) {
      setEntete(ENTETE_DEFAUT);
      return;
    }

    const controller = new AbortController();
    const query = idSite ? `?id_site=${encodeURIComponent(idSite)}` : '';

    axios
      .get(`${API}/inscription/entete${query}`, { ...auth, signal: controller.signal })
      .then((r) => {
        if (r.data && typeof r.data === 'object' && Object.keys(r.data).length > 0) {
          const parsed = extraireEntete(r.data);
          setEntete((prev) => ({
            ministere_pays: parsed.ministere_pays ?? prev.ministere_pays,
            devise_ecole: parsed.devise_ecole ?? prev.devise_ecole,
            ouverture_ecole:
              parsed.ouverture_ecole !== null ? parsed.ouverture_ecole : prev.ouverture_ecole,
            device_pays:
              parsed.device_pays !== null ? parsed.device_pays : prev.device_pays,
          }));
        }
      })
      .catch((err) => {
        if (!axios.isCancel(err)) {
          // Conserve ENTETE_DEFAUT
        }
      });

    return () => controller.abort();
  }, [idSite, forcerNouvelEntete, auth]);

  const lignesMinistere = useMemo(
    () => splitLignes(entete.ministere_pays),
    [entete.ministere_pays]
  );

  const lignesDeviseEcole = useMemo(
    () => splitLignes(entete.devise_ecole),
    [entete.devise_ecole]
  );

  const lignesOuverture = useMemo(
    () => splitLignes(entete.ouverture_ecole),
    [entete.ouverture_ecole]
  );

  const lignesDevicePays = useMemo(
    () => splitLignes(entete.device_pays),
    [entete.device_pays]
  );

  return (
    <header className={`mb-3 pb-2 ${className}`}>
      <div className="flex items-center justify-between gap-4">
        {/* Gauche : Texte administratif + grand espace + Logo */}
        <div
          className="flex min-w-0 flex-1 items-center"
          style={{ gap: '64px' }}
        >
          <div className="min-w-0 text-left leading-snug" style={{ fontSize: '11.5pt' }}>
            {lignesMinistere.map((ligne, idx) => (
              <div key={`min-${idx}`} className="font-semibold">
                {ligne}
              </div>
            ))}

            {lignesDeviseEcole.map((ligne, idx) => (
              <div
                key={`dec-${idx}`}
                className="font-bold uppercase text-[#17406b] print:text-black"
                style={{ fontSize: '12.5pt' }}
              >
                {ligne}
              </div>
            ))}

            {lignesOuverture.map((ligne, idx) => (
              <div key={`ouv-${idx}`} style={{ fontSize: '10.5pt' }}>
                {ligne}
              </div>
            ))}
          </div>

          <img
            src={logoCpfpt}
            alt="Logo CPFPT Hinda"
            className="w-auto shrink-0 object-contain"
            style={{ maxHeight: logoMaxHeight }}
          />
        </div>

        {/* Droite : Devise du pays (device_pays) */}
        {lignesDevicePays.length > 0 && (
          <div
            className="shrink-0 text-right font-bold italic leading-snug"
            style={{ fontSize: '11.5pt' }}
          >
            {lignesDevicePays.map((ligne, idx) => (
              <div key={`dp-${idx}`}>{ligne}</div>
            ))}
          </div>
        )}
      </div>

      {titre && (
        <h1
          className="mt-3 text-center font-bold uppercase underline"
          style={{ fontSize: '17pt' }}
        >
          {titre}
        </h1>
      )}
    </header>
  );
}