import express from "express";
import cors from "cors";
import { createServer as createViteServer } from "vite";
import fs from "fs";
import path from "path";
import TelegramBot from "node-telegram-bot-api";
import { initializeApp } from "firebase/app";
import { getFirestore, collection, doc, setDoc, addDoc, updateDoc, serverTimestamp, increment, getDoc, getDocs } from "firebase/firestore";
import axios from "axios";

// Constants
const PORT = 3000;
const token = process.env.TELEGRAM_BOT_TOKEN;
const igToken = process.env.INSTAGRAM_PAGE_ACCESS_TOKEN;
const igVerifyToken = process.env.INSTAGRAM_VERIFY_TOKEN;

async function startServer() {
  const app = express();
  app.use(cors());
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  // Health check for Cloud Run
  app.get("/api/health", (req, res) => {
    res.json({ status: "ok", timestamp: new Date().toISOString() });
  });

  // Load Firebase Config safely inside startServer
  let firebaseConfig: any;
  try {
    if (process.env.FIREBASE_CONFIG) {
      firebaseConfig = JSON.parse(process.env.FIREBASE_CONFIG);
    } else {
      const configPath = path.resolve(process.cwd(), "firebase-applet-config.json");
      console.log(`Loading config from: ${configPath}`);
      firebaseConfig = JSON.parse(fs.readFileSync(configPath, "utf8"));
    }
  } catch (err: any) {
    console.error("FAILED TO LOAD FIREBASE CONFIG:", err.message);
    // In some environments we might need to wait or use defaults if injected differently
    // For now, we crash early with a clear message if it's strictly required
    throw new Error(`Firebase configuration error: ${err.message}`);
  }

  // Firebase Client SDK initialization
  const firebaseApp = initializeApp(firebaseConfig);
  const db = getFirestore(firebaseApp, firebaseConfig.firestoreDatabaseId);

  let bot: TelegramBot | null = null;

  const getBot = (startPolling = true) => {
    if (!token) return null;
    if (!bot) {
      bot = new TelegramBot(token, { polling: startPolling });
      bot.on("polling_error", (err: any) => {
        if (err.message && err.message.includes("409 Conflict")) {
          // Log but don't crash or spam; this is expected during Cloud Run deployments
          console.warn("Telegram: 409 Conflict (multiple instances). Polling might be restricted.");
        } else {
          console.error("Telegram Polling Error:", err.message || err);
        }
      });
    }
    return bot;
  };

  // Bot Status check
  app.get("/api/bot-status", async (req, res) => {
    const activeBot = getBot(true);
    if (!activeBot) return res.status(404).json({ error: "Telegram tokeni topilmadi" });
    try {
      const me = await activeBot.getMe();
      res.json({
        username: me.username,
        firstName: me.first_name,
        webhook: "Polling rejimi faol",
        instagram: !!igToken ? "Sozlangan" : "Sozlanmagan"
      });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // --- FACEBOOK/INSTAGRAM WEBHOOK DATA (POST) ---
  app.post("/api/instagram-webhook", async (req, res) => {
    const body = req.body;

    // Instagram Messages - DISABLED by user request
    if (body.object === "instagram") {
      return res.status(200).send("DISABLED");
    }

    // 2. Facebook Page Lead Gen Forms
    if (body.object === "page") {
      for (const entry of body.entry) {
        if (entry.changes) {
          for (const change of entry.changes) {
            if (change.field === "leadgen") {
              const leadId = change.value.leadgen_id;
              console.log(`New Lead Received: ${leadId}`);
              
              try {
                const leadsRef = collection(db, "leads");
                await addDoc(leadsRef, {
                  fullName: "Yangi Lead (Formadan)",
                  phone: "Noma'lum",
                  address: "Forma orqali",
                  dob: "Noma'lum",
                  status: "new", // Always new by default
                  platform: "facebook_form",
                  source: `Lead ID: ${leadId}`,
                  operatorId: null,
                  operatorName: "Tayinlanmagan",
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                });
              } catch (err) {
                console.error("LeadGen Save Error:", err);
              }
            }
          }
        }
      }
      return res.status(200).send("EVENT_RECEIVED");
    }

    res.sendStatus(404);
  });

  // Webhook logs for debugging
let webhookLogs: any[] = [];

// CRM: Create Manual/Webhook Lead
app.post("/api/leads", async (req, res) => {
    const logEntry = {
      timestamp: new Date().toISOString(),
      body: req.body,
      headers: req.headers,
      method: req.method
    };
    webhookLogs.unshift(logEntry);
    if (webhookLogs.length > 20) webhookLogs.pop();

    console.log("--- WEBHOOK RECEIVED ---");

    // Robust mapping for different platforms (Ads, Zapier, Make)
    const findField = (queries: string[]) => {
      // Search in body keys
      for (const key of Object.keys(req.body)) {
        const lowerKey = key.toLowerCase();
        // Exact match or contains
        if (queries.some(q => lowerKey === q.toLowerCase() || lowerKey.includes(q.toLowerCase()))) {
          return req.body[key];
        }
      }
      return null;
    };

    const name = req.body.fullName || req.body.name || findField(['full name', 'first_name', 'ism', 'f.i.sh', 'client name', 'fullname']) || "Yangi Lead";
    const userPhone = req.body.phone || req.body.phone_number || findField(['phone', 'tel', 'telefon', 'nomer', 'number', 'mobile', 'telephone']) || "Noma'lum";
    const userAddress = req.body.address || req.body.city || findField(['address', 'location', 'manzil', 'shahar', 'city', 'tuman', 'viloyat']) || "Noma'lum";
    const userDirection = req.body.direction || req.body.course || findField(['direction', 'course', 'yo\'nalish', 'yonalish', 'yunalish', 'interested', 'yonalish']) || "Yo'nalishsiz";

    try {
      const leadsRef = collection(db, "leads");
      const docRef = await addDoc(leadsRef, {
        fullName: String(name),
        phone: String(userPhone),
        address: String(userAddress),
        dob: req.body.dob || "Noma'lum",
        direction: String(userDirection),
        status: "new",
        platform: req.body.platform || "webhook",
        source: req.body.source || (req.body.ad_name ? `FB Ads: ${req.body.ad_name}` : "Tashqi manba"),
        operatorId: req.body.operatorId || null,
        operatorName: req.body.operatorName || "Tayinlanmagan",
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      res.status(201).json({ id: docRef.id, success: true });
    } catch (err: any) {
      console.error("❌ Webhook Lead Creation Error:", err);
      res.status(500).json({ error: err.message });
    }
});

app.get("/api/webhook-logs", (req, res) => {
  res.json(webhookLogs);
});

  // CRM: Delete Lead
  app.delete("/api/leads/:id", async (req, res) => {
    const { id } = req.params;
    try {
      const leadRef = doc(db, "leads", id);
      const leadSnap = await getDoc(leadRef);
      if (!leadSnap.exists()) return res.status(404).json({ error: "Lead topilmadi" });
      
      const leadData = leadSnap.data();
      
      // Update operator stats
      if (leadData.operatorId) {
        const opRef = doc(db, "operators", leadData.operatorId);
        await updateDoc(opRef, { activeLeads: increment(-1) });
      }

      await fs.promises.appendFile(path.resolve(process.cwd(), "deletion_logs.txt"), `Deleted lead: ${id} at ${new Date().toISOString()}\n`);
      // We'll actually delete from Firestore
      const { deleteDoc } = await import("firebase/firestore");
      await deleteDoc(leadRef);

      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // CRM: List Operators
  app.get("/api/operators", async (req, res) => {
    try {
      const q = collection(db, "operators");
      const snapshot = await getDocs(q);
      const list = snapshot.docs.map(d => ({ id: d.id, ...d.data() }));
      res.json(list);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // CRM: Update Lead Status & Assignment
  app.patch("/api/leads/:id", async (req, res) => {
    const { id } = req.params;
    const { status, operatorId, operatorName } = req.body;
    try {
      const leadRef = doc(db, "leads", id);
      const leadSnap = await getDoc(leadRef);
      if (!leadSnap.exists()) return res.status(404).json({ error: "Lead topilmadi" });
      
      const oldData = leadSnap.data();

      await updateDoc(leadRef, {
        ...(status && { status }),
        ...(operatorId && { operatorId }),
        ...(operatorName && { operatorName }),
        updatedAt: serverTimestamp()
      });

      // Update Operator Stats if status changed to 'won' or leads assigned
      if (operatorId && oldData.operatorId !== operatorId) {
         const opRef = doc(db, "operators", operatorId);
         await updateDoc(opRef, { activeLeads: increment(1) });
         if (oldData.operatorId) {
           const oldOpRef = doc(db, "operators", oldData.operatorId);
           await updateDoc(oldOpRef, { activeLeads: increment(-1) });
         }
      }

      if (status === "won" && oldData.status !== "won") {
        if (operatorId || oldData.operatorId) {
          const opRef = doc(db, "operators", operatorId || oldData.operatorId);
          await updateDoc(opRef, { wonLeads: increment(1) });
        }
      }

      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // CRM: Mark Chat as Read
  app.post("/api/chats/:id/read", async (req, res) => {
    const { id } = req.params;
    try {
      const chatRef = doc(db, "chats", id);
      await updateDoc(chatRef, { unreadCount: 0 });
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post("/api/send-message", async (req, res) => {
    const { chatId, text, platform } = req.body;
    if (!chatId || !text) return res.status(400).json({ error: "ChatId yoki matn yetishmayapti" });

    try {
      if (platform === "telegram") {
        const activeBot = getBot(true);
        if (!activeBot) throw new Error("Telegram tokeni sozlanmagan");
        await activeBot.sendMessage(chatId, text);
      } else {
        throw new Error("Instagram DM vaqtincha to'xtatilgan");
      }

      const messagesRef = collection(db, "chats", chatId, "messages");
      await addDoc(messagesRef, {
        text,
        sender: "admin",
        platform: platform || "telegram",
        chatId,
        timestamp: serverTimestamp(),
      });
      
      const chatRef = doc(db, "chats", chatId);
      await updateDoc(chatRef, {
        lastMessage: text,
        updatedAt: serverTimestamp(),
        unreadCount: 0, // Reset when admin replies
      });
      
      res.json({ success: true });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  // Telegram Bot Logic
  const setupBot = async () => {
    const activeBot = getBot(true);
    if (!activeBot) return;

    try {
      activeBot.on("message", async (msg) => {
        if (!msg.text) return;
        const chatId = msg.chat.id.toString();
        const text = msg.text;

        // --- Bot State Management ---
        const stateRef = doc(db, "bot_states", chatId);
        const stateSnap = await getDoc(stateRef);
        const state = stateSnap.exists() ? stateSnap.data() : { step: "idle" };

        // Handle /start command
        if (text === "/start") {
          await setDoc(stateRef, { step: "awaiting_name", data: {} });
          activeBot.sendMessage(chatId, "Assalomu alaykum! Shahrisabz xalqaro tibbiyot texnilumining rasmiy botiga xush kelibsiz!\n\nIsm familiangiz nima?");
          return;
        }

        // --- Flow Logic ---
        if (state.step === "awaiting_name") {
          const newData = { ...state.data, fullName: text };
          await updateDoc(stateRef, { step: "awaiting_location", data: newData });
          activeBot.sendMessage(chatId, "Qayerdansiz?");
          return;
        }

        if (state.step === "awaiting_location") {
          const newData = { ...state.data, address: text };
          await updateDoc(stateRef, { step: "awaiting_phone", data: newData });
          activeBot.sendMessage(chatId, "Telefon raqamingiz.");
          return;
        }

        if (state.step === "awaiting_phone") {
          const newData = { ...state.data, phone: text };
          await updateDoc(stateRef, { step: "awaiting_direction", data: newData });
          activeBot.sendMessage(chatId, "Qaysi yo'nalishni tanlaysiz?", {
            reply_markup: {
              inline_keyboard: [
                [{ text: "Hamshiralik", callback_data: "dir_Hamshiralik" }, { text: "Feldsherlik", callback_data: "dir_Feldsherlik" }],
                [{ text: "Stomatologiya", callback_data: "dir_Stomatologiya" }, { text: "Farmaseftika", callback_data: "dir_Farmaseftika" }]
              ]
            }
          });
          return;
        }

        // If it's a random message during questionnaire and not handled above
        // we might want to ignore or prompt again, but for now we'll log it if they are already in CRM chat
        try {
          const chatRef = doc(db, "chats", chatId);
          const chatSnap = await getDoc(chatRef);
          
          // Only save message to Firestore if bot state is 'idle' (already registered) or user specifically sent it
          if (state.step === "idle" || !state.step) {
            await setDoc(chatRef, {
              chatId,
              platform: "telegram",
              firstName: msg.from?.first_name || "Mijoz",
              lastName: msg.from?.last_name || "",
              username: msg.from?.username || "",
              lastMessage: msg.text,
              updatedAt: serverTimestamp(),
              unreadCount: increment(1),
            }, { merge: true });

            const messagesRef = collection(db, "chats", chatId, "messages");
            await addDoc(messagesRef, {
              text: msg.text,
              sender: "user",
              platform: "telegram",
              chatId,
              timestamp: serverTimestamp(),
            });
          }
        } catch (err) {
          console.error("Firestore TG DB Error:", err);
        }
      });

      // Handle Direction Selection and Confirmation
      activeBot.on("callback_query", async (query) => {
        const chatId = query.message?.chat.id.toString();
        if (!chatId || !query.data) return;

        // Immediate answer to stop the loading spinner in Telegram
        try { activeBot.answerCallbackQuery(query.id); } catch (e) {}

        const stateRef = doc(db, "bot_states", chatId);
        const stateSnap = await getDoc(stateRef);
        if (!stateSnap.exists()) return;
        const state = stateSnap.data();

        if (query.data.startsWith("dir_")) {
          const direction = query.data.replace("dir_", "");
          const newData = { ...state.data, direction };
          await updateDoc(stateRef, { step: "confirming", data: newData });

          const summary = `Ma'lumotlaringiz:\n\n👤 Ism: ${newData.fullName}\n📍 Manzil: ${newData.address}\n📞 Tel: ${newData.phone}\n🎓 Yo'nalish: ${newData.direction}\n\nHammasi to'g'rimi?`;
          
          activeBot.sendMessage(chatId, summary, {
            reply_markup: {
              inline_keyboard: [
                [{ text: "✅ Yuborish", callback_data: "submit_lead" }],
                [{ text: "❌ Qaytadan boshlash", callback_data: "restart_bot" }]
              ]
            }
          });
        }

        if (query.data === "restart_bot") {
          await setDoc(stateRef, { step: "awaiting_name", data: {} });
          activeBot.sendMessage(chatId, "Qayta boshlaymiz.\n\nIsm familiangiz nima?");
        }

        if (query.data === "submit_lead") {
          const leadData = state.data;
          
          try {
            // 1. Create Lead in Firestore
            const leadsRef = collection(db, "leads");
            await addDoc(leadsRef, {
              ...leadData,
              status: "new",
              platform: "telegram",
              source: `Telegram Bot (@${query.from.username || "noma'lum"})`,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });

            // 2. Add as a consolidated message in Chat
            const chatRef = doc(db, "chats", chatId);
            const summaryText = `Ma'lumotlaringiz:\n\n👤 Ism: ${leadData.fullName}\n📍 Manzil: ${leadData.address}\n📞 Tel: ${leadData.phone}\n🎓 Yo'nalish: ${leadData.direction}\n\nHammasi to'g'rimi?`;
            
            await setDoc(chatRef, {
              chatId,
              platform: "telegram",
              firstName: query.from.first_name || "Mijoz",
              lastName: query.from.last_name || "",
              username: query.from.username || "",
              lastMessage: summaryText,
              updatedAt: serverTimestamp(),
              unreadCount: increment(1),
            }, { merge: true });

            const messagesRef = collection(db, "chats", chatId, "messages");
            await addDoc(messagesRef, {
              text: summaryText,
              sender: "user",
              platform: "telegram",
              chatId,
              timestamp: serverTimestamp(),
            });

            // 3. Reset bot state to idle
            await setDoc(stateRef, { step: "idle", data: {} });

            activeBot.sendMessage(chatId, "Rahmat! Arizangiz qabul qilindi. Tez orada operatorlarimiz bog'lanishadi.");
            
            // Send the contract file
            const contractPath = path.resolve(process.cwd(), "Shxtt_Shartnoma.docx");
            if (fs.existsSync(contractPath)) {
              await activeBot.sendDocument(chatId, contractPath, {
                caption: "Sizning shartnomangiz. Iltimos yuklab oling."
              });
            } else {
              console.warn("Contract file not found at:", contractPath);
            }
          } catch (err) {
            console.error("Submit Lead Error:", err);
          }
        }
      });
    } catch (err) {
      console.error("Bot setup error:", err);
    }
  };

  // setupBot(); // Moved down after middleware

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`>>> CRM SERVER READY ON PORT ${PORT} <<<`);
    setupBot();
  });
}

startServer().catch(err => console.error("FATAL:", err));
