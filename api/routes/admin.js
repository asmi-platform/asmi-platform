import bcrypt from 'bcryptjs'
import express from 'express'
import jwt from 'jsonwebtoken'
import multer from 'multer'
import { pool } from '../config/db.js'
import { supabase } from '../config/supabase.js'

const router = express.Router()

// ── Multer → Memory storage (for Supabase uploading) ──
const storage = multer.memoryStorage()

const upload = multer({
	storage,
	limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB
})

// ── Auth middleware ──
const authMiddleware = (req, res, next) => {
	const token = req.headers.authorization?.split(' ')[1]
	if (!token) return res.status(401).json({ error: 'Token kerak' })
	try {
		req.admin = jwt.verify(token, process.env.JWT_SECRET || 'secret_key_2024')
		next()
	} catch {
		res.status(401).json({ error: 'Token yaroqsiz' })
	}
}

// ── Helper: Upload to Supabase Storage ──
const uploadToSupabase = async (files = []) => {
	const uploadedUrls = []
	for (const file of files) {
		const fileExt = file.originalname.split('.').pop()
		const fileName = `${Date.now()}-${Math.random().toString(36).substring(7)}.${fileExt}`
		const filePath = `${fileName}`

		const { data, error } = await supabase.storage
			.from('Biznes-Store') // Your bucket name
			.upload(filePath, file.buffer, {
				contentType: file.mimetype,
				upsert: false
			})

		if (error) {
			console.error('Supabase upload error:', error)
			continue
		}

		// Get the public URL for the uploaded file
		const { data: publicUrlData } = supabase.storage
			.from('Biznes-Store')
			.getPublicUrl(filePath)
			
		uploadedUrls.push(publicUrlData.publicUrl)
	}
	return uploadedUrls
}

// ── Helper: Build Final Image URLs ──
const makeUrls = (uploadedUrls = [], bodyUrl = '') => {
	const fromUrl = bodyUrl ? [bodyUrl] : []
	const all = [...uploadedUrls, ...fromUrl]
	return {
		image_url: all[0] ?? null,
		images: all,
	}
}

// ════════════════════════════════════════
// POST /api/admin/login
// ════════════════════════════════════════
router.post('/login', async (req, res) => {
	try {
		const { username, password } = req.body
		const result = await pool.query(
			'SELECT * FROM admins WHERE username = $1',
			[username],
		)
		const admin = result.rows[0]
		if (!admin)
			return res.status(401).json({ error: "Login yoki parol noto'g'ri" })

		const valid = await bcrypt.compare(password, admin.password_hash)
		if (!valid)
			return res.status(401).json({ error: "Login yoki parol noto'g'ri" })

		const token = jwt.sign(
			{ id: admin.id, username: admin.username },
			process.env.JWT_SECRET || 'secret_key_2024',
			{ expiresIn: '7d' },
		)
		res.json({ token, username: admin.username })
	} catch (err) {
		res.status(500).json({ error: 'Server xatosi' })
	}
})

// ════════════════════════════════════════
// GET /api/admin/products
// ════════════════════════════════════════
router.get('/products', authMiddleware, async (req, res) => {
	try {
		const result = await pool.query(`
      SELECT p.*,
        c.name as category_name,
        m.name as memory_name,
        col.name as color_name,
        col.color as color_hex,
        col.icon as color_icon
      FROM products p
      LEFT JOIN categories c ON p.category_id = c.id
      LEFT JOIN memories m ON p.memory_id = m.id
      LEFT JOIN colors col ON p.color_id = col.id
      ORDER BY p.created_at DESC
    `)
		res.json(result.rows)
	} catch (err) {
		res.status(500).json({ error: 'Server xatosi' })
	}
})

// ════════════════════════════════════════
// POST /api/admin/products — yaratish
// ════════════════════════════════════════
router.post(
	'/products',
	authMiddleware,
	upload.array('images', 10),
	async (req, res) => {
		try {
			const {
				name,
				description,
				price,
				old_price,
				category_id,
				stock,
				featured,
				tags,
				image_url: bodyUrl,
				memory_id,
				color_id,
			} = req.body

			// 1. Upload new files to Supabase Storage
			const uploadedUrls = await uploadToSupabase(req.files)
			
			// 2. Build final arrays
			const { image_url, images } = makeUrls(uploadedUrls, bodyUrl)

			const result = await pool.query(
				`INSERT INTO products
        (name, description, price, old_price, image_url, images,
         category_id, stock, featured, tags, memory_id, color_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
       RETURNING *`,
				[
					name,
					description,
					price,
					old_price || null,
					image_url,
					images,
					category_id || null,
					stock || 0,
					featured === 'true',
					tags ? tags.split(',').map(t => t.trim()) : [],
					memory_id || null,
					color_id || null,
				],
			)

			res.status(201).json(result.rows[0])
		} catch (err) {
			console.error(err)
			res.status(500).json({ error: 'Server xatosi' })
		}
	},
)

