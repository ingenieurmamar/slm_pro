export function errorHandler(err, req, res, next) {
  console.error(err);
  const status = err.status || 500;
  // erreur interne (SQL…) : le détail reste dans le journal du serveur
  const message = err instanceof AppError || status < 500 ? err.message : 'Erreur du serveur. Réessayez ou contactez l’administrateur.';
  res.status(status).json({
    message,
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack }),
  });
}

export class AppError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}