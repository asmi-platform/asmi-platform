import express from 'express'
import TelegramBot from 'node-telegram-bot-api'
import axios from 'axios'

const router = express.Router()

// Function to lazily trigger initialization for env var hoisting issue
let bot;

function getBot() {
    if (bot) return bot;
    const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
    if (BOT_TOKEN) {
        bot = new TelegramBot(BOT_TOKEN, { polling: false });
        setupBotHandlers(bot);
    } else {
        console.error('❌ TELEGRAM_BOT_TOKEN env variable is missing! Store Bot Webhook will fail.');
    }
    return bot;
}

const getMiniAppUrl = () => {
    // Agar domen Vercel (https) bo'lsa, uni ishlatadi
    let url = process.env.MINI_APP_URL;
    if (!url || url.includes('localhost')) {
         // Lokal kompyuterda Vite (3000-port) ga ulangan to'g'ridan to'g'ri ngrok silkasi yozilgan bo'lishi kerak
         url = process.env.FRONTEND_NGROK_URL || 'https://google.com';
    }
    return url;
};

// Try to get current Vercel URL natively from env headers/variables, fallback to localhost for local testing
const getApiUrl = (req) => {
    // In Vercel, host header includes the production domain
    // When testing via Postman/ngrok, parse custom API_URL header directly
    return process.env.API_URL || req?.headers['api_url'] || (req ? `https://${req.get('host')}` : 'http://localhost:5000')
}

// ─── Setup Telegram Handlers function ─────────────────────────────
function setupBotHandlers(botInst) {
    botInst.onText(/\/start/, async (msg) => {
        const chatId = msg.chat.id
        const firstName = msg.from?.first_name || 'Foydalanuvchi'
        await botInst.sendMessage(
            chatId,
            `👋 Salom, *${firstName}*!\n\n` +
            `🛍️ *Biznes Platforma*ga xush kelibsiz!\n\n` +
            `Bizning do'konimizda eng sifatli mahsulotlarni topasiz.\n` +
            `Mahsulotlarni ko'rish uchun quyidagi tugmani bosing 👇`,
            {
                parse_mode: 'Markdown',
                reply_markup: {
                    inline_keyboard: [
                        [ { text: "🛍️ Do'konni ochish", web_app: { url: getMiniAppUrl() } } ],
                        [
                            { text: '📦 Mahsulotlar', callback_data: 'show_products' },
                            { text: '📂 Kategoriyalar', callback_data: 'show_categories' },
                        ],
                        [{ text: "📞 Bog'lanish", callback_data: 'contact' }],
                    ],
                },
            }
        )
    })

    botInst.onText(/\/shop/, async msg => {
        const chatId = msg.chat.id
        await botInst.sendMessage(
            chatId,
            `🛍️ *Do\\'konimiz*\n\nBarcha mahsulotlarni ko\\'rish uchun quyidagi tugmani bosing:`,
            {
                parse_mode: 'Markdown',
                reply_markup: {
                    inline_keyboard: [ [ { text: "🚀 Do'konni ochish", web_app: { url: getMiniAppUrl() } } ] ]
                }
            }
        )
    })

    botInst.onText(/\/products/, async msg => {
        await handleShowProducts(botInst, msg.chat.id)
    })

    botInst.onText(/\/categories/, async msg => {
        await handleShowCategories(botInst, msg.chat.id)
    })

    botInst.onText(/\/help/, async msg => {
        const chatId = msg.chat.id
        await botInst.sendMessage(
            chatId,
            `📋 *Mavjud buyruqlar:*\n\n` +
            `/start — Botni boshlash\n` +
            `/shop — Do'konni ochish\n` +
            `/products — Mahsulotlar ro'yxati\n` +
            `/categories — Kategoriyalar\n` +
            `/featured — Tanlangan mahsulotlar\n` +
            `/help — Yordam\n\n` +
            `💡 Yoki quyidagi tugma orqali to'liq do'konni oching:`,
            {
                parse_mode: 'Markdown',
                reply_markup: {
                    inline_keyboard: [ [ { text: "🛍️ Do'konni ochish", web_app: { url: getMiniAppUrl() } } ] ]
                }
            }
        )
    })

    botInst.onText(/\/featured/, async msg => {
        const chatId = msg.chat.id
        try {
            // we do self fetch
            const res = await axios.get(`${process.env.API_URL || 'http://localhost:5000'}/api/products?featured=true&limit=5`)
            const products = res.data.products || []
            if (!products.length) {
                return botInst.sendMessage(chatId, "Hozircha featured mahsulotlar yo'q.")
            }
            await botInst.sendMessage(chatId, '⭐ *Tanlangan mahsulotlar:*', { parse_mode: 'Markdown' })
            for (const p of products) {
                await sendProductCard(botInst, chatId, p)
            }
        } catch (e) {
            botInst.sendMessage(chatId, "❌ Xatolik yuz berdi. Keyinroq urinib ko'ring.")
        }
    })

    botInst.on('callback_query', async query => {
        const chatId = query.message.chat.id
        const data = query.data

        await botInst.answerCallbackQuery(query.id)

        if (data === 'show_products') {
            await handleShowProducts(botInst, chatId)
        } else if (data === 'show_categories') {
            await handleShowCategories(botInst, chatId)
        } else if (data === 'contact') {
            await botInst.sendMessage(
                chatId,
                `📞 *Bog'lanish:*\n\n` +
                `📱 Telefon: +998 90 123 45 67\n` +
                `📧 Email: info@biznes.uz\n` +
                `🕐 Ish vaqti: 09:00 - 18:00`,
                { parse_mode: 'Markdown' }
            )
        } else if (data.startsWith('cat_')) {
            const slug = data.replace('cat_', '')
            await handleShowProductsByCategory(botInst, chatId, slug)
        } else if (data.startsWith('product_')) {
            const id = data.replace('product_', '')
            await handleShowProductDetail(botInst, chatId, id)
        } else if (data === 'back_categories') {
            await handleShowCategories(botInst, chatId)
        } else if (data === 'open_shop') {
            await botInst.sendMessage(chatId, "🛍️ Do'konni oching:", {
                reply_markup: {
                    inline_keyboard: [ [ { text: "🚀 Do'konni ochish", web_app: { url: getMiniAppUrl() } } ] ]
                }
            })
        }
    })
}

