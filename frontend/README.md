# SLM Pro — CPFPT HINDA (interface)

React + Vite + Tailwind. L'API se trouve dans `../backend`.

```
npm install
npm run dev      # http://localhost:5173, l'API étant sur http://localhost:5000
npm run build
```

- `src/pages/Dashboard.jsx` : menu et droits. Chaque rubrique a son adresse (`/dashboard?page=versement`).
- `src/utils/annees.js` : année scolaire calculée d'après la date du jour (à partir de septembre).
- `src/components/ui.jsx` : boutons, fenêtres, confirmations partagés.
- `index.html` : animation d'ouverture de 5 secondes (un clic la passe).
