const express = require("express");
const router = express.Router();
const pool = require("../db");

// Функція-перевірка (Middleware), чи користувач залогінений
function isAuth(req, res, next) {
    if (req.session && req.session.userId) return next();
    res.status(401).json({ error: "Будь ласка, увійдіть у систему" });
}

// 1. GET /notes — Отримати всі нотатки ТІЛЬКИ поточного користувача
router.get("/", isAuth, async (req, res) => {
    try {
        const result = await pool.query(
            "SELECT * FROM notes WHERE user_id = $1 ORDER BY created_at DESC",
            [req.session.userId]
        );
        res.json(result.rows);
    } catch (err) {
        res.status(500).json({ error: "Помилка при отриманні нотаток" });
    }
});

// 2. POST /notes — Створити нову нотатку
router.post("/", isAuth, async (req, res) => {
    const { title, content } = req.body;
    try {
        const newNote = await pool.query(
            "INSERT INTO notes (user_id, title, content) VALUES ($1, $2, $3) RETURNING *",
            [req.session.userId, title, content]
        );
        res.status(201).json(newNote.rows[0]);
    } catch (err) {
        res.status(500).json({ error: "Помилка при створенні" });
    }
});

// 3. POST /notes/:id — Оновити (редагувати) нотатку
router.post("/:id", isAuth, async (req, res) => {
    const { id } = req.params;
    const { title, content } = req.body;
    try {
        const updatedNote = await pool.query(
            "UPDATE notes SET title = $1, content = $2 WHERE id = $3 AND user_id = $4 RETURNING *",
            [title, content, id, req.session.userId]
        );
        if (updatedNote.rows.length === 0) return res.status(404).json({ error: "Нотатку не знайдено" });
        res.json(updatedNote.rows[0]);
    } catch (err) {
        res.status(500).json({ error: "Помилка при оновленні" });
    }
});

// 4. POST /notes/:id/delete — Видалити нотатку
router.post("/:id/delete", isAuth, async (req, res) => {
    const { id } = req.params;
    try {
        const result = await pool.query(
            "DELETE FROM notes WHERE id = $1 AND user_id = $2",
            [id, req.session.userId]
        );
        if (result.rowCount === 0) return res.status(404).json({ error: "Нотатку не знайдено" });
        res.json({ message: "Видалено успішно" });
    } catch (err) {
        res.status(500).json({ error: "Помилка при видаленні" });
    }
});

module.exports = router;