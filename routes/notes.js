const express = require('express');
const router = express.Router();
const pool = require('../db');
const { Parser } = require('json2csv');
const { importUpload } = require('../middleware/upload');

// Перевірка авторизації (Лаба 2)
function isAuth(req, res, next) {
    if (req.session.userId) return next();
    res.redirect('/auth/login');
}

// 1. СПИСОК НОТАТОК + ПОШУК + ПАГІНАЦІЯ (Лаба 4, 5)
router.get("/", isAuth, async (req, res) => {
    try {
        let { search, sort = 'newest', tag, page = 1, limit = 5 } = req.query;
        const offset = (page - 1) * limit;
        let params = [req.session.userId];
        let where = "WHERE user_id = $1";

        if (search) {
            params.push("%" + search + "%");
            where += " AND (title ILIKE $" + params.length + " OR content ILIKE $" + params.length + ")";
        }

        if (tag) {
            params.push(tag);
            where += " AND id IN (SELECT note_id FROM note_tags nt JOIN tags t ON nt.tag_id = t.id WHERE t.name = $" + params.length + ")";
        }

        const countRes = await pool.query("SELECT COUNT(*) FROM notes " + where, params);
        const totalPages = Math.ceil(countRes.rows[0].count / limit);

        const notes = await pool.query(
            "SELECT n.*, (SELECT string_agg(t.name, ', ') FROM tags t JOIN note_tags nt ON t.id = nt.tag_id WHERE nt.note_id = n.id) as tag_list " +
            "FROM notes n " + where +
            " ORDER BY created_at " + (sort === 'oldest' ? 'ASC' : 'DESC') +
            " LIMIT " + limit + " OFFSET " + offset,
            params
        );

        res.render('notes/index', {
            notes: notes.rows,
            query: req.query,
            pagination: { page: parseInt(page), totalPages }
        });
    } catch (err) {
        res.status(500).send("Помилка завантаження");
    }
});

// 2. СТАТИСТИКА (Лаба 5)
router.get("/stats", isAuth, async (req, res) => {
    const uid = req.session.userId;
    const stats = await pool.query("SELECT COUNT(*) as total, AVG(LENGTH(content))::INT as avg_len FROM notes WHERE user_id = $1", [uid]);
    const topTags = await pool.query("SELECT t.name, COUNT(nt.note_id) as count FROM tags t JOIN note_tags nt ON t.id = nt.tag_id WHERE t.user_id = $1 GROUP BY t.name ORDER BY count DESC LIMIT 5", [uid]);
    const longest = await pool.query("SELECT title FROM notes WHERE user_id = $1 ORDER BY LENGTH(title) DESC LIMIT 1", [uid]);
    res.render('stats', { stats: stats.rows[0], topTags: topTags.rows, longestTitle: longest.rows[0]?.title });
});

// 3. ЕКСПОРТ CSV (Лаба 4)
router.get("/export.csv", isAuth, async (req, res) => {
    const result = await pool.query("SELECT title, content, created_at FROM notes WHERE user_id = $1", [req.session.userId]);
    const parser = new Parser();
    res.header("Content-Type", "text/csv").attachment("notes.csv").send(parser.parse(result.rows));
});

// 4. ІМПОРТ (Лаба 6)
router.get("/import", isAuth, (req, res) => res.render('notes/import', { msg: req.query.msg }));

router.post("/import", isAuth, importUpload.single('file'), async (req, res) => {
    if (!req.file) return res.redirect('/notes/import?msg=No file');
    const client = await pool.connect();
    try {
        const rows = req.file.buffer.toString().split('\n').slice(1);
        await client.query('BEGIN');
        for (let row of rows) {
            const [title, body] = row.split(',').map(s => s?.trim().replace(/^"|"$/g, ''));
            if (title) await client.query("INSERT INTO notes (user_id, title, content) VALUES ($1, $2, $3)", [req.session.userId, title, body]);
        }
        await client.query('COMMIT');
        res.redirect('/notes');
    } catch (e) { await client.query('ROLLBACK'); res.status(500).send("Import Error"); }
    finally { client.release(); }
});

// 5. CRUD: СТВОРЕННЯ (Лаба 3, 5)
router.post("/", isAuth, async (req, res) => {
    const { title, content, tags } = req.body;
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const note = await client.query("INSERT INTO notes (user_id, title, content) VALUES ($1, $2, $3) RETURNING id", [req.session.userId, title, content]);
        if (tags) {
            for (let name of tags.split(',').map(t => t.trim()).filter(t => t)) {
                await client.query("INSERT INTO tags (user_id, name) VALUES ($1, $2) ON CONFLICT DO NOTHING", [req.session.userId, name]);
                const tagId = await client.query("SELECT id FROM tags WHERE user_id = $1 AND name = $2", [req.session.userId, name]);
                await client.query("INSERT INTO note_tags (note_id, tag_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [note.rows[0].id, tagId.rows[0].id]);
            }
        }
        await client.query('COMMIT');
        res.redirect("/notes");
    } catch (e) { await client.query('ROLLBACK'); res.status(500).send("Create Error"); }
    finally { client.release(); }
});

// 6. CRUD: РЕДАГУВАННЯ (Лаба 3)
router.get("/:id/edit", isAuth, async (req, res) => {
    const result = await pool.query(
        "SELECT n.*, (SELECT string_agg(t.name, ', ') FROM tags t JOIN note_tags nt ON t.id = nt.tag_id WHERE nt.note_id = n.id) as tags " +
        "FROM notes n WHERE n.id = $1 AND n.user_id = $2", [req.params.id, req.session.userId]);
    if (!result.rows[0]) return res.redirect("/notes");
    res.render("notes/edit", { note: result.rows[0] });
});

router.post("/:id", isAuth, async (req, res) => {
    const { title, content, tags } = req.body;
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query("UPDATE notes SET title = $1, content = $2 WHERE id = $3 AND user_id = $4", [title, content, req.params.id, req.session.userId]);
        await client.query("DELETE FROM note_tags WHERE note_id = $1", [req.params.id]);
        if (tags) {
            for (let name of tags.split(',').map(t => t.trim()).filter(t => t)) {
                await client.query("INSERT INTO tags (user_id, name) VALUES ($1, $2) ON CONFLICT DO NOTHING", [req.session.userId, name]);
                const tagId = await client.query("SELECT id FROM tags WHERE user_id = $1 AND name = $2", [req.session.userId, name]);
                await client.query("INSERT INTO note_tags (note_id, tag_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", [req.params.id, tagId.rows[0].id]);
            }
        }
        await client.query('COMMIT');
        res.redirect("/notes");
    } catch (e) { await client.query('ROLLBACK'); res.status(500).send("Update Error"); }
    finally { client.release(); }
});

// 7. CRUD: ВИДАЛЕННЯ (Лаба 3)
router.post("/:id/delete", isAuth, async (req, res) => {
    await pool.query("DELETE FROM notes WHERE id = $1 AND user_id = $2", [req.params.id, req.session.userId]);
    res.redirect("/notes");
});

module.exports = router;