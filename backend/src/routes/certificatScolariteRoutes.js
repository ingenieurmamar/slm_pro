import { Router } from 'express';
import { pool } from '../config/db.js';
import { authenticate } from '../middleware/auth.js';

const router = Router();

const CACHE_TTL_MS = 60_000;
let enteteCache = { data: null, expiresAt: 0 };
let classesSuivCache = { map: null, expiresAt: 0 };
let groupesComposantCache = { bundle: null, expiresAt: 0 };

function construireObservation({ typeObs, classeActuelle, classeSuivante, observationLibre }) {
  const act = String(classeActuelle || '').trim();
  const suiv = String(classeSuivante || '').trim();
  const libre = String(observationLibre || '').trim();

  if (typeObs === 'passe') {
    return suiv ? `Passe en classe de ${suiv}` : 'Passe en classe de ';
  }
  if (typeObs === 'redouble') {
    return act ? `Redouble la classe de ${act}` : 'Redouble la classe de ';
  }
  if (typeObs === 'frequente') {
    return act ? `Fréquente la classe de ${act}` : 'Fréquente la classe de ';
  }
  return libre;
}

function formaterPhoto(val) {
  if (!val) return '';
  if (typeof val === 'string') {
    if (val.startsWith('data:image')) return val;
    return `data:image/jpeg;base64,${val}`;
  }
  if (Buffer.isBuffer(val) && val.length > 0) {
    return `data:image/jpeg;base64,${val.toString('base64')}`;
  }
  return '';
}

async function recupererEnteteCached() {
  const now = Date.now();
  if (enteteCache.data && enteteCache.expiresAt > now) {
    return enteteCache.data;
  }

  let row = null;
  try {
    const [adminRows] = await pool.query(
      "SELECT * FROM entete WHERE id = 'Admin' LIMIT 1"
    );
    if (adminRows.length) {
      row = adminRows[0];
    } else {
      const [anyRows] = await pool.query('SELECT * FROM entete LIMIT 1');
      if (anyRows.length) row = anyRows[0];
    }
  } catch {
    row = null;
  }

  const pick = (obj, keys, fallback = '') => {
    if (!obj) return fallback;
    for (const k of keys) {
      if (obj[k] !== undefined && obj[k] !== null && String(obj[k]).trim() !== '') {
        return String(obj[k]).trim();
      }
    }
    return fallback;
  };

  const photoBuffer =
    row?.photo ?? row?.logo ?? row?.image ?? row?.entete_img ?? null;

  const formatted = {
    nom_ecole: pick(
      row,
      ['nom_ecole', 'ecole', 'nom_etablissement', 'etablissement', 'nom'],
      'CPFPT HINDA'
    ),
    ville: pick(row, ['ville', 'localite', 'commune'], 'Agadez'),
    fonction: pick(
      row,
      ['fonction', 'titre_signataire', 'directeur', 'chef_etablissement'],
      'Le Directeur'
    ),
    telephone: pick(row, ['tel_ecole', 'tel', 'telephone', 'contact', 'contacts'], ''),
    email: pick(row, ['email_ecole', 'email', 'mail'], ''),
    adresse: pick(row, ['adresse_ecole', 'adresse', 'bp', 'boite_postale'], ''),
    ministere: pick(row, ['ministere_pays', 'ministere', 'tutelle', 'pays'], ''),
    sous_titre: pick(row, ['sous_titre', 'devise_ecole', 'devise', 'slogan'], ''),
    photo_url: formaterPhoto(photoBuffer),
  };

  enteteCache = { data: formatted, expiresAt: now + CACHE_TTL_MS };
  return formatted;
}

async function recupererClassesSuivMapCached() {
  const now = Date.now();
  if (classesSuivCache.map && classesSuivCache.expiresAt > now) {
    return classesSuivCache.map;
  }

  const map = {};
  try {
    const [rows] = await pool.query(
      'SELECT classe, niveau, classe_suiv FROM classe'
    );
    for (const r of rows) {
      const cKey = String(r.classe || '').trim();
      const nKey = String(r.niveau || '').trim();
      const suiv = String(r.classe_suiv || '').trim();
      if (!cKey) continue;
      if (nKey) {
        map[`${cKey}|||${nKey}`] = suiv;
      }
      if (!map[cKey] && suiv) {
        map[cKey] = suiv;
      }
    }
  } catch {
    // Ignore si table classe absente
  }

  classesSuivCache = { map, expiresAt: now + CACHE_TTL_MS };
  return map;
}

