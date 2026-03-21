import React, { useState, useEffect } from 'react';
import { 
  Trophy, Activity, Target, Clock, RotateCcw,
  Zap, PlayCircle, Info, BarChart2, Edit3, Check, ChevronRight, AlertCircle,
  Sun, Moon, Download, Printer, BookmarkPlus, X, History, ArrowLeft, Trash2, ArrowRightLeft,
  LogOut, List, FileText, Table, Share2, Users, Award, DownloadCloud, TrendingUp
} from 'lucide-react';
import jsPDF from 'jspdf';
import 'jspdf-autotable';

// --- INITIAL STATES ---
const INITIAL_SETUP = {
  homeTeam: 'Mumbai Indians',
  awayTeam: 'Chennai Super Kings',
  overs: 20,
  tossWinner: 'Mumbai Indians',
  electedTo: 'bat',
  homeSquad: Array.from({length: 11}, (_, i) => `Player ${i+1}`),
  awaySquad: Array.from({length: 11}, (_, i) => `Player ${i+1}`),
  directTarget: ''
};

// --- RUN RATE CHART COMPONENT (EXTRACTED OUTSIDE) ---
const RunRateChart = ({ history, totalOvers, isDark }) => {
  if (!history || history.length === 0) return null;
  const maxRate = Math.max(12, ...history.map(h => Math.max(h.crr, h.rrr)));
  const th = (darkClasses, lightClasses) => isDark ? darkClasses : lightClasses;
  
  const ptsCRR = history.map(h => `${(h.over / totalOvers) * 100},${50 - (h.crr / maxRate) * 50}`).join(' ');
  const ptsRRR = history.map(h => `${(h.over / totalOvers) * 100},${50 - (h.rrr / maxRate) * 50}`).join(' ');

  return (
    <div className={`mt-4 pt-4 border-t ${th('border-white/10', 'border-slate-200')}`}>
      <div className="flex justify-between items-center text-[10px] uppercase font-bold tracking-widest mb-3">
        <span className="text-blue-500">Current RR</span>
        <span className="text-slate-400">Run Rate Trends</span>
        <span className="text-red-500">Required RR</span>
      </div>
      <svg viewBox="0 0 100 50" className="w-full h-16 sm:h-24 overflow-visible" preserveAspectRatio="none">
          <line x1="0" y1="25" x2="100" y2="25" stroke="currentColor" className="opacity-10" strokeDasharray="2" strokeWidth="0.5" />
          <line x1="0" y1="50" x2="100" y2="50" stroke="currentColor" className="opacity-20" strokeWidth="0.5" />
          <polyline fill="none" stroke="#3b82f6" strokeWidth="1.5" points={`0,50 ${ptsCRR}`} strokeLinecap="round" strokeLinejoin="round" />
          <polyline fill="none" stroke="#ef4444" strokeWidth="1.5" strokeDasharray="1.5" points={`0,${50 - (history[0]?.rrr / maxRate)*50 || 50} ${ptsRRR}`} strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
};

const getInitialGameState = (setup, innings = 1, target = null) => {
  const isHomeBatting = setup.electedTo === 'bat' 
    ? (innings === 1 ? setup.tossWinner === setup.homeTeam : setup.tossWinner !== setup.homeTeam)
    : (innings === 1 ? setup.tossWinner !== setup.homeTeam : setup.tossWinner === setup.homeTeam);

  const battingSquad = isHomeBatting ? setup.homeSquad : setup.awaySquad;
  const bowlingSquad = isHomeBatting ? setup.awaySquad : setup.homeSquad;

  return {
    innings,
    battingTeam: isHomeBatting ? setup.homeTeam : setup.awayTeam,
    bowlingTeam: isHomeBatting ? setup.awayTeam : setup.homeTeam,
    score: 0,
    wickets: 0,
    balls: 0, 
    target: target,
    striker: { name: battingSquad[0] || 'Batter 1', runs: 0, balls: 0, fours: 0, sixes: 0 },
    nonStriker: { name: battingSquad[1] || 'Batter 2', runs: 0, balls: 0, fours: 0, sixes: 0 },
    partnership: { runs: 0, balls: 0 },
    outBatters: [], 
    fow: [], 
    bowlers: [{ name: bowlingSquad[10] || 'Bowler 1', overs: 0, balls: 0, runs: 0, wickets: 0 }], 
    bowler: { name: bowlingSquad[10] || 'Bowler 1', overs: 0, balls: 0, runs: 0, wickets: 0 }, 
    thisOver: [],
    timeline: [], 
    batterCount: 2,
    battingSquad,
    bowlingSquad,
    runRateHistory: []
  };
};

export default function App() {
  // --- APP STATE ---
  const [isDark, setIsDark] = useState(false); 
  const th = (darkClasses, lightClasses) => isDark ? darkClasses : lightClasses;

  const [phase, setPhase] = useState('setup'); // setup, squads, playing, over_break, innings_break, match_over, history, stats
  const [setup, setSetup] = useState(() => INITIAL_SETUP);
  const [game, setGame] = useState(null);
  const [firstInningsData, setFirstInningsData] = useState(null);
  const [history, setHistory] = useState([]);
  
  // Modals & Notifications
  const [activeExtra, setActiveExtra] = useState(null);
  const [isWicket, setIsWicket] = useState(false);
  const [pendingWicket, setPendingWicket] = useState(null);
  const [editModal, setEditModal] = useState({ isOpen: false, type: '', value: '' });
  const [retireModal, setRetireModal] = useState(null);
  const [showScorecard, setShowScorecard] = useState(false);
  const [scorecardTab, setScorecardTab] = useState(1);
  const [statsTab, setStatsTab] = useState('batting'); // 'batting' or 'bowling'
  const [milestone, setMilestone] = useState(null);
  const [toast, setToast] = useState('');
  
  // PWA Install Prompt State
  const [deferredPrompt, setDeferredPrompt] = useState(null);

  // Local Databases
  const [teamsDb, setTeamsDb] = useState(() => {
    try { return JSON.parse(localStorage.getItem('cricketTeamsDb')) || {}; } 
    catch { return {}; }
  });

  const [matchHistory, setMatchHistory] = useState(() => {
    try { return JSON.parse(localStorage.getItem('cricketHistory')) || []; } 
    catch { return []; }
  });

  const [playerStatsDb, setPlayerStatsDb] = useState(() => {
    try { return JSON.parse(localStorage.getItem('cricketPlayerStatsDb')) || {}; } 
    catch { return {}; }
  });

  // Initialize hasLiveMatch from localStorage
  const [hasLiveMatch, setHasLiveMatch] = useState(() => {
    try {
      const liveMatchStr = localStorage.getItem('cricketLiveMatch');
      return !!liveMatchStr;
    } catch {
      return false;
    }
  });

  useEffect(() => {
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    });
  }, []);

  // Clear Alerts automatically
  useEffect(() => {
    if (milestone) { const t = setTimeout(() => setMilestone(null), 4000); return () => clearTimeout(t); }
  }, [milestone]);

  useEffect(() => {
    if (toast) { const t = setTimeout(() => setToast(''), 3000); return () => clearTimeout(t); }
  }, [toast]);

  // --- PERSISTENCE LOGIC (AUTO-SAVE) ---
  useEffect(() => {
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
    });
  }, []);

  useEffect(() => {
    if (phase !== 'setup' && phase !== 'history' && phase !== 'squads' && phase !== 'stats') {
      localStorage.setItem('cricketLiveMatch', JSON.stringify({ phase, game, firstInningsData, setup, history }));
    }
  }, [phase, game, firstInningsData, setup, history]);

  const resumeLiveMatch = () => {
    try {
      const liveData = JSON.parse(localStorage.getItem('cricketLiveMatch'));
      if (liveData) {
        setPhase(liveData.phase);
        setGame(liveData.game);
        setFirstInningsData(liveData.firstInningsData);
        setSetup(liveData.setup);
        setHistory(liveData.history || []);
      }
    } catch (e) {
      console.error("Failed to resume", e);
    }
  };

  const clearLiveMatch = () => {
    if (window.confirm("Abandon current match? This cannot be undone.")) {
      localStorage.removeItem('cricketLiveMatch');
      setHasLiveMatch(false);
    }
  };

  // --- ACTIONS ---
  const selectSavedTeam = (teamKey, teamName) => {
    // teamKey is 'homeTeam' or 'awayTeam'
    const squad = teamsDb[teamName] && teamsDb[teamName].length > 0 
      ? teamsDb[teamName] 
      : Array.from({length: 11}, (_, i) => `Player ${i+1}`);
    const squadKey = teamKey === 'homeTeam' ? 'homeSquad' : 'awaySquad';
    setSetup({ ...setup, [teamKey]: teamName, [squadKey]: [...squad] });
  };

  const saveTeam = (teamName, squad) => {
    const trimmed = teamName.trim();
    if (trimmed) {
      const updated = { ...teamsDb, [trimmed]: squad || [] };
      setTeamsDb(updated);
      localStorage.setItem('cricketTeamsDb', JSON.stringify(updated));
    }
  };

  // --- DATA BACKUP & RESTORE ---
  const exportData = () => {
    try {
      const data = {
        cricketHistory: localStorage.getItem('cricketHistory') || '[]',
        cricketPlayerStatsDb: localStorage.getItem('cricketPlayerStatsDb') || '{}',
        cricketTeamsDb: localStorage.getItem('cricketTeamsDb') || '{}',
        cricketLiveMatch: localStorage.getItem('cricketLiveMatch') || null,
        exportedAt: new Date().toISOString(),
        version: '1.0'
      };
      
      const json = JSON.stringify(data, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      
      const a = document.createElement('a');
      a.href = url;
      a.download = `cricket-scoreboard-backup-${new Date().toISOString().split('T')[0]}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      
      setToast('Data exported successfully!');
    } catch (error) {
      console.error('Export failed:', error);
      setToast('Export failed. Please try again.');
    }
  };

  const importData = (event) => {
    const file = event.target.files[0];
    if (!file) return;
    
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = JSON.parse(e.target.result);
        
        // Validate the backup file
        if (!data.version || !data.cricketHistory || !data.cricketPlayerStatsDb || !data.cricketTeamsDb) {
          throw new Error('Invalid backup file format');
        }
        
        // Confirm overwrite
        if (!window.confirm('This will overwrite all existing data. Continue?')) {
          return;
        }
        
        // Restore data
        localStorage.setItem('cricketHistory', data.cricketHistory);
        localStorage.setItem('cricketPlayerStatsDb', data.cricketPlayerStatsDb);
        localStorage.setItem('cricketTeamsDb', data.cricketTeamsDb);
        if (data.cricketLiveMatch) {
          localStorage.setItem('cricketLiveMatch', data.cricketLiveMatch);
        }
        
        // Refresh app state
        setMatchHistory(JSON.parse(data.cricketHistory));
        setPlayerStatsDb(JSON.parse(data.cricketPlayerStatsDb));
        setTeamsDb(JSON.parse(data.cricketTeamsDb));
        setHasLiveMatch(!!data.cricketLiveMatch);
        
        setToast('Data imported successfully! Refreshing...');
        
        // Optional: Reload the page to ensure clean state
        setTimeout(() => window.location.reload(), 1500);
        
      } catch (error) {
        console.error('Import failed:', error);
        setToast('Import failed. Please check the file format.');
      }
    };
    reader.readAsText(file);
    
    // Reset file input
    event.target.value = '';
  };

  const removeSavedTeam = (teamName) => {
    const updated = { ...teamsDb };
    delete updated[teamName];
    setTeamsDb(updated);
    localStorage.setItem('cricketTeamsDb', JSON.stringify(updated));
  };

  const clearMatchHistory = () => {
    if (window.confirm("Are you sure you want to clear all match history?")) {
      setMatchHistory([]);
      localStorage.removeItem('cricketHistory');
    }
  };

  const clearPlayerStats = () => {
    if (window.confirm("Are you sure you want to completely erase ALL lifetime player statistics? This cannot be undone.")) {
      setPlayerStatsDb({});
      localStorage.removeItem('cricketPlayerStatsDb');
    }
  };

  const goToSquads = () => {
    if (setup.directTarget && parseInt(setup.directTarget) > 0) {
      // Direct target mode - skip first innings
      const target = parseInt(setup.directTarget);
      
      // Auto-save the squads
      saveTeam(setup.homeTeam, setup.homeSquad);
      saveTeam(setup.awayTeam, setup.awaySquad);
      
      // Create mock first innings data
      const mockFirstInnings = {
        innings: 1,
        battingTeam: setup.tossWinner === setup.homeTeam ? setup.awayTeam : setup.homeTeam,
        bowlingTeam: setup.tossWinner,
        score: target - 1, // Target is score + 1
        wickets: 10,
        balls: setup.overs * 6,
        target: null,
        striker: { name: 'Mock Player', runs: 0, balls: 0, fours: 0, sixes: 0 },
        nonStriker: { name: 'Mock Player', runs: 0, balls: 0, fours: 0, sixes: 0 },
        partnership: { runs: 0, balls: 0 },
        outBatters: [],
        fow: [],
        bowlers: [],
        bowler: { name: 'Mock Bowler', overs: 0, balls: 0, runs: 0, wickets: 0 },
        thisOver: [],
        timeline: [],
        batterCount: 2,
        battingSquad: setup.tossWinner === setup.homeTeam ? setup.awaySquad : setup.homeSquad,
        bowlingSquad: setup.tossWinner === setup.homeTeam ? setup.homeSquad : setup.awaySquad,
        runRateHistory: []
      };
      
      setFirstInningsData(mockFirstInnings);
      setGame(getInitialGameState(setup, 2, target));
      setHistory([]);
      setPhase('playing');
    } else {
      setPhase('squads');
    }
  };

  const startMatch = () => {
    // Auto-save the squads mapping to the team names in local database
    saveTeam(setup.homeTeam, setup.homeSquad);
    saveTeam(setup.awayTeam, setup.awaySquad);

    setGame(getInitialGameState(setup, 1));
    setHistory([]);
    setFirstInningsData(null);
    setPhase('playing');
  };

  const formatOvers = (balls) => `${Math.floor(balls / 6)}.${balls % 6}`;
  const getStrikeRate = (runs, balls) => balls > 0 ? ((runs / balls) * 100).toFixed(1) : '0.0';
  const getAvg = (r, i, no) => (i - no) > 0 ? (r / (i - no)).toFixed(2) : '-';
  const getBowlAvg = (r, w) => w > 0 ? (r / w).toFixed(2) : '-';
  const calcCRR = (score, balls) => balls > 0 ? (score / balls) * 6 : 0;
  const calcRRR = (score, balls, target, totalOvers) => {
    if (!target) return 0;
    const runsNeeded = target - score;
    const ballsLeft = (totalOvers * 6) - balls;
    if (ballsLeft <= 0) return 0;
    return Math.max(0, (runsNeeded / ballsLeft) * 6);
  };
  
  const getCRR = () => game ? calcCRR(game.score, game.balls).toFixed(2) : '0.00';
  const getRRR = () => game && game.target ? calcRRR(game.score, game.balls, game.target, setup.overs).toFixed(2) : '0.00';

  const getMatchResultText = (finalGame) => {
    if (!finalGame || !finalGame.target) return "";
    const isTie = finalGame.score === finalGame.target - 1;
    const isChasingTeamWin = finalGame.score >= finalGame.target;
    return isTie ? "Match Tied!" : 
           isChasingTeamWin ? `${finalGame.battingTeam} won the match!` : 
           `${finalGame.bowlingTeam} won the match!`;
  };

  const handleShare = async () => {
    if (!game) return;
    const text = `🏏 LIVE: ${game.battingTeam} ${game.score}/${game.wickets} (${formatOvers(game.balls)} ov)\n🏏 ${game.striker.name}: ${game.striker.runs}*\n🏏 ${game.nonStriker.name}: ${game.nonStriker.runs}*\n${game.target ? `Target: ${game.target}` : '1st Innings'}`;
    
    if (navigator.share) {
      try { await navigator.share({ title: 'Cricket Score', text }); } catch { /* Share api not supported or user cancelled */ }
    } else {
      navigator.clipboard.writeText(text);
      setToast("Score copied to clipboard!");
    }
  };

  // --- PDF SCORECARD DOWNLOAD ---
  const downloadScorecardPDF = () => {
    if (!firstInningsData || !game) return;

    const pdf = new jsPDF();
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    let yPosition = 20;

    // Title
    pdf.setFontSize(20);
    pdf.setFont('helvetica', 'bold');
    pdf.text('CRICKET SCORECARD', pageWidth / 2, yPosition, { align: 'center' });
    yPosition += 15;

    // Match Info
    pdf.setFontSize(12);
    pdf.setFont('helvetica', 'normal');
    pdf.text(`${firstInningsData.battingTeam} vs ${game.battingTeam}`, pageWidth / 2, yPosition, { align: 'center' });
    yPosition += 10;
    pdf.text(`Result: ${getMatchResultText(game)}`, pageWidth / 2, yPosition, { align: 'center' });
    yPosition += 10;
    pdf.text(`Date: ${new Date().toLocaleDateString()}`, pageWidth / 2, yPosition, { align: 'center' });
    yPosition += 20;

    // Function to add innings data
    const addInningsData = (inningsData, inningsNum) => {
      if (!inningsData) return;

      // Innings Header
      pdf.setFontSize(14);
      pdf.setFont('helvetica', 'bold');
      pdf.text(`INNINGS ${inningsNum}: ${inningsData.battingTeam}`, 20, yPosition);
      yPosition += 10;

      pdf.setFontSize(10);
      pdf.setFont('helvetica', 'normal');
      pdf.text(`Score: ${inningsData.score}/${inningsData.wickets} (${formatOvers(inningsData.balls)} overs)`, 20, yPosition);
      yPosition += 15;

      // Batting Table
      const battingData = [];
      const allBatters = [...inningsData.outBatters];

      // Add current batters if they have faced balls
      if (inningsData.striker.balls > 0 || inningsData.striker.runs > 0 || inningsData.striker.dismissal) {
        allBatters.push(inningsData.striker);
      }
      if (inningsData.nonStriker.balls > 0 || inningsData.nonStriker.runs > 0 || inningsData.nonStriker.dismissal) {
        allBatters.push(inningsData.nonStriker);
      }

      allBatters.forEach(batter => {
        const status = batter.dismissal || 'not out';
        battingData.push([
          batter.name,
          status,
          batter.runs.toString(),
          batter.balls.toString(),
          batter.fours.toString(),
          batter.sixes.toString(),
          getStrikeRate(batter.runs, batter.balls)
        ]);
      });

      pdf.autoTable({
        startY: yPosition,
        head: [['Batter', 'Dismissal', 'Runs', 'Balls', '4s', '6s', 'Strike Rate']],
        body: battingData,
        theme: 'grid',
        headStyles: { fillColor: [41, 128, 185], textColor: 255, fontStyle: 'bold' },
        styles: { fontSize: 8, cellPadding: 3 },
        columnStyles: {
          0: { cellWidth: 40 },
          1: { cellWidth: 35 },
          2: { cellWidth: 15, halign: 'center' },
          3: { cellWidth: 15, halign: 'center' },
          4: { cellWidth: 12, halign: 'center' },
          5: { cellWidth: 12, halign: 'center' },
          6: { cellWidth: 20, halign: 'center' }
        }
      });

      yPosition = pdf.lastAutoTable.finalY + 15;

      // Bowling Table
      const bowlingData = inningsData.bowlers.map(bowler => [
        bowler.name,
        bowler.overs.toFixed(1),
        bowler.balls.toString(),
        bowler.runs.toString(),
        bowler.wickets.toString(),
        bowler.balls > 0 ? ((bowler.runs / bowler.balls) * 6).toFixed(1) : '0.0'
      ]);

      pdf.autoTable({
        startY: yPosition,
        head: [['Bowler', 'Overs', 'Balls', 'Runs', 'Wickets', 'Economy']],
        body: bowlingData,
        theme: 'grid',
        headStyles: { fillColor: [231, 76, 60], textColor: 255, fontStyle: 'bold' },
        styles: { fontSize: 8, cellPadding: 3 },
        columnStyles: {
          0: { cellWidth: 40 },
          1: { cellWidth: 20, halign: 'center' },
          2: { cellWidth: 15, halign: 'center' },
          3: { cellWidth: 15, halign: 'center' },
          4: { cellWidth: 18, halign: 'center' },
          5: { cellWidth: 20, halign: 'center' }
        }
      });

      yPosition = pdf.lastAutoTable.finalY + 20;
    };

    // Add both innings
    addInningsData(firstInningsData, 1);
    addInningsData(game, 2);

    // Footer
    const footerY = pageHeight - 20;
    pdf.setFontSize(8);
    pdf.setFont('helvetica', 'italic');
    pdf.text('Generated by Cricket Scoreboard App', pageWidth / 2, footerY, { align: 'center' });

    // Download
    pdf.save(`${firstInningsData.battingTeam}_vs_${game.battingTeam}_Scorecard.pdf`);
  };

  // --- CORE SCORING LOGIC ---
  const handleScoreInput = (runs) => {
    if (isWicket) {
      setPendingWicket({ runs, activeExtra });
      return;
    }
    executeScore(runs, activeExtra, false, null);
  };

  const executeScore = (runs, extraType, isWkt, wktDetails) => {
    setHistory(prev => [...prev, JSON.parse(JSON.stringify(game))]);

    let g = JSON.parse(JSON.stringify(game));
    let isLegalBall = true;
    let batterRuns = 0;
    let bowlerRuns = 0;
    let teamRuns = 0;
    let extrasLog = '';

    // Calculate Extras
    if (extraType === 'wd') {
      isLegalBall = false;
      teamRuns = 1 + runs;
      bowlerRuns = teamRuns;
      extrasLog = runs > 0 ? `${teamRuns}Wd` : 'Wd';
    } else if (extraType === 'nb') {
      isLegalBall = false;
      teamRuns = 1 + runs;
      batterRuns = runs; // Runs off bat on NB count to batter
      bowlerRuns = teamRuns;
      extrasLog = runs > 0 ? `NB+${runs}` : 'NB';
    } else if (extraType === 'b' || extraType === 'lb') {
      isLegalBall = true;
      teamRuns = runs;
      extrasLog = runs > 0 ? `${runs}${extraType.toUpperCase()}` : '0';
    } else {
      isLegalBall = true;
      teamRuns = runs;
      batterRuns = runs;
      bowlerRuns = runs;
      extrasLog = runs.toString();
    }

    if (isWkt) {
      if (extrasLog === '0') extrasLog = 'W';
      else extrasLog += '+W';
    }

    // Timeline Text Building
    const overContext = formatOvers(g.balls);
    let ballLogText = `${overContext} - ${g.bowler.name} to ${g.striker.name}: ${runs === 0 && !isWkt && !extraType ? 'Dot ball' : (runs > 0 ? runs + ' runs' : '0 runs')} ${extraType ? '('+extraType.toUpperCase()+')' : ''}`;

    // Process Wicket 
    if (isWkt && wktDetails) {
      g.wickets += 1;
      ballLogText += ` - WICKET! (${wktDetails.type})`;
      
      const isRunOut = wktDetails.type === 'Run Out' || wktDetails.type === 'Obstructing Field';
      if (!isRunOut) g.bowler.wickets += 1; 

      // Format Dismissal String
      let dismissalStr = wktDetails.type;
      if (wktDetails.type === 'Bowled') dismissalStr = `b ${g.bowler.name}`;
      else if (wktDetails.type === 'Caught') dismissalStr = `c ${wktDetails.fielder || 'Sub'} b ${g.bowler.name}`;
      else if (wktDetails.type === 'Stumped') dismissalStr = `st ${wktDetails.fielder || 'WK'} b ${g.bowler.name}`;
      else if (wktDetails.type === 'LBW') dismissalStr = `lbw b ${g.bowler.name}`;
      else if (wktDetails.type === 'Run Out') dismissalStr = `run out (${wktDetails.fielder || 'Direct Hit'})`;

      g.striker.dismissal = dismissalStr;

      g.fow.push({
        score: g.score + teamRuns,
        wickets: g.wickets,
        over: formatOvers(g.balls + (isLegalBall ? 1 : 0)),
        batter: g.striker.name
      });

      g.outBatters.push({ ...g.striker });
      g.partnership = { runs: 0, balls: 0 }; 

      g.batterCount += 1;
      g.striker = { name: g.battingSquad[g.batterCount-1] || `Batter ${g.batterCount}`, runs: 0, balls: 0, fours: 0, sixes: 0 };
    }

    // Update Totals
    g.score += teamRuns;
    if (isLegalBall) {
      g.balls += 1;
      g.bowler.balls += 1;
    }
    g.thisOver.push(extrasLog);
    g.timeline.unshift(ballLogText); 

    // Update Partnership
    if (!isWkt || (isWkt && isLegalBall)) g.partnership.balls += (isLegalBall ? 1 : 0);
    g.partnership.runs += teamRuns; 

    // Update Batter
    const prevBatterRuns = g.striker.runs;
    g.striker.runs += batterRuns;
    if (isLegalBall && !['b', 'lb'].includes(extraType)) g.striker.balls += 1;
    if (batterRuns === 4) g.striker.fours += 1;
    if (batterRuns === 6) g.striker.sixes += 1;

    // Check for Milestones
    if (prevBatterRuns < 50 && g.striker.runs >= 50) setMilestone({ name: g.striker.name, runs: 50 });
    else if (prevBatterRuns < 100 && g.striker.runs >= 100) setMilestone({ name: g.striker.name, runs: 100 });
    else if (prevBatterRuns < 150 && g.striker.runs >= 150) setMilestone({ name: g.striker.name, runs: 150 });

    // Update Bowler
    g.bowler.runs += bowlerRuns;
    g.bowler.overs = Math.floor(g.bowler.balls / 6) + ((g.bowler.balls % 6) / 10);

    // Sync active bowler
    const bowlerIndex = g.bowlers.findIndex(b => b.name === g.bowler.name);
    if (bowlerIndex !== -1) g.bowlers[bowlerIndex] = { ...g.bowler };
    else g.bowlers.push({ ...g.bowler });

    // Strike Rotation
    const runsForRotation = isWkt && wktDetails?.type !== 'Run Out' ? 0 : batterRuns + (['b', 'lb'].includes(extraType) ? teamRuns : 0);
    let rotateStrike = runsForRotation % 2 !== 0;
    if (rotateStrike) {
      const temp = g.striker;
      g.striker = g.nonStriker;
      g.nonStriker = temp;
    }

    // Reset UI State
    setActiveExtra(null);
    setIsWicket(false);
    setPendingWicket(null);

    // Record Run Rate History at end of Over
    if (isLegalBall && g.balls > 0 && g.balls % 6 === 0) {
      g.runRateHistory.push({
        over: g.balls / 6,
        crr: calcCRR(g.score, g.balls),
        rrr: calcRRR(g.score, g.balls, g.target, setup.overs)
      });
    }

    // End Phase Checks
    const isTargetReached = g.innings === 2 && g.score >= g.target;
    const isAllOut = g.wickets === 10;
    const isOversFinished = g.balls === setup.overs * 6;

    if (isTargetReached || isAllOut || isOversFinished) {
      setGame(g);
      if (g.innings === 1) {
        setPhase('innings_break');
      } else {
        finishMatch(g);
      }
      return;
    }

    if (isLegalBall && g.balls > 0 && g.balls % 6 === 0) {
      const temp = g.striker;
      g.striker = g.nonStriker;
      g.nonStriker = temp;
      setGame(g);
      setPhase('over_break');
      return;
    }

    setGame(g);
  };

  const finishMatch = (finalGame) => {
    // 1. Save Match History
    const winText = getMatchResultText(finalGame);
    
    // Generate unique match ID - use crypto API if available, otherwise generate from components
    let matchId;
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      matchId = crypto.randomUUID();
    } else {
      // Fallback: use timestamp + array of random digits
      const random = new Uint8Array(4);
      if (crypto.getRandomValues) crypto.getRandomValues(random);
      matchId = 'match_' + Array.from(random).join('');
    }
    
    const matchRecord = {
      id: matchId,
      date: new Date().toLocaleString(),
      team1: firstInningsData.battingTeam,
      team1Score: `${firstInningsData.score}/${firstInningsData.wickets}`,
      team1Overs: formatOvers(firstInningsData.balls),
      team2: finalGame.battingTeam,
      team2Score: `${finalGame.score}/${finalGame.wickets}`,
      team2Overs: formatOvers(finalGame.balls),
      result: winText
    };
    const newHistory = [matchRecord, ...matchHistory];
    setMatchHistory(newHistory);
    localStorage.setItem('cricketHistory', JSON.stringify(newHistory));

    // 2. Process and Save Career Player Stats (Locally)
    let newStatsDb = { ...playerStatsDb };
    const processedPlayers = new Set(); // Prevent double counting 'matches' if they bat and bowl

    const processInnings = (data) => {
      if (!data) return;

      // Extract Batters
      const allBatters = [...data.outBatters];
      if (data.striker.balls > 0 || data.striker.runs > 0 || data.striker.dismissal) allBatters.push(data.striker);
      if (data.nonStriker.balls > 0 || data.nonStriker.runs > 0 || data.nonStriker.dismissal) allBatters.push(data.nonStriker);

      allBatters.forEach(b => {
         // Create profile if missing
         if (!newStatsDb[b.name]) {
           newStatsDb[b.name] = { matches: 0, batting: { innings: 0, runs: 0, balls: 0, fours: 0, sixes: 0, notOuts: 0, fifties: 0, hundreds: 0, highest: 0 }, bowling: { innings: 0, balls: 0, runs: 0, wickets: 0 } };
         }
         // Track match count
         if (!processedPlayers.has(b.name)) { newStatsDb[b.name].matches += 1; processedPlayers.add(b.name); }
         
         const p = newStatsDb[b.name].batting;
         p.innings += 1;
         p.runs += b.runs;
         p.balls += b.balls;
         p.fours += b.fours;
         p.sixes += b.sixes;
         if (!b.dismissal) p.notOuts += 1;
         if (b.runs >= 100) p.hundreds += 1;
         else if (b.runs >= 50) p.fifties += 1;
         if (b.runs > p.highest) p.highest = b.runs;
      });

      // Extract Bowlers
      data.bowlers.forEach(b => {
         // Create profile if missing
         if (!newStatsDb[b.name]) {
           newStatsDb[b.name] = { matches: 0, batting: { innings: 0, runs: 0, balls: 0, fours: 0, sixes: 0, notOuts: 0, fifties: 0, hundreds: 0, highest: 0 }, bowling: { innings: 0, balls: 0, runs: 0, wickets: 0 } };
         }
         // Track match count
         if (!processedPlayers.has(b.name)) { newStatsDb[b.name].matches += 1; processedPlayers.add(b.name); }
         
         const p = newStatsDb[b.name].bowling;
         p.innings += 1;
         p.balls += b.balls;
         p.runs += b.runs;
         p.wickets += b.wickets;
      });
    };

    processInnings(firstInningsData);
    processInnings(finalGame);

    setPlayerStatsDb(newStatsDb);
    localStorage.setItem('cricketPlayerStatsDb', JSON.stringify(newStatsDb));

    // Clear live cache
    localStorage.removeItem('cricketLiveMatch'); 
    setHasLiveMatch(false);
    setPhase('match_over');
  };

  const handleRetire = (type) => {
    setHistory(prev => [...prev, JSON.parse(JSON.stringify(game))]);
    let g = { ...game };
    const batterKey = retireModal;
    
    g[batterKey].dismissal = `Retired ${type}`;
    g.outBatters.push({ ...g[batterKey] });
    
    g.batterCount += 1;
    g[batterKey] = { name: g.battingSquad[g.batterCount-1] || `Batter ${g.batterCount}`, runs: 0, balls: 0, fours: 0, sixes: 0 };
    g.partnership = { runs: 0, balls: 0 };
    
    if (type === 'Out') {
      g.wickets += 1;
      g.fow.push({ score: g.score, wickets: g.wickets, over: formatOvers(g.balls), batter: g.outBatters[g.outBatters.length-1].name });
    }
    
    g.timeline.unshift(`-- ${g.outBatters[g.outBatters.length-1].name} Retired ${type} --`);
    
    setGame(g);
    setRetireModal(null);

    if (type === 'Out' && g.wickets === 10) {
       if (g.innings === 1) setPhase('innings_break');
       else finishMatch(g);
    }
  };

  const handleUndo = () => {
    if (history.length === 0) return;
    const previousState = history[history.length - 1];
    setGame(previousState);
    setHistory(history.slice(0, -1));
    setActiveExtra(null);
    setIsWicket(false);
  };

  const handleSwapStrike = () => {
    if (!game) return;
    setHistory(prev => [...prev, JSON.parse(JSON.stringify(game))]);
    let g = { ...game };
    const temp = g.striker;
    g.striker = g.nonStriker;
    g.nonStriker = temp;
    setGame(g);
  };

  const startNextOver = (newBowlerName) => {
    let g = { ...game };
    g.thisOver = [];
    const bName = newBowlerName || 'New Bowler';
    const existing = g.bowlers.find(b => b.name === bName);
    
    if (existing) g.bowler = { ...existing };
    else {
      const newB = { name: bName, overs: 0, balls: 0, runs: 0, wickets: 0 };
      g.bowlers.push(newB);
      g.bowler = { ...newB };
    }
    setGame(g);
    setPhase('playing');
  };

  const startSecondInnings = () => {
    const target = game.score + 1;
    setFirstInningsData(game); 
    setGame(getInitialGameState(setup, 2, target));
    setHistory([]);
    setPhase('playing');
  };

  const saveEdit = () => {
    let g = { ...game };
    const newName = editModal.value.trim();

    if (editModal.type === 'striker') { g.striker.name = newName || g.striker.name; }
    if (editModal.type === 'nonStriker') { g.nonStriker.name = newName || g.nonStriker.name; }
    if (editModal.type === 'bowler') { 
      const oldName = g.bowler.name;
      g.bowler.name = newName || g.bowler.name; 
      
      const bIdx = g.bowlers.findIndex(b => b.name === oldName);
      if (bIdx !== -1) g.bowlers[bIdx].name = g.bowler.name;
    }
    setGame(g);

    // Optional: Could update teamsDb here too if user types custom name during match
    setEditModal({ isOpen: false, type: '', value: '' });
  };

  // --- UI SCREENS ---

  if (phase === 'stats') {
    const players = Object.entries(playerStatsDb).map(([name, data]) => ({ name, ...data }));
    
    return (
      <div className={`min-h-screen ${th('bg-[#0b0f19] text-slate-200', 'bg-slate-50 text-slate-800')} p-4 sm:p-6 transition-colors`}>
        <div className="max-w-4xl mx-auto">
          <div className="flex items-center justify-between mb-6">
            <button onClick={() => setPhase('setup')} className={`flex items-center gap-2 px-4 py-2 rounded-xl font-bold transition-all ${th('bg-white/10 hover:bg-white/20 text-white', 'bg-white hover:bg-slate-100 text-slate-800 shadow-sm')}`}>
              <ArrowLeft size={18} /> Back
            </button>
            <div className="text-right">
              <h1 className={`text-2xl font-black ${th('text-white', 'text-slate-900')}`}>Career Stats</h1>
              <p className={`text-sm ${th('text-slate-400', 'text-slate-500')}`}>Lifetime Player Records</p>
            </div>
            <button onClick={clearPlayerStats} disabled={players.length === 0} className={`p-2.5 rounded-xl transition-all disabled:opacity-30 ${th('bg-red-500/10 text-red-400 hover:bg-red-500/20', 'bg-red-50 text-red-600 hover:bg-red-100')}`}>
              <Trash2 size={20} />
            </button>
          </div>

          <div className={`flex gap-1 mb-6 p-1 rounded-xl w-full max-w-md mx-auto ${th('bg-black/40', 'bg-slate-200/50')}`}>
            <button onClick={() => setStatsTab('batting')} className={`flex-1 py-3 text-sm font-bold rounded-lg transition-all ${statsTab === 'batting' ? th('bg-blue-600 text-white shadow-sm', 'bg-white text-blue-600 shadow-sm') : th('text-slate-400 hover:text-slate-300', 'text-slate-500 hover:text-slate-700')}`}>
              Batting
            </button>
            <button onClick={() => setStatsTab('bowling')} className={`flex-1 py-3 text-sm font-bold rounded-lg transition-all ${statsTab === 'bowling' ? th('bg-indigo-600 text-white shadow-sm', 'bg-white text-indigo-600 shadow-sm') : th('text-slate-400 hover:text-slate-300', 'text-slate-500 hover:text-slate-700')}`}>
              Bowling
            </button>
          </div>

          {players.length === 0 ? (
            <div className={`text-center py-20 rounded-3xl border ${th('bg-white/[0.03] border-white/10 text-slate-400', 'bg-white border-slate-200 text-slate-500 shadow-sm')}`}>
              <TrendingUp size={48} className="mx-auto mb-4 opacity-50" />
              <p>No player stats recorded yet.<br/>Finish a match to generate records.</p>
            </div>
          ) : (
            <div className={`${th('bg-white/[0.03] border-white/10', 'bg-white border-slate-200 shadow-sm')} border rounded-3xl overflow-hidden`}>
              <div className="overflow-x-auto" style={{ scrollbarWidth: 'thin' }}>
                <table className="w-full text-left border-collapse whitespace-nowrap">
                  <thead>
                    <tr className={`text-[10px] sm:text-xs font-bold uppercase tracking-wider ${th('bg-black/40 text-slate-400', 'bg-slate-50 text-slate-500')} border-b ${th('border-white/10', 'border-slate-200')}`}>
                      <th className="p-4 pl-6">Player</th>
                      <th className="p-4 text-center">M</th>
                      {statsTab === 'batting' ? (
                        <>
                          <th className="p-4 text-center">Inn</th>
                          <th className="p-4 text-center">Runs</th>
                          <th className="p-4 text-center">Avg</th>
                          <th className="p-4 text-center">SR</th>
                          <th className="p-4 text-center">HS</th>
                          <th className="p-4 text-center">50s</th>
                          <th className="p-4 text-center">100s</th>
                        </>
                      ) : (
                        <>
                          <th className="p-4 text-center">Inn</th>
                          <th className="p-4 text-center">Overs</th>
                          <th className="p-4 text-center">Runs</th>
                          <th className="p-4 text-center text-indigo-500">Wkts</th>
                          <th className="p-4 text-center">Eco</th>
                          <th className="p-4 text-center">Avg</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {/* Sort logic based on selected tab */}
                    {players.sort((a, b) => statsTab === 'batting' ? b.batting.runs - a.batting.runs : b.bowling.wickets - a.bowling.wickets).map((p, i) => (
                      <tr key={i} className={`text-sm sm:text-base font-medium ${th('hover:bg-white/[0.02]', 'hover:bg-slate-50')} transition-colors`}>
                        <td className={`p-4 pl-6 font-bold ${th('text-white', 'text-slate-900')}`}>{p.name}</td>
                        <td className="p-4 text-center text-slate-500">{p.matches}</td>
                        {statsTab === 'batting' ? (
                          <>
                            <td className="p-4 text-center text-slate-500">{p.batting.innings}</td>
                            <td className={`p-4 text-center font-black ${th('text-blue-400', 'text-blue-600')}`}>{p.batting.runs}</td>
                            <td className="p-4 text-center">{getAvg(p.batting.runs, p.batting.innings, p.batting.notOuts)}</td>
                            <td className="p-4 text-center">{getStrikeRate(p.batting.runs, p.batting.balls)}</td>
                            <td className="p-4 text-center text-slate-400">{p.batting.highest}</td>
                            <td className="p-4 text-center text-slate-400">{p.batting.fifties}</td>
                            <td className="p-4 text-center text-slate-400">{p.batting.hundreds}</td>
                          </>
                        ) : (
                          <>
                            <td className="p-4 text-center text-slate-500">{p.bowling.innings}</td>
                            <td className="p-4 text-center text-slate-500">{formatOvers(p.bowling.balls)}</td>
                            <td className="p-4 text-center text-slate-500">{p.bowling.runs}</td>
                            <td className={`p-4 text-center font-black ${th('text-indigo-400', 'text-indigo-600')}`}>{p.bowling.wickets}</td>
                            <td className="p-4 text-center">{p.bowling.balls > 0 ? ((p.bowling.runs / p.bowling.balls) * 6).toFixed(1) : '0.0'}</td>
                            <td className="p-4 text-center text-slate-400">{getBowlAvg(p.bowling.runs, p.bowling.wickets)}</td>
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (phase === 'history') {
    return (
      <div className={`min-h-screen ${th('bg-[#0b0f19] text-slate-200', 'bg-slate-50 text-slate-800')} p-4 sm:p-6 transition-colors`}>
        <div className="max-w-2xl mx-auto">
          <div className="flex items-center justify-between mb-8">
            <button onClick={() => setPhase('setup')} className={`flex items-center gap-2 px-4 py-2 rounded-xl font-bold transition-all ${th('bg-white/10 hover:bg-white/20 text-white', 'bg-white hover:bg-slate-100 text-slate-800 shadow-sm')}`}>
              <ArrowLeft size={18} /> Back
            </button>
            <h1 className={`text-2xl font-black ${th('text-white', 'text-slate-900')}`}>Match History</h1>
            <button onClick={clearMatchHistory} disabled={matchHistory.length === 0} className={`p-2.5 rounded-xl transition-all disabled:opacity-30 ${th('bg-red-500/10 text-red-400 hover:bg-red-500/20', 'bg-red-50 text-red-600 hover:bg-red-100')}`}>
              <Trash2 size={20} />
            </button>
          </div>

          {matchHistory.length === 0 ? (
            <div className={`text-center py-20 rounded-3xl border ${th('bg-white/[0.03] border-white/10 text-slate-400', 'bg-white border-slate-200 text-slate-500 shadow-sm')}`}>
              <History size={48} className="mx-auto mb-4 opacity-50" />
              <p>No matches recorded yet.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {matchHistory.map((m) => (
                <div key={m.id} className={`p-5 rounded-2xl border ${th('bg-white/[0.03] border-white/10', 'bg-white border-slate-200 shadow-sm')}`}>
                  <div className={`text-xs font-bold mb-4 uppercase tracking-wider ${th('text-slate-500', 'text-slate-400')}`}>{m.date}</div>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
                    <div className="flex-1">
                      <div className="flex justify-between items-center mb-1">
                        <span className={`font-semibold ${th('text-slate-300', 'text-slate-700')}`}>{m.team1}</span>
                        <span className={`font-black text-lg ${th('text-white', 'text-slate-900')}`}>{m.team1Score} <span className="text-xs font-normal text-slate-500">({m.team1Overs})</span></span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className={`font-semibold ${th('text-slate-300', 'text-slate-700')}`}>{m.team2}</span>
                        <span className={`font-black text-lg ${th('text-white', 'text-slate-900')}`}>{m.team2Score} <span className="text-xs font-normal text-slate-500">({m.team2Overs})</span></span>
                      </div>
                    </div>
                  </div>
                  <div className={`pt-3 border-t font-bold text-center ${th('border-white/10 text-emerald-400', 'border-slate-100 text-emerald-600')}`}>
                    {m.result}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  if (phase === 'setup') {
    const savedTeamNames = Object.keys(teamsDb);

    return (
      <div className={`min-h-screen ${th('bg-[#0b0f19] text-slate-200', 'bg-slate-50 text-slate-800')} p-4 sm:p-6 flex flex-col items-center justify-center transition-colors`}>
        
        {hasLiveMatch && (
          <div className={`w-full max-w-md mb-6 p-5 rounded-3xl border flex flex-col sm:flex-row items-center justify-between gap-4 shadow-xl ${th('bg-indigo-600/20 border-indigo-500/30 text-indigo-100', 'bg-indigo-50 border-indigo-200 text-indigo-900')}`}>
            <div>
              <h3 className="font-bold text-lg">Active Match Found!</h3>
              <p className={`text-sm ${th('text-indigo-300', 'text-indigo-600')}`}>Resume your previous session.</p>
            </div>
            <div className="flex gap-2 w-full sm:w-auto">
              <button onClick={clearLiveMatch} className={`p-3 rounded-xl transition-all ${th('bg-black/30 hover:bg-black/50 text-red-400', 'bg-white hover:bg-red-50 text-red-500 shadow-sm')}`}><Trash2 size={20}/></button>
              <button onClick={resumeLiveMatch} className="flex-1 sm:flex-none px-6 py-3 bg-indigo-600 text-white rounded-xl font-bold shadow-lg shadow-indigo-600/20 hover:bg-indigo-500">Resume</button>
            </div>
          </div>
        )}

        <div className={`w-full max-w-md ${th('bg-white/[0.03] border-white/10', 'bg-white border-slate-200 shadow-xl')} border rounded-3xl p-6 sm:p-8 backdrop-blur-xl transition-colors relative`}>
          
          {/* Optional Install Button for PWA */}
          {deferredPrompt && (
             <button onClick={() => deferredPrompt.prompt()} className="absolute -top-12 right-0 flex items-center gap-2 px-4 py-2 bg-emerald-500 text-white rounded-full font-bold shadow-lg shadow-emerald-500/20 hover:bg-emerald-400 text-sm">
               <DownloadCloud size={16} /> Install App
             </button>
          )}

          <div className="flex items-center justify-between mb-8">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 bg-blue-600 rounded-xl flex items-center justify-center shadow-lg shadow-blue-500/20 text-white">
                <Trophy size={24} />
              </div>
              <div>
                <h1 className={`text-2xl font-bold ${th('text-white', 'text-slate-900')}`}>Match Setup</h1>
                <p className={`text-sm ${th('text-slate-400', 'text-slate-500')}`}>Configure your local match</p>
              </div>
            </div>
            <div className="flex gap-2">
              <button onClick={() => setPhase('stats')} className={`p-2.5 rounded-xl transition-all ${th('bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500/30', 'bg-emerald-50 text-emerald-600 hover:bg-emerald-100')} group relative`}>
                <TrendingUp size={20} />
                <span className="absolute -top-10 left-1/2 -translate-x-1/2 bg-black text-white text-[10px] py-1 px-2 rounded opacity-0 group-hover:opacity-100 whitespace-nowrap pointer-events-none transition-opacity">Career Stats</span>
              </button>
              <button onClick={() => setPhase('history')} className={`p-2.5 rounded-xl transition-all ${th('bg-white/10 text-white hover:bg-white/20', 'bg-slate-100 text-slate-700 hover:bg-slate-200')} group relative`}>
                <History size={20} />
                <span className="absolute -top-10 left-1/2 -translate-x-1/2 bg-black text-white text-[10px] py-1 px-2 rounded opacity-0 group-hover:opacity-100 whitespace-nowrap pointer-events-none transition-opacity">Match History</span>
              </button>
              <button onClick={() => setIsDark(!isDark)} className={`p-2.5 rounded-xl transition-all ${th('bg-white/10 text-yellow-400 hover:bg-white/20', 'bg-slate-100 text-slate-700 hover:bg-slate-200')}`}>
                {isDark ? <Sun size={20} /> : <Moon size={20} />}
              </button>
            </div>
          </div>

          <div className="space-y-5">
            {['homeTeam', 'awayTeam'].map((teamKey, idx) => {
              const currentValue = setup[teamKey];
              return (
                <div key={teamKey}>
                  <div className="flex justify-between items-center mb-2">
                    <label className={`block text-xs font-semibold uppercase tracking-wider ${th('text-slate-400', 'text-slate-500')}`}>Team {idx+1} Name</label>
                  </div>
                  <input type="text" value={currentValue} onChange={e => setSetup({...setup, [teamKey]: e.target.value})} 
                    className={`w-full ${th('bg-black/20 border-white/10 text-white', 'bg-slate-50 border-slate-300 text-slate-900')} border rounded-xl px-4 py-3 focus:outline-none focus:border-blue-500 transition-colors`} />
                    
                  {savedTeamNames.length > 0 && (
                    <div className="flex gap-2 overflow-x-auto mt-2 pb-1 items-center" style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}>
                      <span className={`text-[10px] uppercase tracking-wider font-semibold mr-1 shrink-0 ${th('text-slate-500', 'text-slate-400')}`}>Saved:</span>
                      {savedTeamNames.map(team => (
                        <div key={team} className={`flex items-center gap-1 pl-3 pr-1 py-1 rounded-full text-[11px] font-medium border whitespace-nowrap shrink-0 ${th('bg-white/5 border-white/10 text-slate-300', 'bg-slate-100 border-slate-200 text-slate-600')}`}>
                          <button onClick={() => selectSavedTeam(teamKey, team)} className={`hover:${th('text-blue-400', 'text-blue-600')} transition-colors`}>{team}</button>
                          <button onClick={() => removeSavedTeam(team)} className={`p-1 rounded-full transition-colors ${th('hover:bg-red-500/20 text-slate-500 hover:text-red-400', 'hover:bg-red-100 text-slate-400 hover:text-red-600')}`}><X size={10} /></button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
            
            <div>
              <label className={`block text-xs font-semibold uppercase tracking-wider mb-2 ${th('text-slate-400', 'text-slate-500')}`}>Total Overs</label>
              <input type="number" value={setup.overs} onChange={e => setSetup({...setup, overs: parseInt(e.target.value) || 20})} 
                className={`w-full ${th('bg-black/20 border-white/10 text-white', 'bg-slate-50 border-slate-300 text-slate-900')} border rounded-xl px-4 py-3 focus:outline-none focus:border-blue-500 transition-colors`} />
            </div>
            
            <div>
              <label className={`block text-xs font-semibold uppercase tracking-wider mb-2 ${th('text-slate-400', 'text-slate-500')}`}>Direct Target (Skip 1st Innings)</label>
              <input type="number" value={setup.directTarget} onChange={e => setSetup({...setup, directTarget: e.target.value})} placeholder="e.g. 155"
                className={`w-full ${th('bg-black/20 border-white/10 text-white', 'bg-slate-50 border-slate-300 text-slate-900')} border rounded-xl px-4 py-3 focus:outline-none focus:border-blue-500 transition-colors`} />
              <p className={`text-[10px] mt-1 ${th('text-slate-500', 'text-slate-400')}`}>Enter target to skip 1st innings and start run chase</p>
            </div>
            
            <div className={`pt-4 border-t ${th('border-white/5', 'border-slate-200')}`}>
              <label className={`block text-xs font-semibold uppercase tracking-wider mb-2 ${th('text-slate-400', 'text-slate-500')}`}>Toss Won By</label>
              <div className="flex gap-3">
                <button onClick={() => setSetup({...setup, tossWinner: setup.homeTeam})} className={`flex-1 py-3 rounded-xl border text-sm font-bold transition-all ${setup.tossWinner === setup.homeTeam ? 'bg-blue-600 border-blue-500 text-white shadow-md' : th('bg-white/5 border-white/10 text-slate-300', 'bg-slate-50 border-slate-300 text-slate-600')}`}>{setup.homeTeam}</button>
                <button onClick={() => setSetup({...setup, tossWinner: setup.awayTeam})} className={`flex-1 py-3 rounded-xl border text-sm font-bold transition-all ${setup.tossWinner === setup.awayTeam ? 'bg-blue-600 border-blue-500 text-white shadow-md' : th('bg-white/5 border-white/10 text-slate-300', 'bg-slate-50 border-slate-300 text-slate-600')}`}>{setup.awayTeam}</button>
              </div>
            </div>

            <div>
              <label className={`block text-xs font-semibold uppercase tracking-wider mb-2 ${th('text-slate-400', 'text-slate-500')}`}>Elected To</label>
              <div className="flex gap-3">
                <button onClick={() => setSetup({...setup, electedTo: 'bat'})} className={`flex-1 py-3 rounded-xl border text-sm font-bold transition-all ${setup.electedTo === 'bat' ? 'bg-indigo-600 border-indigo-500 text-white shadow-md' : th('bg-white/5 border-white/10 text-slate-300', 'bg-slate-50 border-slate-300 text-slate-600')}`}>Bat</button>
                <button onClick={() => setSetup({...setup, electedTo: 'bowl'})} className={`flex-1 py-3 rounded-xl border text-sm font-bold transition-all ${setup.electedTo === 'bowl' ? 'bg-indigo-600 border-indigo-500 text-white shadow-md' : th('bg-white/5 border-white/10 text-slate-300', 'bg-slate-50 border-slate-300 text-slate-600')}`}>Bowl</button>
              </div>
            </div>

            {/* Data Backup & Restore */}
            <div className={`pt-4 border-t ${th('border-white/5', 'border-slate-200')}`}>
              <label className={`block text-xs font-semibold uppercase tracking-wider mb-3 ${th('text-slate-400', 'text-slate-500')}`}>Data Backup & Restore</label>
              <div className="flex gap-3">
                <button onClick={exportData} className={`flex-1 py-2.5 px-4 rounded-xl border text-sm font-bold transition-all ${th('bg-emerald-500/20 border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/30', 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100')} flex items-center justify-center gap-2`}>
                  <Download size={16} /> Export Data
                </button>
                <label className={`flex-1 py-2.5 px-4 rounded-xl border text-sm font-bold transition-all cursor-pointer ${th('bg-blue-500/20 border-blue-500/30 text-blue-400 hover:bg-blue-500/30', 'bg-blue-50 border-blue-200 text-blue-700 hover:bg-blue-100')} flex items-center justify-center gap-2`}>
                  <DownloadCloud size={16} /> Import Data
                  <input type="file" accept=".json" onChange={importData} className="hidden" />
                </label>
              </div>
              <p className={`text-[10px] mt-2 ${th('text-slate-500', 'text-slate-400')}`}>Backup your stats, history & teams. Import to restore on new devices.</p>
            </div>

            <button onClick={goToSquads} className="w-full mt-6 py-4 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white rounded-xl font-bold text-lg shadow-lg shadow-blue-600/20 active:scale-95 transition-all flex justify-center items-center gap-2">
              {setup.directTarget && parseInt(setup.directTarget) > 0 ? 'Start Run Chase' : 'Next: Playing XI'} <ChevronRight size={20} />
            </button>
          </div>
        </div>
      </div>
    );
  }

  // --- SQUAD SETUP SCREEN ---
  if (phase === 'squads') {
    const updateSquad = (team, index, name) => {
      const newSquad = [...setup[team]];
      newSquad[index] = name;
      setSetup({...setup, [team]: newSquad});
    };

    return (
      <div className={`min-h-screen ${th('bg-[#0b0f19] text-slate-200', 'bg-slate-50 text-slate-800')} p-4 sm:p-6 transition-colors`}>
        <div className="max-w-4xl mx-auto flex flex-col h-full">
          <div className="flex items-center justify-between mb-6">
            <button onClick={() => setPhase('setup')} className={`flex items-center gap-2 px-4 py-2 rounded-xl font-bold transition-all ${th('bg-white/10 hover:bg-white/20 text-white', 'bg-white hover:bg-slate-100 text-slate-800 shadow-sm')}`}>
              <ArrowLeft size={18} /> Back
            </button>
            <div className="text-right">
              <h1 className={`text-2xl font-black ${th('text-white', 'text-slate-900')}`}>Playing XI</h1>
              <p className={`text-sm ${th('text-slate-400', 'text-slate-500')}`}>These squads will auto-save</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
             {/* Home Squad */}
             <div className={`${th('bg-white/[0.03] border-white/10', 'bg-white border-slate-200')} border rounded-3xl p-5 shadow-sm`}>
               <h3 className="font-black text-blue-500 mb-4 flex items-center gap-2 border-b pb-3 border-blue-500/20"><Users size={18}/> {setup.homeTeam}</h3>
               <div className="space-y-2">
                 {setup.homeSquad.map((player, idx) => (
                    <div key={`h-${idx}`} className="flex items-center gap-3">
                      <span className={`w-5 text-right text-xs font-bold ${th('text-slate-500', 'text-slate-400')}`}>{idx+1}</span>
                      <input value={player} onChange={(e) => updateSquad('homeSquad', idx, e.target.value)}
                        className={`flex-1 ${th('bg-black/20 border-white/5 text-white', 'bg-slate-50 border-slate-200 text-slate-900')} border rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-500`} />
                    </div>
                 ))}
               </div>
             </div>

             {/* Away Squad */}
             <div className={`${th('bg-white/[0.03] border-white/10', 'bg-white border-slate-200')} border rounded-3xl p-5 shadow-sm`}>
               <h3 className="font-black text-indigo-500 mb-4 flex items-center gap-2 border-b pb-3 border-indigo-500/20"><Users size={18}/> {setup.awayTeam}</h3>
               <div className="space-y-2">
                 {setup.awaySquad.map((player, idx) => (
                    <div key={`a-${idx}`} className="flex items-center gap-3">
                      <span className={`w-5 text-right text-xs font-bold ${th('text-slate-500', 'text-slate-400')}`}>{idx+1}</span>
                      <input value={player} onChange={(e) => updateSquad('awaySquad', idx, e.target.value)}
                        className={`flex-1 ${th('bg-black/20 border-white/5 text-white', 'bg-slate-50 border-slate-200 text-slate-900')} border rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-indigo-500`} />
                    </div>
                 ))}
               </div>
             </div>
          </div>

          <button onClick={startMatch} className="w-full max-w-md mx-auto py-4 bg-gradient-to-r from-emerald-500 to-emerald-600 hover:from-emerald-400 hover:to-emerald-500 text-white rounded-xl font-bold text-lg shadow-lg shadow-emerald-500/20 active:scale-95 transition-all flex justify-center items-center gap-2">
             <PlayCircle size={20} /> Play Ball
          </button>
        </div>
      </div>
    );
  }

  // MATCH SUMMARY SCREEN
  if (phase === 'match_over') {
    return (
      <div className={`min-h-screen ${th('bg-[#0b0f19] text-slate-200', 'bg-slate-50 text-slate-800')} p-4 flex items-center justify-center`}>
        <div className={`w-full max-w-2xl ${th('bg-white/[0.03] border-white/10', 'bg-white border-slate-200 shadow-xl')} border rounded-3xl p-6 sm:p-10 text-center`}>
          
          <div className="w-16 h-16 bg-yellow-500/20 text-yellow-500 rounded-full flex items-center justify-center mx-auto mb-4">
            <Trophy size={32} />
          </div>

          <h1 className={`text-4xl font-black mb-2 ${th('text-white', 'text-slate-900')}`}>Match Summary</h1>
          <p className="text-xl font-bold text-emerald-500 mb-8">{getMatchResultText(game)}</p>

          <div className="flex flex-col gap-4 mb-8">
            {/* 1st Innings */}
            <div className={`p-5 rounded-2xl border ${th('bg-black/20 border-white/5', 'bg-slate-50 border-slate-200')}`}>
              <h3 className={`text-sm font-bold uppercase tracking-wider mb-2 text-left ${th('text-slate-400', 'text-slate-500')}`}>1st Innings</h3>
              <div className="flex justify-between items-center">
                <span className={`text-lg font-semibold ${th('text-white', 'text-slate-800')}`}>{firstInningsData?.battingTeam}</span>
                <span className={`text-2xl font-black ${th('text-white', 'text-slate-900')}`}>{firstInningsData?.score}/{firstInningsData?.wickets} <span className="text-sm font-medium text-slate-500">({formatOvers(firstInningsData?.balls)})</span></span>
              </div>
            </div>

            {/* 2nd Innings */}
            <div className={`p-5 rounded-2xl border ${th('bg-black/20 border-white/5', 'bg-slate-50 border-slate-200')}`}>
              <h3 className={`text-sm font-bold uppercase tracking-wider mb-2 text-left ${th('text-slate-400', 'text-slate-500')}`}>2nd Innings</h3>
              <div className="flex justify-between items-center">
                <span className={`text-lg font-semibold ${th('text-white', 'text-slate-800')}`}>{game.battingTeam}</span>
                <span className={`text-2xl font-black ${th('text-white', 'text-slate-900')}`}>{game.score}/{game.wickets} <span className="text-sm font-medium text-slate-500">({formatOvers(game.balls)})</span></span>
              </div>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-4">
            <button onClick={downloadScorecardPDF} 
              className="flex-1 py-4 bg-emerald-600 text-white rounded-xl font-bold hover:bg-emerald-500 transition-all flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20 active:scale-95">
              <Table size={20} /> Download Scorecard (PDF)
            </button>
            <button onClick={() => { setPhase('setup'); }} 
              className={`flex-1 py-4 rounded-xl font-bold transition-all border active:scale-95 ${th('bg-white/10 text-white hover:bg-white/20 border-white/10', 'bg-white text-slate-800 hover:bg-slate-100 border-slate-300 shadow-sm')}`}>
              New Match
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`min-h-screen ${th('bg-[#0b0f19] text-slate-200', 'bg-slate-50 text-slate-800')} font-sans p-2 sm:p-4 flex justify-center selection:bg-blue-500/30 overflow-x-hidden transition-colors`}>
      {/* Background Decor */}
      {isDark && (
        <>
          <div className="fixed top-[-10%] left-[-10%] w-[50%] h-[50%] bg-blue-600/10 rounded-full blur-[120px] pointer-events-none" />
          <div className="fixed bottom-[-10%] right-[-10%] w-[50%] h-[50%] bg-emerald-600/10 rounded-full blur-[120px] pointer-events-none" />
        </>
      )}

      {/* Global Milestone Toast */}
      {milestone && (
        <div className="fixed top-12 left-1/2 -translate-x-1/2 bg-yellow-400 text-yellow-900 px-6 py-3 rounded-full font-black text-lg sm:text-xl shadow-[0_0_40px_rgba(250,204,21,0.6)] z-50 animate-bounce flex items-center gap-3">
          <Award size={24} /> {milestone.name} reaches {milestone.runs}!
        </div>
      )}

      {/* General Toast */}
      {toast && (
        <div className="fixed bottom-32 left-1/2 -translate-x-1/2 bg-slate-900 text-white px-5 py-2.5 rounded-xl font-bold text-sm shadow-xl z-50 animate-fade-in-up">
          {toast}
        </div>
      )}

      <div className="w-full max-w-2xl flex flex-col h-full gap-4 relative z-10 pb-[440px] sm:pb-96">
        
        {/* HEADER */}
        <header className={`${th('bg-white/[0.03] border-white/10', 'bg-white border-slate-200 shadow-sm')} border rounded-2xl p-4 flex justify-between items-center transition-colors`}>
          <div className="flex flex-col">
            <div className="flex items-center gap-2 mb-1">
              <span className="text-blue-500 text-xs font-bold uppercase tracking-wider">Innings {game.innings}</span>
              <button onClick={() => setIsDark(!isDark)} className={`ml-2 p-1 rounded-md ${th('text-yellow-400 hover:bg-white/10', 'text-slate-500 hover:bg-slate-100')} transition-all`}>
                {isDark ? <Sun size={14} /> : <Moon size={14} />}
              </button>
            </div>
            <span className={`${th('text-white', 'text-slate-900')} font-bold truncate max-w-[200px] sm:max-w-[300px]`}>
              {game.battingTeam} <span className="text-slate-400 font-normal px-1">vs</span> {game.bowlingTeam}
            </span>
          </div>
          
          <div className="flex items-center gap-3">
            <button onClick={handleShare} className={`p-2 rounded-xl transition-all ${th('bg-blue-500/20 text-blue-400 hover:bg-blue-500/30', 'bg-blue-50 text-blue-600 hover:bg-blue-100')}`}>
              <Share2 size={18} />
            </button>
            {game.target && (
              <div className={`text-right ${th('bg-white/5 border-white/5', 'bg-slate-50 border-slate-200')} px-3 py-1.5 rounded-lg border`}>
                <span className="block text-[10px] text-slate-400 uppercase tracking-widest">Target</span>
                <span className={`font-black ${th('text-white', 'text-slate-900')}`}>{game.target}</span>
              </div>
            )}
          </div>
        </header>

        {/* MAIN SCORE */}
        <div className={`${th('bg-gradient-to-br from-white/[0.08] to-transparent border-white/10 shadow-2xl', 'bg-white border-slate-200 shadow-md')} border rounded-3xl p-5 sm:p-6 relative overflow-hidden transition-colors`}>
          <div className="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-blue-500 to-indigo-600" />
          
          <div className="flex justify-between items-start">
            <div>
              <span className="text-slate-400 font-medium mb-1 uppercase tracking-wider text-xs block">Score</span>
              <div className="flex items-baseline gap-2">
                <span className={`text-6xl sm:text-7xl font-black tracking-tighter ${th('text-white', 'text-slate-900')}`}>
                  {game.score}
                </span>
                <span className="text-3xl sm:text-4xl font-bold text-slate-500">
                  /{game.wickets}
                </span>
              </div>
              <span className={`${th('bg-white/10 text-slate-300', 'bg-slate-100 text-slate-700')} text-sm sm:text-base font-medium mt-2 inline-block px-3 py-1.5 rounded-full`}>
                Overs: <strong className={th('text-white', 'text-slate-900')}>{formatOvers(game.balls)}</strong> <span className="text-slate-400 text-xs">({setup.overs})</span>
              </span>
            </div>

            <div className="text-right flex flex-col items-end gap-2">
              <div className={`${th('bg-black/20 border-white/5', 'bg-slate-50 border-slate-200')} rounded-xl p-2.5 sm:p-3 border min-w-[80px] sm:min-w-[90px]`}>
                <span className="text-slate-400 text-[10px] sm:text-xs block mb-1">CRR</span>
                <span className={`text-lg sm:text-xl font-bold ${th('text-white', 'text-slate-800')}`}>{getCRR()}</span>
              </div>
              {game.innings === 2 && (
                <div className={`${th('bg-black/20 border-white/5', 'bg-slate-50 border-slate-200')} rounded-xl p-2.5 sm:p-3 border min-w-[80px] sm:min-w-[90px]`}>
                  <span className="text-slate-400 text-[10px] sm:text-xs block mb-1">REQ</span>
                  <span className="text-lg sm:text-xl font-bold text-emerald-500">{getRRR()}</span>
                </div>
              )}
            </div>
          </div>

          {/* Target Equation Banner */}
          {game.innings === 2 && game.target && (
            <div className={`mt-5 sm:mt-6 pt-4 border-t ${th('border-white/10', 'border-slate-200')}`}>
               <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 sm:p-4 rounded-xl ${th('bg-blue-500/10 border border-blue-500/20 text-blue-100', 'bg-blue-50 border border-blue-200 text-blue-900')} shadow-inner`}>
                 <span className="font-medium text-sm sm:text-base text-center sm:text-left">
                   {game.battingTeam} need <strong className={`text-lg sm:text-xl font-black ${th('text-blue-400', 'text-blue-700')}`}>{Math.max(0, game.target - game.score)}</strong> runs in <strong className={`text-lg sm:text-xl font-black ${th('text-blue-400', 'text-blue-700')}`}>{Math.max(0, (setup.overs * 6) - game.balls)}</strong> balls
                 </span>
                 <span className={`text-xs sm:text-sm font-bold px-3 py-1.5 rounded-lg w-full sm:w-auto text-center ${th('bg-blue-500/20 text-blue-300', 'bg-blue-200 text-blue-800')}`}>
                   Req RR: {getRRR()}
                 </span>
               </div>
               
               {/* Run Rate Chart embedded here */}
               <RunRateChart history={game.runRateHistory} totalOvers={setup.overs} isDark={isDark} />
            </div>
          )}
        </div>

        {/* PLAYERS */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {/* Batters */}
          <div className={`${th('bg-white/[0.03] border-white/10', 'bg-white border-slate-200 shadow-sm')} border rounded-2xl p-4 transition-colors`}>
            <div className={`flex justify-between items-center text-[10px] sm:text-xs text-slate-500 uppercase tracking-widest mb-3 pb-2 border-b ${th('border-white/10', 'border-slate-200')}`}>
              <div className="flex items-center gap-2 sm:gap-4">
                <span>Batters</span>
                <button onClick={() => { setScorecardTab(game.innings); setShowScorecard(true); }} className={`flex items-center gap-1 font-bold ${th('text-blue-400 hover:text-blue-300', 'text-blue-600 hover:text-blue-500')} transition-colors`}>
                  <BarChart2 size={12} /> Scorecard
                </button>
              </div>
              <div className="flex justify-end gap-2 sm:gap-3 text-right">
                <span className="w-5 sm:w-6 text-right">R</span>
                <span className="w-5 sm:w-6 text-right">B</span>
                <span className="w-4 sm:w-6 text-right hidden sm:block">4s</span>
                <span className="w-4 sm:w-6 text-right hidden sm:block">6s</span>
                <span className="w-8 sm:w-10 text-right hidden sm:block">SR</span>
              </div>
            </div>
            
            <div className="space-y-3">
              {[game.striker, game.nonStriker].map((batter, idx) => {
                const isStriker = idx === 0;
                const batterKey = isStriker ? 'striker' : 'nonStriker';
                return (
                  <div key={idx} className={`flex justify-between items-center ${isStriker ? 'opacity-100' : 'opacity-50 grayscale-[50%]'}`}>
                    <div className="flex items-center gap-2 overflow-hidden pr-2">
                      {isStriker && <span className="w-2 h-2 rounded-full bg-blue-500 shadow-[0_0_8px_rgba(59,130,246,0.8)] shrink-0" />}
                      {!isStriker && <span className="w-2 h-2 rounded-full bg-transparent shrink-0" />}
                      <span onClick={() => setEditModal({ isOpen: true, type: batterKey, value: batter.name })} className={`font-semibold text-sm sm:text-base cursor-pointer truncate group ${th('text-white hover:text-blue-400', 'text-slate-800 hover:text-blue-600')} transition-colors flex items-center gap-1`}>
                        <span className="truncate max-w-[90px] sm:max-w-none">{batter.name}</span> <Edit3 size={12} className="opacity-0 group-hover:opacity-100 shrink-0" />
                      </span>
                      <button onClick={() => setRetireModal(batterKey)} className={`p-1 rounded-md transition-colors shrink-0 ${th('text-slate-500 hover:bg-white/10 hover:text-red-400', 'text-slate-400 hover:bg-slate-100 hover:text-red-500')}`} title="Retire">
                        <LogOut size={12} />
                      </button>
                    </div>
                    <div className="flex justify-end gap-2 sm:gap-3 text-sm sm:text-base items-center">
                      <span className={`font-bold w-5 sm:w-6 text-right ${th('text-white', 'text-slate-900')}`}>{batter.runs}</span>
                      <span className="text-slate-400 w-5 sm:w-6 text-right">{batter.balls}</span>
                      <span className="text-slate-400 w-4 sm:w-6 text-right hidden sm:block">{batter.fours}</span>
                      <span className="text-slate-400 w-4 sm:w-6 text-right hidden sm:block">{batter.sixes}</span>
                      <span className="text-slate-500 w-8 sm:w-10 text-right text-[10px] sm:text-sm hidden sm:block">{getStrikeRate(batter.runs, batter.balls)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
            {/* Partnership */}
            <div className={`mt-3 pt-3 border-t text-xs font-semibold ${th('border-white/5 text-slate-400', 'border-slate-100 text-slate-500')} flex justify-between`}>
              <span>Partnership: <span className={th('text-slate-300', 'text-slate-700')}>{game.partnership.runs}</span> runs</span>
              <span>{game.partnership.balls} balls</span>
            </div>
          </div>

          {/* Bowler */}
          <div className={`${th('bg-white/[0.03] border-white/10', 'bg-white border-slate-200 shadow-sm')} border rounded-2xl p-4 transition-colors`}>
            <div className={`flex justify-between items-center text-[10px] sm:text-xs text-slate-500 uppercase tracking-widest mb-3 pb-2 border-b ${th('border-white/10', 'border-slate-200')}`}>
              <span>Bowler</span>
              <div className="flex justify-end gap-2 sm:gap-3 text-right">
                <span className="w-6 sm:w-8 text-right">O</span>
                <span className="w-6 sm:w-8 text-right">R</span>
                <span className="w-6 sm:w-8 text-right">W</span>
              </div>
            </div>
            <div className="flex justify-between items-center">
              <div className="flex items-center gap-2 cursor-pointer group py-1 overflow-hidden pr-2" onClick={() => setEditModal({ isOpen: true, type: 'bowler', value: game.bowler.name })}>
                <span className="w-2 h-2 rounded-full bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.8)] shrink-0" />
                <span className={`font-semibold text-sm sm:text-base truncate ${th('text-white group-hover:text-red-400', 'text-slate-800 group-hover:text-red-600')} transition-colors flex items-center gap-1`}>
                  <span className="truncate max-w-[120px] sm:max-w-none">{game.bowler.name}</span> <Edit3 size={12} className="opacity-0 group-hover:opacity-100 shrink-0" />
                </span>
              </div>
              <div className="flex justify-end gap-2 sm:gap-3 text-sm sm:text-base items-center">
                <span className="text-slate-500 w-6 sm:w-8 text-right">{game.bowler.overs.toFixed(1)}</span>
                <span className="text-slate-500 w-6 sm:w-8 text-right">{game.bowler.runs}</span>
                <span className={`font-bold w-6 sm:w-8 text-right ${th('text-white', 'text-slate-900')}`}>{game.bowler.wickets}</span>
              </div>
            </div>

            {/* Current Over Timeline */}
            <div className={`mt-4 pt-3 border-t ${th('border-white/5', 'border-slate-100')}`}>
              <span className="text-[10px] sm:text-xs text-slate-500 uppercase tracking-widest block mb-2">This Over</span>
              <div className="flex flex-wrap gap-1.5 min-h-[32px]">
                {game.thisOver.length === 0 && <span className="text-slate-400 text-xs italic">Waiting for first ball...</span>}
                {game.thisOver.map((ball, i) => (
                  <span key={i} className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shadow-sm
                    ${ball.includes('W') && !ball.includes('Wd') ? 'bg-red-500 text-white' : 
                      ball.includes('4') || ball.includes('6') ? 'bg-emerald-500 text-white' : 
                      ball === '0' ? th('bg-slate-700 text-slate-300', 'bg-slate-200 text-slate-600') : 
                      th('bg-white/10 text-white border border-white/20', 'bg-slate-50 text-slate-800 border border-slate-300')}
                  `}>
                    {ball}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* --- SCORING KEYPAD (FIXED BOTTOM) --- */}
      <div className={`fixed bottom-0 left-0 w-full ${th('bg-[#0b0f19]/95 border-t border-white/10 shadow-[0_-10px_40px_rgba(0,0,0,0.5)]', 'bg-white/95 border-t border-slate-200 shadow-[0_-10px_40px_rgba(0,0,0,0.05)]')} backdrop-blur-xl p-3 sm:p-5 pb-6 sm:pb-8 z-40 transition-colors`}>
        <div className="max-w-2xl mx-auto flex flex-col gap-3 sm:gap-4">
          
          {/* Extras & Wicket Toolbar */}
          <div className="flex gap-2">
            {['wd', 'nb', 'b', 'lb'].map((extra) => (
              <button key={extra} onClick={() => setActiveExtra(activeExtra === extra ? null : extra)}
                className={`flex-1 py-3 sm:py-2.5 rounded-lg text-[10px] sm:text-sm font-bold uppercase tracking-wider transition-all border active:scale-95 ${
                  activeExtra === extra 
                    ? 'bg-indigo-600 text-white border-indigo-500 shadow-md shadow-indigo-500/30' 
                    : th('bg-white/5 text-slate-400 border-white/10 hover:bg-white/10', 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200')
                }`}
              >
                {extra}
              </button>
            ))}
            <button onClick={() => setIsWicket(!isWicket)}
              className={`flex-[1.5] py-3 sm:py-2.5 rounded-lg text-[11px] sm:text-sm font-bold uppercase tracking-wider transition-all border flex items-center justify-center gap-1 active:scale-95 ${
                isWicket 
                  ? 'bg-red-600 text-white border-red-500 shadow-md shadow-red-500/30' 
                  : th('bg-red-500/10 text-red-400 border-red-500/20 hover:bg-red-500/20', 'bg-red-50 text-red-600 border-red-200 hover:bg-red-100')
              }`}
            >
              <Activity size={14} /> WICKET
            </button>
          </div>

          <div className="flex gap-2 justify-between">
            <button onClick={handleSwapStrike}
              className={`px-4 sm:px-5 py-2.5 rounded-lg border text-xs sm:text-sm font-bold uppercase flex items-center gap-1.5 transition-all active:scale-95 ${
                th('bg-blue-500/10 text-blue-400 border-blue-500/20 hover:bg-blue-500/20', 'bg-blue-50 text-blue-600 border-blue-200 hover:bg-blue-100')
              }`}
            >
              <ArrowRightLeft size={16} /> Swap Strike
            </button>
            <button onClick={handleUndo} disabled={history.length === 0}
              className={`px-4 sm:px-5 py-2.5 rounded-lg border text-xs sm:text-sm font-bold uppercase flex items-center gap-1.5 transition-all active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed ${
                th('bg-orange-500/10 text-orange-400 border-orange-500/20 hover:bg-orange-500/20', 'bg-orange-50 text-orange-600 border-orange-200 hover:bg-orange-100')
              }`}
            >
              <RotateCcw size={16} /> Undo
            </button>
          </div>

          {/* Helper Text */}
          {(activeExtra || isWicket) && (
            <div className="text-center text-xs sm:text-sm text-indigo-500 font-semibold mt-1 animate-pulse flex items-center justify-center gap-1.5">
              <Info size={14} /> 
              Select runs scored {activeExtra && `off the ${activeExtra.toUpperCase()}`}
              {isWicket && activeExtra && ' and '}
              {isWicket && 'with the Wicket '}
              (Click 0 if none)
            </div>
          )}

          {/* Runs Pad */}
          <div className="grid grid-cols-4 sm:grid-cols-7 gap-2 sm:gap-3">
            {[0, 1, 2, 3, 4, 5, 6].map(run => (
              <button key={run} onClick={() => handleScoreInput(run)}
                className={`py-4 sm:py-5 rounded-xl text-xl sm:text-2xl font-bold transition-all active:scale-95 border ${
                  run === 4 ? th('bg-blue-600/20 border-blue-500/30 text-blue-400', 'bg-blue-50 border-blue-200 text-blue-700 shadow-sm') :
                  run === 6 ? th('bg-emerald-600/20 border-emerald-500/30 text-emerald-400', 'bg-emerald-50 border-emerald-200 text-emerald-700 shadow-sm') :
                  th('bg-white/10 hover:bg-white/20 border-white/10 text-white', 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-800 shadow-sm')
                }`}
              >
                {run}
              </button>
            ))}
          </div>

        </div>
      </div>

      {/* --- MODALS --- */}

      {/* Wicket Details Modal */}
      {pendingWicket && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className={`${th('bg-[#1a1f2e] border-white/10', 'bg-white border-slate-200')} border p-6 rounded-3xl w-full max-w-sm shadow-2xl`}>
            <h3 className={`text-xl font-black mb-4 ${th('text-white', 'text-slate-900')}`}>Dismissal Details</h3>
            
            <div className="mb-4">
              <label className={`block text-xs font-bold uppercase tracking-wider mb-2 ${th('text-slate-400', 'text-slate-500')}`}>How Out?</label>
              <select id="wktType" className={`w-full ${th('bg-black/30 border-white/10 text-white', 'bg-slate-50 border-slate-300 text-slate-900')} border rounded-xl px-4 py-3 focus:outline-none focus:border-red-500`}>
                <option value="Bowled">Bowled</option>
                <option value="Caught">Caught</option>
                <option value="LBW">LBW</option>
                <option value="Run Out">Run Out</option>
                <option value="Stumped">Stumped</option>
                <option value="Hit Wicket">Hit Wicket</option>
                <option value="Obstructing Field">Obstructing Field</option>
              </select>
            </div>

            <div className="mb-6">
              <label className={`block text-xs font-bold uppercase tracking-wider mb-2 ${th('text-slate-400', 'text-slate-500')}`}>Fielder (Optional)</label>
              <input type="text" id="wktFielder" placeholder="E.g., Kohli" className={`w-full ${th('bg-black/30 border-white/10 text-white', 'bg-slate-50 border-slate-300 text-slate-900')} border rounded-xl px-4 py-3 focus:outline-none focus:border-red-500`} />
            </div>

            <div className="flex gap-3">
              <button onClick={() => setPendingWicket(null)} className={`flex-1 py-3 rounded-xl font-bold transition-colors ${th('bg-white/5 text-slate-300 hover:bg-white/10', 'bg-slate-100 text-slate-700 hover:bg-slate-200')}`}>Cancel</button>
              <button onClick={() => {
                const type = document.getElementById('wktType').value;
                const fielder = document.getElementById('wktFielder').value;
                executeScore(pendingWicket.runs, pendingWicket.activeExtra, true, { type, fielder });
              }} className="flex-1 py-3 rounded-xl bg-red-600 text-white font-bold shadow-lg shadow-red-500/20 hover:bg-red-500 transition-colors">Confirm Out</button>
            </div>
          </div>
        </div>
      )}

      {/* Retire Modal */}
      {retireModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className={`${th('bg-[#1a1f2e] border-white/10', 'bg-white border-slate-200')} border p-6 rounded-3xl w-full max-w-sm shadow-2xl text-center`}>
            <h3 className={`text-xl font-black mb-2 ${th('text-white', 'text-slate-900')}`}>Retire Batter</h3>
            <p className={`mb-6 text-sm ${th('text-slate-400', 'text-slate-500')}`}>Are they retiring hurt (not a wicket) or retiring out (counts as wicket)?</p>
            
            <div className="flex flex-col gap-3">
              <button onClick={() => handleRetire('Hurt')} className={`w-full py-4 rounded-xl font-bold flex justify-center items-center gap-2 transition-all border ${th('bg-blue-600/20 border-blue-500/30 text-blue-400 hover:bg-blue-600/30', 'bg-blue-50 border-blue-200 text-blue-700 hover:bg-blue-100')}`}>Retire Hurt (Not Out)</button>
              <button onClick={() => handleRetire('Out')} className={`w-full py-4 rounded-xl font-bold flex justify-center items-center gap-2 transition-all border ${th('bg-red-600/20 border-red-500/30 text-red-400 hover:bg-red-600/30', 'bg-red-50 border-red-200 text-red-700 hover:bg-red-100')}`}>Retire Out (Wicket)</button>
              <button onClick={() => setRetireModal(null)} className={`w-full py-3 mt-2 rounded-xl font-bold transition-colors ${th('bg-white/5 text-slate-300 hover:bg-white/10', 'bg-slate-100 text-slate-700 hover:bg-slate-200')}`}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      {/* Full Scorecard Modal */}
      {showScorecard && game && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex flex-col items-center justify-center z-50 p-4">
          <div className={`${th('bg-[#1a1f2e] border-white/10', 'bg-white border-slate-200 shadow-xl')} border p-4 sm:p-6 rounded-3xl w-full max-w-lg shadow-2xl h-[85vh] flex flex-col transition-colors`}>
            <div className="flex justify-between items-center mb-4 shrink-0">
              <h3 className={`text-xl font-black ${th('text-white', 'text-slate-900')}`}>Match Center</h3>
              <button onClick={() => setShowScorecard(false)} className={`p-2 rounded-full transition-colors ${th('bg-white/5 hover:bg-white/10 text-white', 'bg-slate-100 hover:bg-slate-200 text-slate-800')}`}><X size={20}/></button>
            </div>

            {/* Innings Tabs */}
            <div className={`flex gap-1 mb-4 p-1 rounded-xl shrink-0 ${th('bg-black/40', 'bg-slate-100')}`}>
                <button onClick={() => setScorecardTab(1)} className={`flex-1 py-2 text-xs sm:text-sm font-bold rounded-lg transition-all ${scorecardTab === 1 ? th('bg-white/20 text-white shadow-sm', 'bg-white text-slate-900 shadow-sm border border-slate-200') : th('text-slate-400 hover:text-slate-300', 'text-slate-500 hover:text-slate-700')}`}>
                  1st Inn
                </button>
                {firstInningsData && (
                  <button onClick={() => setScorecardTab(2)} className={`flex-1 py-2 text-xs sm:text-sm font-bold rounded-lg transition-all ${scorecardTab === 2 ? th('bg-white/20 text-white shadow-sm', 'bg-white text-slate-900 shadow-sm border border-slate-200') : th('text-slate-400 hover:text-slate-300', 'text-slate-500 hover:text-slate-700')}`}>
                    2nd Inn
                  </button>
                )}
                <button onClick={() => setScorecardTab('timeline')} className={`flex-1 flex items-center justify-center gap-1 py-2 text-xs sm:text-sm font-bold rounded-lg transition-all ${scorecardTab === 'timeline' ? th('bg-white/20 text-white shadow-sm', 'bg-white text-slate-900 shadow-sm border border-slate-200') : th('text-slate-400 hover:text-slate-300', 'text-slate-500 hover:text-slate-700')}`}>
                  <List size={14} /> Timeline
                </button>
            </div>

            {(() => {
              if (scorecardTab === 'timeline') {
                return (
                  <div className="overflow-y-auto flex-1 pr-2 space-y-2" style={{ scrollbarWidth: 'thin' }}>
                    {game.timeline.length === 0 && <div className={`text-center py-10 italic ${th('text-slate-500', 'text-slate-400')}`}>No balls bowled yet.</div>}
                    {game.timeline.map((log, idx) => (
                      <div key={idx} className={`p-3 rounded-xl border text-sm ${log.includes('WICKET') ? th('bg-red-500/10 border-red-500/20 text-red-400', 'bg-red-50 border-red-200 text-red-700 font-medium') : log.includes('Retired') ? th('bg-blue-500/10 border-blue-500/20 text-blue-400', 'bg-blue-50 border-blue-200 text-blue-700') : th('bg-white/5 border-white/5 text-slate-300', 'bg-slate-50 border-slate-200 text-slate-700')}`}>
                        {log}
                      </div>
                    ))}
                  </div>
                );
              }

              const activeData = scorecardTab === 1 ? (firstInningsData || game) : game;
              if (!activeData) return null;

              return (
                <div className="overflow-y-auto flex-1 pr-2 pb-4 space-y-6" style={{ scrollbarWidth: 'thin' }}>
                  
                  {/* Team Header */}
                  <div className="flex justify-between items-end border-b pb-2 mb-2 border-slate-500/20 shrink-0">
                    <div>
                      <span className="text-xs text-blue-500 font-bold uppercase tracking-wider block mb-1">Innings {activeData.innings}</span>
                      <span className={`text-lg font-bold ${th('text-white', 'text-slate-900')}`}>{activeData.battingTeam}</span>
                    </div>
                    <div className="text-right">
                      <span className={`text-2xl font-black ${th('text-white', 'text-slate-900')}`}>{activeData.score}/{activeData.wickets}</span>
                      <span className="text-sm text-slate-500 block">({formatOvers(activeData.balls)} overs)</span>
                    </div>
                  </div>

                  {/* Batting Section */}
                  <div>
                    <div className={`flex justify-between items-center text-[10px] sm:text-xs font-bold uppercase tracking-widest mb-3 pb-2 border-b ${th('border-white/10 text-slate-500', 'border-slate-200 text-slate-500')}`}>
                      <span className="flex-1">Batter</span>
                      <div className="flex justify-end gap-2 sm:gap-3 text-right w-40 sm:w-48">
                        <span className="w-5 sm:w-6 text-right">R</span>
                        <span className="w-5 sm:w-6 text-right">B</span>
                        <span className="w-4 sm:w-6 text-right">4s</span>
                        <span className="w-4 sm:w-6 text-right">6s</span>
                        <span className="w-8 sm:w-10 text-right">SR</span>
                      </div>
                    </div>

                    <div className="space-y-4 mt-2">
                      {/* Out Batters */}
                      {activeData.outBatters.map((batter, idx) => (
                        <div key={`out-${idx}`} className={`flex justify-between items-center opacity-70`}>
                           <div className="flex-1 pr-2 overflow-hidden">
                             <span className={`font-semibold text-sm sm:text-base truncate block ${th('text-white', 'text-slate-800')}`}>{batter.name}</span>
                             <span className={`block text-[10px] sm:text-[11px] font-semibold tracking-wide mt-0.5 truncate ${batter.dismissal.includes('Hurt') ? 'text-blue-500' : 'text-red-500'}`}>{batter.dismissal || 'Out'}</span>
                           </div>
                           <div className="flex justify-end gap-2 sm:gap-3 text-sm sm:text-base items-center w-40 sm:w-48">
                              <span className={`font-black w-5 sm:w-6 text-right ${th('text-white', 'text-slate-900')}`}>{batter.runs}</span>
                              <span className="text-slate-400 w-5 sm:w-6 text-right">{batter.balls}</span>
                              <span className="text-slate-400 w-4 sm:w-6 text-right">{batter.fours}</span>
                              <span className="text-slate-400 w-4 sm:w-6 text-right">{batter.sixes}</span>
                              <span className="text-slate-500 w-8 sm:w-10 text-[10px] sm:text-sm text-right">{getStrikeRate(batter.runs, batter.balls)}</span>
                           </div>
                        </div>
                      ))}

                      {/* Current Batters */}
                      {[activeData.striker, activeData.nonStriker].map((batter, idx) => (
                        <div key={`active-${idx}`} className={`flex justify-between items-center`}>
                           <div className="flex-1 pr-2 overflow-hidden">
                             <div className="flex items-center gap-1.5">
                               {idx === 0 && <span className="w-1.5 h-1.5 rounded-full bg-blue-500 shadow-[0_0_8px_rgba(59,130,246,0.8)] shrink-0"></span>}
                               <span className={`font-semibold text-sm sm:text-base truncate block ${th('text-white', 'text-slate-900')}`}>{batter.name}</span>
                             </div>
                             <span className="block text-[10px] sm:text-[11px] text-emerald-500 font-bold uppercase tracking-widest mt-0.5">Not Out</span>
                           </div>
                           <div className="flex justify-end gap-2 sm:gap-3 text-sm sm:text-base items-center w-40 sm:w-48">
                              <span className={`font-black w-5 sm:w-6 text-right ${th('text-white', 'text-slate-900')}`}>{batter.runs}</span>
                              <span className="text-slate-500 w-5 sm:w-6 text-right font-medium">{batter.balls}</span>
                              <span className="text-slate-500 w-4 sm:w-6 text-right font-medium">{batter.fours}</span>
                              <span className="text-slate-500 w-4 sm:w-6 text-right font-medium">{batter.sixes}</span>
                              <span className="text-slate-500 w-8 sm:w-10 text-[10px] sm:text-sm text-right">{getStrikeRate(batter.runs, batter.balls)}</span>
                           </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Fall of Wickets */}
                  {activeData.fow.length > 0 && (
                     <div className={`mt-4 pt-3 border-t text-xs ${th('border-white/5 text-slate-400', 'border-slate-200 text-slate-500')}`}>
                        <span className="font-bold uppercase tracking-wider block mb-2">Fall of Wickets</span>
                        <div className="flex flex-wrap gap-x-3 gap-y-1">
                          {activeData.fow.map((w, idx) => (
                            <span key={idx}>{w.score}-{w.wickets} <span className="opacity-60">({w.batter}, {w.over})</span></span>
                          ))}
                        </div>
                     </div>
                  )}

                  {/* Bowling Section */}
                  <div className="pt-2">
                    <div className={`flex justify-between items-center text-[10px] sm:text-xs font-bold uppercase tracking-widest mb-3 pb-2 border-b ${th('border-white/10 text-slate-500', 'border-slate-200 text-slate-500')}`}>
                      <span className="flex-1">Bowler</span>
                      <div className="flex justify-end gap-2 sm:gap-3 text-right">
                        <span className="w-6 sm:w-8 text-right">O</span>
                        <span className="w-6 sm:w-8 text-right">R</span>
                        <span className="w-6 sm:w-8 text-right">W</span>
                        <span className="w-8 sm:w-10 text-right">ECO</span>
                      </div>
                    </div>

                    <div className="space-y-4 mt-2">
                      {activeData.bowlers.map((bowler, idx) => {
                        const eco = bowler.balls > 0 ? ((bowler.runs / bowler.balls) * 6).toFixed(1) : '0.0';
                        return (
                          <div key={`bowl-${idx}`} className={`flex justify-between items-center`}>
                             <div className="flex-1 pr-2 overflow-hidden">
                               <span className={`font-semibold text-sm sm:text-base truncate block ${th('text-white', 'text-slate-800')}`}>{bowler.name}</span>
                             </div>
                             <div className="flex justify-end gap-2 sm:gap-3 text-sm sm:text-base items-center">
                                <span className="text-slate-400 w-6 sm:w-8 text-right font-medium">{bowler.overs.toFixed(1)}</span>
                                <span className="text-slate-400 w-6 sm:w-8 text-right font-medium">{bowler.runs}</span>
                                <span className={`font-black w-6 sm:w-8 text-right ${th('text-white', 'text-slate-900')}`}>{bowler.wickets}</span>
                                <span className="text-slate-500 w-8 sm:w-10 text-[10px] sm:text-sm text-right">{eco}</span>
                             </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* Edit Name Modal */}
      {editModal.isOpen && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className={`${th('bg-[#1a1f2e] border-white/10', 'bg-white border-slate-200')} border p-6 rounded-3xl w-full max-w-sm shadow-2xl`}>
            <h3 className={`text-lg font-bold mb-4 capitalize ${th('text-white', 'text-slate-900')}`}>Edit {editModal.type.replace(/([A-Z])/g, ' $1').trim()}</h3>
            
            {/* Quick Select Roster Chips based on Squad */}
            {(() => {
              const currentTeam = editModal.type === 'bowler' ? game.bowlingSquad : game.battingSquad;
              if (currentTeam.length > 0) {
                return (
                  <div className="mb-4">
                    <span className={`text-[10px] uppercase font-bold tracking-wider mb-2 block ${th('text-slate-500', 'text-slate-400')}`}>Select from Playing XI</span>
                    <div className="flex flex-wrap gap-2 max-h-32 overflow-y-auto pr-2" style={{ scrollbarWidth: 'thin' }}>
                      {currentTeam.map(player => (
                        <button key={player} onClick={() => setEditModal({...editModal, value: player})} 
                          className={`text-xs px-3 py-1.5 rounded-full font-medium transition-colors border ${th('bg-white/5 border-white/10 text-slate-300 hover:bg-white/10', 'bg-slate-100 border-slate-200 text-slate-700 hover:bg-slate-200')}`}>
                          {player}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              }
              return null;
            })()}

            <input type="text" value={editModal.value} onChange={(e) => setEditModal({...editModal, value: e.target.value})} autoFocus
              className={`w-full ${th('bg-black/30 border-white/10 text-white', 'bg-slate-50 border-slate-300 text-slate-900')} border rounded-xl px-4 py-3 mb-5 focus:outline-none focus:border-blue-500 mt-2`} 
              placeholder="Or type custom name" />
            
            <div className="flex gap-3">
              <button onClick={() => setEditModal({ isOpen: false, type: '', value: '' })} className={`flex-1 py-3 rounded-xl font-semibold transition-colors ${th('bg-white/5 text-slate-300 hover:bg-white/10', 'bg-slate-100 text-slate-700 hover:bg-slate-200')}`}>Cancel</button>
              <button onClick={saveEdit} className="flex-1 py-3 rounded-xl bg-blue-600 text-white font-semibold shadow-lg shadow-blue-500/20 hover:bg-blue-500 transition-colors">Save</button>
            </div>
          </div>
        </div>
      )}

      {/* Over Complete / Innings Break Modals */}
      {(phase === 'over_break' || phase === 'innings_break') && (
        <div className="fixed inset-0 bg-black/90 backdrop-blur-md flex items-center justify-center z-50 p-4">
          <div className={`${th('bg-[#1a1f2e] border-white/10', 'bg-white border-slate-200')} border p-8 rounded-3xl w-full max-w-md shadow-2xl text-center`}>
            
            {phase === 'over_break' && (
              <>
                <div className="w-16 h-16 bg-blue-500/20 text-blue-500 rounded-full flex items-center justify-center mx-auto mb-4">
                  <Check size={32} />
                </div>
                <h2 className={`text-2xl font-bold mb-2 ${th('text-white', 'text-slate-900')}`}>Over Complete!</h2>
                <p className={`mb-6 ${th('text-slate-400', 'text-slate-500')}`}>Score is {game.score}/{game.wickets}. Please assign the next bowler.</p>
                
                <input type="text" placeholder="Enter New Bowler Name" id="newBowlerInput"
                  className={`w-full ${th('bg-black/30 border-white/10 text-white', 'bg-slate-50 border-slate-300 text-slate-900')} border rounded-xl px-4 py-4 text-center text-lg mb-6 focus:outline-none focus:border-blue-500`} />
                
                <button onClick={() => startNextOver(document.getElementById('newBowlerInput').value)} 
                  className="w-full py-4 bg-blue-600 text-white rounded-xl font-bold text-lg shadow-lg shadow-blue-500/20 hover:bg-blue-500 active:scale-95 transition-all">
                  Start Next Over
                </button>
              </>
            )}

            {phase === 'innings_break' && (
              <>
                <div className="w-16 h-16 bg-indigo-500/20 text-indigo-500 rounded-full flex items-center justify-center mx-auto mb-4">
                  <Clock size={32} />
                </div>
                <h2 className={`text-2xl font-bold mb-2 ${th('text-white', 'text-slate-900')}`}>End of Innings!</h2>
                <div className={`${th('bg-black/20 border-white/5', 'bg-slate-50 border-slate-200')} border rounded-xl p-5 my-6`}>
                  <p className={`text-sm mb-1 ${th('text-slate-400', 'text-slate-500')}`}>{game.battingTeam} scored</p>
                  <p className={`text-5xl font-black ${th('text-white', 'text-slate-900')}`}>{game.score}<span className="text-2xl text-slate-400">/{game.wickets}</span></p>
                  <p className="text-indigo-500 font-bold mt-2 text-lg">Target: {game.score + 1}</p>
                </div>
                <button onClick={startSecondInnings} 
                  className="w-full py-4 bg-indigo-600 text-white rounded-xl font-bold text-lg shadow-lg shadow-indigo-500/20 hover:bg-indigo-500 active:scale-95 transition-all">
                  Start 2nd Innings
                </button>
              </>
            )}

          </div>
        </div>
      )}

    </div>
  );
}