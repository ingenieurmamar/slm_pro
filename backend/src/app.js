import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import dotenv from 'dotenv';
import { testConnection } from './config/db.js';
import { AppError, errorHandler } from './middleware/errorHandler.js';
import authRoutes from './routes/authRoutes.js';
import droitsRoutes from './routes/droitsRoutes.js';
import profilRoutes from './routes/profilRoutes.js';
import inscriptionRoutes from './routes/inscriptionRoutes.js';
import utilisateursRoutes from './routes/utilisateursRoutes.js';
import scolariteRoutes from './routes/scolariteRoutes.js';
import versementRoutes from './routes/versementRoutes.js';
import classesRoutes from './routes/classesRoutes.js';
import repartitionRoutes from './routes/repartitionRoutes.js';
import releveNotesRoutes from './routes/releveNotesRoutes.js';
import certificatScolariteRoutes from './routes/certificatScolariteRoutes.js';

dotenv.config();

const app = express();

const allowedOrigins = [
  'http://localhost:5173',
  'http://10.185.92.60:5173',
  process.env.FRONTEND_URL,
  'https://slm-pro.vercel.app',
].filter(Boolean);

app.use(helmet());
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(new AppError(`Adresse non autorisée : ${origin}`, 403));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));

app.use(express.json({ limit: '10mb' }));
app.use(morgan('dev'));

app.get('/', (req, res) => {
  res.json({ status: 'ok', service: 'SLM Pro API' });
});

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.use('/api/auth', authRoutes);
app.use('/api/droits', droitsRoutes);
app.use('/api/profil', profilRoutes);
app.use('/api/inscription', inscriptionRoutes);
app.use('/api/utilisateurs', utilisateursRoutes);
app.use('/api/versements', versementRoutes);
app.use('/api/classes', classesRoutes);
app.use('/api/repartition', repartitionRoutes);
app.use('/api/releve-notes', releveNotesRoutes);
app.use('/api/scolarite', scolariteRoutes);
app.use('/api/certificat-scolarite', certificatScolariteRoutes);

app.use((req, res) => res.status(404).json({ message: 'Route introuvable' }));
app.use(errorHandler);

const PORT = process.env.PORT || 5000;

if (!process.env.VERCEL) {
  testConnection()
    .then(() => app.listen(PORT, () => console.log(`API sur http://localhost:${PORT}`)))
    .catch((err) => {
      console.error('Impossible de démarrer le serveur :', err);
      process.exit(1);
    });
}

export default app;