const express = require('express');
const router = express.Router();
const pool = require('../db');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');

const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 10,
    message: 'Забагато спроб входу. Спробуйте через 15 хвилин.'
});

router.get('/login', (req, res) => res.render('login', { msg: req.query.msg }));
router.get('/register', (req, res) => res.render('register', { msg: req.query.msg }));

router.post('/register', async (req, res) => {
    const { username, email, password, confirmPassword } = req.body;
    if (password !== confirmPassword) return res.redirect('/auth/register?msg=Паролі не збігаються');

    try {
        const hashed = await bcrypt.hash(password, 12);
        await pool.query(
            'INSERT INTO users (username, email, password) VALUES ($1, $2, $3)',
            [username, email, hashed]
        );
        res.redirect('/auth/login?msg=Реєстрація успішна!');
    } catch (err) {
        res.redirect('/auth/register?msg=Помилка (можливо, email вже зайнятий)');
    }
});

router.post('/login', loginLimiter, async (req, res) => {
    const { email, password } = req.body;
    const result = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
    const user = result.rows[0];

    if (user && await bcrypt.compare(password, user.password)) {
        req.session.userId = user.id;
        req.session.username = user.username;
        return res.redirect('/notes');
    }
    res.redirect('/auth/login?msg=Невірні дані');
});

router.post('/logout', (req, res) => {
    req.session.destroy(() => res.redirect('/auth/login'));
});

module.exports = router;