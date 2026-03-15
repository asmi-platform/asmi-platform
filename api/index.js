import dotenv from 'dotenv'
dotenv.config()

import cors from 'cors'
import express from 'express'
import { initDB } from './config/db.js'
import adminRoutes from './routes/admin.js'
import categoryRoutes from './routes/categories.js'
import colorsRoutes from './routes/Colors.js'
import memoriesRoutes from './routes/memories.js'
import productRoutes from './routes/products.js'
import SotuvBot from './routes/sotuvBot.js'
import settingsRoutes from './routes/settings.js'
import telegramRoutes from './routes/telegram.js'
import webhookRoutes from './routes/webhook.js'
import storeBotWebhook from './routes/storeBotWebhook.js'

const app = express()

// Middleware
app.use(
  cors({
    origin: (origin, callback) => {
      const allowed = [
        process.env.FRONTEND_URL || 'http://localhost:3000',
        'https://web.telegram.org',
        'https://telegram.org',
      ]
      // Allow requests with no origin (mobile apps, Telegram WebView)
      if (
        !origin ||
        allowed.some(a => a && origin.startsWith(a)) ||
        origin.includes('ngrok') ||
        origin.includes('localhost')
      ) {
        return callback(null, true)
      }
      callback(null, true) // Allow all origins for TMA (Telegram WebView)
    },
    credentials: true,
  }),
)
app.use(express.json())
app.use(express.urlencoded({ extended: true }))

// Make sure to serve static files correctly if needed, though Vercel handles this for frontend
// app.use('/uploads', express.static('uploads'))

// Routes
app.use('/api/products', productRoutes)
app.use('/api/admin', adminRoutes)
app.use('/api/categories', categoryRoutes)
app.use('/api/telegram', telegramRoutes)
app.use('/api/telegram/order', SotuvBot) // Original Webhook/Bot routes for admin notifications maybe
app.use('/api/telegram/webhook', webhookRoutes) // Original Webhook
app.use('/api/memories', memoriesRoutes)
app.use('/api/colors', colorsRoutes)
app.use('/api/settings', settingsRoutes)

// Main Telegram Store Bot Routes (Converted from telegram-bot)
app.use('/api/store-bot', storeBotWebhook)

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'OK', timestamp: new Date().toISOString() })
})

// Initialize DB tables automatically on serverless spinup
initDB().catch(err => console.error('DB init failed:', err))

// Run server locally if not in Vercel
if (process.env.NODE_ENV !== 'production' && !process.env.VERCEL) {
  const PORT = process.env.PORT || 5000;
  app.listen(PORT, () => {
    console.log(`🚀 Mahalliy (Local) Server port: http://localhost:${PORT}`);
  });
}

// Export for Vercel
export default app
