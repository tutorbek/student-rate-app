import express from 'express';
import cors from 'cors';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import cron from 'node-cron';
import { createClient } from '@supabase/supabase-js';
import pg from 'pg';
import {databaseConfig} from './server/config.js';
import { createEducationRouter } from './server/finance/education.js';
import { exportBackup } from './server/finance/backup.js';
import { createFinanceRouter } from './server/finance/router.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3001;
const DB_DIR = path.join(__dirname, 'storage');
const DB_FILE = path.join(DB_DIR, 'db.json');


// Supabase Configuration
const SUPABASE_URL = process.env.FINANCE_SUPABASE_URL || process.env.SUPABASE_URL || "https://unwonvkemmmtdsinhcnn.supabase.co";
const supabase = createClient(SUPABASE_URL, process.env.FINANCE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || 'not-configured');
const pgConfig = databaseConfig();
const financePool = pgConfig ? new pg.Pool({...pgConfig,max:5}) : null;

const BOT_TOKEN = process.env.DISABLE_TELEGRAM_BOT === 'true' ? '' : (process.env.TELEGRAM_BOT_TOKEN || '');
const ADMIN_CHAT_ID = process.env.TELEGRAM_ADMIN_CHAT_ID || '';

import { createBotService } from './botService.js';
const botService = BOT_TOKEN ? createBotService({
  supabase,
  botToken: BOT_TOKEN,
  adminChatId: ADMIN_CHAT_ID
}) : null;

// Middleware
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use('/api/finance', createFinanceRouter({pool: financePool, auth: supabase.auth}));
app.use('/api/education', createEducationRouter({pool:financePool,auth:supabase.auth,secret:process.env.STUDENT_SESSION_SECRET}));
app.get('/api/health',async(req,res)=>{try{if(!financePool)throw new Error('not configured');await financePool.query('SELECT revision FROM finance.meta WHERE id=1');res.set('Cache-Control','no-store').json({status:'ok',database:true,finance:true});}catch{res.status(503).json({status:'unavailable'});}}); // Support large imports if needed

// Helper: Ensure storage directory and file exist
const initDb = () => {
  if (!fs.existsSync(DB_DIR)) {
    fs.mkdirSync(DB_DIR, { recursive: true });
  }

  if (!fs.existsSync(DB_FILE)) {
    const defaultData = {
      groups: [],
      students: [],
      transactions: [],
      quickTags: [
        "Faol ishtirok 🌟",
        "Uy vazifasi bajardi 📚",
        "Ajoyib javob 💡",
        "Darsga kechikdi ⏰",
        "Guruh ishida faollik 👥",
        "Intizom buzilishi ⚠️"
      ]
    };
    fs.writeFileSync(DB_FILE, JSON.stringify(defaultData, null, 2));
  }
};

// Telegram Helper: Send Message
const sendTelegramMessage = async (chatId, text) => {
  try {
    await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: 'Markdown'
      })
    });
  } catch (err) {
    console.error('[Telegram] Failed to send message:', err);
  }
};

