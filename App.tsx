
import React, { useState, useEffect, useRef } from 'react';
import { GameState, Player, CharacterClass, GameUpdate } from './types';
import { GeminiService } from './services/geminiService';
import DiceRoller from './src/components/DiceRoller';

const SAVE_KEY = 'aetheria_party_v1';

const CLASSES: CharacterClass[] = ['Warrior', 'Mage', 'Rogue', 'Cleric', 'Ranger'];

const createPlayer = (name: string, charClass: CharacterClass): Player => ({
  id: 'player-' + Math.random().toString(36).substr(2, 9),
  name,
  charClass,
  hp: 100,
  maxHp: 100,
  mp: 50,
  maxMp: 50,
  level: 1,
});

const App: React.FC = () => {
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [isAddingPlayer, setIsAddingPlayer] = useState(false);
  const [newPlayerName, setNewPlayerName] = useState('');
  const [newPlayerClass, setNewPlayerClass] = useState<CharacterClass>('Warrior');
  const [isRolling, setIsRolling] = useState(false);
  const [visualRollResult, setVisualRollResult] = useState<number | null>(null);
  const [pendingAction, setPendingAction] = useState<string | null>(null);

  useEffect(() => {
    const saved = localStorage.getItem(SAVE_KEY);
    if (saved) {
      setGameState(JSON.parse(saved));
    } else {
      // Default initial state with one player
      const firstPlayer = createPlayer('Valerius', 'Warrior');
      setGameState({
        party: [firstPlayer],
        activePlayerId: firstPlayer.id,
        location: "The Whispering Woods",
        currentImageUrl: null,
        narrativeHistory: [],
        nextOptions: ["Search the clearing", "Rest by the fire"],
        gold: 25,
        lastDiceRoll: null
      });
    }
  }, []);

  useEffect(() => {
    if (gameState) {
      localStorage.setItem(SAVE_KEY, JSON.stringify(gameState));
    }
  }, [gameState]);

  const rollDice = () => Math.floor(Math.random() * 20) + 1;

  const handleAction = (action: string) => {
    if (!gameState || isProcessing) return;
    
    const roll = rollDice();
    setVisualRollResult(roll);
    setPendingAction(action);
    setIsRolling(true);
  };

  const onDiceRollComplete = async () => {
    if (!gameState || !pendingAction || visualRollResult === null) return;

    setIsRolling(false);
    setIsProcessing(true);
    setStatusMsg(`Rolled a ${visualRollResult}! Consulting the DM...`);

    try {
      const update = await GeminiService.processTurn(gameState, pendingAction, visualRollResult);
      setStatusMsg('Painting the scene...');
      const imageUrl = await GeminiService.generateVisual(update.imagePrompt);

      setGameState(prev => {
        if (!prev) return null;

        const updatedParty = prev.party.map(p => {
          const updates = update.statsUpdate?.[p.id];
          return updates ? { ...p, ...updates } : p;
        });

        const activePlayer = prev.party.find(p => p.id === prev.activePlayerId);

        return {
          ...prev,
          party: updatedParty,
          gold: prev.gold + (update.goldChange || 0),
          location: update.newLocation || prev.location,
          currentImageUrl: imageUrl,
          nextOptions: update.nextOptions,
          lastDiceRoll: visualRollResult,
          narrativeHistory: [
            ...prev.narrativeHistory,
            { 
                type: 'ai', 
                playerName: activePlayer?.name, 
                text: update.narrative, 
                roll: visualRollResult, 
                timestamp: Date.now() 
            }
          ].slice(-30)
        };
      });
    } catch (err) {
      console.error(err);
      setStatusMsg('The shadows claimed your request. Try again.');
    } finally {
      setIsProcessing(false);
      setStatusMsg('');
      setPendingAction(null);
      setVisualRollResult(null);
    }
  };

  const addPlayer = () => {
    if (!newPlayerName || !gameState) return;
    const player = createPlayer(newPlayerName, newPlayerClass);
    setGameState({
      ...gameState,
      party: [...gameState.party, player]
    });
    setNewPlayerName('');
    setIsAddingPlayer(false);
  };

  if (!gameState) return null;

  const activePlayer = gameState.party.find(p => p.id === gameState.activePlayerId) || gameState.party[0];

  return (
    <div className="min-h-screen bg-[#08080c] text-slate-200 flex flex-col font-sans overflow-hidden">
      
      {/* Upper Party Bar */}
      <div className="bg-[#12121a] border-b border-gold/10 p-3 flex gap-4 overflow-x-auto scroll-container shadow-xl">
        {gameState.party.map(p => (
          <button
            key={p.id}
            onClick={() => setGameState({ ...gameState, activePlayerId: p.id })}
            className={`flex-shrink-0 min-w-[180px] p-3 rounded-lg border transition-all ${
              gameState.activePlayerId === p.id 
                ? 'bg-gold/10 border-gold/50 shadow-[0_0_15px_rgba(212,175,55,0.2)]' 
                : 'bg-black/20 border-white/5 grayscale opacity-70 hover:opacity-100 hover:grayscale-0'
            }`}
          >
            <div className="flex justify-between items-start mb-2">
              <span className="text-xs font-bold cinzel text-gold">{p.name}</span>
              <span className="text-[10px] uppercase font-bold text-gray-500">Lv.{p.level}</span>
            </div>
            <div className="space-y-1.5">
              <div className="h-1.5 w-full bg-black/40 rounded-full overflow-hidden">
                <div className="bg-red-500 h-full transition-all" style={{ width: `${(p.hp/p.maxHp)*100}%` }} />
              </div>
              <div className="h-1.5 w-full bg-black/40 rounded-full overflow-hidden">
                <div className="bg-blue-500 h-full transition-all" style={{ width: `${(p.mp/p.maxMp)*100}%` }} />
              </div>
            </div>
            <div className="mt-2 text-[10px] font-bold text-gray-400 text-left tracking-widest">{p.charClass.toUpperCase()}</div>
          </button>
        ))}
        
        <button 
          onClick={() => setIsAddingPlayer(true)}
          className="flex-shrink-0 w-12 h-12 rounded-full border border-dashed border-gold/30 flex items-center justify-center hover:bg-gold/5 transition-colors self-center"
        >
          <svg className="w-6 h-6 text-gold/50" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" />
          </svg>
        </button>
      </div>

      <div className="flex-1 flex flex-col lg:flex-row p-4 md:p-6 gap-6 min-h-0">
        
        {/* Left: Narrative Viewport */}
        <div className="flex-1 flex flex-col gap-4 min-h-0">
          <div className="relative flex-1 bg-[#12121a] rounded-2xl border-4 border-[#1c1c28] shadow-inner overflow-hidden flex flex-col group">
            
            {/* Image Stage */}
            <div className="relative aspect-video lg:aspect-auto flex-1 bg-black">
              {gameState.currentImageUrl ? (
                <img 
                  src={gameState.currentImageUrl} 
                  className={`w-full h-full object-cover transition-all duration-1000 ${isProcessing ? 'blur-md brightness-50 scale-105' : 'blur-0 brightness-100 scale-100'}`} 
                  alt="Game Scene" 
                />
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center animate-pulse">
                   <div className="w-20 h-20 border-4 border-gold/10 border-t-gold rounded-full animate-spin mb-4" />
                   <p className="cinzel text-gold text-sm tracking-[0.3em]">Weaving the Dream...</p>
                </div>
              )}

              {/* Dice Result Overlay */}
              {gameState.lastDiceRoll !== null && !isProcessing && (
                <div className="absolute top-4 right-4 animate-in zoom-in duration-300">
                    <div className="w-16 h-16 bg-white rotate-45 border-4 border-gold flex items-center justify-center shadow-2xl overflow-hidden relative">
                        <div className="-rotate-45 text-2xl font-black text-black cinzel">
                            {gameState.lastDiceRoll}
                        </div>
                        <div className="absolute top-0 left-0 w-full h-full bg-gold/10 pointer-events-none" />
                    </div>
                    <p className="text-center text-[10px] font-black text-gold mt-2 uppercase drop-shadow-lg">Last Roll</p>
                </div>
              )}

              <div className="absolute top-4 left-4 flex gap-2">
                 <div className="bg-black/60 backdrop-blur-md border border-gold/20 px-3 py-1 rounded text-[10px] font-bold text-gold uppercase tracking-widest">
                   {gameState.location}
                 </div>
                 <div className="bg-black/60 backdrop-blur-md border border-white/10 px-3 py-1 rounded text-[10px] font-bold text-yellow-500 uppercase tracking-widest">
                   {gameState.gold} Gold
                 </div>
              </div>

              {/* Processing Overlay */}
              {statusMsg && (
                <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/40 backdrop-blur-[1px]">
                   <div className="bg-[#12121a]/90 px-8 py-4 rounded-xl border border-gold/30 flex items-center gap-4 animate-in fade-in zoom-in duration-300">
                      <div className={`w-8 h-8 ${isRolling ? 'animate-bounce' : 'animate-spin'} text-gold`}>
                         <svg fill="currentColor" viewBox="0 0 20 20"><path d="M10 2a8 8 0 100 16 8 8 0 000-16zM5.94 5.5c.944-.333 2.02-.5 3.06-.5 1.04 0 2.116.167 3.06.5.943.333 1.636.938 1.94 1.5.304.563.304 1.25 0 1.813-.304.562-.997 1.167-1.94 1.5-.944.333-2.02.5-3.06.5-1.04 0-2.116-.167-3.06-.5-.943-.333-1.636-.938-1.94-1.5-.304-.563-.304-1.25 0-1.813.304-.562.997-1.167 1.94-1.5z"/></svg>
                      </div>
                      <span className="cinzel text-sm text-gold tracking-widest uppercase">{statusMsg}</span>
                   </div>
                </div>
              )}
            </div>

            {/* Narrative Box */}
            <div className="p-6 bg-[#1a1a26] border-t border-white/5 relative min-h-[120px]">
              <div className="flex gap-2 items-center mb-2">
                <span className="text-[10px] font-black uppercase text-gold bg-gold/10 px-2 py-0.5 rounded">The Tale Unfolds</span>
                <span className="text-[10px] font-bold text-gray-500">Party Turn</span>
              </div>
              <p className="spectral text-lg italic text-gray-300 leading-relaxed">
                {gameState.narrativeHistory.length > 0 
                  ? gameState.narrativeHistory[gameState.narrativeHistory.length - 1].text 
                  : "Your journey in Aetheria begins now. Lead your party with wisdom."}
              </p>
            </div>
          </div>

          {/* Action Grid */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
             {gameState.nextOptions.map((opt, i) => (
               <button
                 key={i}
                 disabled={isProcessing}
                 onClick={() => handleAction(opt)}
                 className="group relative bg-[#1c1c28] hover:bg-[#252535] border border-white/5 hover:border-gold/30 p-4 rounded-xl transition-all disabled:opacity-50 disabled:cursor-not-allowed"
               >
                 <div className="absolute top-2 right-3 text-[9px] font-black text-white/10 group-hover:text-gold/30 transition-colors uppercase">Action {i+1}</div>
                 <div className="text-xs font-bold text-slate-300 group-hover:text-white mt-1 leading-snug">{opt}</div>
                 <div className="mt-3 flex items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                    <span className="text-[10px] font-bold text-gold italic">Roll for it &rarr;</span>
                 </div>
               </button>
             ))}
          </div>
        </div>

        {/* Right: Party Log & Active Character Info */}
        <aside className="w-full lg:w-80 flex flex-col gap-6">
          
          {/* Active Character Detail */}
          <div className="bg-[#12121a] rounded-2xl border border-gold/10 p-5 shadow-2xl">
            <h3 className="cinzel text-gold text-sm font-bold border-b border-gold/10 pb-2 mb-4 uppercase tracking-widest">Active Player</h3>
            <div className="space-y-4">
               <div>
                  <p className="text-[10px] text-gray-500 uppercase font-bold tracking-tighter">Current Turn</p>
                  <p className="cinzel text-xl text-white font-bold">{activePlayer.name}</p>
                  <p className="text-xs text-gold/80 italic">{activePlayer.charClass} Hero</p>
               </div>
               
               <div className="p-3 bg-black/30 rounded-lg border border-white/5 space-y-3">
                  <div className="flex justify-between text-xs font-bold text-red-400">
                    <span>VIT</span>
                    <span>{activePlayer.hp}%</span>
                  </div>
                  <div className="flex justify-between text-xs font-bold text-blue-400">
                    <span>MANA</span>
                    <span>{activePlayer.mp}%</span>
                  </div>
               </div>
            </div>
          </div>

          {/* Chronicle Log */}
          <div className="flex-1 bg-[#12121a] rounded-2xl border border-white/5 p-5 flex flex-col min-h-0">
             <h3 className="cinzel text-xs text-gray-500 font-bold mb-4 uppercase tracking-[0.2em]">The Chronicles</h3>
             <div className="flex-1 overflow-y-auto scroll-container space-y-4 pr-2">
                {gameState.narrativeHistory.slice().reverse().map((h, i) => (
                  <div key={i} className="text-left border-l border-white/10 pl-3 py-1">
                    <div className="flex items-center gap-2 mb-1">
                       <span className="text-[9px] font-black uppercase text-gold/40">{h.playerName}</span>
                       <span className="text-[9px] font-bold text-white/20">d20: {h.roll}</span>
                    </div>
                    <p className="text-[11px] text-gray-400 line-clamp-3 leading-relaxed">{h.text}</p>
                  </div>
                ))}
             </div>
          </div>
        </aside>
      </div>

      {/* Modals */}
      {isAddingPlayer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
           <div className="bg-[#1c1c28] w-full max-w-md p-8 rounded-3xl border border-gold/20 shadow-2xl animate-in zoom-in duration-300">
              <h2 className="cinzel text-2xl text-gold font-bold mb-6 text-center">Summon New Hero</h2>
              
              <div className="space-y-6">
                 <div>
                    <label className="block text-[10px] font-black uppercase text-gray-500 mb-2 tracking-widest">Hero Name</label>
                    <input 
                      autoFocus
                      type="text" 
                      value={newPlayerName}
                      onChange={e => setNewPlayerName(e.target.value)}
                      className="w-full bg-black/40 border border-white/10 p-3 rounded-lg text-white focus:border-gold outline-none transition-all"
                      placeholder="e.g. Alistair the Bold"
                    />
                 </div>

                 <div>
                    <label className="block text-[10px] font-black uppercase text-gray-500 mb-2 tracking-widest">Hero Archetype</label>
                    <div className="grid grid-cols-3 gap-2">
                       {CLASSES.map(c => (
                         <button
                           key={c}
                           onClick={() => setNewPlayerClass(c)}
                           className={`p-2 text-[10px] font-bold rounded border transition-all ${
                             newPlayerClass === c ? 'bg-gold text-black border-gold' : 'bg-black/40 text-gray-500 border-white/5 hover:border-gold/30'
                           }`}
                         >
                           {c.toUpperCase()}
                         </button>
                       ))}
                    </div>
                 </div>

                 <div className="flex gap-3 pt-4">
                    <button 
                      onClick={() => setIsAddingPlayer(false)}
                      className="flex-1 py-3 text-sm font-bold text-gray-500 hover:text-white transition-colors"
                    >
                      Cancel
                    </button>
                    <button 
                      onClick={addPlayer}
                      disabled={!newPlayerName}
                      className="flex-1 py-3 bg-gold text-black rounded-xl text-sm font-black uppercase tracking-widest disabled:opacity-50"
                    >
                      Summon
                    </button>
                 </div>
              </div>
           </div>
        </div>
      )}

      {/* Mobile Dice Tray Float (Optional) */}
      <div className="fixed bottom-6 right-6 lg:hidden">
          <div className="w-14 h-14 bg-gold rounded-full shadow-2xl flex items-center justify-center text-black font-black rotate-12">
             d20
          </div>
      </div>

      <DiceRoller 
        isRolling={isRolling} 
        targetValue={visualRollResult} 
        onComplete={onDiceRollComplete} 
      />

    </div>
  );
};

export default App;
