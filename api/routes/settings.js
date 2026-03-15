import express from 'express';
import { pool } from '../config/db.js';

const router = express.Router();

// GET /api/settings - Public settings for TMA and Website
router.get('/', async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT shop_name, shop_description, contact_phone, contact_telegram, accent_color, card_number, card_receiver 
      FROM settings 
      LIMIT 1
    `);
    res.json(result.rows[0] || {
      shop_name: 'Shopify Lite',
      accent_color: '#6366f1'
    });
  } catch (err) {
    console.error('Public settings error:', err);
    res.status(500).json({ error: 'Server xatosi' });
  }
});

export default router;