// Telegram Helper: Send Document (JSON File)
const sendTelegramBackupDocument = async (teacherId, data) => {
  try {
    const filename = `${teacherId}_backup_${new Date().toISOString().slice(0, 10)}.json`;
    const jsonString = JSON.stringify(data, null, 2);
    const blob = new Blob([jsonString], { type: 'application/json' });

    const formData = new FormData();
    formData.append('chat_id', ADMIN_CHAT_ID);
    formData.append('caption', `📂 *Zaxira nusxasi:* \`${teacherId}\`\n🕒 Sana: ${new Date().toLocaleString()}`);
    formData.append('parse_mode', 'Markdown');
    formData.append('document', blob, filename);

    const response = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendDocument`, {
      method: 'POST',
      body: formData
    });

    const result = await response.json();
    if (!result.ok) {
      console.error(`[Telegram] Failed to send document for ${teacherId}:`, result);
    }
  } catch (err) {
    console.error(`[Telegram] Error sending document for ${teacherId}:`, err);
  }
};

const runAllBackups = async () => {
  if (!financePool) throw new Error('DATABASE_URL is required for backups.');
  const teachers = (await financePool.query('SELECT teacher_id FROM public.appdata')).rows.map(r=>r.teacher_id);
  const financeBackup = await exportBackup(financePool);
  await sendTelegramBackupDocument('finance', financeBackup);
  let successCount = 0;

  for (const teacherId of teachers) {
    try {
      const row=(await financePool.query('SELECT data FROM public.appdata WHERE teacher_id=$1',[teacherId])).rows[0];
      if (row && row.data) {
        await sendTelegramBackupDocument(teacherId, row.data);
        successCount++;
      } else {
        console.warn(`[Backup] No data found in Supabase for ${teacherId}`);
      }
    } catch (err) {
      console.error(`[Backup] Failed to fetch data for ${teacherId}:`, err);
    }
  }

  await sendTelegramMessage(ADMIN_CHAT_ID, `✅ *Tizim zaxirasi yakunlandi!*\n📈 Muvaffaqiyatli: *${successCount}/${teachers.length}* ta profil.`);
};

app.post('/api/webhook', async (req, res) => {
  if (!process.env.TELEGRAM_WEBHOOK_SECRET || req.headers['x-telegram-bot-api-secret-token'] !== process.env.TELEGRAM_WEBHOOK_SECRET) return res.status(401).send('Unauthorized');
  try {
    const update = req.body;
    if (update) {
      if (update.message && update.message.text) {
        const text = update.message.text.trim();
        const chatId = String(update.message.chat.id);

        if (chatId === ADMIN_CHAT_ID && (text === '/backup' || text.startsWith('💾 Zaxiralash'))) {
          await sendTelegramMessage(chatId, "⏳ *Zaxiralash jarayoni boshlandi...* Iltimos kutib turing.");
          await runAllBackups();
          return res.status(200).send('OK');
        }
      }

      if (botService) await botService.handleTelegramUpdate(update);
    }
    res.status(200).send('OK');
  } catch (err) {
    console.error('[Telegram Webhook Error]:', err);
    res.status(500).send('Error');
  }
});

app.get('/api/set-webhook', async (req, res) => {
  if (!process.env.CRON_SECRET || req.headers.authorization !== 'Bearer '+process.env.CRON_SECRET) return res.status(401).send('Unauthorized');
  try {
    const protocol = req.headers['x-forwarded-proto'] || 'https';
    const host = req.headers['host'];
    const webhookUrl = `${protocol}://${host}/api/webhook`;

    console.log(`[Webhook Register] Registering webhook endpoint: ${webhookUrl}`);
    const response = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/setWebhook`, {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({url:webhookUrl,secret_token:process.env.TELEGRAM_WEBHOOK_SECRET})});
    const result = await response.json();

    if (result.ok) {
      res.json({
        success: true,
        message: "Webhook registered successfully!",
        webhook_url: webhookUrl
      });
    } else {
      res.status(400).json({
        success: false,
        message: "Failed to register webhook.",
        error: result.description
      });
    }
  } catch (err) {
    console.error('[Set Webhook Error]:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

app.get('/api/webhook-info', async (req, res) => {
  if (!process.env.CRON_SECRET || req.headers.authorization !== 'Bearer '+process.env.CRON_SECRET) return res.status(401).send('Unauthorized');
  try {
    const response = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/getWebhookInfo`);
    const result = await response.json();
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/delete-webhook', async (req, res) => {
  if (!process.env.CRON_SECRET || req.headers.authorization !== 'Bearer '+process.env.CRON_SECRET) return res.status(401).send('Unauthorized');
  try {
    const response = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/deleteWebhook`);
    const result = await response.json();
    res.json(result);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.all('/api/run-backup', async (req, res) => {
  const authorized = process.env.CRON_SECRET && req.headers.authorization === 'Bearer '+process.env.CRON_SECRET;

  if (!authorized) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  try {
    console.log('[Vercel Cron] Starting daily Tashkent time backup...');
    await runAllBackups();
    res.json({ success: true, message: 'Backup triggered and sent to Telegram.' });
  } catch (err) {
    console.error('[Vercel Cron Error]:', err);
    res.status(500).json({ error: err.message });
  }
});

let lastUpdateId = 0;
const pollTelegramUpdates = async () => {
  console.log('[Telegram Poll] Starting update polling loop...');
  while (true) {
    try {
      const response = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/getUpdates?offset=${lastUpdateId + 1}&timeout=30`);
      const result = await response.json();
      if (result.ok && Array.isArray(result.result) && result.result.length > 0) {
        for (const update of result.result) {
          lastUpdateId = update.update_id;
          if (update.message && update.message.text) {
            const text = update.message.text.trim();
            const chatId = String(update.message.chat.id);

            if (chatId === ADMIN_CHAT_ID && (text === '/backup' || text.startsWith('💾 Zaxiralash'))) {
              await sendTelegramMessage(chatId, "⏳ *Zaxiralash jarayoni boshlandi...* Iltimos kutib turing.");
              await runAllBackups();
              continue;
            }
          }
          if (botService) await botService.handleTelegramUpdate(update);
        }
      }
    } catch (err) {
      console.error('[Telegram Poll] Error in getUpdates polling:', err);
      await new Promise(r => setTimeout(r, 5000));
    }
  }
};

