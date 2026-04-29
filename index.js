const express = require("express");
const session = require("express-session");
const pgSession = require("connect-pg-simple")(session);
const bcrypt = require("bcryptjs");
const pool = require("./db");
const notesRouter = require("./routes/notes");
require("dotenv").config();

const app = express();
const PORT = 3000;

// --- Мідлвари (Middleware) ---
app.use(express.json());

// Крок 4: Налаштування сесій з PostgreSQL
app.use(session({
    store: new pgSession({
        pool: pool,
        createTableIfMissing: true, // Автоматично створить таблицю session
    }),
    secret: process.env.SESSION_SECRET || "default_secret",
    resave: false,
    saveUninitialized: false,
    cookie: { maxAge: 7 * 24 * 60 * 60 * 1000 }, // 7 днів
}));

// Крок 6: Middleware для захисту маршрутів ( requireAuth )
function requireAuth(req, res, next) {
    if (req.session && req.session.userId) {
        return next();
    }
    res.status(401).json({ error: "Будь ласка, спочатку увійдіть у систему" });
}

// --- МАРШРУТИ (Кроки 5, 7, 8) ---

// 1. Статус сервера
app.get("/api/status", (req, res) => {
    res.json({
        status: "working",
        user: req.session.username || "Guest"
    });
});

// 2. РЕЄСТРАЦІЯ
app.post("/auth/register", async (req, res) => {
    const { username, email, password } = req.body;
    try {
        const hashedPassword = await bcrypt.hash(password, 12);
        const newUser = await pool.query(
            "INSERT INTO users (username, email, password) VALUES ($1, $2, $3) RETURNING id, username",
            [username, email, hashedPassword]
        );

        // Зберігаємо дані в сесію після реєстрації
        req.session.userId = newUser.rows[0].id;
        req.session.username = newUser.rows[0].username;

        res.status(201).json({ message: "Користувача зареєстровано!" });
    } catch (err) {
        res.status(500).json({ error: "Помилка при реєстрації (користувач може вже існувати)" });
    }
});

// 3. ВХІД (LOGIN)
app.post("/auth/login", async (req, res) => {
    const { email, password } = req.body;
    try {
        const result = await pool.query("SELECT * FROM users WHERE email = $1", [email]);
        const user = result.rows[0];

        if (user && await bcrypt.compare(password, user.password)) {
            req.session.userId = user.id;
            req.session.username = user.username;
            return res.json({ message: "Вхід успішний!", username: user.username });
        }
        res.status(401).json({ error: "Невірний email або пароль" });
    } catch (err) {
        res.status(500).json({ error: "Помилка сервера" });
    }
});

// 4. ВИХІД (LOGOUT)
app.post("/auth/logout", (req, res) => {
    req.session.destroy(() => {
        res.clearCookie("connect.sid");
        res.json({ message: "Вихід успішний" });
    });
});

// 5. ЗАХИЩЕНИЙ МАРШРУТ (Крок 7)
// Доступний тільки якщо requireAuth пропустить далі
app.get("/api/profile", requireAuth, (req, res) => {
    res.json({
        message: "Ласкаво просимо до вашого профілю!",
        userData: { id: req.session.userId, name: req.session.username }
    });
});

app.use("/notes", notesRouter);

// Запуск сервера (Крок 9)
app.listen(PORT, () => {
    console.log(`🚀 Сервер запущено на: http://localhost:${PORT}`);
});