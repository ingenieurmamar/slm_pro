import { Router } from 'express';
import { pool } from '../config/db.js';
import { authenticate, requireDroit } from '../middleware/auth.js';
import { AppError } from '../middleware/errorHandler.js';
import { situation, synchroniser } from '../utils/solde.js';

const router = Router();

const NIVEAUX_PAR_DEFAUT = ['Elementaire', 'Moyen', 'Superieur'];

const CACHE_TTL_MS = 60_000;
let groupesComposantCache = { data: null, expiresAt: 0 };

function normaliser(v = '') {
  return String(v)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '');
}

function premiereLettreNiveau(niveau) {
  const n = normaliser(niveau);
  const lettre = n.charAt(0);
  return lettre ? lettre.toUpperCase() : 'X';
}

function nettoyerTexte(v = '') {
  return String(v ?? '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/d&Arlit/gi, "d'Arlit")
    .replace(/&apos;/gi, "'")
    .split('\n')
    .map((ligne) => ligne.trim())
    .filter((ligne, idx, arr) => ligne !== '' || (idx > 0 && idx < arr.length - 1))
    .join('\n')
    .trim();
}

function invaliderCacheGroupesComposant() {
  groupesComposantCache = { data: null, expiresAt: 0 };
}

async function recupererGroupesComposant(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && groupesComposantCache.data && groupesComposantCache.expiresAt > now) {
    return groupesComposantCache.data;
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
  const classesParAnneeMap = new Map();
  const elevesParAnneeClasse = {};

  for (const r of rows) {
    const an = String(r.annee_scolaire || '').trim();
    const cl = String(r.classe || '').trim();
    const mat = String(r.matricule || '').trim();
    const nom = String(r.nom || '').trim();
    const niv = String(r.niveau || '').trim();
    const genre = String(r.genre || '').trim();

    if (!an || !cl || !mat) continue;

    anneesSet.add(an);

    if (!classesParAnneeMap.has(an)) {
      classesParAnneeMap.set(an, new Set());
    }
    classesParAnneeMap.get(an).add(cl);

    const cle = `${an}|||${cl}`;
    if (!elevesParAnneeClasse[cle]) {
      elevesParAnneeClasse[cle] = [];
    }
    elevesParAnneeClasse[cle].push({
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
  for (const [an, setCl] of classesParAnneeMap.entries()) {
    classesParAnnee[an] = Array.from(setCl).sort((a, b) => a.localeCompare(b, 'fr'));
  }

  const payload = {
    annees,
    classesParAnnee,
    elevesParAnneeClasse,
  };

  groupesComposantCache = { data: payload, expiresAt: now + CACHE_TTL_MS };
  return payload;
}

function normaliserMatriculeCle(matricule) {
  return String(matricule || '')
    .trim()
    .replace(/\s+/g, '')
    .toUpperCase();
}

async function chargerMatriculesExistantsParLettre(connOrPool, lettre) {
  const suffixe = `%/${String(lettre || '').toUpperCase()}`;
  const existants = new Set();

  const [rowsComp] = await connOrPool.query(
    `SELECT matricule
     FROM composant
     WHERE matricule LIKE ?`,
    [suffixe]
  );
  for (const r of rowsComp) {
    const cle = normaliserMatriculeCle(r.matricule);
    if (cle) existants.add(cle);
  }

  const [rowsRecap] = await connOrPool.query(
    `SELECT matricule
     FROM recap
     WHERE matricule LIKE ?`,
    [suffixe]
  );
  for (const r of rowsRecap) {
    const cle = normaliserMatriculeCle(r.matricule);
    if (cle) existants.add(cle);
  }

  return existants;
}

async function matriculeExisteEnBase(connOrPool, matricule) {
  const matClean = String(matricule || '').trim();
  const cle = normaliserMatriculeCle(matClean);
  if (!cle) return false;

  const parts = cle.split('/');
  if (parts.length === 2 && parts[1]) {
    const ensemble = await chargerMatriculesExistantsParLettre(connOrPool, parts[1]);
    return ensemble.has(cle);
  }

  const [rowsComp] = await connOrPool.query(
    'SELECT 1 FROM composant WHERE TRIM(matricule) = ? LIMIT 1',
    [matClean]
  );
  if (rowsComp.length) return true;

  const [rowsRecap] = await connOrPool.query(
    'SELECT 1 FROM recap WHERE TRIM(matricule) = ? LIMIT 1',
    [matClean]
  );
  return rowsRecap.length > 0;
}

const nouvelleCle = (e, annee, site) =>
  String(e.annee_scolaire || '').trim() !== annee || String(e.id_site || '').trim() !== site;

router.get('/groupes-composant', authenticate, async (req, res, next) => {
  try {
    const force = String(req.query.refresh || '').trim() === '1';
    const data = await recupererGroupesComposant(force);
    res.json(data);
  } catch (err) {
    next(err);
  }
});

router.get('/entete', authenticate, async (req, res, next) => {
  try {
    const { id_site } = req.query;

    const [cols] = await pool.query('SHOW COLUMNS FROM entete');
    const colNames = new Set(cols.map((c) => c.Field));

    const selectFields = [
      'ministere_pays',
      'nom_ecole',
      'ouverture_ecole',
      'adresse_ecole',
      'devis_pays',
      'devise_pays',
    ].filter((f) => colNames.has(f));

    let row = {};
    if (selectFields.length) {
      let sql = `SELECT ${selectFields.join(', ')} FROM entete`;
      const params = [];

      if (id_site && colNames.has('id_site')) {
        sql += ' WHERE id_site = ?';
        params.push(id_site);
      }

      sql += ' LIMIT 1';
      const [rows] = await pool.query(sql, params);
      row = rows[0] || {};
    }

    const ministereNettoye = nettoyerTexte(row.ministere_pays || '');
    const estAncienMinistere =
      ministereNettoye.includes('DREN/A/EP/PLN/AGADEZ') ||
      ministereNettoye.includes('IEFPT/ARLIT');

    const nomEcoleNettoye = nettoyerTexte(row.nom_ecole || '');
    const estAncienneEcole =
      nomEcoleNettoye.toUpperCase() === 'CPFPT/HINDA ARLIT';

    const adresseNettoyee = nettoyerTexte(row.adresse_ecole || '');

    const enteteFinal = {
      ministere_pays:
        !ministereNettoye || estAncienMinistere
          ? "Région d'Agadez\nDépartement d'Arlit\nIEFPT/ARLIT"
          : ministereNettoye,
      nom_ecole:
        !nomEcoleNettoye || estAncienneEcole
          ? 'CPFPT/HINDA'
          : nomEcoleNettoye,
      ouverture_ecole: nettoyerTexte(row.ouverture_ecole || ''),
      adresse_ecole:
        !adresseNettoyee
          ? "Adresse : Derrière la MJC d'Arlit"
          : adresseNettoyee,
      devis_pays: nettoyerTexte(row.devis_pays || row.devise_pays || ''),
    };

    res.json(enteteFinal);
  } catch (err) {
    next(err);
  }
});

router.get('/niveaux', authenticate, async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      "SELECT DISTINCT TRIM(niveau) AS niveau FROM classe WHERE niveau IS NOT NULL AND TRIM(niveau) <> '' ORDER BY niveau"
    );

    const map = new Map();
    for (const r of rows) {
      const val = String(r.niveau).trim();
      const key = normaliser(val);
      if (key && !map.has(key)) {
        map.set(key, val);
      }
    }

    for (const def of NIVEAUX_PAR_DEFAUT) {
      const key = normaliser(def);
      if (!map.has(key)) {
        map.set(key, def);
      }
    }

    res.json(Array.from(map.values()));
  } catch (err) {
    next(err);
  }
});

router.get('/classes', authenticate, async (req, res, next) => {
  try {
    const { niveau } = req.query;
    const [cols] = await pool.query('SHOW COLUMNS FROM classe');
    const colNames = new Set(cols.map((c) => c.Field));

    const champs = ['classe', 'niveau', 'classe_suiv', 'niv_suiv'].filter((c) =>
      colNames.has(c)
    );
    const selectClause = champs.length ? champs.join(', ') : '*';

    let sql = `SELECT ${selectClause} FROM classe WHERE 1=1`;
    const params = [];

    if (niveau && colNames.has('niveau')) {
      sql += ' AND TRIM(niveau) = ?';
      params.push(String(niveau).trim());
    }

    if (colNames.has('classe')) {
      sql += ' ORDER BY classe';
    }

    const [rows] = await pool.query(sql, params);
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

router.get('/sites', authenticate, async (req, res, next) => {
  try {
    const [cols] = await pool.query('SHOW COLUMNS FROM site');
    const colNames = new Set(cols.map((c) => c.Field));

    const idCol = colNames.has('id')
      ? 'id'
      : colNames.has('id_site')
        ? 'id_site AS id'
        : null;

    const nomCol = colNames.has('nom')
      ? 'nom'
      : colNames.has('libelle')
        ? 'libelle AS nom'
        : colNames.has('designation')
          ? 'designation AS nom'
          : null;

    if (!idCol || !nomCol) {
      return res.status(500).json({
        message: 'Structure de la table site incompatible',
        colonnes: Array.from(colNames),
      });
    }

    const selectCols = [idCol, nomCol];
    if (colNames.has('adresse')) {
      selectCols.push('adresse');
    }

    const orderBy = colNames.has('nom') ? 'ORDER BY nom' : '';
    const [rows] = await pool.query(`SELECT ${selectCols.join(', ')} FROM site ${orderBy}`);
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

router.get('/frais', authenticate, async (req, res, next) => {
  try {
    const { annee, niveau } = req.query;
    if (!annee || !niveau) throw new AppError('annee et niveau requis', 400);
    const [rows] = await pool.query(
      'SELECT frais FROM scolarite WHERE annee_scolaire = ? AND TRIM(niveau) = ?',
      [annee, String(niveau).trim()]
    );
    res.json({ frais: rows.length ? Number(rows[0].frais) : 0 });
  } catch (err) {
    next(err);
  }
});

// ------------------------------------------------------------
// GET /api/inscription/next-matricule?niveau=
// Part de 1 + "/" + 1ère lettre du niveau (ex: 1/E).
// Vérifie en mémoire les matricules existants du niveau :
// dès qu'il n'existe pas, s'arrête sans incrémenter et renvoie la valeur.
// ------------------------------------------------------------
router.get('/next-matricule', authenticate, async (req, res, next) => {
  try {
    const { niveau } = req.query;
    if (!niveau) throw new AppError('niveau requis', 400);

    const lettre = premiereLettreNiveau(niveau);
    const existants = await chargerMatriculesExistantsParLettre(pool, lettre);

    let numero = 1;
    while (numero <= 100000) {
      const candidat = `${numero}/${lettre}`;
      if (!existants.has(normaliserMatriculeCle(candidat))) {
        return res.json({ matricule: candidat });
      }
      numero++;
    }

    throw new AppError('Impossible de générer un matricule unique', 500);
  } catch (err) {
    next(err);
  }
});

// ------------------------------------------------------------
// POST /api/inscription — Créer un élève
// ------------------------------------------------------------
router.post('/', authenticate, requireDroit('inscription'), async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const {
      matricule, nom, genre, date_naissance, lieu_naissance,
      classe, niveau, annee_scolaire, tel, id_site,
    } = req.body;

    const requis = { matricule, nom, genre, date_naissance, classe, niveau, annee_scolaire };
    for (const [k, v] of Object.entries(requis)) {
      if (!v) throw new AppError(`Champ manquant : ${k}`, 400);
    }

    const matriculeClean = String(matricule).trim();
    const niveauClean = String(niveau).trim();
    const classeClean = String(classe).trim();
    const siteClean = id_site !== undefined && id_site !== null && String(id_site).trim() !== ''
      ? String(id_site).trim()
      : '1';

    const existe = await matriculeExisteEnBase(conn, matriculeClean);
    if (existe) {
      throw new AppError(`Le matricule ${matriculeClean} existe déjà`, 409);
    }

    const [s] = await conn.query(
      'SELECT frais FROM scolarite WHERE annee_scolaire = ? AND TRIM(niveau) = ?',
      [annee_scolaire, niveauClean]
    );
    const fraisFinal = s.length ? Number(s[0].frais) : 0;

    await conn.query(
      `INSERT INTO composant
        (matricule, nom, genre, date_naissance, lieu_naissance, classe, niveau,
         annee_scolaire, tel, users, frais, solde, statut, id_site,
         date_inscrire, options)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURDATE(), 'V')`,
      [
        matriculeClean, nom.trim(), genre, date_naissance, (lieu_naissance || '').trim(),
        classeClean, niveauClean, annee_scolaire, tel || null,
        req.user.username, fraisFinal, fraisFinal,
        'Inscrit', siteClean,
      ]
    );

    await conn.query(
      `INSERT INTO recap
        (matricule, annee_scolaire, id_site, V1, V2, V3, V4, V5,
         total_verse, frais, solde, taux, users)
       VALUES (?, ?, ?, 0, 0, 0, 0, 0, 0, ?, ?, 0, ?)`,
      [matriculeClean, annee_scolaire, siteClean, fraisFinal, fraisFinal, req.user.username]
    );

    await conn.commit();
    invaliderCacheGroupesComposant();
    res.status(201).json({ message: 'Élève inscrit avec succès', matricule: matriculeClean });
  } catch (err) {
    await conn.rollback();

    if (err.code === 'ER_DUP_ENTRY') {
      return next(new AppError(
        `Le matricule ${req.body.matricule} existe déjà`,
        409
      ));
    }
    next(err);
  } finally {
    conn.release();
  }
});

// ------------------------------------------------------------
// PUT /api/inscription/:id — Modifier un élève inscrit
// ------------------------------------------------------------
router.put('/:id', authenticate, requireDroit('inscription'), async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const id = Number(req.params.id);
    if (!id) {
      throw new AppError('Identifiant élève invalide', 400);
    }

    const [existantRows] = await conn.query(
      'SELECT * FROM composant WHERE id = ? LIMIT 1',
      [id]
    );
    if (!existantRows.length) {
      throw new AppError('Élève introuvable', 404);
    }
    const existant = existantRows[0];

    const {
      nom,
      genre,
      date_naissance,
      lieu_naissance,
      classe,
      niveau,
      annee_scolaire,
      tel,
      id_site,
      statut,
    } = req.body;

    const nomClean = String(nom ?? existant.nom ?? '').trim();
    const genreClean = String(genre ?? existant.genre ?? 'M').trim();
    const dateNaissClean = date_naissance || existant.date_naissance;
    const lieuNaissClean = String(lieu_naissance ?? existant.lieu_naissance ?? '').trim();
    const classeClean = String(classe ?? existant.classe ?? '').trim();
    const niveauClean = String(niveau ?? existant.niveau ?? '').trim();
    const anneeClean = String(annee_scolaire ?? existant.annee_scolaire ?? '').trim();
    const telClean = tel !== undefined ? (String(tel).trim() || null) : existant.tel;
    const siteClean =
      id_site !== undefined && id_site !== null && String(id_site).trim() !== ''
        ? String(id_site).trim()
        : existant.id_site;
    const statutClean = String(statut ?? existant.statut ?? 'Inscrit').trim();

    if (!nomClean || !classeClean || !niveauClean || !anneeClean) {
      throw new AppError('Nom, classe, niveau et année scolaire sont obligatoires', 400);
    }

    const [scolRows] = await conn.query(
      'SELECT frais FROM scolarite WHERE annee_scolaire = ? AND TRIM(niveau) = ? LIMIT 1',
      [anneeClean, niveauClean]
    );
    const memeTarif =
      niveauClean === String(existant.niveau || '').trim() && anneeClean === String(existant.annee_scolaire || '').trim();
    const nouveauxFrais =
      memeTarif && Number(existant.frais) > 0
        ? Number(existant.frais) // frais propres à l'élève : conservés
        : scolRows.length ? Number(scolRows[0].frais) : Number(existant.frais) || 0;

    // situation avant modification : versements et ancien report
    const avant = await situation(conn, existant);
    const change = nouvelleCle(existant, anneeClean, siteClean);
    if (change) {
      const [doublon] = await conn.query(
        'SELECT 1 FROM composant WHERE TRIM(matricule) = TRIM(?) AND TRIM(annee_scolaire) = ? AND TRIM(id_site) = ? AND id <> ? LIMIT 1',
        [existant.matricule, anneeClean, siteClean, id]
      );
      if (doublon.length) throw new AppError(`${existant.matricule} est déjà inscrit en ${anneeClean} sur ce site`, 409);
    }

    await conn.query(
      `UPDATE composant
       SET nom = ?,
           genre = ?,
           date_naissance = ?,
           lieu_naissance = ?,
           classe = ?,
           niveau = ?,
           annee_scolaire = ?,
           tel = ?,
           id_site = ?,
           statut = ?,
           users = ?
       WHERE id = ?`,
      [
        nomClean,
        genreClean,
        dateNaissClean,
        lieuNaissClean,
        classeClean,
        niveauClean,
        anneeClean,
        telClean,
        siteClean,
        statutClean,
        req.user.username,
        id,
      ]
    );

    // les versements, le récapitulatif et les notes suivent l'élève s'il change d'année ou de site
    if (change) {
      for (const table of ['versement', 'recap', 'note']) {
        await conn.query(
          `UPDATE ${table} SET annee_scolaire = ?, id_site = ?
           WHERE TRIM(matricule) = TRIM(?) AND TRIM(annee_scolaire) = TRIM(?) AND TRIM(id_site) = TRIM(?)`,
          [anneeClean, siteClean, existant.matricule, existant.annee_scolaire, existant.id_site]
        );
      }
    }
    await synchroniser(
      conn,
      { ...existant, annee_scolaire: anneeClean, id_site: siteClean },
      { report: avant.report, frais: nouveauxFrais, utilisateur: req.user.username }
    );

    await conn.commit();
    invaliderCacheGroupesComposant();
    res.json({ message: 'Élève mis à jour avec succès' });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
});

// ------------------------------------------------------------
// DELETE /api/inscription/notes?classe=&annee_scolaire=&semestre=&matiere=&id_site=
// (déclarée avant /:id, sinon « notes » serait pris pour un identifiant d'élève)
// ------------------------------------------------------------
router.delete('/notes', authenticate, requireDroit('note'), async (req, res, next) => {
  try {
    const champs = ['classe', 'annee_scolaire', 'semestre', 'matiere', 'id_site'];
    const valeurs = champs.map((c) => String(req.query[c] ?? req.body?.[c] ?? '').trim());
    if (valeurs.some((v) => !v)) {
      throw new AppError('Site, année scolaire, semestre, classe et matière sont obligatoires', 400);
    }
    const [r] = await pool.query(
      `DELETE FROM note WHERE ${champs.map((c) => `TRIM(${c}) = ?`).join(' AND ')}`,
      valeurs
    );
    res.json({ message: 'Notes supprimées', deletedCount: r.affectedRows });
  } catch (err) {
    next(err);
  }
});

// ------------------------------------------------------------
// DELETE /api/inscription/:id — Supprimer un élève inscrit
// ------------------------------------------------------------
router.delete('/:id', authenticate, requireDroit('inscription'), async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const id = Number(req.params.id);
    if (!id) {
      throw new AppError('Identifiant élève invalide', 400);
    }

    const [rows] = await conn.query(
      'SELECT id, matricule, annee_scolaire, id_site FROM composant WHERE id = ? LIMIT 1',
      [id]
    );
    if (!rows.length) {
      throw new AppError('Élève introuvable', 404);
    }
    const eleve = rows[0];

    const [[{ nb }]] = await conn.query(
      'SELECT COUNT(*) AS nb FROM versement WHERE TRIM(matricule) = TRIM(?) AND TRIM(annee_scolaire) = TRIM(?) AND TRIM(id_site) = TRIM(?)',
      [eleve.matricule, eleve.annee_scolaire, eleve.id_site]
    );
    if (Number(nb) > 0) {
      throw new AppError(`Suppression impossible : ${nb} versement(s) enregistrés pour cet élève. Changez plutôt son statut (Abandon, Transfere).`, 409);
    }

    await conn.query(
      `DELETE FROM recap
       WHERE TRIM(matricule) = TRIM(?)
         AND TRIM(annee_scolaire) = TRIM(?)
         AND TRIM(id_site) = TRIM(?)`,
      [eleve.matricule, eleve.annee_scolaire, eleve.id_site]
    );

    const [delResult] = await conn.query('DELETE FROM composant WHERE id = ?', [id]);
    if (delResult.affectedRows === 0) {
      throw new AppError('Élève introuvable', 404);
    }

    await conn.commit();
    invaliderCacheGroupesComposant();
    res.json({ message: 'Élève supprimé avec succès' });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
});

// ------------------------------------------------------------
// GET /api/inscription/eleves?classe=&niveau=&annee=&id_site=&site=
// ------------------------------------------------------------
router.get('/eleves', authenticate, async (req, res, next) => {
  try {
    const { classe, niveau, annee, id_site, site } = req.query;
    const siteFilter = id_site || site;

    let sql = `SELECT id, matricule, nom, genre, date_naissance, lieu_naissance,
                      classe, niveau, annee_scolaire, tel, id_site,
                      classe_redouble, date_inscrire, statut, options
               FROM composant
               WHERE 1=1`;
    const params = [];

    if (classe)     { sql += ' AND TRIM(classe) = ?';         params.push(String(classe).trim()); }
    if (niveau)     { sql += ' AND LOWER(TRIM(niveau)) = LOWER(TRIM(?))'; params.push(String(niveau).trim()); }
    if (annee)      { sql += ' AND TRIM(annee_scolaire) = ?'; params.push(String(annee).trim()); }
    if (siteFilter) { sql += ' AND TRIM(id_site) = ?';        params.push(String(siteFilter).trim()); }

    sql += ' ORDER BY nom ASC';

    const [rows] = await pool.query(sql, params);
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// ------------------------------------------------------------
// GET /api/inscription/bulletin?matricule=&semestre=&annee_scolaire=
// ------------------------------------------------------------
router.get('/bulletin', authenticate, async (req, res, next) => {
  try {
    const { matricule, semestre, annee_scolaire, id_site } = req.query;
    if (!matricule || !semestre || !annee_scolaire) {
      return res.status(400).json({
        message: 'matricule, semestre et annee_scolaire sont requis',
      });
    }

    const eleveWhere = ['TRIM(matricule) = ?', 'TRIM(annee_scolaire) = ?'];
    const eleveParams = [String(matricule).trim(), String(annee_scolaire).trim()];
    if (id_site && String(id_site).trim() !== '') {
      eleveWhere.push('TRIM(id_site) = ?');
      eleveParams.push(String(id_site).trim());
    }

    const [eleves] = await pool.query(
      `SELECT id, matricule, nom, genre, date_naissance, lieu_naissance,
              classe, annee_scolaire, niveau, id_site, statut, users
       FROM composant
       WHERE ${eleveWhere.join(' AND ')}
       LIMIT 1`,
      eleveParams
    );

    const noteWhere = [
      'TRIM(n.matricule) = ?',
      'TRIM(n.semestre) = ?',
      'TRIM(n.annee_scolaire) = ?',
    ];
    const noteParams = [
      String(matricule).trim(),
      String(semestre).trim(),
      String(annee_scolaire).trim(),
    ];
    if (id_site && String(id_site).trim() !== '') {
      noteWhere.push('TRIM(n.id_site) = ?');
      noteParams.push(String(id_site).trim());
    }

    const [notes] = await pool.query(
      `SELECT n.matricule, n.semestre, n.annee_scolaire, n.classe, n.niveau,
              n.matiere, n.devoir1, n.devoir2, n.devoir3, n.devoir4,
              n.interro1, n.interro2, n.interro3, n.interro4,
              n.note_classe, n.compo1, n.compo2, n.compo_finale,
              n.note_semestre, n.rang_matiere, n.code, n.coef, n.ordres,
              n.users, n.appreciation, n.note_annuelle, n.apprec, n.apprec2,
              n.id_site, n.categ, n.compose, n.observe, n.note_finale,
              c.nom, c.genre, c.date_naissance, c.lieu_naissance
       FROM note n
       LEFT JOIN composant c
         ON TRIM(n.matricule) = TRIM(c.matricule)
        AND TRIM(n.annee_scolaire) = TRIM(c.annee_scolaire)
       WHERE ${noteWhere.join(' AND ')}
       ORDER BY COALESCE(n.ordres, 999999) ASC, n.matiere ASC`,
      noteParams
    );

    res.json({
      eleve: eleves[0] || null,
      notes,
    });
  } catch (err) {
    next(err);
  }
});

// ------------------------------------------------------------
// GET /api/inscription/reinscription/eleves?annee=&id_site=&classe=
// ------------------------------------------------------------
router.get('/reinscription/eleves', authenticate, async (req, res, next) => {
  try {
    const { annee, id_site, classe } = req.query;
    let sql = `
      SELECT c.id, c.matricule, c.nom, c.genre, c.date_naissance, c.lieu_naissance,
             c.classe, c.niveau, c.annee_scolaire, c.tel, c.id_site, c.statut, c.options,
             cl.classe_suiv, cl.niv_suiv
      FROM composant c
      LEFT JOIN classe cl ON TRIM(c.classe) = TRIM(cl.classe) AND TRIM(c.niveau) = TRIM(cl.niveau)
      WHERE 1=1
    `;
    const params = [];

    if (annee) {
      sql += ' AND c.annee_scolaire = ?';
      params.push(String(annee).trim());
    }
    if (id_site) {
      sql += ' AND c.id_site = ?';
      params.push(String(id_site).trim());
    }
    if (classe) {
      sql += ' AND c.classe = ?';
      params.push(String(classe).trim());
    }

    sql += ' ORDER BY c.nom ASC';
    const [rows] = await pool.query(sql, params);
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// ------------------------------------------------------------
// POST /api/inscription/reinscription — Réinscrire un élève
// ------------------------------------------------------------
router.post('/reinscription', authenticate, requireDroit('reinscription'), async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const {
      matricule,
      annee_scolaire,
      classe,
      niveau,
      id_site,
      redouble_ant = 'Non',
      classe_redouble = null,
    } = req.body;

    if (!matricule || !annee_scolaire || !classe || !niveau) {
      throw new AppError('matricule, annee_scolaire, classe et niveau sont requis', 400);
    }

    const matClean = String(matricule).trim();
    const anneeClean = String(annee_scolaire).trim();
    const classeClean = String(classe).trim();
    const niveauClean = String(niveau).trim();
    const siteClean = id_site !== undefined && id_site !== null && String(id_site).trim() !== ''
      ? String(id_site).trim()
      : '1';

    const [exist] = await conn.query(
      'SELECT 1 FROM composant WHERE TRIM(matricule) = ? AND TRIM(annee_scolaire) = ? LIMIT 1',
      [matClean, anneeClean]
    );
    if (exist.length) {
      throw new AppError(`L'élève ${matClean} est déjà inscrit pour ${anneeClean}`, 409);
    }

    const [prevRows] = await conn.query(
      `SELECT nom, genre, date_naissance, lieu_naissance, tel
       FROM composant
       WHERE TRIM(matricule) = ?
       ORDER BY (TRIM(id_site) = ?) DESC, id DESC LIMIT 1`,
      [matClean, siteClean]
    );
    if (!prevRows.length) {
      throw new AppError(`Matricule ${matClean} introuvable`, 404);
    }
    const prev = prevRows[0];

    const [s] = await conn.query(
      'SELECT frais FROM scolarite WHERE annee_scolaire = ? AND TRIM(niveau) = ?',
      [anneeClean, niveauClean]
    );
    const fraisFinal = s.length ? Number(s[0].frais) : 0;

    await conn.query(
      `INSERT INTO composant
        (matricule, nom, genre, date_naissance, lieu_naissance, classe, niveau,
         annee_scolaire, tel, users, frais, solde, redouble_ant, classe_redouble,
         statut, id_site, date_inscrire, options)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Réinscrit', ?, CURDATE(), 'V')`,
      [
        matClean, prev.nom, prev.genre, prev.date_naissance, prev.lieu_naissance,
        classeClean, niveauClean, anneeClean, prev.tel || null, req.user.username,
        fraisFinal, fraisFinal, redouble_ant, classe_redouble, siteClean,
      ]
    );

    await conn.query(
      `INSERT INTO recap
        (matricule, annee_scolaire, id_site, V1, V2, V3, V4, V5,
         total_verse, frais, solde, taux, users)
       VALUES (?, ?, ?, 0, 0, 0, 0, 0, 0, ?, ?, 0, ?)`,
      [matClean, anneeClean, siteClean, fraisFinal, fraisFinal, req.user.username]
    );

    await conn.commit();
    invaliderCacheGroupesComposant();
    res.status(201).json({ message: 'Réinscription enregistrée avec succès', matricule: matClean });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
});

// ------------------------------------------------------------
// GET /api/inscription/versements?matricule=&annee=&id_site=
// ------------------------------------------------------------
router.get('/versements', authenticate, async (req, res, next) => {
  try {
    const { matricule, annee, id_site } = req.query;
    let sql = `
      SELECT r.*, c.nom, c.classe, c.niveau
      FROM recap r
      LEFT JOIN composant c
        ON TRIM(r.matricule) = TRIM(c.matricule)
       AND TRIM(r.annee_scolaire) = TRIM(c.annee_scolaire)
       AND TRIM(r.id_site) = TRIM(c.id_site)
      WHERE 1=1
    `;
    const params = [];

    if (matricule) { sql += ' AND TRIM(r.matricule) = ?'; params.push(String(matricule).trim()); }
    if (annee)     { sql += ' AND TRIM(r.annee_scolaire) = ?'; params.push(String(annee).trim()); }
    if (id_site)   { sql += ' AND TRIM(r.id_site) = ?'; params.push(String(id_site).trim()); }

    sql += ' ORDER BY c.nom ASC, r.matricule ASC';
    const [rows] = await pool.query(sql, params);
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// ------------------------------------------------------------
// GET /api/inscription/scolarite?annee=
// ------------------------------------------------------------
router.get('/scolarite', authenticate, async (req, res, next) => {
  try {
    const { annee } = req.query;
    let sql = 'SELECT * FROM scolarite WHERE 1=1';
    const params = [];
    if (annee) {
      sql += ' AND annee_scolaire = ?';
      params.push(String(annee).trim());
    }
    sql += ' ORDER BY annee_scolaire DESC, niveau ASC';
    const [rows] = await pool.query(sql, params);
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// ------------------------------------------------------------
// GET /api/inscription/matieres?classe=
// ------------------------------------------------------------
router.get('/matieres', authenticate, async (req, res, next) => {
  try {
    const { classe } = req.query;
    let sql = 'SELECT classe, matiere, coef, ordres, categorie FROM repartition WHERE 1=1';
    const params = [];
    if (classe) {
      sql += ' AND TRIM(classe) = ?';
      params.push(String(classe).trim());
    }
    sql += ' ORDER BY classe ASC, COALESCE(ordres, 999999) ASC, matiere ASC';
    const [rows] = await pool.query(sql, params);
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// ------------------------------------------------------------
// GET /api/inscription/notes?classe=&annee=&semestre=&id_site=&matiere=
// ------------------------------------------------------------
router.get('/notes', authenticate, async (req, res, next) => {
  try {
    const { classe, annee, semestre, id_site, matiere } = req.query;
    let sql = `
      SELECT n.*, c.nom, c.genre
      FROM note n
      LEFT JOIN composant c
        ON TRIM(n.matricule) = TRIM(c.matricule)
       AND TRIM(n.annee_scolaire) = TRIM(c.annee_scolaire)
       AND TRIM(n.id_site) = TRIM(c.id_site)
      WHERE 1=1
    `;
    const params = [];

    if (classe)   { sql += ' AND TRIM(n.classe) = ?'; params.push(String(classe).trim()); }
    if (annee)    { sql += ' AND TRIM(n.annee_scolaire) = ?'; params.push(String(annee).trim()); }
    if (semestre) { sql += ' AND TRIM(n.semestre) = ?'; params.push(String(semestre).trim()); }
    if (id_site)  { sql += ' AND TRIM(n.id_site) = ?'; params.push(String(id_site).trim()); }
    if (matiere)  { sql += ' AND TRIM(n.matiere) = ?'; params.push(String(matiere).trim()); }

    sql += ' ORDER BY c.nom ASC, COALESCE(n.ordres, 999999) ASC, n.matiere ASC';
    const [rows] = await pool.query(sql, params);
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// ------------------------------------------------------------
// GET /api/inscription/utilisateurs
// ------------------------------------------------------------
router.get('/utilisateurs', authenticate, async (req, res, next) => {
  try {
    const [cols] = await pool.query('SHOW COLUMNS FROM users');
    const colNames = new Set(cols.map((c) => c.Field));
    const safeCols = ['username', 'nom', 'fonction', 'statut', 'type', 'service'].filter((c) =>
      colNames.has(c)
    );
    const selectClause = safeCols.length ? safeCols.join(', ') : '*';
    const [rows] = await pool.query(`SELECT ${selectClause} FROM users`);
    res.json(rows);
  } catch (err) {
    next(err);
  }
});

// ------------------------------------------------------------
// POST /api/inscription/notes/batch — Enregistrer / mettre à jour les notes
// ------------------------------------------------------------
router.post('/notes/batch', authenticate, requireDroit('note'), async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const { id_site, annee_scolaire, semestre, classe, matiere, notes } = req.body;
    if (!annee_scolaire || !semestre || !Array.isArray(notes)) {
      throw new AppError('Paramètres notes invalides', 400);
    }

    const siteVal = id_site !== undefined && id_site !== null && String(id_site).trim() !== ''
      ? String(id_site).trim()
      : '1';

    for (const item of notes) {
      const matEleve = String(item.matricule || '').trim();
      const matiereLigne = String(item.matiere || matiere || '').trim();
      if (!matEleve || !matiereLigne) continue;

      const rangMatiere = String(item.rang_matiere ?? item.rang ?? '').trim();

      await conn.query(
        `INSERT INTO note (
          matricule, semestre, annee_scolaire, classe, niveau, matiere,
          devoir1, devoir2, devoir3, interro1, interro2, interro3, note_classe,
          compo1, compo2, compo_finale, note_semestre, rang_matiere,
          coef, ordres, users, appreciation, id_site, categ, note_finale
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
          classe = VALUES(classe),
          niveau = VALUES(niveau),
          devoir1 = VALUES(devoir1),
          devoir2 = VALUES(devoir2),
          devoir3 = VALUES(devoir3),
          interro1 = VALUES(interro1),
          interro2 = VALUES(interro2),
          interro3 = VALUES(interro3),
          note_classe = VALUES(note_classe),
          compo1 = VALUES(compo1),
          compo2 = VALUES(compo2),
          compo_finale = VALUES(compo_finale),
          note_semestre = VALUES(note_semestre),
          rang_matiere = VALUES(rang_matiere),
          coef = VALUES(coef),
          ordres = VALUES(ordres),
          users = VALUES(users),
          appreciation = VALUES(appreciation),
          categ = VALUES(categ),
          note_finale = VALUES(note_finale)`,
        [
          matEleve,
          String(semestre).trim(),
          String(annee_scolaire).trim(),
          String(item.classe || classe || '').trim(),
          String(item.niveau || '').trim(),
          matiereLigne,
          String(item.devoir1 ?? ''),
          String(item.devoir2 ?? '-'),
          String(item.devoir3 ?? ''),
          String(item.interro1 ?? '-'),
          String(item.interro2 ?? ''),
          String(item.interro3 ?? ''),
          Number(item.note_classe) || 0,
          String(item.compo1 ?? 0),
          String(item.compo2 ?? 0),
          Number(item.compo_finale) || 0,
          Number(item.note_semestre) || 0,
          rangMatiere,
          Number(item.coef) || 1,
          Number(item.ordres) || 1,
          req.user.username,
          String(item.appreciation || '').trim(),
          siteVal,
          String(item.categ || 'Autre').trim(),
          Number(item.note_finale ?? item.note_semestre) || 0,
        ]
      );
    }

    await conn.commit();
    res.json({ message: 'Notes enregistrées avec succès' });
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
});

// ------------------------------------------------------------
// GET /api/inscription/bulletins-classe?classe=&annee_scolaire=&semestre=
// ------------------------------------------------------------
router.get('/bulletins-classe', authenticate, async (req, res, next) => {
  try {
    const classe = String(req.query.classe || '').trim();
    const annee_scolaire = String(
      req.query.annee_scolaire || req.query.annee || ''
    ).trim();
    const id_site = String(req.query.id_site || '').trim();
    const semestre = String(req.query.semestre || '').trim();

    if (!classe || !annee_scolaire || !semestre) {
      return res.status(400).json({
        message: 'classe, annee_scolaire et semestre sont requis',
      });
    }

    const eleveWhere = [
      'LOWER(TRIM(classe)) = LOWER(TRIM(?))',
      'LOWER(TRIM(annee_scolaire)) = LOWER(TRIM(?))',
    ];
    const eleveParams = [classe, annee_scolaire];
    if (id_site) {
      eleveWhere.push('LOWER(TRIM(id_site)) = LOWER(TRIM(?))');
      eleveParams.push(id_site);
    }

    const [eleves] = await pool.query(
      `SELECT *
       FROM composant
       WHERE ${eleveWhere.join(' AND ')}
       ORDER BY nom ASC`,
      eleveParams
    );

    const exclus = new Set(['transfere', 'abandon', 'exclu']);
    const elevesActifs = eleves.filter((e) => {
      const opt = String(e.options || '').trim().toUpperCase();
      const st = String(e.statut || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()
        .toLowerCase();
      return opt !== 'C' && !exclus.has(st);
    });

    const semNormalized = semestre
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();

    const isDeuxieme = semNormalized.includes('2') || semNormalized.includes('deux');
    const semestreCandidats = isDeuxieme
      ? ['2ème semestre', '2eme semestre', 'deuxième semestre', 'deuxieme semestre']
      : ['1er semestre', '1ere semestre', 'premier semestre'];

    const noteWhere = [
      'LOWER(TRIM(n.classe)) = LOWER(TRIM(?))',
      'LOWER(TRIM(n.annee_scolaire)) = LOWER(TRIM(?))',
      `LOWER(TRIM(n.semestre)) IN (${semestreCandidats.map(() => '?').join(', ')})`,
    ];
    const noteParams = [classe, annee_scolaire, ...semestreCandidats];
    if (id_site) {
      noteWhere.push('LOWER(TRIM(n.id_site)) = LOWER(TRIM(?))');
      noteParams.push(id_site);
    }

    const [notesRows] = await pool.query(
      `SELECT n.*
       FROM note n
       WHERE ${noteWhere.join(' AND ')}
       ORDER BY COALESCE(n.ordres, 999999) ASC, n.matiere ASC`,
      noteParams
    );

    const notesParMatricule = new Map();
    for (const row of notesRows) {
      const key = String(row.matricule || '').trim().toLowerCase();
      if (!key) continue;
      if (!notesParMatricule.has(key)) {
        notesParMatricule.set(key, []);
      }
      notesParMatricule.get(key).push(row);
    }

    const bulletins = elevesActifs.map((eleve) => ({
      eleve,
      notes: notesParMatricule.get(String(eleve.matricule || '').trim().toLowerCase()) || [],
    }));

    res.json({ bulletins });
  } catch (err) {
    next(err);
  }
});

// ------------------------------------------------------------
// GET /api/inscription/stats-accueil?annee=2026/2027
// ------------------------------------------------------------
router.get('/stats-accueil', authenticate, async (req, res, next) => {
  try {
    // niveaux de la table classe (une nouvelle classe apparaît d'elle-même), plus ceux d'origine
    const [nivRows] = await pool.query("SELECT DISTINCT TRIM(niveau) AS niveau FROM classe WHERE TRIM(COALESCE(niveau, '')) <> ''");
    const niveauxParCle = new Map();
    for (const n of [...NIVEAUX_PAR_DEFAUT, ...nivRows.map((r) => r.niveau)]) {
      if (!niveauxParCle.has(normaliser(n))) niveauxParCle.set(normaliser(n), n);
    }
    const niveauxCibles = [...niveauxParCle.values()];
    const zeros = () => Object.fromEntries(niveauxCibles.map((n) => [n, 0]));

    const sansAccents = (v = '') =>
      String(v)
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim()
        .toLowerCase();

    const normNiv = (v = '') => sansAccents(v).replace(/\s+/g, '');

    const normGenre = (g = '') => {
      const s = sansAccents(g).toUpperCase();
      if (s === 'F' || s.startsWith('FEM')) return 'F';
      if (s === 'M' || s === 'G' || s.startsWith('MASC') || s.startsWith('GARC')) return 'M';
      return 'AUTRE';
    };

    const calcPct = (part, total) =>
      total > 0 ? Number(((part / total) * 100).toFixed(2)) : 0;

    let anneeCourante = String(req.query.annee || '').trim();
    if (!anneeCourante) {
      const [anneesRows] = await pool.query(
        `SELECT TRIM(annee_scolaire) AS annee_scolaire
         FROM composant
         WHERE annee_scolaire IS NOT NULL AND TRIM(annee_scolaire) <> ''
         ORDER BY annee_scolaire DESC
         LIMIT 1`
      );
      anneeCourante = anneesRows[0]?.annee_scolaire || '2026/2027';
    }

    const [tousElevesRows] = await pool.query(
      `SELECT TRIM(matricule) AS matricule,
              TRIM(niveau) AS niveau,
              TRIM(genre) AS genre,
              TRIM(annee_scolaire) AS annee_scolaire
       FROM composant
       WHERE matricule IS NOT NULL AND TRIM(matricule) <> ''`
    );

    const anneeNorm = sansAccents(anneeCourante);

    const freqMatriculeAnnee = new Map();
    const elevesAnnee = tousElevesRows.filter(
      (r) => sansAccents(r.annee_scolaire) === anneeNorm
    );

    for (const r of elevesAnnee) {
      if (!r.matricule) continue;
      freqMatriculeAnnee.set(r.matricule, (freqMatriculeAnnee.get(r.matricule) || 0) + 1);
    }

    const freqMatriculeGlobal = new Map();
    for (const r of tousElevesRows) {
      if (!r.matricule) continue;
      freqMatriculeGlobal.set(r.matricule, (freqMatriculeGlobal.get(r.matricule) || 0) + 1);
    }

    const matriculesReinscrits = new Set(
      Array.from(freqMatriculeGlobal.entries())
        .filter(([, count]) => count >= 2)
        .map(([mle]) => mle)
    );

    const inscriptionParNiveau = zeros();

    const reinscriptionParNiveau = zeros();

    let inscriptionTotal = 0;
    let reinscriptionTotal = 0;
    let inscritsF = 0;
    let inscritsM = 0;
    let reinscritsF = 0;
    let reinscritsM = 0;

    for (const r of elevesAnnee) {
      const nClean = normNiv(r.niveau);
      const genre = normGenre(r.genre);
      const estInscriptionUniqueAnnee = freqMatriculeAnnee.get(r.matricule) === 1;
      const estReinscrit = matriculesReinscrits.has(r.matricule);

      const cleNiv = niveauxParCle.get(nClean) || null;

      if (estInscriptionUniqueAnnee) {
        inscriptionTotal += 1;
        if (cleNiv) {
          inscriptionParNiveau[cleNiv] += 1;
        }
        if (genre === 'F') inscritsF += 1;
        else if (genre === 'M') inscritsM += 1;
      }

      if (estReinscrit) {
        reinscriptionTotal += 1;
        if (cleNiv) {
          reinscriptionParNiveau[cleNiv] += 1;
        }
        if (genre === 'F') reinscritsF += 1;
        else if (genre === 'M') reinscritsM += 1;
      }
    }

    const totalGenreInscrits = inscritsF + inscritsM;
    const totalGenreReinscrits = reinscritsF + reinscritsM;

    // versements réels (table versement) ; recap seulement pour un ancien montant sans détail
    const [versRows] = await pool.query(
      `SELECT c.niveau, COALESCE(NULLIF(c.frais, 0), s.frais, 0) AS frais,
              COALESCE(v.nb, 0) AS nb, GREATEST(COALESCE(v.total, 0), COALESCE(r.total_verse, 0)) AS verse
       FROM composant c
       LEFT JOIN scolarite s ON TRIM(s.annee_scolaire) = TRIM(c.annee_scolaire) AND TRIM(s.niveau) = TRIM(c.niveau)
       LEFT JOIN (SELECT TRIM(matricule) AS matricule, TRIM(id_site) AS id_site, COUNT(*) AS nb, SUM(montant_verse) AS total
                  FROM versement WHERE TRIM(annee_scolaire) = ? GROUP BY TRIM(matricule), TRIM(id_site)) v
         ON v.matricule = TRIM(c.matricule) AND v.id_site = TRIM(c.id_site)
       LEFT JOIN recap r ON TRIM(r.matricule) = TRIM(c.matricule) AND TRIM(r.annee_scolaire) = TRIM(c.annee_scolaire) AND TRIM(r.id_site) = TRIM(c.id_site)
       WHERE TRIM(c.annee_scolaire) = ?`,
      [anneeCourante, anneeCourante]
    );

    const versementsStats = Object.fromEntries(
      niveauxCibles.map((n) => [n, { nbVersements: 0, totalVerse: 0, totalFrais: 0, taux: 0 }])
    );
    let nbVersementsGlobal = 0;
    let totalVerseGlobal = 0;
    let totalFraisGlobal = 0;

    for (const row of versRows) {
      const st = versementsStats[niveauxParCle.get(normNiv(row.niveau))];
      nbVersementsGlobal += Number(row.nb);
      totalVerseGlobal += Number(row.verse);
      totalFraisGlobal += Number(row.frais);
      if (st) {
        st.nbVersements += Number(row.nb);
        st.totalVerse += Number(row.verse);
        st.totalFrais += Number(row.frais);
      }
    }

    for (const niv of niveauxCibles) {
      const st = versementsStats[niv];
      st.taux = calcPct(st.totalVerse, st.totalFrais);
    }

    const tauxGlobal = calcPct(totalVerseGlobal, totalFraisGlobal);

    const [usersRows] = await pool.query('SELECT username, statut FROM users');
    let actifs = 0;
    let nonActifs = 0;

    for (const u of usersRows) {
      const st = normaliser(u.statut ?? '');
      if (st === 'actif') {
        actifs += 1;
      } else {
        nonActifs += 1;
      }
    }

    res.json({
      annee_scolaire: anneeCourante,
      niveaux: niveauxCibles,
      inscription: {
        total: inscriptionTotal,
        parNiveau: inscriptionParNiveau,
      },
      reinscription: {
        total: reinscriptionTotal,
        parNiveau: reinscriptionParNiveau,
      },
      genreInscrits: {
        filles: inscritsF,
        garcons: inscritsM,
        tauxFilles: calcPct(inscritsF, totalGenreInscrits),
        tauxGarcons: calcPct(inscritsM, totalGenreInscrits),
      },
      genreReinscrits: {
        filles: reinscritsF,
        garcons: reinscritsM,
        tauxFilles: calcPct(reinscritsF, totalGenreReinscrits),
        tauxGarcons: calcPct(reinscritsM, totalGenreReinscrits),
      },
      versements: {
        nbTotal: nbVersementsGlobal,
        montantTotal: totalVerseGlobal,
        fraisTotal: totalFraisGlobal,
        resteTotal: Math.max(0, totalFraisGlobal - totalVerseGlobal),
        tauxGlobal,
        parNiveau: versementsStats,
      },
      utilisateurs: {
        total: usersRows.length,
        actifs,
        nonActifs,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
});

export default router;