
import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import Groq from "groq-sdk";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;
const MODEL = "openai/gpt-oss-20b";

app.use(
    cors({
        origin: [
            "http://localhost:5173",
            "http://127.0.0.1:5173",
        ],
    })
);

app.use(express.json({ limit: "1mb" }));

if (!process.env.GROQ_API_KEY) {
    console.error("ERROR: GROQ_API_KEY missing in server/.env");
}

const groq = new Groq({
    apiKey: process.env.GROQ_API_KEY,
    timeout: 60000,
    maxRetries: 1,
});

// ================================
// AI HELPER
// ================================
async function askAI(messages, options = {}) {
    const completion = await groq.chat.completions.create({
        model: MODEL,
        messages,
        temperature: options.temperature ?? 0.5,
        max_completion_tokens: options.maxTokens ?? 4000,

        // Keep reasoning short so it doesn't consume
        // the tokens needed for the actual response.
        reasoning_effort: "low",
        reasoning_format: "hidden",

        ...(options.jsonMode
            ? {
                response_format: {
                    type: "json_object",
                },
            }
            : {}),
    });

    const choice = completion.choices?.[0];

    if (!choice || !choice.message?.content) {
        console.error("AI empty response:", completion);
        throw new Error("AI returned an empty response. Please try again.");
    }

    if (choice.finish_reason === "length") {
        throw new Error(
            "AI response was cut short. Please try generating again."
        );
    }

    return choice.message.content.trim();
}

// ================================
// JSON PARSER
// ================================
function parseAIJson(text) {
    try {
        return JSON.parse(text);
    } catch {
        const cleaned = text
            .replace(/```json/gi, "")
            .replace(/```/g, "")
            .trim();

        return JSON.parse(cleaned);
    }
}

// ================================
// HOME
// ================================
app.get("/", (req, res) => {
    res.json({
        message: "Padhna Saathi backend is running!",
        provider: "Groq",
        model: MODEL,
    });
});

// ================================
// HEALTH CHECK
// ================================
app.get("/api/health", (req, res) => {
    res.json({
        success: true,
        status: "healthy",
        provider: "Groq",
        model: MODEL,
    });
});

// ================================
// AI CHAT
// ================================
app.post("/api/chat", async (req, res) => {
    try {
        const {
            message,
            history = [],
            language = "Hindi",
        } = req.body || {};

        if (!message || !message.trim()) {
            return res.status(400).json({
                success: false,
                error: "Please enter a message.",
            });
        }

        const safeHistory = Array.isArray(history)
            ? history.slice(-12).map((item) => ({
                role:
                    item.role === "assistant" || item.role === "model"
                        ? "assistant"
                        : "user",
                content: String(
                    item.content || item.text || item.message || ""
                ),
            })).filter((item) => item.content.trim())
            : [];

        const messages = [
            {
                role: "system",
                content: `You are Padhna Saathi, a friendly educational AI assistant for school students.

Rules:
- Explain things in simple student-friendly language.
- Be patient, kind and encouraging.
- Adapt explanations to the student's level.
- Give examples when useful.
- Reply in ${language} unless the student asks for another language.
- Do not shame students for mistakes.
- Keep answers clear and easy to understand.`,
            },
            ...safeHistory,
            {
                role: "user",
                content: message,
            },
        ];

        const answer = await askAI(messages, {
            temperature: 0.5,
            maxTokens: 3000,
        });

        res.json({
            success: true,
            answer,
        });
    } catch (error) {
        console.error("CHAT ERROR:", error.message);

        res.status(500).json({
            success: false,
            error: error.message || "AI chat failed.",
        });
    }
});

// ================================
// GENERATE READING PASSAGE
// ================================
app.post("/api/reading/generate", async (req, res) => {
    try {
        const {
            subject = "English",
            className = "5",
            difficulty = "Easy",
            language = "English",
            previousPassages = [],
        } = req.body || {};

        const previousText = Array.isArray(previousPassages)
            ? previousPassages.slice(-3).join("\n---\n")
            : "";

        const prompt = `Create one short reading passage for a school student.

Class: ${className}
Subject: ${subject}
Difficulty: ${difficulty}
Language: ${language}

Requirements:
- Use age-appropriate language.
- Make it interesting and educational.
- Create approximately 100-130 words.
- Keep sentences clear and easy to read aloud.
- Create one comprehension question.
- Do not reuse these previous passages:
${previousText || "None"}

Return ONLY a valid JSON object in this format:
{
  "title": "Short title",
  "text": "Passage text",
  "question": "One comprehension question"
}

Do not include markdown or any text outside the JSON.`;

        const aiText = await askAI(
            [
                {
                    role: "system",
                    content:
                        "You are a school reading teacher. Produce short, original, age-appropriate reading passages. Follow the JSON format requested by the user exactly.",
                },
                {
                    role: "user",
                    content: prompt,
                },
            ],
            {
                temperature: 0.5,
                maxTokens: 6000,
                jsonMode: true,
            }
        );

        const data = parseAIJson(aiText);

        if (
            !data.title ||
            !data.text ||
            !data.question
        ) {
            throw new Error("AI returned an incomplete passage.");
        }

        res.json({
            success: true,
            passage: {
                title: data.title,
                text: data.text,
                question: data.question,
                subject,
                className,
                difficulty,
                language,
            },
        });
    } catch (error) {
        console.error("PASSAGE GENERATION ERROR:", error.message);

        res.status(500).json({
            success: false,
            error:
                error.message ||
                "Could not generate reading practice. Please try again.",
        });
    }
});

// ================================
// READING FEEDBACK
// ================================
app.post("/api/reading/feedback", async (req, res) => {
    try {
        const {
            passage = "",
            spokenText = "",
            subject = "English",
            className = "5",
            language = "English",
        } = req.body || {};

        if (!passage || !spokenText) {
            return res.status(400).json({
                success: false,
                error: "Passage and reading transcript are required.",
            });
        }

        const prompt = `You are a supportive reading coach for a school student.

Class: ${className}
Subject: ${subject}
Feedback language: ${language}

Original passage:
${passage}

Student's speech recognition transcript:
${spokenText}

Give short, helpful feedback:
- Start with encouragement.
- Mention what was read correctly.
- Identify a few important missed or changed words.
- Speech recognition may make mistakes, so do not be overly strict.
- Give one simple tip for the next reading attempt.
- Use ${language}.
- Avoid numerical scores.
- Keep the response concise and age-appropriate.`;

        const feedback = await askAI(
            [
                {
                    role: "system",
                    content:
                        "You are a kind and encouraging reading coach. Never discourage a child. Keep feedback useful and concise.",
                },
                {
                    role: "user",
                    content: prompt,
                },
            ],
            {
                temperature: 0.4,
                maxTokens: 2000,
            }
        );

        res.json({
            success: true,
            feedback,
        });
    } catch (error) {
        console.error("READING FEEDBACK ERROR:", error.message);

        res.status(500).json({
            success: false,
            error:
                error.message ||
                "Could not evaluate reading. Please try again.",
        });
    }
});

// ================================
// START SERVER
// ================================
app.listen(PORT, () => {
    console.log(`Padhna Saathi server running at http://localhost:${PORT}`);
    console.log("AI Provider: Groq");
    console.log(`AI Model: ${MODEL}`);
});