async function recupererGroupesComposantCached(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && groupesComposantCache.bundle && groupesComposantCache.expiresAt > now) {
    return groupesComposantCache.bundle;
  }

  const [rows] = await pool.query(
    `SELECT TRIM(annee_scolaire) AS annee_scolaire,
            TRIM(classe) AS classe,
            TRIM(matricule) AS matricule,
            TRIM(nom) AS nom,
            TRIM(COALESCE(niveau, '')) AS niveau,
            TRIM(COALESCE(genre, '')) AS genre
     FROM composant
     WHERE annee_scolaire IS NOT NULL AND TRIM(annee_scolaire) <> ''
       AND classe IS NOT NULL AND TRIM(classe) <> ''
       AND matricule IS NOT NULL AND TRIM(matricule) <> ''
     GROUP BY TRIM(annee_scolaire),
              TRIM(classe),
              TRIM(matricule),
              TRIM(nom),
              TRIM(COALESCE(niveau, '')),
              TRIM(COALESCE(genre, ''))
     ORDER BY annee_scolaire DESC, classe ASC, nom ASC, matricule ASC`
  );

  const anneesSet = new Set();
  const classesSetParAnnee = new Map();
  const elevesParCle = new Map();

  for (const r of rows) {
    const an = String(r.annee_scolaire || '').trim();
    const cl = String(r.classe || '').trim();
    const mat = String(r.matricule || '').trim();
    const nom = String(r.nom || '').trim();
    const niv = String(r.niveau || '').trim();
    const genre = String(r.genre || '').trim();

    if (!an || !cl || !mat) continue;

    anneesSet.add(an);

    if (!classesSetParAnnee.has(an)) {
      classesSetParAnnee.set(an, new Set());
    }
    classesSetParAnnee.get(an).add(cl);

    const cle = `${an}|||${cl}`;
    if (!elevesParCle.has(cle)) {
      elevesParCle.set(cle, []);
    }
    elevesParCle.get(cle).push({
      matricule: mat,
      nom,
      classe: cl,
      annee_scolaire: an,
      niveau: niv,
      genre,
    });
  }

  const annees = Array.from(anneesSet).sort((a, b) => b.localeCompare(a, 'fr'));
  const classesParAnnee = {};
  for (const [an, setCl] of classesSetParAnnee.entries()) {
    classesParAnnee[an] = Array.from(setCl).sort((a, b) => a.localeCompare(b, 'fr'));
  }

  const bundle = {
    annees,
    classesParAnnee,
    elevesParCle,
  };

  groupesComposantCache = { bundle, expiresAt: now + CACHE_TTL_MS };
  return bundle;
}

router.get('/options', authenticate, async (req, res, next) => {
  try {
    const step = String(req.query.step || 'annees').trim();
    const anneeScolaire = String(req.query.annee_scolaire || '').trim();
    const classe = String(req.query.classe || '').trim();

    if (step === 'all') {
      const [bundle, entete, classesSuivMap] = await Promise.all([
        recupererGroupesComposantCached(),
        recupererEnteteCached(),
        recupererClassesSuivMapCached(),
      ]);

      const elevesParAnneeClasse = {};
      for (const [cle, liste] of bundle.elevesParCle.entries()) {
        elevesParAnneeClasse[cle] = liste;
      }

      return res.json({
        annees: bundle.annees,
        classesParAnnee: bundle.classesParAnnee,
        elevesParAnneeClasse,
        entete,
        classesSuivMap,
      });
    }

    if (step === 'annees') {
      const [bundle, entete, classesSuivMap] = await Promise.all([
        recupererGroupesComposantCached(),
        recupererEnteteCached(),
        recupererClassesSuivMapCached(),
      ]);

      return res.json({
        annees: bundle.annees,
        classesParAnnee: bundle.classesParAnnee,
        entete,
        classesSuivMap,
      });
    }

    if (step === 'classes') {
      if (!anneeScolaire) return res.json({ classes: [] });
      const bundle = await recupererGroupesComposantCached();
      return res.json({
        classes: bundle.classesParAnnee[anneeScolaire] || [],
      });
    }

    if (step === 'eleves') {
      if (!anneeScolaire || !classe) return res.json({ eleves: [] });
      const bundle = await recupererGroupesComposantCached();
      const cle = `${anneeScolaire}|||${classe}`;
      return res.json({
        eleves: (bundle.elevesParCle.get(cle) || []).slice(0, 1000),
      });
    }

    return res.json({});
  } catch (err) {
    next(err);
  }
});

