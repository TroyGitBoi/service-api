const { Pool } = require("pg");
require("dotenv").config();

const pool = new Pool({
    user: process.env.DB_USER || "troy",
    host: process.env.DB_HOST || "localhost",
    database: process.env.DB_NAME || "myapp",
    password: process.env.DB_PASSWORD || "",
    port: process.env.DB_PORT || 5432,
});

// Експортуємо саме об'єкт pool
module.exports = pool;