/** L'année scolaire commence en septembre : rien à changer dans le code d'une année à l'autre. */
const d = new Date();
export const ANNEE_COURANTE = d.getMonth() >= 8 ? d.getFullYear() : d.getFullYear() - 1;
export const annee = (debut) => `${debut}/${debut + 1}`;
export const ANNEE_ACTUELLE = annee(ANNEE_COURANTE);
/** De l'an prochain jusqu'à 2023/2024. */
export const ANNEES = Array.from({ length: ANNEE_COURANTE + 1 - 2023 + 1 }, (_, i) => annee(ANNEE_COURANTE + 1 - i));

export function dateDuJour() {
  const n = new Date();
  return [n.getFullYear(), n.getMonth() + 1, n.getDate()].map((x) => String(x).padStart(2, '0')).join('-');
}
