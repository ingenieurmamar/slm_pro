import { Router } from 'express';
import { pool } from '../config/db.js';
import { authenticate } from '../middleware/auth.js';

const router = Router();

let cachedNoteSource = null;
let cachedNoteSourceTime = 0;
const CACHE_TTL_MS = 5 * 60 * 1000;

async function getColumns(tableName) {
  const [rows] = await pool.query(`SHOW COLUMNS FROM \`${tableName}\``);
  return new Set(rows.map((r) => r.Field));
}

async function trouverTableNotes(forceRefresh = false) {
  const now = Date.now();
  if (!forceRefresh && cachedNoteSource && now - cachedNoteSourceTime < CACHE_TTL_MS) {
    return cachedNoteSource;
  }

  const candidates = ['note', 'notes', 'releve_notes', 'evaluations'];
  for (const tbl of candidates) {
    try {
      const cols = await getColumns(tbl);
      if (cols.has('matricule')) {
        cachedNoteSource = { table: tbl, cols };
        cachedNoteSourceTime = now;
        return cachedNoteSource;
      }
    } catch {
      // Table absente, on teste la suivante
    }
  }
  return null;
}

function getSemestreCandidats(semestre) {
  const norm = String(semestre || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();

  if (norm.includes('2') || norm.includes('deux')) {
    return [semestre, '2ème semestre', '2eme semestre', 'Semestre 2'];
  }
  return [semestre, '1er semestre', '1ere semestre', 'Semestre 1'];
}

router.get('/', authenticate, async (req, res, next) => {
  try {
    const anneeScolaire = String(req.query.annee_scolaire || '').trim();
    const classe = String(req.query.classe || '').trim();
    const matiere = String(req.query.matiere || '').trim();
    const semestre = String(req.query.semestre || '').trim();
    const modeReleve = String(req.query.mode_releve || '').trim();

    if (!anneeScolaire || !classe || !matiere || !semestre) {
      return res.status(400).json({
        message:
          'Veuillez renseigner annee_scolaire, classe, matiere et semestre.',
      });
    }

    const [eleves] = await pool.query(
      `SELECT matricule, nom, genre
       FROM composant
       WHERE annee_scolaire IN (?, ?)
         AND classe IN (?, ?)
         AND COALESCE(options, '') <> 'C'
         AND COALESCE(statut, '') NOT IN ('Transfere', 'Abandon', 'Exclu')
       ORDER BY nom ASC`,
      [anneeScolaire, ` ${anneeScolaire}`, classe, ` ${classe}`]
    );

    const notesParMatricule = new Map();
    let aDesNotes = false;

    const estViergeForce = modeReleve === 'vierge';

    if (!estViergeForce && eleves.length > 0) {
      const noteSource = await trouverTableNotes();
      if (noteSource) {
        const { table, cols } = noteSource;
        const matricules = Array.from(
          new Set(eleves.map((e) => String(e.matricule || '').trim()).filter(Boolean))
        );

        const whereParts = ['matricule IN (?)'];
        const params = [matricules];

        if (cols.has('annee_scolaire')) {
          whereParts.push('annee_scolaire = ?');
          params.push(anneeScolaire);
        } else if (cols.has('id_annee')) {
          whereParts.push('id_annee = ?');
          params.push(anneeScolaire);
        }

        if (cols.has('classe')) {
          whereParts.push('classe = ?');
          params.push(classe);
        } else if (cols.has('id_classe')) {
          whereParts.push('id_classe = ?');
          params.push(classe);
        }

        if (cols.has('matiere')) {
          whereParts.push('matiere = ?');
          params.push(matiere);
        }

        if (cols.has('semestre')) {
          const candidats = Array.from(new Set(getSemestreCandidats(semestre)));
          whereParts.push(`semestre IN (${candidats.map(() => '?').join(', ')})`);
          params.push(...candidats);
        } else if (cols.has('id_semestre')) {
          whereParts.push('id_semestre = ?');
          params.push(semestre);
        }

        const [noteRows] = await pool.query(
          `SELECT * FROM \`${table}\` WHERE ${whereParts.join(' AND ')}`,
          params
        );

        for (const nr of noteRows) {
          const mat = String(nr.matricule || '').trim();
          if (!mat) continue;

          const pick = (...keys) => {
            for (const k of keys) {
              if (nr[k] !== undefined && nr[k] !== null && String(nr[k]).trim() !== '') {
                return nr[k];
              }
            }
            return '';
          };

          const valeurs = {
            dev1: pick('dev1', 'devoir1', 'd1'),
            dev2: pick('dev2', 'devoir2', 'd2'),
            dev3: pick('dev3', 'devoir3', 'd3'),
            dev4: pick('dev4', 'devoir4', 'd4'),
            int1: pick('int1', 'interro1', 'i1'),
            int2: pick('int2', 'interro2', 'i2'),
            int3: pick('int3', 'interro3', 'i3'),
            int4: pick('int4', 'interro4', 'i4'),
            compo: pick('compo', 'compo_finale', 'composition', 'exam', 'examen'),
            note_classe: pick('note_classe', 'noteClasse', 'mc'),
            observation: pick('observation', 'obs', 'appreciation', 'observe'),
          };

          const hasAny = Object.values(valeurs).some((v) => String(v).trim() !== '');
          if (hasAny) aDesNotes = true;
          notesParMatricule.set(mat, valeurs);
        }
      }
    }

    let effectifF = 0;
    let effectifG = 0;

    const lignes = eleves.map((el, idx) => {
      const genre = String(el.genre || '').trim().toUpperCase();
      if (genre === 'F') effectifF += 1;
      if (genre === 'M') effectifG += 1;

      const mat = String(el.matricule || '').trim();
      const n = estViergeForce ? {} : notesParMatricule.get(mat) || {};

      return {
        numero: idx + 1,
        matricule: mat,
        nom: el.nom || '',
        genre: el.genre || '',
        dev1: n.dev1 ?? '',
        dev2: n.dev2 ?? '',
        dev3: n.dev3 ?? '',
        dev4: n.dev4 ?? '',
        int1: n.int1 ?? '',
        int2: n.int2 ?? '',
        int3: n.int3 ?? '',
        int4: n.int4 ?? '',
        compo: n.compo ?? '',
        note_classe: n.note_classe ?? '',
        observation: n.observation ?? '',
      };
    });

    res.json({
      entete: {
        annee_scolaire: anneeScolaire,
        classe,
        matiere,
        semestre,
        effectif_filles: effectifF,
        effectif_garcons: effectifG,
        effectif_total: lignes.length,
        mode: estViergeForce || !aDesNotes ? 'vierge' : 'avec_notes',
      },
      lignes,
    });
  } catch (err) {
    next(err);
  }
});

export default router;