// ─── Helpers ──────────────────────────────────────────────────────
async function handleShowProducts(botInst, chatId, page = 1) {
    try {
        const urlToFetch = `${process.env.API_URL || 'http://localhost:5000'}/api/products?limit=6&page=${page}`;
        const res = await axios.get(urlToFetch)
        const { products, total, totalPages } = res.data
        if (!products.length) {
            return botInst.sendMessage(chatId, "📦 Hozircha mahsulotlar yo'q.")
        }
        const text = `📦 *Mahsulotlar* (${total} ta)\n\nBatafsil ko'rish uchun mahsulotni tanlang:`
        const keyboard = products.map(p => [
            { text: `${p.name} — ${formatPrice(p.price)} so'm`, callback_data: `product_${p.id}` }
        ])
        const navRow = []
        if (page > 1) navRow.push({ text: '← Oldingi', callback_data: `page_${page - 1}` })
        if (page < totalPages) navRow.push({ text: 'Keyingi →', callback_data: `page_${page + 1}` })
        if (navRow.length) keyboard.push(navRow)
        keyboard.push([ { text: "🛍️ Do'konni ochish", web_app: { url: getMiniAppUrl() } } ])
        await botInst.sendMessage(chatId, text, { parse_mode: 'Markdown', reply_markup: { inline_keyboard: keyboard } })
    } catch (e) {
        botInst.sendMessage(chatId, "❌ Mahsulotlarni yuklab bo'lmadi.")
    }
}

async function handleShowCategories(botInst, chatId) {
    try {
        const res = await axios.get(`${process.env.API_URL || 'http://localhost:5000'}/api/categories`)
        const categories = res.data
        if (!categories.length) {
            return botInst.sendMessage(chatId, "Kategoriyalar yo'q.")
        }
        const keyboard = []
        for (let i = 0; i < categories.length; i += 2) {
            const row = [ { text: `${categories[i].icon} ${categories[i].name}`, callback_data: `cat_${categories[i].slug}` } ]
            if (categories[i + 1]) {
                row.push({ text: `${categories[i + 1].icon} ${categories[i + 1].name}`, callback_data: `cat_${categories[i + 1].slug}` })
            }
            keyboard.push(row)
        }
        keyboard.push([ { text: "🛍️ Do'konni ochish", web_app: { url: getMiniAppUrl() } } ])
        await botInst.sendMessage(
            chatId,
            `📂 *Kategoriyalar*\n\nQaysi kategoriyani ko'rishni istaysiz?`,
            { parse_mode: 'Markdown', reply_markup: { inline_keyboard: keyboard } }
        )
    } catch (e) {
        botInst.sendMessage(chatId, "❌ Kategoriyalarni yuklab bo'lmadi.")
    }
}

