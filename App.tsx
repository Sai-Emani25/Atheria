
import React, { useState, useEffect, useRef } from 'react';
import { GameState, Player, CharacterClass, GameUpdate } from './types';
import { GeminiService } from './services/geminiService';
import DiceRoller from './src/components/DiceRoller';
import { SCENARIOS, STYLES } from './src/data/scenarios';

const SAVE_KEY = 'aetheria_party_v1';

const CLASSES: CharacterClass[] = ['Warrior', 'Mage', 'Rogue', 'Cleric', 'Ranger'];

const createPlayer = (name: string, charClass: CharacterClass, isBot: boolean = false): Player => ({
  id: 'player-' + Math.random().toString(36).substr(2, 9),
  name,
  charClass,
  hp: 100,
  maxHp: 100,
  mp: 50,
  maxMp: 50,
  level: 1,
  isBot
});

const App: React.FC = () => {
  const [gameMode, setGameMode] = useState<'menu' | 'playing'>('menu');
  const [gameState, setGameState] = useState<GameState | null>(null);
  const [savedJourneys, setSavedJourneys] = useState<GameState[]>([]);
  const [isProcessing, setIsProcessing] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [isAddingPlayer, setIsAddingPlayer] = useState(false);
  const [newPlayerName, setNewPlayerName] = useState('');
  const [newPlayerClass, setNewPlayerClass] = useState<CharacterClass>('Warrior');
  const [isRolling, setIsRolling] = useState(false);
  const [visualRollResult, setVisualRollResult] = useState<number | null>(null);
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [customAction, setCustomAction] = useState('');

  const startNewGame = async (mode: 'local' | '1v3') => {
    let initialParty: Player[];
    if (mode === 'local') {
      initialParty = [createPlayer('Player 1', 'Warrior')];
    } else {
      initialParty = [
        createPlayer('You', 'Warrior'),
        createPlayer('Kaelen', 'Mage', true),
        createPlayer('Lyra', 'Rogue', true),
        createPlayer('Thorne', 'Cleric', true)
      ];
    }
    
    setIsProcessing(true);
    setStatusMsg('Forging a new world...');

    const premise = SCENARIOS[Math.floor(Math.random() * SCENARIOS.length)];
    const style = STYLES[Math.floor(Math.random() * STYLES.length)];

    const initialState: GameState = {
      id: Math.random().toString(36).substring(2, 10),
      createdAt: Date.now(),
      updatedAt: Date.now(),
      party: initialParty,
      activePlayerId: initialParty[0].id,
      location: "The Void",
      currentImageUrl: null,
      narrativeHistory: [],
      nextOptions: [],
      gold: 0,
      lastDiceRoll: null,
      campaignStyle: style,
      lastImagePrompt: undefined
    };

    setGameState(initialState);
    
    try {
      const update = await GeminiService.processTurn(initialState, `BEGIN CAMPAIGN. Premise: ${premise}. Describe the initial scene, environment, and present the first predicament.`, 20);
      setStatusMsg('Painting the starting scene...');
      const imageUrl = await GeminiService.generateVisual(update.imagePrompt, style, initialParty);
      
      setGameState({
        ...initialState,
        location: update.newLocation || "Starting Area",
        currentImageUrl: imageUrl,
        nextOptions: update.nextOptions,
        gold: update.goldChange || 0,
        narrativeHistory: [{
           type: 'system',
           text: update.narrative,
           timestamp: Date.now()
        }],
        lastImagePrompt: update.imagePrompt,
        updatedAt: Date.now()
      });
    } catch (e) {
        console.error(e);
        setStatusMsg("Failed to generate campaign. Please refresh.");
        setIsProcessing(false);
    } finally {
        setIsProcessing(false);
        setStatusMsg("");
    }
  };

  const loadJourneys = () => {
    const keys = Object.keys(localStorage).filter(k => k.startsWith('aetheria_journey_'));
    const journeys = keys.map(k => {
      try {
        const parsed = JSON.parse(localStorage.getItem(k) || '');
        if (!parsed.campaignStyle) parsed.campaignStyle = STYLES[0];
        return parsed as GameState;
      } catch (e) {
        return null;
      }
    }).filter(j => j !== null);
    
    journeys.sort((a, b) => b.updatedAt - a.updatedAt);
    setSavedJourneys(journeys);
  };

  useEffect(() => {
    loadJourneys();
    // Try to load the most recent journey
    const mostRecent = localStorage.getItem('aetheria_last_played');
    if (mostRecent) {
      const saved = localStorage.getItem(`aetheria_journey_${mostRecent}`);
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          setGameState(parsed);
        } catch(e) {}
      }
    }
  }, []);

  useEffect(() => {
    if (gameState) {
      localStorage.setItem(`aetheria_journey_${gameState.id}`, JSON.stringify(gameState));
      localStorage.setItem('aetheria_last_played', gameState.id);
      loadJourneys();
    }
  }, [gameState]);

  const deleteJourney = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    localStorage.removeItem(`aetheria_journey_${id}`);
    if (gameState && gameState.id === id) {
      setGameState(null);
      localStorage.removeItem('aetheria_last_played');
    }
    loadJourneys();
  };

  const loadJourney = (journey: GameState) => {
    setGameState(journey);
    setGameMode('playing');
  };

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
      const imageUrl = await GeminiService.generateVisual(
        update.imagePrompt, 
        gameState.campaignStyle || STYLES[0], 
        gameState.party,
        gameState.lastImagePrompt
      );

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
          lastImagePrompt: update.imagePrompt,
          updatedAt: Date.now(),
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
    // For local mp, maybe they want to add a bot, but default to false
    const player = createPlayer(newPlayerName, newPlayerClass, false);
    setGameState({
      ...gameState,
      party: [...gameState.party, player]
    });
    setNewPlayerName('');
    setIsAddingPlayer(false);
  };

  if (gameMode === 'menu') {
    return (
      <div className="h-screen w-screen bg-[#08080c] flex flex-col items-center justify-center p-6 space-y-12 bg-[url('https://www.transparenttextures.com/patterns/stardust.png')]">
        <div className="text-center space-y-4">
           <h1 className="cinzel text-5xl md:text-7xl text-gold font-black tracking-widest drop-shadow-[0_0_15px_rgba(212,175,55,0.4)]">AETHERIA</h1>
           <p className="spectral text-xl text-gray-400 italic">Chronicles of the Party</p>
        </div>

         <div className="flex flex-col md:flex-row gap-6 max-w-4xl w-full">
           <button 
             onClick={() => { setGameMode('playing'); startNewGame('local'); }}
             className="flex-1 bg-[#12121a] border-2 border-white/5 hover:border-gold/50 rounded-2xl p-8 transition-all group flex flex-col items-center text-center gap-4 hover:bg-gold/5"
           >
             <div className="w-16 h-16 rounded-full bg-gold/10 flex items-center justify-center text-gold group-hover:scale-110 transition-transform">
                <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" /></svg>
             </div>
             <div>
               <h3 className="cinzel text-xl text-white font-bold mb-2">New Local Party</h3>
               <p className="text-sm text-gray-500">Gather your real-life friends. Pass the device or roll together in shared peril.</p>
             </div>
           </button>

           <button 
             onClick={() => { setGameMode('playing'); startNewGame('1v3'); }}
             className="flex-1 bg-[#12121a] border-2 border-white/5 hover:border-blue-500/50 rounded-2xl p-8 transition-all group flex flex-col items-center text-center gap-4 hover:bg-blue-500/5"
           >
             <div className="w-16 h-16 rounded-full bg-blue-500/10 flex items-center justify-center text-blue-400 group-hover:scale-110 transition-transform">
                <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" /></svg>
             </div>
             <div>
               <h3 className="cinzel text-xl text-white font-bold mb-2">Solo vs The World</h3>
               <p className="text-sm text-gray-500">Play alone alongside 3 AI-controlled companions who will carve their own paths.</p>
             </div>
           </button>
        </div>

        {savedJourneys.length > 0 && (
          <div className="max-w-4xl w-full">
            <h2 className="cinzel text-2xl text-gold font-bold mb-4 uppercase tracking-widest text-center">Journey Map</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {savedJourneys.map(j => (
                <div key={j.id} className="bg-[#12121a] border border-white/10 hover:border-gold/30 rounded-xl p-4 flex items-center gap-4 transition-all group cursor-pointer" onClick={() => loadJourney(j)}>
                  <div className="w-16 h-16 bg-black rounded-lg overflow-hidden flex-shrink-0 relative">
                    {j.currentImageUrl ? (
                      <img src={j.currentImageUrl} className="w-full h-full object-cover" alt="Journey Location" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center">
                         <svg className="w-6 h-6 text-gray-600" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
                      </div>
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <h4 className="cinzel text-white font-bold truncate">{j.location}</h4>
                    <p className="text-xs text-gray-500 truncate">{j.party.map(p => p.name).join(', ')}</p>
                    <p className="text-[10px] text-gray-600 mt-1">{new Date(j.updatedAt).toLocaleDateString()}</p>
                  </div>
                  <button onClick={(e) => deleteJourney(j.id, e)} className="p-2 text-gray-600 hover:text-red-400 opacity-0 group-hover:opacity-100 transition-opacity">
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  if (!gameState) return (
    <div className="h-screen w-screen bg-[#08080c] flex items-center justify-center">
      <div className="flex flex-col items-center">
        <div className="w-20 h-20 border-4 border-gold/10 border-t-gold rounded-full animate-spin mb-4" />
        <p className="cinzel text-gold text-sm tracking-[0.3em] uppercase animate-pulse">Summoning Aetheria...</p>
      </div>
    </div>
  );

  const activePlayer = gameState.party.find(p => p.id === gameState.activePlayerId) || gameState.party[0];

  return (
    <div className="h-screen max-h-screen w-full bg-[#08080c] text-slate-200 flex flex-col font-sans overflow-hidden items-stretch">
      
      {/* Upper Party Bar */}
      <div className="bg-[#12121a] border-b border-gold/10 p-2 flex gap-3 overflow-x-auto scroll-container shadow-xl flex-shrink-0 z-10 w-full items-center">
        <button 
          onClick={() => setGameMode('menu')}
          disabled={isProcessing}
          className="flex-shrink-0 min-w-[120px] p-3 rounded-lg border bg-black/40 border-gold/30 hover:bg-gold/10 hover:border-gold transition-all flex flex-col items-center justify-center disabled:opacity-50"
        >
          <span className="text-xs font-black cinzel text-gold uppercase tracking-widest leading-tight">Abandon</span>
          <span className="text-[9px] text-gray-500 mt-1 uppercase">Back to Menu</span>
        </button>
        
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
              <div className="flex flex-col items-start gap-1">
                <span className="text-xs font-bold cinzel text-gold flex items-center gap-1">
                  {p.name}
                  {p.isBot && <svg className="w-3 h-3 text-blue-400" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" /></svg>}
                </span>
                <span className="text-[10px] uppercase font-bold text-gray-500 whitespace-nowrap">Lv.{p.level}</span>
              </div>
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

      {/* Main Container Layer (100% strictly constrained) */}
      <div className="flex-1 flex flex-col lg:flex-row p-3 md:p-4 gap-4 min-h-0 overflow-hidden w-full max-w-full">
        
        {/* Left: Narrative Viewport */}
        <div className="flex-[4] flex flex-col gap-3 min-h-0 overflow-hidden relative">
          <div className="relative flex-1 bg-[#12121a] rounded-xl border-2 border-[#1c1c28] shadow-inner overflow-hidden flex flex-col group min-h-0">
            
            {/* Image Stage */}
            <div className="relative flex-1 bg-black overflow-hidden min-h-0 flex flex-col items-center justify-center">
              {gameState.currentImageUrl ? (
                <>
                  <img 
                    src={gameState.currentImageUrl} 
                    className="absolute inset-0 w-full h-full object-cover blur-2xl opacity-40 scale-110" 
                    alt="Backdrop Glow" 
                  />
                  <img 
                    src={gameState.currentImageUrl} 
                    className={`absolute inset-0 w-full h-full object-contain z-10 transition-all duration-1000 ${isProcessing ? 'blur-md brightness-50 scale-105' : 'blur-0 brightness-100 scale-100'}`} 
                    alt="Game Scene" 
                  />
                </>
              ) : (
                <div className="w-full h-full flex flex-col items-center justify-center animate-pulse z-10 relative">
                   <div className="w-20 h-20 border-4 border-gold/10 border-t-gold rounded-full animate-spin mb-4" />
                   <p className="cinzel text-gold text-sm tracking-[0.3em]">Weaving the Dream...</p>
                </div>
              )}

              {/* Dice Result Overlay */}
              {gameState.lastDiceRoll !== null && !isProcessing && (
                <div className="absolute top-4 right-4 animate-in zoom-in duration-300 z-20">
                    <div className="w-16 h-16 bg-white rotate-45 border-4 border-gold flex items-center justify-center shadow-2xl overflow-hidden relative">
                        <div className="-rotate-45 text-2xl font-black text-black cinzel">
                            {gameState.lastDiceRoll}
                        </div>
                        <div className="absolute top-0 left-0 w-full h-full bg-gold/10 pointer-events-none" />
                    </div>
                    <p className="text-center text-[10px] font-black text-gold mt-2 uppercase drop-shadow-lg">Last Roll</p>
                </div>
              )}

              <div className="absolute top-4 left-4 flex gap-2 z-20">
                 <div className="bg-black/60 backdrop-blur-md border border-gold/20 px-3 py-1 rounded text-[10px] font-bold text-gold uppercase tracking-widest">
                   {gameState.location}
                 </div>
                 <div className="bg-black/60 backdrop-blur-md border border-white/10 px-3 py-1 rounded text-[10px] font-bold text-yellow-500 uppercase tracking-widest">
                   {gameState.gold} Gold
                 </div>
              </div>

              {/* Processing Overlay */}
              {statusMsg && (
                <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/40 backdrop-blur-[1px]">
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
            <div className="p-4 bg-[#1a1a26] border-t border-white/5 relative h-28 flex-shrink-0 overflow-y-auto scroll-container">
              <div className="flex gap-2 items-center mb-2">
                <span className="text-[10px] font-black uppercase text-gold bg-gold/10 px-2 py-0.5 rounded">The Tale Unfolds</span>
                <span className="text-[10px] font-bold text-gray-500">Party Turn</span>
              </div>
              <p className="spectral text-[13px] italic text-gray-300 leading-snug">
                {gameState.narrativeHistory.length > 0 
                  ? gameState.narrativeHistory[gameState.narrativeHistory.length - 1].text 
                  : "Your journey in Aetheria begins now. Lead your party with wisdom."}
              </p>
            </div>
          </div>
        </div>

        {/* Right: Actions, Party Log & Active Character Info */}
        <aside className="w-full lg:w-80 flex flex-col gap-3 flex-shrink-0 min-h-0 overflow-hidden">
          
          {/* Action Grid & Input Box */}
          <div className="bg-[#12121a] rounded-xl border-2 border-[#1c1c28] p-3 flex flex-col gap-2 flex-shrink-0 relative">
             {activePlayer.isBot ? (
               <div className="flex flex-col items-center justify-center py-3">
                 <p className="text-gray-400 text-sm mb-3 text-center">It is {activePlayer.name}'s turn. The AI will decide its fate.</p>
                 <button 
                   onClick={() => handleAction('')}
                   disabled={isProcessing}
                   className="bg-blue-600/20 border border-blue-500/50 hover:bg-blue-600/40 text-blue-300 px-6 py-3 rounded-xl font-black text-xs uppercase tracking-widest transition-colors disabled:opacity-50 w-full"
                 >
                   Let {activePlayer.name} Act
                 </button>
               </div>
             ) : (
               <>
                 <div className="flex gap-2 items-center mb-1">
                   <span className="text-[10px] font-black uppercase text-gold bg-gold/10 px-2 py-0.5 rounded">Suggested Paths</span>
                 </div>
                 <div className="flex flex-col gap-2">
                   {gameState.nextOptions.map((opt, i) => (
                     <button
                       key={i}
                       disabled={isProcessing}
                       onClick={() => handleAction(opt)}
                       className="bg-[#1c1c28] hover:bg-[#252535] hover:border-gold/30 border border-white/5 px-3 py-2 rounded-lg text-[11px] font-bold text-slate-300 hover:text-white transition-all disabled:opacity-50 text-left"
                     >
                       {opt}
                     </button>
                   ))}
                 </div>
                 
                 <div className="flex flex-col gap-2 mt-1">
                   <input 
                     type="text" 
                     value={customAction}
                     onChange={e => setCustomAction(e.target.value)}
                     onKeyDown={e => { if (e.key === 'Enter' && customAction) { handleAction(customAction); setCustomAction(''); } }}
                     placeholder="Or describe what to do..."
                     className="w-full bg-black/50 border border-white/10 focus:border-gold/50 p-2 rounded-lg text-[11px] text-white outline-none transition-colors"
                     disabled={isProcessing}
                   />
                   <button 
                     onClick={() => { if(customAction) { handleAction(customAction); setCustomAction(''); } }}
                     disabled={!customAction || isProcessing}
                     className="w-full bg-gold hover:bg-yellow-400 text-black px-4 py-2 rounded-lg font-black text-[10px] uppercase tracking-widest transition-colors disabled:opacity-50 disabled:bg-gray-700 whitespace-nowrap"
                   >
                     Roll Action
                   </button>
                 </div>
               </>
             )}
          </div>

          {/* Active Character Detail */}
          <div className="bg-[#12121a] rounded-xl border border-gold/10 p-4 shadow-2xl flex-shrink-0 hidden lg:block">
            <h3 className="cinzel text-gold text-xs font-bold border-b border-gold/10 pb-2 mb-3 uppercase tracking-widest">Active Player</h3>
            <div className="space-y-3">
               <div>
                  <p className="text-[9px] text-gray-500 uppercase font-bold tracking-tighter">Current Turn</p>
                  <p className="cinzel text-lg text-white font-bold leading-tight">{activePlayer.name}</p>
                  <p className="text-[10px] text-gold/80 italic">{activePlayer.charClass} Hero</p>
               </div>
               
               <div className="p-2 bg-black/30 rounded-lg border border-white/5 space-y-2">
                  <div className="flex justify-between text-[10px] font-bold text-red-400">
                    <span>VIT</span>
                    <span>{activePlayer.hp}%</span>
                  </div>
                  <div className="flex justify-between text-[10px] font-bold text-blue-400">
                    <span>MANA</span>
                    <span>{activePlayer.mp}%</span>
                  </div>
               </div>
            </div>
          </div>

          {/* Chronicle Log */}
          <div className="flex-1 bg-[#12121a] rounded-xl border border-white/5 p-4 flex flex-col min-h-0 overflow-hidden">
             <h3 className="cinzel text-[10px] text-gray-500 font-bold mb-3 uppercase tracking-[0.2em] flex-shrink-0">The Chronicles</h3>
             <div className="flex-1 overflow-y-auto scroll-container space-y-3 pr-2">
                {gameState.narrativeHistory.slice().reverse().map((h, i) => (
                  <div key={i} className="text-left border-l border-white/10 pl-3 py-0.5">
                    <div className="flex items-center gap-2 mb-1">
                       <span className="text-[8px] font-black uppercase text-gold/40">{h.playerName || 'DM'}</span>
                       {h.roll && <span className="text-[8px] font-bold text-white/20">d20: {h.roll}</span>}
                    </div>
                    <p className="text-[10px] text-gray-400 line-clamp-3 leading-snug">{h.text}</p>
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
