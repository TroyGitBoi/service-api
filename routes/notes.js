const express = require("express");
const router = express.Router();
const pool = require("../db");
const { Parser } = require("json2csv");

function isAuth(req, res, next) {
    if (req.session && req.session.userId) return next();
    res.status(401).json({ error: "Авторизуйтесь!" });
}

// GET /notes — список з фільтрами, пошуком та пагінацією
router.get("/", isAuth, async (req, res) => {
    try {
        let { search, period, sort, page, limit } = req.query;

        // 1. Нормалізація значень
        page = parseInt(page) || 1;
        limit = parseInt(limit) || 10;
        sort = sort === "oldest" ? "ASC" : "DESC";
        const offset = (page - 1) * limit;

        // 2. Базові фільтри (спільні для COUNT та SELECT)
        let filterText = " WHERE user_id = $1";
        let params = [req.session.userId];

        if (search) {
            params.push(`%${search}%`);
            filterText += ` AND (title ILIKE $${params.length} OR content ILIKE $${params.length})`;
        }

        if (period === "7d") {
            filterText += " AND created_at > NOW() - INTERVAL '7 days'";
        } else if (period === "30d") {
            filterText += " AND created_at > NOW() - INTERVAL '30 days'";
        }

        // 3. Рахуємо загальну кількість записів (без ORDER BY)
        const countResult = await pool.query("SELECT COUNT(*) FROM notes" + filterText, params);
        const totalItems = parseInt(countResult.rows[0].count);
        const totalPages = Math.ceil(totalItems / limit);

        // 4. Отримуємо самі дані з сортуванням та лімітами
        let dataParams = [...params, limit, offset];
        let dataText = `SELECT * FROM notes ${filterText} ORDER BY created_at ${sort} LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`;

        const notes = await pool.query(dataText, dataParams);

        res.json({
            notes: notes.rows,
            pagination: {
                page,
                limit,
                totalItems,
                totalPages
            }
        });
    } catch (err) {
        console.error("Помилка при GET /notes:", err);
        res.status(500).json({ error: "Помилка при отриманні даних" });
    }
});

// Крок 3: GET /notes/export.csv — Експорт у CSV
router.get("/export.csv", isAuth, async (req, res) => {
    try {
        let { search, period, sort } = req.query;
        let params = [req.session.userId];
        let filterText = " WHERE user_id = $1";

        if (search) {
            params.push(`%${search}%`);
            filterText += ` AND (title ILIKE $${params.length} OR content ILIKE $${params.length})`;
        }

        if (period === "7d") filterText += " AND created_at > NOW() - INTERVAL '7 days'";
        if (period === "30d") filterText += " AND created_at > NOW() - INTERVAL '30 days'";

        let orderSort = sort === "oldest" ? "ASC" : "DESC";
        let queryText = `SELECT title, content, created_at FROM notes ${filterText} ORDER BY created_at ${orderSort}`;

        const result = await pool.query(queryText, params);

        if (result.rows.length === 0) {
            return res.status(404).send("Немає даних для експорту");
        }

        const json2csvParser = new Parser();
        const csv = json2csvParser.parse(result.rows);

        res.header("Content-Type", "text/csv");
        res.attachment("notes_export.csv");
        res.send(csv);
    } catch (err) {
        console.error("Помилка експорту:", err);
        res.status(500).json({ error: "Помилка експорту" });
    }
});

// Додаємо старі CRUD методи (якщо ви їх не видаляли)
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