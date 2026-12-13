import { loadConfig } from '../config.js';
import { openDatabase } from './connection.js';
import { seedDatabase } from './seed.js';

const config = loadConfig();
const db = openDatabase(config.databasePath);
seedDatabase(db);
db.close();
console.log(`Database seeded successfully at ${config.databasePath}`);