router.get('/', authenticate, async (req, res, next) => {
  try {
    const anneeScolaire = String(req.query.annee_scolaire || '').trim();
    const classe = String(req.query.classe || '').trim();
    const matricule = String(req.query.matricule || '').trim();

    const typeObs = String(req.query.type_obs || 'frequente').trim();
    let classeSuivante = String(req.query.classe_suivante || '').trim();
    const observationLibre = String(req.query.observations || '').trim();

    if (!anneeScolaire || !classe || !matricule) {
      return res.status(400).json({
        message: 'Veuillez renseigner annee_scolaire, classe et matricule.',
      });
    }

    const [[eleves], classesSuivMap, entete] = await Promise.all([
      pool.query(
        `SELECT matricule, nom, genre, date_naissance, lieu_naissance,
                classe, annee_scolaire, niveau, autre
         FROM composant
         WHERE TRIM(annee_scolaire) = ?
           AND TRIM(classe) = ?
           AND TRIM(matricule) = ?
         LIMIT 1`,
        [anneeScolaire, classe, matricule]
      ),
      recupererClassesSuivMapCached(),
      recupererEnteteCached(),
    ]);

    if (!eleves.length) {
      return res.status(404).json({
        message: 'Aucun élève trouvé dans composant pour ces critères.',
      });
    }

    const eleve = eleves[0];
    const classeActuelle = String(eleve.classe || classe).trim();
    const niveau = String(eleve.niveau || '').trim();
    const genre = String(eleve.genre || '').trim().toUpperCase();

    if (!classeSuivante && classeActuelle) {
      classeSuivante =
        (niveau && classesSuivMap[`${classeActuelle}|||${niveau}`]) ||
        classesSuivMap[classeActuelle] ||
        '';
    }

    const nomEcole =
      entete.nom_ecole ||
      String(eleve.autre || 'CPFPT HINDA').trim();
    const ville = entete.ville || 'Agadez';
    const fonction = entete.fonction || 'Le Directeur';

    const estLycee =
      niveau
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase() === 'lycee';

    const signataireIntro = estLycee
      ? `Je soussigné le Proviseur du ${nomEcole}, Certifie que :`
      : `Je soussigné ${fonction} du ${nomEcole}, Certifie que :`;

    const neMention = genre === 'F' ? 'née le ' : 'né le ';

    const observationsFinale = construireObservation({
      typeObs,
      classeActuelle,
      classeSuivante,
      observationLibre,
    });

    res.json({
      certificat: {
        matricule: String(eleve.matricule || matricule).trim(),
        nom: String(eleve.nom || '').trim(),
        genre,
        ne_mention: neMention,
        date_naissance: String(eleve.date_naissance || '').trim(),
        lieu_naissance: String(eleve.lieu_naissance || '').trim(),
        classe: classeActuelle,
        niveau,
        annee_scolaire: String(eleve.annee_scolaire || anneeScolaire).trim(),
        nom_ecole: nomEcole,
        ville,
        fonction,
        signataire_intro: signataireIntro,
        type_obs: typeObs,
        classe_suivante: classeSuivante,
        observations: observationsFinale,
        genere_le: new Date().toISOString(),
        entete,
      },
    });
  } catch (err) {
    next(err);
  }
});

export default router;