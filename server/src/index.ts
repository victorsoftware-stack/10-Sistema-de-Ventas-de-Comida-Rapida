import { createApp } from './app.js';

const { app, config, db } = createApp();

const server = app.listen(config.port, () => {
  console.log(`🍔 Sabor de Barrio POS API escuchando en http://localhost:${config.port}`);
  console.log(`🗄️  Base de datos SQLite activa en: ${config.databasePath}`);
});

function shutdown(): void {
  server.close(() => {
    db.close();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
