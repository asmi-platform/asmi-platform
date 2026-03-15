import express from 'express'
import { pool } from '../config/db.js'

const router = express.Router()

const token = process.env.SOTUV_BOT_TOKEN

// GET /api/telegram/webhook/setup — Webhookni sozlash (Lokal yoki Production uchun)
router.get('/setup', async (req, res) => {
	try {
		const serverUrl = process.env.SERVER_URL
		if (!serverUrl) {
			return res.status(400).json({ error: '.env faylda SERVER_URL sozlanmagan' })
		}

		const webhookUrl = `${serverUrl}/api/telegram/webhook`
		const response = await fetch(`https://api.telegram.org/bot${token}/setWebhook?url=${webhookUrl}`)
		const data = await response.json()

		res.json({
			success: data.ok,
			message: data.description,
			url: webhookUrl
		})
	} catch (err) {
		res.status(500).json({ error: err.message })
	}
})

// POST /api/telegram/webhook — Telegram calls this when a button is clicked
router.post('/', async (req, res) => {
	try {
		const update = req.body

		// Bizga faqat callback_query kerak
		if (!update.callback_query) {
			return res.sendStatus(200)
		}

		const { id, data, message, from } = update.callback_query
		const chatId = message.chat.id
		const messageId = message.message_id

		// data formati: "action:productId:quantity:orderNum"
		const [action, productId, qtyStr, orderNum] = data.split(':')
		const qty = parseInt(qtyStr) || 1

		if (action === 'sold') {
			// 1. Bazadan mahsulot miqdorini ayiramiz
			const result = await pool.query(
				'UPDATE products SET stock = GREATEST(0, stock - $1) WHERE id = $2 RETURNING name, stock',
				[qty, productId]
			)

			const updatedProduct = result.rows[0]
			const newStock = updatedProduct ? updatedProduct.stock : '?'

			// 2. Telegramdagi xabarni tahrirlaymiz
			const statusText = `<b>HOLATI: SOTILDI ✅</b>\n📦 Mahsulot: ${updatedProduct?.name || '—'}\n📉 Yangi qoldiq: ${newStock} ta`

			// Avvalgi xabar matnini saqlab qolgan holda statusni qo'shamiz
			const originalText = message.text || message.caption || ''
			const newText = `${originalText}\n\n________________\n${statusText}`

			if (message.caption) {
				await fetch(`https://api.telegram.org/bot${token}/editMessageCaption`, {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({
						chat_id: chatId,
						message_id: messageId,
						caption: newText,
						parse_mode: 'HTML'
					})
				})
			} else {
				await fetch(`https://api.telegram.org/bot${token}/editMessageText`, {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({
						chat_id: chatId,
						message_id: messageId,
						text: newText,
						parse_mode: 'HTML'
					})
				})
			}

			// 3. Adminning tugmasiga javob qaytaramiz (yuklanishni to'xtatish uchun)
			await fetch(`https://api.telegram.org/bot${token}/answerCallbackQuery`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					callback_query_id: id,
					text: `Muvaffaqiyatli! Omborda ${newStock} ta qoldi.`,
					show_alert: true
				})
			})

		} else if (action === 'cancel') {
			// Faqat statusni yangilaymiz, bazaga tegmaymiz
			const statusText = `<b>HOLATI: BEKOR QILINDI ❌</b>\n🕒 Vaqt: ${new Date().toLocaleTimeString('uz-UZ')}`
			const originalText = message.text || message.caption || ''
			const newText = `${originalText}\n\n________________\n${statusText}`

			if (message.caption) {
				await fetch(`https://api.telegram.org/bot${token}/editMessageCaption`, {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({
						chat_id: chatId,
						message_id: messageId,
						caption: newText,
						parse_mode: 'HTML'
					})
				})
			} else {
				await fetch(`https://api.telegram.org/bot${token}/editMessageText`, {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({
						chat_id: chatId,
						message_id: messageId,
						text: newText,
						parse_mode: 'HTML'
					})
				})
			}

			await fetch(`https://api.telegram.org/bot${token}/answerCallbackQuery`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					callback_query_id: id,
					text: 'Buyurtma bekor qilindi.'
				})
			})
		}

		res.sendStatus(200)
	} catch (err) {
		console.error('Webhook error:', err)
		res.sendStatus(500)
	}
})

export default router
