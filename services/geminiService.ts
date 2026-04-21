
import { GoogleGenAI, Type } from "@google/genai";
import { GameState, GameUpdate, Player } from "../types";

export class GeminiService {
  private static getAI() {
    return new GoogleGenAI({ apiKey: process.env.API_KEY });
  }

  private static SYSTEM_PROMPT = `You are the Dungeon Master for 'Aetheria'. 
  This is a multiplayer party-based RPG. 
  
  When an action is taken:
  1. Consider the 'Active Player' taking the action (their class and stats).
  2. Account for the 'Dice Roll' (1-20). 1 is a critical fail, 20 is critical success.
  3. Describe how the action affects the WHOLE party or the specific player.
  4. Provide a "Visual Prompt" for the scene.
  5. Offer 4 diverse options that different party members might want to take next.
  
  IMPORTANT: Return valid JSON only. If damage is taken, specify which player ID (from the provided party list) gets the update.`;

  static async processTurn(state: GameState, playerAction: string, roll: number): Promise<GameUpdate> {
    const ai = this.getAI();
    const activePlayer = state.party.find(p => p.id === state.activePlayerId);
    
    const context = {
      location: state.location,
      party: state.party,
      activePlayer: activePlayer?.name + " (" + activePlayer?.charClass + ")",
      action: playerAction,
      diceRoll: roll,
      gold: state.gold
    };

    const response = await ai.models.generateContent({
      model: "gemini-3-pro-preview",
      contents: [
        { role: 'user', parts: [{ text: `Current Context: ${JSON.stringify(context)}` }] }
      ],
      config: {
        systemInstruction: this.SYSTEM_PROMPT,
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            narrative: { type: Type.STRING },
            imagePrompt: { type: Type.STRING },
            statsUpdate: {
              type: Type.OBJECT,
              description: "A map of player IDs to their updated stats. e.g. {'player-1': {hp: 80}}",
              additionalProperties: {
                type: Type.OBJECT,
                properties: {
                  hp: { type: Type.NUMBER },
                  mp: { type: Type.NUMBER },
                  level: { type: Type.NUMBER }
                }
              }
            },
            goldChange: { type: Type.NUMBER },
            newLocation: { type: Type.STRING },
            nextOptions: {
              type: Type.ARRAY,
              items: { type: Type.STRING }
            }
          },
          required: ["narrative", "imagePrompt", "nextOptions"]
        }
      }
    });

    return JSON.parse(response.text || "{}");
  }

  static async generateVisual(prompt: string): Promise<string> {
    const ai = this.getAI();
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash-image',
      contents: {
        parts: [{ text: `D&D adventure style, cinematic lighting, 16:9, digital painting, subject: ${prompt}` }]
      }
    });

    for (const part of response.candidates?.[0]?.content?.parts || []) {
      if (part.inlineData) {
        return `data:image/png;base64,${part.inlineData.data}`;
      }
    }
    throw new Error("Visual generation failed.");
  }
}
