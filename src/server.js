// Entry point: load env, connect to MongoDB, then start the HTTP server.
require('dotenv').config();

const app = require('./app');
const connectDB = require('./config/database');
const logger = require('./utils/logger');

const PORT = process.env.PORT || 3000;

connectDB();
app.listen(PORT, () => logger.info(`Server running on port ${PORT}`));
