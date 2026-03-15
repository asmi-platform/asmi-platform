import express from 'express'
import multer from 'multer'
import { supabase } from '../config/supabase.js'

const router = express.Router()

// ── Multer konfiguratsiyasi ──
const storage = multer.memoryStorage()
const upload = multer({
	storage,
	limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB
})

// POST /api/telegram/order
router.post('/', upload.single('receipt'), async (req, res) => {
	try {
		// Dastlabki JSON formda emas, FormData da yuborilishi mumkin
		const { name, phone, message, quantity, payment_method } = req.body
		// Product va tgUser odatda string/JSON bo'lib keladi (FormData bilan jsonda bo'ladi)
		const product = req.body.product ? JSON.parse(req.body.product) : {}
		const tgUser = req.body.tgUser ? JSON.parse(req.body.tgUser) : null

		if (!name || !phone) {
			return res.status(400).json({ error: 'Ism va telefon majburiy' })
		}

		const token = process.env.SOTUV_BOT_TOKEN
		const chatId = process.env.SOTUV_BOT_TOKEN_CHAT

		if (!token || !chatId) {
			return res.status(500).json({ error: 'Bot sozlanmagan' })
		}

		const orderNum = Math.floor(100000 + Math.random() * 900000)
		const qty = quantity || 1
		const total = Number(product?.price || 0) * qty

		const formatPrice = p => new Intl.NumberFormat('uz-UZ').format(p) + " so'm"

		// Xotira va rang qatorlari
		const memoryLine = product?.memory ? `\n💾 Xotira: ${product.memory}` : ''
		const colorLine = product?.color ? `\n🎨 Rang: ${product.color}` : ''

		const text = `🛒 <b>Yangi buyurtma!</b> #${orderNum}

👤 Xaridor: ${name}
📞 Telefon: ${phone}${tgUser?.username ? `\n🔗 Telegram: @${tgUser.username}` : ''}${tgUser?.id ? `\n🆔 TG ID: <a href="tg://user?id=${tgUser.id}">${tgUser.first_name || 'Foydalanuvchi'}</a>` : ''}

📦 Mahsulot: ${product?.name || '—'}${memoryLine}${colorLine}
💰 Narxi: ${formatPrice(product?.price || 0)}
🔢 Miqdor: ${qty} ta
💵 Jami: ${formatPrice(total)}
💳 To'lov usuli: ${payment_method === 'now' ? 'Hozir to\'langan (Chek ilova qilingan) ✅' : 'Joyida (Keyin to\'lash) ⏳'}${message ? `\n💬 Izoh: ${message}` : ''}`

		// Agar xaridor chek yuklagan bo'lsa uni Supabasega saqlaymiz
		let receiptUrl = null
		if (req.file) {
			const fileExt = req.file.originalname.split('.').pop()
			const fileName = `receipts/${Date.now()}-${Math.random().toString(36).substring(7)}.${fileExt}`

			const { error: uploadError } = await supabase.storage
				.from('Biznes-Store')
				.upload(fileName, req.file.buffer, {
					contentType: req.file.mimetype,
				})

			if (!uploadError) {
				const { data: publicUrlData } = supabase.storage
					.from('Biznes-Store')
					.getPublicUrl(fileName)
				receiptUrl = publicUrlData.publicUrl
			}
		}

		// Agar faqat bitta chek rasmi bo'lsa uni birinchi rasm qilib e'lon qilamiz
		const productImages = product?.images || []
		if (receiptUrl) {
			productImages.unshift(receiptUrl)
		}

		const hasImages = productImages.length > 0

		// Tugmalar
		const reply_markup = {
			inline_keyboard: [
				[
					{
						text: '✅ Sotildi',
						callback_data: `sold:${product?.id || 0}:${qty}:${orderNum}`,
					},
					{
						text: '❌ Bekor qilindi',
						callback_data: `cancel:${product?.id || 0}:${qty}:${orderNum}`,
					},
				],
			],
		}

		let response
		if (hasImages) {
			// Barcha rasmlarni MediaGroup qilib yuboramiz (max 10 rasm)
			// Caption bitta rasmda (odatda birinchisida) bo'lishi kerak
			const media = productImages.slice(0, 10).map((url, index) => ({
				type: 'photo',
				media: url,
				caption: index === 0 ? text : undefined,
				parse_mode: index === 0 ? 'HTML' : undefined,
			}))

			// MediaGroup yuboramiz
			await fetch(`https://api.telegram.org/bot${token}/sendMediaGroup`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					chat_id: chatId,
					media,
				}),
			})

			// Tugmalar uchun alohida kichik xabar (MediaGroupda buttons bo'lmaydi)
			response = await fetch(
				`https://api.telegram.org/bot${token}/sendMessage`,
				{
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({
						chat_id: chatId,
						text: `🛒 <b>#${orderNum} uchun amalni tanlang:</b>`,
						parse_mode: 'HTML',
						reply_markup,
					}),
				},
			)
		} else {
			// Rasm bo'lmasa — faqat matnli xabar
			response = await fetch(
				`https://api.telegram.org/bot${token}/sendMessage`,
				{
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({
						chat_id: chatId,
						text,
						parse_mode: 'HTML',
						reply_markup,
					}),
				},
			)
		}

		const data = await response.json()
		if (!data.ok) {
			console.error('Telegram xato:', data)
			return res.status(500).json({ error: 'Telegram xabari yuborilmadi' })
		}

		res.json({ success: true, orderNum })
	} catch (err) {
		console.error(err)
		res.status(500).json({ error: 'Server xatosi' })
	}
})

export default router
