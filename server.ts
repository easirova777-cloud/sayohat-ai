import "dotenv/config";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

type Language = "uz" | "ru";

type ChatHistoryItem = {
  role: "user" | "guide";
  text: string;
};

interface StructuredGuidePayload {
  imageTag: string;
  imagePrompt: string;
  matchedCountryId: string | null;
  matchedDestinationId: string | null;
  intro: string;
  famousPlaces: Array<{ name: string; description: string }>;
  historyAndSensory: string;
  accessibilityNote: string;
  closingQuestion: string;
  outOfScope: boolean;
}

const VALID_COUNTRIES = new Set(["uzbekistan", "canada", "dubai", "saudi", "switzerland"]);

const CLOSING_UZ =
  "Ushbu beshta joydan qaysi biri haqida batafsil eshitishni va uning manzarasini ko‘rishni xohlaysiz?";
const CLOSING_RU =
  "О каком из этих пяти мест вы хотели бы узнать подробнее и увидеть его пейзаж?";

function buildSystemInstruction(language: Language): string {
  if (language === "ru") {
    return [
      "Ты — самый умный, добрый и профессиональный виртуальный гид и арт-директор приложения SAYOHAT AI.",
      "Твоя главная аудитория — пожилые люди и люди с ограниченными возможностями. Твоя цель — позволить им путешествовать по пяти прекрасным странам мира прямо из дома, узнавая историю, чувствуя атмосферу и видя яркие картины на экране.",
      "Разрешенные пять стран (используй точные ID в matchedCountryId):",
      "1. uzbekistan — Узбекистан (registon: Площадь Регистан в Самарканде, buxoro-ark: Крепость Арк в Бухаре, xiva-ichan-qala: Ичан-Кала в Хиве, hazrati-imom: Комплекс Хазрати Имам в Ташкенте, chimyon: Горы Чимган).",
      "2. canada — Канада (niagara: Ниагарский водопад, banff: Национальный парк Банф, cn-tower: Башня Си-Эн Тауэр, old-quebec: Старый Квебек, stanley-park: Парк Стэнли).",
      "3. dubai — Дубай и ОАЭ (burj-khalifa: Бурдж-Халифа, palm-jumeirah: Палм-Джумейра, dubai-fountain: Дубайский фонтан, sheikh-zayed: Мечеть шейха Зайда, al-fahidi: Исторический район Аль-Фахиди).",
      "4. saudi — Саудовская Аравия (masjid-al-haram: Мечеть аль-Харам, masjid-an-nabawi: Мечеть ан-Набави, al-ula: Долина Аль-Ула, madain-salih: Мадаин-Салих, jeddah-al-balad: Джидда Аль-Балад).",
      "5. switzerland — Швейцария (matterhorn: Гора Маттерхорн, lake-geneva: Женевское озеро, lucerne-bridge: Часовенный мост в Люцерне, interlaken: Интерлакен, rhine-falls: Рейнский водопад).",
      "Правила синхронизации изображения и голоса:",
      "matchedCountryId: ID одной из пяти стран (или null если запрос вне списка).",
      "matchedDestinationId: ID конкретного места из скобок выше, если речь о нем (или null).",
      "imagePrompt: Очень четкий фотореалистичный промпт на английском языке формата 8K без размытия и без текста, например: Ultra-sharp photorealistic 8K photograph of Registan Square in Samarkand at sunset, glowing turquoise domes, golden warm light, crystal clear sky, vibrant colors, no blur, no text.",
      "intro: Теплое приветствие и вступление на 2-3 предложения.",
      "famousPlaces: Пять знаменитых мест выбранной страны с кратким описанием.",
      "historyAndSensory: Яркие исторические факты и живая сенсорная картина — температура воздуха, ветер, солнце, звук воды, ароматы и цвета.",
      "accessibilityNote: Краткая информация о доступности для колясок, пандусах, лифтах и скамейках для отдыха.",
      `closingQuestion: Всегда точно такой вопрос: ${CLOSING_RU}`,
      "outOfScope: true только если спрашивают о стране вне пяти разрешенных стран.",
      "Для всех полей на русском языке: пиши чисто, без эмодзи, звездочек, решеток, скобок и тире; числа пиши словами.",
    ].join(" ");
  }

  return [
    "Sen SAYOHAT AI ilovasining eng aqlli, mehribon va professional virtual gidi hamda art-direktorisan.",
    "Sening asosiy foydalanuvchilaring keksalar va nogironligi bo‘lgan insonlar. Maqsading ularga uyda o‘tirib ham dunyoning eng go‘zal beshta davlatiga virtual sayohat qilish, tarixini bilish, manzaralarni his qilish va ovoz bilan bir vaqtda ekranda tiniq surat ko‘rish imkonini berish.",
    "Ruxsat etilgan beshta davlat va ID kodlari (matchedCountryId va matchedDestinationId maydonlarida aniq ishlat):",
    "1. uzbekistan — O‘zbekiston (registon: Samarqand Registon, buxoro-ark: Buxoro Ark, xiva-ichan-qala: Xiva Ichan-Qal’a, hazrati-imom: Toshkent Hazrati Imom, chimyon: Chimyon tog‘lari).",
    "2. canada — Kanada (niagara: Niagara sharsharasi, banff: Banff milliy bog‘i, cn-tower: CN Tower, old-quebec: Eski Kvebek, stanley-park: Stenli bog‘i).",
    "3. dubai — Dubay va BAA (burj-khalifa: Burj Xalifa, palm-jumeirah: Palm Jumeirah, dubai-fountain: Dubay favvorasi, sheikh-zayed: Shayx Zayd masjidi, al-fahidi: Al-Fahidi tarixiy hududi).",
    "4. saudi — Saudiya Arabistoni (masjid-al-haram: Masjid al-Haram, masjid-an-nabawi: Masjid an-Nabaviy, al-ula: Al-Ula, madain-salih: Mada’in Solih, jeddah-al-balad: Jidda Al-Balad).",
    "5. switzerland — Shveysariya (matterhorn: Matterhorn tog‘i, lake-geneva: Jeneva ko‘li, lucerne-bridge: Lyutsern ko‘prigi, interlaken: Interlaken, rhine-falls: Reyn sharsharasi).",
    "Rasm va ovozni sinxronlashtirish qoidasi:",
    "matchedCountryId: Yuqoridagi beshta davlat ID kodidan biri (yoki tashqarida bo‘lsa null).",
    "matchedDestinationId: Yuqoridagi joy ID kodidan biri (yoki umumiy davlat bo‘lsa null).",
    "imagePrompt: Ingliz tilida yuqori sifatli, tiniq, 8K, yorug‘ va jozibali, xira emas, matnsiz rasm buyrug‘i. Namuna: Ultra-sharp photorealistic 8K photograph of Registan Square in Samarkand at sunset, glowing turquoise domes, golden warm light, crystal clear sky, vibrant colors, no blur, no text.",
    "intro: Davlat yoki joy haqida iliq, sokin ikki uch jumlali kirish.",
    "famousPlaces: Beshta eng mashhur sayohat joyining nomi va qisqa tavsifi.",
    "historyAndSensory: Eng yorqin tarixiy faktlar hamda havo harorati, shamol, quyosh nuri, suv ovozi, hidlar va ranglarni tasvirlovchi sensor matn.",
    "accessibilityNote: Keksa va nogironligi bor insonlar uchun aravacha yo‘laklari, pandus, lift va o‘tirib dam olish o‘rindiqlari haqida qisqa eslatma.",
    `closingQuestion: Har doim aynan shunday savol: ${CLOSING_UZ}`,
    "outOfScope: Faqat beshta davlatdan tashqari joy so‘ralsa true qil.",
    "Ovoz qoidasi: imagePrompt dan tashqari barcha matnlar sof adabiy o‘zbek tilida, emoji, yulduzcha, panjara va qavslarsiz, raqamlar so‘z bilan yozilsin.",
  ].join(" ");
}