const initSupabaseSchema = async () => {
  const pgClient = new pg.Client(pgConfig);
  try {
    console.log('[Supabase Init] Connecting to Postgres for schema checks...');
    await pgClient.connect();
    await pgClient.query(`
      CREATE TABLE IF NOT EXISTS appdata (
        teacher_id TEXT PRIMARY KEY,
        data JSONB NOT NULL,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
      );
    `);
    await pgClient.query(`
      CREATE TABLE IF NOT EXISTS group_passwords (
        password TEXT PRIMARY KEY,
        teacher_id TEXT NOT NULL,
        group_id TEXT NOT NULL
      );
    `);
    await pgClient.query(`
      CREATE TABLE IF NOT EXISTS snapshots (
        id SERIAL PRIMARY KEY,
        teacher_id TEXT NOT NULL,
        data JSONB NOT NULL,
        timestamp TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
      );
    `);
    await pgClient.query(`
      CREATE TABLE IF NOT EXISTS bot_sessions (
        chat_id TEXT PRIMARY KEY,
        teacher_id TEXT NOT NULL,
        group_id TEXT NOT NULL,
        student_id TEXT NOT NULL,
        data JSONB DEFAULT '{}'::jsonb,
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT timezone('utc'::text, now()) NOT NULL
      );
    `);
    console.log('[Supabase Init] Database schema initialized successfully!');
  } catch (err) {
    console.error('[Supabase Init] Failed to initialize Postgres schema:', err);
  } finally {
    await pgClient.end();
  }
};

if (!process.env.VERCEL) {
  app.listen(PORT, async () => {
    console.log(`Backend server running at http://localhost:${PORT}`);
    initDb();
    if (process.env.INIT_LEGACY_SCHEMA === 'true' && pgConfig) await initSupabaseSchema();
    if (BOT_TOKEN) pollTelegramUpdates();
    if (financePool && BOT_TOKEN) cron.schedule('0 6 * * *', () => {
      console.log('[Backup Cron] Starting daily 6:00 AM Tashkent time backup...');
      runAllBackups().catch(error=>console.error('[Backup]',error.message));
    }, {
      scheduled: true,
      timezone: "Asia/Tashkent"
    });

    if (process.env.TEST_BACKUP === 'true') {
      console.log('[Test Backup] Manually triggering backup...');
      await runAllBackups();
      process.exit(0);
    }
  });
}

export default app;
