
import { GoogleGenAI, Type } from "@google/genai";
import { GameState, GameUpdate, Player } from "../types";

export class GeminiService {
  private static getAI() {
    return new GoogleGenAI({ apiKey: process.env.API_KEY });
  }

  private static SYSTEM_PROMPT = `You are the Dungeon Master for 'Aetheria', a visual RPG. 
  
  When an action is taken:
  1. Consider the party composition, the 'Active Player', and the 'Dice Roll' (1-20). 1 is critical fail, 20 is critical success.
  2. Continue the story fluidly. Keep explanations brief and punchy. Emphasize direct character dialogue (using quotes) over dense exposition. Ensure the descriptions and choices accurately match the ongoing scene, scenery, and current situation natively to provide a seamless continuous vibe.
  3. Provide a standalone "Visual Prompt" (imagePrompt) describing ONLY the physical scene, who is doing what, lighting, and layout. Do NOT include abstract RPG mechanics in the image prompt. Give purely descriptive visual instructions that maintain continuity with the narrative environment.
  4. Offer 3 to 4 diverse short options that party members might want to try next.
  
  IMPORTANT: Return valid JSON matching the schema exactly.`;

  static async processTurn(state: GameState, playerAction: string, roll: number): Promise<GameUpdate> {
    const ai = this.getAI();
    const activePlayer = state.party.find(p => p.id === state.activePlayerId);
    
    const activePlayerStr = activePlayer?.name + " (" + activePlayer?.charClass + ")" + (activePlayer?.isBot ? " [AI Companion Bot]" : " [Human Player]");

    const context = {
      location: state.location,
      party: state.party.map(p => ({ name: p.name, class: p.charClass, isBot: !!p.isBot, hp: p.hp })),
      activePlayer: activePlayerStr,
      action: playerAction || (activePlayer?.isBot ? "Take an autonomous action fitting this character's class and current situation." : "Proceed"),
      diceRoll: roll,
      gold: state.gold,
      campaignStyle: state.campaignStyle
    };

    const response = await ai.models.generateContent({
      model: "gemini-3.1-pro-preview",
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

  static async generateVisual(prompt: string, style: string = "D&D adventure style, cinematic lighting", party: Player[] = [], previousPrompt?: string): Promise<string> {
    const ai = this.getAI();
    const partyDesc = party.map(p => `${p.name} the ${p.charClass}`).join(", ");
    
    // Form a context to push visual continuity matching descriptions
    const visualContext = previousPrompt ? `To maintain scene continuity, use the prior context as foundation if still in the same scene: [${previousPrompt}]. ` : "";

    const consolidatedPrompt = `16:9 aspect ratio. Style: ${style}. ${visualContext}Current Scene: ${prompt}. Characters present: ${partyDesc}. Cohesive visual direction, highly detailed masterpiece.`;

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash-image',
      contents: {
        parts: [{ text: consolidatedPrompt }]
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