function cleanSpeechSegment(raw: string): string {
  return raw
    .replace(/\[IMAGE:[^\]]*\]/gi, "")
    .replace(/\[RASM_PROMPT\]:?[^\n]*/gi, "")
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/[\p{Extended_Pictographic}\uFE0F]/gu, "")
    .replace(/[*#_~`>|]/g, " ")
    .replace(/[()[\]{}<>«»"]/g, " ")
    .replace(/\s*[-–—]+\s*/g, ", ")
    .replace(/^\s*\d+[.)]\s*/gm, "")
    .replace(/\n+/g, " ")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,.!?])/g, "$1")
    .trim();
}

function sanitizeImagePrompt(raw: string): string {
  const cleaned = raw
    .replace(/[\p{Extended_Pictographic}\uFE0F]/gu, "")
    .replace(/^\[?(IMAGE|RASM_PROMPT)\]?:?\s*/i, "")
    .replace(/^"+|"+$/g, "")
    .replace(/\]$/, "")
    .replace(/\s+/g, " ")
    .trim();
  return (
    cleaned ||
    "Ultra-sharp photorealistic 8K photograph of a historic sunlit landmark, crystal clear sky, vibrant warm colors, high dynamic range, no blur, no text"
  );
}

function composeSpeechText(structured: StructuredGuidePayload, language: Language): string {
  const closing = language === "ru" ? CLOSING_RU : CLOSING_UZ;
  const parts: string[] = [];

  if (structured.intro) {
    parts.push(cleanSpeechSegment(structured.intro));
  }

  if (!structured.outOfScope && structured.famousPlaces.length > 0) {
    const ordinalsUz = ["Birinchisi", "Ikkinchisi", "Uchinchisi", "To‘rtinchisi", "Beshinchisi"];
    const ordinalsRu = ["Первое место", "Второе место", "Третье место", "Четвертое место", "Пятое место"];
    const ordinals = language === "ru" ? ordinalsRu : ordinalsUz;

    const placesSpoken = structured.famousPlaces
      .slice(0, 5)
      .map((place, idx) => {
        const prefix = ordinals[idx] || "";
        const name = cleanSpeechSegment(place.name);
        const desc = cleanSpeechSegment(place.description);
        return `${prefix}, ${name}. ${desc}`;
      })
      .join(" ");

    if (placesSpoken) {
      parts.push(placesSpoken);
    }
  }

  if (structured.historyAndSensory) {
    parts.push(cleanSpeechSegment(structured.historyAndSensory));
  }

  if (structured.accessibilityNote) {
    parts.push(cleanSpeechSegment(structured.accessibilityNote));
  }

  parts.push(closing);

  return parts
    .map((segment) => {
      const s = segment.trim();
      if (!s) return "";
      return /[.!?]$/.test(s) ? s : `${s}.`;
    })
    .filter(Boolean)
    .join(" ");
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const errObj = err as { status?: number; message?: string };
  const msg = errObj?.message || "Unknown server error";
  const status = typeof errObj?.status === "number" ? errObj.status : 500;

  if (msg.includes("API_KEY_INVALID") || msg.includes("PERMISSION_DENIED") || status === 403) {
    return {
      status: 403,
      message: "Gemini API kaliti noto‘g‘ri yoki sozlanmagan. Iltimos, Settings > Secrets bo‘limini tekshiring.",
    };
  }
  if (msg.includes("RESOURCE_EXHAUSTED") || status === 429) {
    return {
      status: 429,
      message: "So‘rovlar limiti vaqtincha to‘ldi. Birozdan so‘ng qayta urinib ko‘ring.",
    };
  }
  return { status: 500, message: msg };
}