// ════════════════════════════════════════
// PUT /api/admin/products/:id — yangilash
// ════════════════════════════════════════
router.put(
	'/products/:id',
	authMiddleware,
	upload.array('images', 10),
	async (req, res) => {
		try {
			const {
				name,
				description,
				price,
				old_price,
				category_id,
				stock,
				featured,
				active,
				tags,
				image_url: bodyUrl,
				memory_id,
				color_id,
			} = req.body

			// Check existing
			const old = await pool.query(
				'SELECT image_url, images FROM products WHERE id=$1',
				[req.params.id],
			)
			let finalImageUrl = old.rows[0]?.image_url
			let finalImages = old.rows[0]?.images ?? []

			if (req.files?.length || bodyUrl) {
				const uploadedUrls = await uploadToSupabase(req.files)
				const newUrls = makeUrls(uploadedUrls, bodyUrl)
				
				finalImageUrl = newUrls.image_url || finalImageUrl
				finalImages = [...finalImages, ...newUrls.images]
				
				// Optional: Here you might want logic to replace old images instead of just appending
				// But we just append new files for now based on standard behavior unless completely overwritten.
				if (uploadedUrls.length > 0 && !bodyUrl) {
				  finalImages = newUrls.images; // If strictly replacing
				  finalImageUrl = newUrls.image_url;
				}
			}

			const result = await pool.query(
				`UPDATE products
       SET name=$1, description=$2, price=$3, old_price=$4,
           image_url=$5, images=$6, category_id=$7,
           stock=$8, featured=$9, active=$10, tags=$11,
           memory_id=$12, color_id=$13,
           updated_at=NOW()
       WHERE id=$14
       RETURNING *`,
				[
					name,
					description,
					price,
					old_price || null,
					finalImageUrl,
					finalImages,
					category_id || null,
					stock,
					featured === 'true',
					active !== 'false',
					tags ? tags.split(',').map(t => t.trim()) : [],
					memory_id || null,
					color_id || null,
					req.params.id,
				],
			)

			if (!result.rows[0]) return res.status(404).json({ error: 'Topilmadi' })
			res.json(result.rows[0])
		} catch (err) {
			console.error(err)
			res.status(500).json({ error: 'Server xatosi' })
		}
	},
)

// ════════════════════════════════════════
// DELETE /api/admin/products/:id
// ════════════════════════════════════════
router.delete('/products/:id', authMiddleware, async (req, res) => {
	try {
		// Supabase dan rasmlarni o'chirish
		const product = await pool.query(
			'SELECT images FROM products WHERE id=$1',
			[req.params.id],
		)
		const imgs = product.rows[0]?.images ?? []
		const filesToRemove = []
		
		for (const url of imgs) {
			try {
				// Supabase public URL format: https://[projectId].supabase.co/storage/v1/object/public/[bucket]/[filename]
				if (url.includes('supabase.co')) {
					const parts = url.split('/')
					const filename = parts[parts.length - 1]
					filesToRemove.push(filename)
				}
			} catch {
				/* ignore */
			}
		}

		if (filesToRemove.length > 0) {
			await supabase.storage.from('Biznes-Store').remove(filesToRemove)
		}

		await pool.query('DELETE FROM products WHERE id = $1', [req.params.id])
		res.json({ success: true })
	} catch (err) {
		res.status(500).json({ error: 'Server xatosi' })
	}
})

// ════════════════════════════════════════
// GET /api/admin/stats
// ════════════════════════════════════════
router.get('/stats', authMiddleware, async (req, res) => {
	try {
		const [products, categories, featured, outOfStock, totals] = await Promise.all([
			pool.query('SELECT COUNT(*) FROM products WHERE active=true'),
			pool.query('SELECT COUNT(*) FROM categories'),
			pool.query(
				'SELECT COUNT(*) FROM products WHERE featured=true AND active=true',
			),
			pool.query('SELECT COUNT(*) FROM products WHERE stock=0 AND active=true'),
			pool.query(`
				SELECT 
					SUM(price * stock) as total_value,
					AVG(price) as average_price
				FROM products 
				WHERE active=true
			`)
		])
		res.json({
			totalProducts: +products.rows[0].count,
			totalCategories: +categories.rows[0].count,
			featuredProducts: +featured.rows[0].count,
			outOfStock: +outOfStock.rows[0].count,
			totalInventoryValue: +totals.rows[0].total_value || 0,
			avgPrice: +totals.rows[0].average_price || 0
		})
	} catch (err) {
		res.status(500).json({ error: 'Server xatosi' })
	}
})

// ════════════════════════════════════════
// GET /api/admin/settings
// ════════════════════════════════════════
router.get('/settings', authMiddleware, async (req, res) => {
	try {
		const result = await pool.query('SELECT * FROM settings LIMIT 1')
		res.json(result.rows[0] || {})
	} catch (err) {
		res.status(500).json({ error: 'Server xatosi' })
	}
})

