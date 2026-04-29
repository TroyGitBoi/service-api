const express = require('express');
const router = express.Router();
const pool = require('../db');
const bcrypt = require('bcryptjs');
const fs = require('fs/promises');
const path = require('path');
const { uploadAvatar } = require('../middleware/upload');

function isAuth(req, res, next) {
    if (req.session.userId) return next();
    res.redirect('/auth/login');
}

router.get('/', isAuth, async (req, res) => {
    const user = await pool.query('SELECT username, email, avatar FROM users WHERE id = $1', [req.session.userId]);
    res.render('profile', { user: user.rows[0], msg: req.query.msg });
});

// Зміна інфо (Лаба 7)
router.post('/info', isAuth, async (req, res) => {
    const { username, email } = req.body;
    try {
        await pool.query('UPDATE users SET username = $1, email = $2 WHERE id = $3', [username, email, req.session.userId]);
        req.session.username = username;
        res.redirect('/profile?msg=Дані оновлено');
    } catch (e) { res.redirect('/profile?msg=Помилка (можливо, email зайнятий)'); }
});

// Аватар (Лаба 6)
router.post('/avatar', isAuth, uploadAvatar.single('avatar'), async (req, res) => {
    try {
        const user = await pool.query('SELECT avatar FROM users WHERE id = $1', [req.session.userId]);
        if (user.rows[0].avatar) await fs.unlink(path.join(__dirname, '..', user.rows[0].avatar)).catch(() => { });
        await pool.query('UPDATE users SET avatar = $1 WHERE id = $2', [req.file.path, req.session.userId]);
        res.redirect('/profile?msg=Аватар змінено');
    } catch (e) { res.redirect('/profile?msg=Помилка завантаження'); }
});

// Зміна пароля (Лаба 7)
router.post('/password', isAuth, async (req, res) => {
    const { currentPassword, newPassword, confirmPassword } = req.body;
    const user = await pool.query('SELECT password FROM users WHERE id = $1', [req.session.userId]);
    const match = await bcrypt.compare(currentPassword, user.rows[0].password);

    if (match && newPassword === confirmPassword && newPassword.length >= 8) {
        const hashed = await bcrypt.hash(newPassword, 12);
        await pool.query('UPDATE users SET password = $1 WHERE id = $2', [hashed, req.session.userId]);
        return res.redirect('/profile?msg=Пароль оновлено');
    }
    res.redirect('/profile?msg=Помилка валідації');
});

// Видалення (Лаба 7)
router.post('/delete', isAuth, async (req, res) => {
    const { password } = req.body;
    const user = await pool.query('SELECT password, avatar FROM users WHERE id = $1', [req.session.userId]);
    if (await bcrypt.compare(password, user.rows[0].password)) {
        if (user.rows[0].avatar) await fs.unlink(user.rows[0].avatar).catch(() => { });
        await pool.query('DELETE FROM users WHERE id = $1', [req.session.userId]);
        req.session.destroy(() => res.redirect('/auth/register'));
    } else { res.redirect('/profile?msg=Невірний пароль'); }
});

module.exports = router;