const path = require('path');
const dotenv = require('dotenv');

// Load environment variables from .env at project root
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const PORT = Number(process.env.PORT) || 3000;
const NODE_ENV = process.env.NODE_ENV || 'development';
const DB_PATH = path.resolve(
  __dirname,
  '../..',
  process.env.DB_PATH || './data/canteen.db'
);
const JWT_SECRET = process.env.JWT_SECRET;
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '8h';
const BCRYPT_ROUNDS = Number(process.env.BCRYPT_ROUNDS) || 10;

// Fail fast if JWT_SECRET is missing so auth never runs with an empty secret
if (!JWT_SECRET) {
  throw new Error('Missing required environment variable: JWT_SECRET');
}

module.exports = {
  PORT,
  NODE_ENV,
  DB_PATH,
  JWT_SECRET,
  JWT_EXPIRES_IN,
  BCRYPT_ROUNDS,
};