// ════════════════════════════════════════
// PUT /api/admin/settings
// ════════════════════════════════════════
router.put('/settings', authMiddleware, async (req, res) => {
	try {
		const { shop_name, shop_description, contact_phone, contact_telegram, accent_color } = req.body
		
		// Check if settings exist
		const check = await pool.query('SELECT id FROM settings LIMIT 1')
		
		let result
		if (check.rows.length > 0) {
			result = await pool.query(`
				UPDATE settings 
				SET shop_name=$1, shop_description=$2, contact_phone=$3, contact_telegram=$4, accent_color=$5, card_number=$6, card_receiver=$7, updated_at=NOW()
				WHERE id=$8
				RETURNING *
			`, [shop_name, shop_description, contact_phone, contact_telegram, accent_color, req.body.card_number || '', req.body.card_receiver || '', check.rows[0].id])
		} else {
			result = await pool.query(`
				INSERT INTO settings (shop_name, shop_description, contact_phone, contact_telegram, accent_color, card_number, card_receiver)
				VALUES ($1, $2, $3, $4, $5, $6, $7)
				RETURNING *
			`, [shop_name, shop_description, contact_phone, contact_telegram, accent_color, req.body.card_number || '', req.body.card_receiver || ''])
		}
		
		res.json(result.rows[0])
	} catch (err) {
		console.error(err)
		res.status(500).json({ error: 'Server xatosi' })
	}
})

// ════════════════════════════════════════
// PUT /api/admin/profile
// ════════════════════════════════════════
router.put('/profile', authMiddleware, async (req, res) => {
	try {
		const { username, currentPassword, newPassword } = req.body
		const adminId = req.admin.id

		// Joriy parolni tekshirish
		const adminRes = await pool.query('SELECT * FROM admins WHERE id = $1', [adminId])
		const admin = adminRes.rows[0]

		const valid = await bcrypt.compare(currentPassword, admin.password_hash)
		if (!valid) {
			return res.status(400).json({ error: "Hozirgi parol noto'g'ri" })
		}

		let query = 'UPDATE admins SET username=$1, updated_at=NOW() WHERE id=$2'
		let params = [username, adminId]

		if (newPassword) {
			const hash = await bcrypt.hash(newPassword, 10)
			query = 'UPDATE admins SET username=$1, password_hash=$2, updated_at=NOW() WHERE id=$3'
			params = [username, hash, adminId]
		}

		await pool.query(query, params)
		res.json({ success: true, message: "Profil yangilandi. Iltimos, qaytadan tizimga kiring." })
	} catch (err) {
		console.error(err)
		if (err.code === '23505') return res.status(400).json({ error: "Bu username band" })
		res.status(500).json({ error: 'Server xatosi' })
	}
})

// ════════════════════════════════════════
// CATEGORIES CRUD
// ════════════════════════════════════════

// POST /api/admin/categories — yaratish
router.post('/categories', authMiddleware, async (req, res) => {
	try {
		const { name, icon } = req.body
		if (!name) return res.status(400).json({ error: 'Nomi majburiy' })

		// Oddiy slugify
		const slug = name
			.toLowerCase()
			.replace(/[^a-z0-9]/g, '-')
			.replace(/-+/g, '-')
			.replace(/^-|-$/g, '')

		const result = await pool.query(
			'INSERT INTO categories (name, slug, icon) VALUES ($1, $2, $3) RETURNING *',
			[name, slug, icon || '📁'],
		)
		res.status(201).json(result.rows[0])
	} catch (err) {
		console.error(err)
		if (err.code === '23505')
			return res.status(400).json({ error: 'Bunday kategoriya allaqachon mavjud' })
		res.status(500).json({ error: 'Server xatosi' })
	}
})

// PUT /api/admin/categories/:id — yangilash
router.put('/categories/:id', authMiddleware, async (req, res) => {
	try {
		const { name, icon } = req.body
		if (!name) return res.status(400).json({ error: 'Nomi majburiy' })

		const slug = name
			.toLowerCase()
			.replace(/[^a-z0-9]/g, '-')
			.replace(/-+/g, '-')
			.replace(/^-|-$/g, '')

		const result = await pool.query(
			'UPDATE categories SET name=$1, slug=$2, icon=$3 WHERE id=$4 RETURNING *',
			[name, slug, icon, req.params.id],
		)

		if (!result.rows[0]) return res.status(404).json({ error: 'Topilmadi' })
		res.json(result.rows[0])
	} catch (err) {
		console.error(err)
		res.status(500).json({ error: 'Server xatosi' })
	}
})

// DELETE /api/admin/categories/:id
router.delete('/categories/:id', authMiddleware, async (req, res) => {
	try {
		// Mahsulotlardagi bog'liqlikni PostgreSQL "ON DELETE SET NULL" orqali hal qilishi kerak, 
		// lekin biz baribir DELETE qilamiz.
		const result = await pool.query('DELETE FROM categories WHERE id = $1', [
			req.params.id,
		])
		if (result.rowCount === 0)
			return res.status(404).json({ error: 'Topilmadi' })
		res.json({ success: true })
	} catch (err) {
		console.error(err)
		res.status(500).json({ error: 'Server xatosi' })
	}
})

export default router