async function handleShowProductsByCategory(botInst, chatId, slug) {
    try {
        const res = await axios.get(`${process.env.API_URL || 'http://localhost:5000'}/api/products?category=${slug}&limit=8`)
        const { products, total } = res.data
        if (!products.length) {
            return botInst.sendMessage(chatId, "Bu kategoriyada mahsulot yo'q.", {
                reply_markup: { inline_keyboard: [ [ { text: '← Kategoriyalar', callback_data: 'back_categories' } ] ] }
            })
        }
        const text = `📦 *${products[0]?.category_name || slug}* kategoriyasi (${total} ta)`
        const keyboard = products.map(p => [ { text: `${p.name} — ${formatPrice(p.price)} so'm`, callback_data: `product_${p.id}` } ])
        keyboard.push([
            { text: '← Kategoriyalar', callback_data: 'back_categories' },
            { text: "🛍️ Do'kon", web_app: { url: `${getMiniAppUrl()}?category=${slug}` } }
        ])
        await botInst.sendMessage(chatId, text, { parse_mode: 'Markdown', reply_markup: { inline_keyboard: keyboard } })
    } catch (e) {
        botInst.sendMessage(chatId, '❌ Xatolik yuz berdi.')
    }
}

async function handleShowProductDetail(botInst, chatId, id) {
    try {
        const res = await axios.get(`${process.env.API_URL || 'http://localhost:5000'}/api/products/${id}`)
        const p = res.data
        const discount = p.old_price ? `\n🏷️ Chegirma: *${Math.round(((p.old_price - p.price) / p.old_price) * 100)}%*` : ''
        const stock = p.stock === 0 ? '\n❌ *Mavjud emas*' : p.stock < 10 ? `\n⚠️ Faqat *${p.stock}* ta qoldi` : `\n✅ Mavjud (${p.stock} ta)`
        const text = `📦 *${p.name}*\n\n` + `${p.description ? p.description + '\n\n' : ''}` +
            `💰 Narxi: *${formatPrice(p.price)} so'm*` + (p.old_price ? `\n~~${formatPrice(p.old_price)} so'm~~` : '') +
            discount + stock + (p.category_name ? `\n📂 Kategoriya: ${p.category_icon || ''} ${p.category_name}` : '')

        const keyboard = [
            [ { text: "🛍️ Do'konda ko'rish", web_app: { url: `${getMiniAppUrl()}?product=${p.id}` } } ],
            [ { text: '← Mahsulotlar', callback_data: 'show_products' } ]
        ]
        if (p.image_url) {
            try {
                await botInst.sendPhoto(chatId, p.image_url, { caption: text, parse_mode: 'Markdown', reply_markup: { inline_keyboard: keyboard } })
            } catch {
                await botInst.sendMessage(chatId, text, { parse_mode: 'Markdown', reply_markup: { inline_keyboard: keyboard } })
            }
        } else {
            await botInst.sendMessage(chatId, text, { parse_mode: 'Markdown', reply_markup: { inline_keyboard: keyboard } })
        }
    } catch (e) {
        botInst.sendMessage(chatId, '❌ Mahsulot topilmadi.')
    }
}

async function sendProductCard(botInst, chatId, p) {
    const text = `*${p.name}*\n💰 ${formatPrice(p.price)} so'm` + (p.old_price ? ` ~~${formatPrice(p.old_price)}~~` : '')
    const keyboard = [ [ { text: 'Batafsil →', callback_data: `product_${p.id}` } ] ]
    if (p.image_url) {
        try {
            await botInst.sendPhoto(chatId, p.image_url, { caption: text, parse_mode: 'Markdown', reply_markup: { inline_keyboard: keyboard } })
            return
        } catch {}
    }
    await botInst.sendMessage(chatId, text, { parse_mode: 'Markdown', reply_markup: { inline_keyboard: keyboard } })
}

function formatPrice(price) {
    return new Intl.NumberFormat('uz-UZ').format(price)
}


// ─── API Routes for Vercel Serverless Function ────────────────────

// GET /api/store-bot/setup-webhook
router.get('/setup-webhook', async (req, res) => {
    try {
        getBot();
        const webhookUrl = `${getApiUrl(req)}/api/store-bot/webhook`
        const response = await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/setWebhook?url=${webhookUrl}`)
        const data = await response.json()
        res.json({ success: data.ok, message: data.description, url: webhookUrl })
    } catch (err) {
        res.status(500).json({ error: err.message })
    }
})

// POST /api/store-bot/webhook (Telegram sends updates here)
router.post('/webhook', (req, res) => {
    try {
        const b = getBot();
        if (!b) {
            return res.status(500).send('Bot instance is not initialized.')
        }
        // Process the incoming update from Telegram
        b.processUpdate(req.body)
        res.sendStatus(200)
    } catch (e) {
        console.error('Webhook processing error:', e)
        res.sendStatus(500) // Keep it quiet to not retry excessively
    }
})

export default router