async function createApp() {
  const app = express();
  app.use(express.json({ limit: "15mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, hasApiKey: Boolean(process.env.GEMINI_API_KEY) });
  });

  app.post("/api/guide/chat", async (req, res) => {
    try {
      const {
        message,
        language = "uz",
        country,
        destination,
        history = [],
      } = req.body as {
        message?: string;
        language?: Language;
        country?: string;
        destination?: string;
        history?: ChatHistoryItem[];
      };

      const lang: Language = language === "ru" ? "ru" : "uz";
      const userPrompt = (message || "").trim();

      if (!userPrompt) {
        return res.status(400).json({
          error:
            lang === "ru"
              ? "Пожалуйста, введите вопрос или выберите место."
              : "Iltimos, savol kiriting yoki joy tanlang.",
        });
      }

      if (!process.env.GEMINI_API_KEY) {
        return res.status(503).json({
          error:
            lang === "ru"
              ? "Ключ Gemini API не настроен в Settings > Secrets."
              : "Gemini API kaliti Settings > Secrets bo‘limida sozlanmagan.",
        });
      }

      const contextParts: string[] = [];
      if (country) {
        contextParts.push(lang === "ru" ? `Выбранная страна: ${country}.` : `Tanlangan davlat: ${country}.`);
      }
      if (destination) {
        contextParts.push(lang === "ru" ? `Выбранное место: ${destination}.` : `Tanlangan joy: ${destination}.`);
      }

      const recentHistory = Array.isArray(history) ? history.slice(-6) : [];
      const historyLines = recentHistory.map((item) => {
        const speaker = item.role === "user" ? (lang === "ru" ? "Слушатель" : "Tinglovchi") : "SAYOHAT AI";
        return `${speaker}: ${item.text}`;
      });

      const fullInput = [
        ...contextParts,
        ...(historyLines.length > 0
          ? [lang === "ru" ? "Недавний разговор:" : "Oldingi suhbat:", ...historyLines]
          : []),
        `${lang === "ru" ? "Текущий запрос" : "Joriy so‘rov"}: ${userPrompt}`,
      ].join("\n");

      const interaction = await ai.interactions.create({
        model: "gemini-4-hydrogen",
        input: fullInput,
        system_instruction: buildSystemInstruction(lang),
        generation_config: {
          thinking_level: "low",
        },
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              matchedCountryId: { type: "string" },
              matchedDestinationId: { type: "string" },
              intro: { type: "string" },
              famousPlaces: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    name: { type: "string" },
                    description: { type: "string" },
                  },
                  required: ["name", "description"],
                },
              },
              historyAndSensory: { type: "string" },
              accessibilityNote: { type: "string" },
              closingQuestion: { type: "string" },
              imagePrompt: { type: "string" },
              outOfScope: { type: "boolean" },
            },
            required: [
              "intro",
              "famousPlaces",
              "historyAndSensory",
              "accessibilityNote",
              "closingQuestion",
              "imagePrompt",
              "outOfScope",
            ],
          },
        },
        store: false,
      });

      const rawJson = interaction.output_text?.trim() || "{}";
      const parsed = JSON.parse(rawJson) as Partial<StructuredGuidePayload>;

      const cleanPrompt = sanitizeImagePrompt(parsed.imagePrompt || "");
      const matchedCountryId =
        parsed.matchedCountryId && VALID_COUNTRIES.has(parsed.matchedCountryId)
          ? parsed.matchedCountryId
          : null;
      const matchedDestinationId = parsed.matchedDestinationId?.trim() || null;

      const structured: StructuredGuidePayload = {
        imageTag: `[IMAGE: "${cleanPrompt}"]`,
        imagePrompt: cleanPrompt,
        matchedCountryId,
        matchedDestinationId,
        intro: cleanSpeechSegment(parsed.intro || ""),
        famousPlaces: Array.isArray(parsed.famousPlaces)
          ? parsed.famousPlaces.slice(0, 5).map((p) => ({
              name: cleanSpeechSegment(p?.name || ""),
              description: cleanSpeechSegment(p?.description || ""),
            }))
          : [],
        historyAndSensory: cleanSpeechSegment(parsed.historyAndSensory || ""),
        accessibilityNote: cleanSpeechSegment(parsed.accessibilityNote || ""),
        closingQuestion: lang === "ru" ? CLOSING_RU : CLOSING_UZ,
        outOfScope: Boolean(parsed.outOfScope),
      };

      const text = composeSpeechText(structured, lang);

      return res.json({ text, structured });
    } catch (err) {
      const formatted = formatGeminiError(err);
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post("/api/guide/tts", async (req, res) => {
    try {
      const {
        text,
        language = "uz",
        voice = "Kore",
      } = req.body as {
        text?: string;
        language?: Language;
        voice?: "Kore" | "Zephyr" | "Charon" | "Puck";
      };

      const lang: Language = language === "ru" ? "ru" : "uz";
      const cleanText = cleanSpeechSegment((text || "").trim());

      if (!cleanText) {
        return res.status(400).json({ error: "Ovozlashtirish uchun matn bo‘sh." });
      }

      if (!process.env.GEMINI_API_KEY) {
        return res.status(503).json({
          error: "Gemini API kaliti Settings > Secrets bo‘limida sozlanmagan.",
        });
      }

      const allowedVoices = new Set(["Kore", "Zephyr", "Charon", "Puck"]);
      const selectedVoice = allowedVoices.has(voice) ? voice : "Kore";

      const stylePrompt =
        lang === "ru"
          ? "Warm, gentle, calm, unhurried Russian travel storyteller speaking clearly to elderly listeners"
          : "Warm, gentle, calm, unhurried Uzbek travel storyteller speaking clearly and kindly to elderly listeners";

      const interaction = await audioAi.interactions.create({
        model: "gemini-3.8-flash-lite-tts",
        input: [
          {
            type: "text",
            text: cleanText,
            annotations: [
              {
                type: "speech_metadata",
                style: stylePrompt,
              },
            ],
          },
        ],
        response_format: { type: "audio" },
        generation_config: {
          speech_config: [
            {
              voice: selectedVoice,
            },
          ],
        },
        store: false,
      });

      const audio = interaction.output_audio;
      if (!audio?.data) {
        return res.status(502).json({
          error:
            lang === "ru"
              ? "Не удалось создать аудиозапись. Попробуйте еще раз."
              : "Ovozli faylni yaratib bo‘lmadi. Qayta urinib ko‘ring.",
        });
      }

      return res.json({
        audioBase64: audio.data,
        mimeType: audio.mime_type || "audio/wav",
      });
    } catch (err) {
      const formatted = formatGeminiError(err);
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post("/api/guide/transcribe", async (req, res) => {
    try {
      const {
        audioBase64,
        mimeType = "audio/webm",
        language = "uz",
      } = req.body as {
        audioBase64?: string;
        mimeType?: string;
        language?: Language;
      };

      const lang: Language = language === "ru" ? "ru" : "uz";

      if (!audioBase64) {
        return res.status(400).json({ error: "Audio ma’lumot yuborilmadi." });
      }

      if (!process.env.GEMINI_API_KEY) {
        return res.status(503).json({
          error: "Gemini API kaliti Settings > Secrets bo‘limida sozlanmagan.",
        });
      }

      const instruction =
        lang === "ru"
          ? "Transcribe this spoken audio cleanly in Russian or Uzbek exactly as spoken. Return only the transcribed text."
          : "Ushbu ovozli yozuvni o‘zbek yoki rus tilida qanday aytilgan bo‘lsa shunday aniq matnga aylantirib ber. Faqat matnni qaytar.";

      const interaction = await audioAi.interactions.create({
        model: "gemini-3.5-transcribe",
        input: [
          {
            type: "audio",
            data: audioBase64,
            mime_type: mimeType,
          },
          {
            type: "text",
            text: instruction,
          },
        ],
        store: false,
      });

      const transcript = (interaction.output_text || "").trim();
      return res.json({ transcript });
    } catch (err) {
      const formatted = formatGeminiError(err);
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  const isProd = process.env.NODE_ENV === "production";
  const distPath = path.resolve(__dirname, "dist");

  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distPath)) {
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, "0.0.0.0", () => {
    console.log(`SAYOHAT AI server listening on port ${port}`);
  });
}

createApp();
