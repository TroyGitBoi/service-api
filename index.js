const express = require("express");
const session = require("express-session");
const pgSession = require("connect-pg-simple")(session);
const helmet = require("helmet");
const path = require("path");
const pool = require("./db");
require("dotenv").config();

const app = express();

// Лаба 7: Безпека Helmet (налаштований для роботи з CDN)
app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            styleSrc: ["'self'", "'unsafe-inline'", "https://cdn.jsdelivr.net"],
            imgSrc: ["'self'", "data:", "https://via.placeholder.com"],
        },
    },
}));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.set("view engine", "jade");

// Лаба 2: Сесії в PostgreSQL
app.use(session({
    store: new pgSession({ pool, createTableIfMissing: true }),
    secret: process.env.SESSION_SECRET || "denys_secret_key",
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 7 * 24 * 60 * 60 * 1000 } // 7 днів
}));

// Передача глобальних змінних у шаблони (Лаба 6: Аватар)
app.use(async (req, res, next) => {
    res.locals.sessionUser = req.session.username || null;
    res.locals.userId = req.session.userId || null;
    if (req.session.userId) {
        const user = await pool.query('SELECT avatar FROM users WHERE id = $1', [req.session.userId]);
        res.locals.avatar = user.rows[0] ? user.rows[0].avatar : null;
    }
    next();
});

// Роздача завантажених файлів
app.use("/uploads", express.static(path.join(__dirname, "uploads")));

// Підключення роутерів (Лаба 2, 3, 6)
app.use("/auth", require("./routes/auth"));
app.use("/notes", require("./routes/notes"));
app.use("/profile", require("./routes/profile"));

app.get("/", (req, res) => res.redirect("/notes"));

const PORT = 3000;
app.listen(PORT, () => console.log("🚀 Сервер: http://localhost:" + PORT));