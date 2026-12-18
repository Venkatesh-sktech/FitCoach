
const express = require("express");
const cors = require("cors");
require("dotenv").config();

const app = express();

app.use(cors());
app.use(express.json({ limit: "10kb" }));

// Test whether backend is running
app.get("/api/health", (req, res) => {
    res.json({
        status: "success",
        message: "FitCoach backend is running!"
    });
});

// Gemini AI endpoint
app.post("/api/coach", async (req, res) => {
    try {
        const { message } = req.body;

        if (!message || typeof message !== "string" || !message.trim()) {
            return res.status(400).json({
                error: "Please enter a message."
            });
        }

        if (message.length > 4000) {
            return res.status(400).json({
                error: "Message is too long. Maximum 4000 characters."
            });
        }

        if (!process.env.GEMINI_API_KEY) {
            return res.status(500).json({
                error: "Gemini API key is missing in .env"
            });
        }

        const { GoogleGenAI } = await import("@google/genai");

        const ai = new GoogleGenAI({
            apiKey: process.env.GEMINI_API_KEY
        });

        const response = await ai.models.generateContent({
            model: "gemini-3.8-flash",
            contents: `You are FitCoach, a friendly AI fitness coach.
Give beginner-friendly fitness, workout and general nutrition guidance.
Do not diagnose medical conditions or prescribe treatments.
Encourage professional medical advice when appropriate.

User message: ${message}`
        });

        res.json({
            reply: response.text
        });

    } catch (error) {
        console.error("Gemini API error:", error.message);

        res.status(500).json({
            error: "AI response failed. Please check your API key and try again."
        });
    }
});

// Start backend server
const PORT = 3000;

app.listen(PORT, () => {
    console.log(`FitCoach backend running at http://localhost:${PORT}`);
});
