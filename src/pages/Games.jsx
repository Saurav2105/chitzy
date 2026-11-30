
import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import BingoGame from "../components/games/BingoGame";
import SkribblGame from "../components/games/SkribblGame";

const WINNING_COMBINATIONS = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6]
];

const GAMES = [
  { id: "tic-tac-toe", name: "Tic Tac Toe", icon: "❌⭕", description: "Challenge your friend in a classic match." },
  { id: "memory_match", name: "Memory Match", icon: "🧠", description: "Test your memory and find matching pairs." },
  { id: "rock_paper_scissors", name: "Rock Paper Scissors", icon: "✊", description: "Make your move and beat your friend." },
  { id: "truth_or_dare", name: "Truth or Dare", icon: "🎭", description: "A fun game of questions and challenges." },
  { id: "know_me", name: "How Well Do You Know Me?", icon: "💜", description: "Find out how well you know each other." },
  { id: "bingo", name: "Bingo", icon: "🎱", description: "Play multiplayer Bingo with unlimited friends." },
  { id: "skribbl", name: "Skribbl", icon: "🎨", description: "Draw, guess words, and earn points together." }
];

const MEMORY_SYMBOLS = ["🍎", "🍋", "🍇", "🍉", "🍓", "🍒", "🥝", "🍍"];

const RPS_MOVES = [
  { id: "rock", label: "Rock", icon: "✊" },
  { id: "paper", label: "Paper", icon: "✋" },
  { id: "scissors", label: "Scissors", icon: "✌️" }
];

const TRUTH_DARE = {
  funny: {
    truth: [
      "What's the most embarrassing thing you've done in public?",
      "What's the weirdest food combination you secretly enjoy?",
      "Have you ever laughed at the wrong moment?",
      "What's the funniest excuse you've ever made?",
      "What's the strangest dream you remember?",
      "Have you ever talked to yourself in the mirror?",
      "What's your most ridiculous fear?",
      "What's the most childish thing you still do?",
      "Have you ever sent a message to the wrong person?",
      "What's the funniest nickname someone has given you?"
    ],
    dare: [
      "Talk like a news reporter for the next minute.",
      "Do your funniest dance for 20 seconds.",
      "Imitate your favourite cartoon character.",
      "Sing a song using only the word 'la'.",
      "Speak in a dramatic movie voice for one round.",
      "Make your funniest face and hold it for 15 seconds.",
      "Describe your day like a cricket commentator.",
      "Try to say the alphabet backwards.",
      "Invent a funny advertisement for a random object.",
      "Tell a joke without laughing."
    ]
  },
  friendship: {
    truth: [
      "What was your first impression of your best friend?",
      "What's your favourite memory with your friend?",
      "Who is more likely to arrive late?",
      "What's one thing your friend does that makes you laugh?",
      "Have you ever hidden a small secret from your best friend?",
      "What quality do you admire most in your friend?",
      "Who is more dramatic between you two?",
      "What's the most memorable thing you've done together?",
      "Who gives better advice?",
      "What's one adventure you want to experience together?"
    ],
    dare: [
      "Give your friend three genuine compliments.",
      "Describe your friendship in exactly five words.",
      "Create a funny nickname for your friend.",
      "Recreate your first conversation together.",
      "Tell your friend your favourite memory with them.",
      "Let your friend choose your next profile status.",
      "Say something nice about your friend for 30 seconds.",
      "Describe your friend as a movie character.",
      "Invent a friendship handshake.",
      "Tell your friend why they are special to you."
    ]
  },
  crush: {
    truth: [
      "Have you ever secretly had a crush on someone?",
      "What makes someone instantly attractive to you?",
      "Do you believe in love at first sight?",
      "Have you ever waited for someone's message?",
      "What's your biggest green flag in a person?",
      "Would you confess your feelings first?",
      "What's the cutest thing someone can do for you?",
      "Have you ever smiled at your phone because of someone?",
      "What's your ideal first date?",
      "What makes you develop feelings for someone?"
    ],
    dare: [
      "Describe your dream date in 30 seconds.",
      "Say a cheesy romantic pickup line.",
      "Create a cute nickname for your crush.",
      "Describe your ideal partner using three words.",
      "Sing one line from a romantic song.",
      "Write a two-line imaginary love letter.",
      "Act out how you would confess your feelings.",
      "Describe your perfect romantic evening.",
      "Give an imaginary rose to someone.",
      "Say your favourite romantic dialogue dramatically."
    ]
  },
  couples: {
    truth: [
      "What was your first impression of your partner?",
      "What's your favourite memory together?",
      "What little thing makes you feel loved?",
      "What would your perfect anniversary look like?",
      "What's one habit of your partner that you find cute?",
      "Where would you love to travel together?",
      "What's your favourite thing about their personality?",
      "What's one promise you think couples should always keep?",
      "What song reminds you of your relationship?",
      "What's your idea of a perfect date night?"
    ],
    dare: [
      "Give your partner three heartfelt compliments.",
      "Describe your relationship as a movie title.",
      "Say three things you appreciate about your partner.",
      "Plan an imaginary surprise date for them.",
      "Recreate how you first met.",
      "Write a cute one-line message for your partner.",
      "Describe your partner as your favourite season.",
      "Dedicate a romantic song to your partner.",
      "Tell them one thing you want to experience together.",
      "Make up a cute couple nickname."
    ]
  },
  deep: {
    truth: [
      "What's one dream you haven't told many people about?",
      "What is something you wish people understood about you?",
      "What's your biggest motivation in life?",
      "When do you feel most appreciated?",
      "What's one fear you want to overcome?",
      "What does trust mean to you?",
      "What's one lesson life has taught you recently?",
      "What makes you feel truly happy?",
      "What's something you want to improve about yourself?",
      "What does a meaningful friendship mean to you?"
    ],
    dare: [
      "Share one thing you're genuinely grateful for.",
      "Describe your biggest dream in one minute.",
      "Tell someone one quality you admire about them.",
      "Share a positive lesson you've learned.",
      "Describe your happiest memory.",
      "Say one encouraging thing to your friend.",
      "Share one goal you want to achieve this year.",
      "Describe what your ideal future looks like.",
      "Tell your friend one reason you trust them.",
      "Share one thing that always makes you smile."
    ]
  },
  flirty: {
    truth: [
      "What's the sweetest compliment you've ever received?",
      "Do you prefer cute messages or romantic calls?",
      "What's your favourite way to receive affection?",
      "What's the most romantic gesture you can imagine?",
      "Do you get shy when someone compliments you?",
      "What's your favourite kind of romantic conversation?",
      "Would you rather watch stars or a romantic movie?",
      "What's one little thing that makes your heart melt?",
      "Do you prefer surprise dates or planned dates?",
      "What's your favourite romantic song?"
    ],
    dare: [
      "Give your friend a sweet compliment.",
      "Say 'you make me smile' in your most romantic voice.",
      "Describe a perfect sunset date.",
      "Send an imaginary cute goodnight message.",
      "Say a romantic dialogue with a straight face.",
      "Describe someone's smile in three words.",
      "Dedicate a cute song to your friend.",
      "Make a sweet 10-second appreciation speech.",
      "Describe your ideal candlelight dinner.",
      "Create a cute romantic movie scene."
    ]
  }
};

function getGameResult(board) {
  for (const [a, b, c] of WINNING_COMBINATIONS) {
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return board[a];
    }
  }

  return board.every(Boolean) ? "draw" : null;
}

function Games() {
  const [userId, setUserId] = useState(null);
  const [profiles, setProfiles] = useState({});
  const [selectedGame, setSelectedGame] = useState(null);
  const [room, setRoom] = useState(null);
  const [roomCode, setRoomCode] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [memoryState, setMemoryState] = useState(null);
  const [partyState, setPartyState] = useState(null);
  const [loading, setLoading] = useState(false);
  const [moving, setMoving] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [truthResponse, setTruthResponse] = useState("");
  const [myQuestion, setMyQuestion] = useState("");
  const [myAnswer, setMyAnswer] = useState("");
  const [myGuess, setMyGuess] = useState("");

  const loadMemoryState = useCallback(async (roomId) => {
    const { data, error } = await supabase.rpc("get_memory_match_state", {
      p_room_id: roomId
    });

    if (error) {
      setError(error.message);
      return;
    }

    setMemoryState(data);
  }, []);

  const loadPartyState = useCallback(async (roomId) => {
    const { data, error } = await supabase.rpc("get_party_game_state", {
      p_room_id: roomId
    });

    if (error) {
      setError(error.message);
      return;
    }

    setPartyState(data);
  }, []);

  const loadPlayerProfiles = useCallback(async (roomData) => {
    if (!roomData) return;

    const ids = [roomData.host_id, roomData.opponent_id].filter(Boolean);

    if (!ids.length) return;

    const { data, error } = await supabase
      .from("profiles")
      .select("id, username, full_name")
      .in("id", ids);

    if (error) {
      console.error("Profile loading error:", error.message);
      return;
    }

    const profileMap = {};

    (data || []).forEach((profile) => {
      profileMap[profile.id] =
        profile.full_name || profile.username || "Player";
    });

    setProfiles(profileMap);
  }, []);

  function getPlayerName(playerId) {
    if (!playerId) return "Waiting for player";

    return profiles[playerId] ||
      (playerId === userId ? "You" : "Your friend");
  }

  useEffect(() => {
    let active = true;

    async function initialize() {
      const { data: { user }, error } = await supabase.auth.getUser();

      if (!active) return;

      if (error || !user) {
        setError(error?.message || "Please login first.");
        return;
      }

      setUserId(user.id);
    }

    initialize();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!room?.id) return;

    loadPlayerProfiles(room);
  }, [
    room?.id,
    room?.host_id,
    room?.opponent_id,
    loadPlayerProfiles
  ]);

  useEffect(() => {
    if (!room?.id) return;

    const channel = supabase
      .channel(`game-room-${room.id}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "game_rooms",
          filter: `id=eq.${room.id}`
        },
        (payload) => {
          setRoom(payload.new);

          if (payload.new.game_type === "memory_match") {
            loadMemoryState(payload.new.id);
          } else if (
            ["rock_paper_scissors", "truth_or_dare", "know_me"].includes(
              payload.new.game_type
            )
          ) {
            loadPartyState(payload.new.id);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [room?.id, loadMemoryState, loadPartyState]);

  useEffect(() => {
    if (!room?.id) return;

    if (room.game_type === "memory_match") {
      loadMemoryState(room.id);
      const interval = setInterval(() => loadMemoryState(room.id), 1200);
      return () => clearInterval(interval);
    }

    if (
      ["rock_paper_scissors", "truth_or_dare", "know_me"].includes(
        room.game_type
      )
    ) {
      loadPartyState(room.id);
      const interval = setInterval(() => loadPartyState(room.id), 1500);
      return () => clearInterval(interval);
    }
  }, [room?.id, room?.game_type, loadMemoryState, loadPartyState]);

  async function createTicRoom() {
    if (!userId || loading) return;

    setLoading(true);
    setError("");

    const code = Math.random().toString(36).substring(2, 8).toUpperCase();

    const { data, error } = await supabase
      .from("game_rooms")
      .insert({
        room_code: code,
        game_type: "tic-tac-toe",
        host_id: userId,
        participants: [userId],
        status: "waiting",
        game_state: {
          board: Array(9).fill(null),
          turn: userId,
          winner: null
        }
      })
      .select()
      .single();

    if (error) {
      setError(error.message);
    } else {
      setRoom(data);
      setRoomCode(data.room_code);
    }

    setLoading(false);
  }

  async function joinTicRoom() {
    if (!userId || !joinCode.trim() || loading) return;

    setLoading(true);
    setError("");

    const { data, error } = await supabase.rpc("join_game_room", {
      p_room_code: joinCode.trim().toUpperCase()
    });

    if (error) {
      setError(error.message);
    } else {
      setRoom(data);
      setRoomCode(data.room_code);
      setJoinCode("");
    }

    setLoading(false);
  }

  async function createMemoryRoom() {
    if (!userId || loading) return;

    setLoading(true);
    setError("");
    setMemoryState(null);

    const { data, error } = await supabase.rpc("create_memory_match_room");

    if (error) setError(error.message);
    else {
      setRoom(data);
      setRoomCode(data.room_code);
    }

    setLoading(false);
  }

  async function joinMemoryRoom() {
    if (!userId || !joinCode.trim() || loading) return;

    setLoading(true);
    setError("");
    setMemoryState(null);

    const { data, error } = await supabase.rpc("join_memory_match_room", {
      p_room_code: joinCode.trim().toUpperCase()
    });

    if (error) setError(error.message);
    else {
      setRoom(data);
      setRoomCode(data.room_code);
      setJoinCode("");
    }

    setLoading(false);
  }

  async function createPartyRoom(gameType) {
    if (!userId || loading) return;

    setLoading(true);
    setError("");
    setPartyState(null);

    const { data, error } = await supabase.rpc("create_party_game_room", {
      p_game_type: gameType,
      p_settings: {}
    });

    if (error) setError(error.message);
    else {
      setRoom(data);
      setRoomCode(data.room_code);
    }

    setLoading(false);
  }

  async function joinPartyRoom(gameType) {
    if (!userId || !joinCode.trim() || loading) return;

    setLoading(true);
    setError("");
    setPartyState(null);

    const { data, error } = await supabase.rpc("join_party_game_room", {
      p_room_code: joinCode.trim().toUpperCase(),
      p_game_type: gameType
    });

    if (error) setError(error.message);
    else {
      setRoom(data);
      setRoomCode(data.room_code);
      setJoinCode("");
    }

    setLoading(false);
  }

  async function makeTicMove(index) {
    if (
      !room ||
      moving ||
      room.status !== "playing" ||
      room.game_state?.turn !== userId ||
      room.game_state?.board?.[index] ||
      room.game_state?.winner
    ) return;

    setMoving(true);
    setError("");

    const board = [...room.game_state.board];
    const symbol = room.host_id === userId ? "X" : "O";
    board[index] = symbol;

    const result = getGameResult(board);
    const nextTurn = result
      ? null
      : userId === room.host_id
        ? room.opponent_id
        : room.host_id;

    const { data, error } = await supabase
      .from("game_rooms")
      .update({
        game_state: {
          board,
          turn: nextTurn,
          winner: result === "draw" ? "draw" : result ? userId : null
        },
        status: result ? "finished" : "playing",
        updated_at: new Date().toISOString()
      })
      .eq("id", room.id)
      .eq("status", "playing")
      .select()
      .single();

    if (error) setError(error.message);
    else setRoom(data);

    setMoving(false);
  }

  async function flipMemoryCard(index) {
    if (
      !room ||
      !memoryState ||
      moving ||
      room.status !== "playing" ||
      memoryState.current_turn !== userId ||
      memoryState.cards[index] !== null ||
      memoryState.matched_positions.includes(index)
    ) return;

    setMoving(true);
    setError("");

    const { error } = await supabase.rpc("flip_memory_card", {
      p_room_id: room.id,
      p_position: index
    });

    if (error) setError(error.message);
    else await loadMemoryState(room.id);

    setMoving(false);
  }

  async function submitRpsMove(move) {
    if (!room || !partyState || moving || partyState.own_data?.move) return;

    setMoving(true);
    setError("");

    const { error } = await supabase.rpc("submit_rps_move", {
      p_room_id: room.id,
      p_move: move
    });

    if (error) setError(error.message);
    else await loadPartyState(room.id);

    setMoving(false);
  }

  async function chooseTruthDare(choice) {
    if (
      !room ||
      !partyState ||
      moving ||
      partyState.current_turn !== userId ||
      partyState.public_data?.pending
    ) return;

    const categories = Object.keys(TRUTH_DARE);
    const category = categories[
      Math.floor(Math.random() * categories.length)
    ];

    const prompts = TRUTH_DARE[category][choice];
    const prompt = prompts[Math.floor(Math.random() * prompts.length)];

    setMoving(true);
    setError("");
    setTruthResponse("");

    const { error } = await supabase.rpc("submit_truth_dare_turn", {
      p_room_id: room.id,
      p_choice: choice,
      p_category: category,
      p_prompt: prompt
    });

    if (error) {
      setError(error.message);
    } else {
      await loadPartyState(room.id);
    }

    setMoving(false);
  }

  async function submitTruthDareResponse() {
    if (!room || !partyState || moving) return;

    const history = partyState.public_data?.history || [];
    const currentChallenge = history[history.length - 1];

    if (
      !currentChallenge ||
      currentChallenge.player_id !== userId ||
      !partyState.public_data?.pending
    ) return;

    const response = currentChallenge.choice === "dare"
      ? "completed"
      : truthResponse.trim();

    if (!response) {
      setError("Please write your Truth answer.");
      return;
    }

    setMoving(true);
    setError("");

    const { error } = await supabase.rpc("submit_truth_dare_response", {
      p_room_id: room.id,
      p_response: response
    });

    if (error) {
      setError(error.message);
    } else {
      setTruthResponse("");
      await loadPartyState(room.id);
    }

    setMoving(false);
  }

  async function submitKnowMeQuestion() {
    if (!room || !myQuestion.trim() || !myAnswer.trim() || moving) return;

    setMoving(true);
    setError("");

    const { error } = await supabase.rpc("submit_know_me_question", {
      p_room_id: room.id,
      p_question: myQuestion.trim(),
      p_answer: myAnswer.trim()
    });

    if (error) setError(error.message);
    else {
      setMyQuestion("");
      setMyAnswer("");
      await loadPartyState(room.id);
    }

    setMoving(false);
  }

  async function submitKnowMeGuess() {
    if (!room || !myGuess.trim() || moving) return;

    setMoving(true);
    setError("");

    const { error } = await supabase.rpc("submit_know_me_guess", {
      p_room_id: room.id,
      p_guess: myGuess.trim()
    });

    if (error) setError(error.message);
    else {
      setMyGuess("");
      await loadPartyState(room.id);
    }

    setMoving(false);
  }

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopied(true);
    } catch {
      setError("Copy failed. Please copy the code manually.");
    }
  }

  function exitRoom() {
    setRoom(null);
    setRoomCode("");
    setJoinCode("");
    setMemoryState(null);
    setPartyState(null);
    setProfiles({});
    setError("");
    setCopied(false);
    setTruthResponse("");
    setMyQuestion("");
    setMyAnswer("");
    setMyGuess("");
  }

  async function playTicAgain() {
    if (!room || room.host_id !== userId || loading) return;

    setLoading(true);
    setError("");

    const { data, error } = await supabase
      .from("game_rooms")
      .update({
        game_state: {
          board: Array(9).fill(null),
          turn: room.host_id,
          winner: null
        },
        status: "playing",
        updated_at: new Date().toISOString()
      })
      .eq("id", room.id)
      .eq("status", "finished")
      .select()
      .single();

    if (error) setError(error.message);
    else setRoom(data);

    setLoading(false);
  }

  const selectedGameInfo = GAMES.find(game => game.id === selectedGame);
  const state = room?.game_state;
  const symbol = room?.host_id === userId ? "X" : "O";

  const myMemoryScore = room?.host_id === userId
    ? memoryState?.player1_score
    : memoryState?.player2_score;

  const friendMemoryScore = room?.host_id === userId
    ? memoryState?.player2_score
    : memoryState?.player1_score;

  const isMemoryTurn = memoryState?.current_turn === userId;

  const myRpsScore = room?.host_id === userId
    ? partyState?.player1_score
    : partyState?.player2_score;

  const friendRpsScore = room?.host_id === userId
    ? partyState?.player2_score
    : partyState?.player1_score;

  const isKnowMeSubject = partyState?.public_data?.subject_id === userId;
  const isKnowMeGuessPhase = partyState?.public_data?.phase === "guess";

  const truthHistory = partyState?.public_data?.history || [];
  const activeTruthChallenge = truthHistory[truthHistory.length - 1];
  const truthIsPending = partyState?.public_data?.pending === true;
  const isMyTruthTurn = partyState?.current_turn === userId;
  const currentTruthPlayerName = getPlayerName(partyState?.current_turn);

  const rpsData = partyState?.public_data || {};
  const rpsRoundResolved = Boolean(
    rpsData.player1_move && rpsData.player2_move
  );

  const rpsWaitingForFriend = Boolean(
    partyState?.own_data?.move && !rpsRoundResolved
  );

  return (
    <div className="games-page">
      {!selectedGame ? (
        <>
          <h1>Games</h1>
          <p className="games-subtitle">
            Choose a game and play with your friends.
          </p>

          <div className="chitzyy-games-grid">
            {GAMES.map(game => (
              <button
                className="chitzyy-game-card"
                key={game.id}
                onClick={() => {
                  setSelectedGame(game.id);
                  setError("");
                }}
              >
                <span className="chitzyy-game-icon">{game.icon}</span>
                <h2>{game.name}</h2>
                <p>{game.description}</p>
                <span className="chitzyy-game-open">Play now →</span>
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <button
            className="games-back-btn"
            onClick={() => {
              setSelectedGame(null);
              exitRoom();
            }}
          >
            ← All Games
          </button>

          <h1>{selectedGameInfo?.icon} {selectedGameInfo?.name}</h1>

          {error && <p className="auth-error">{error}</p>}

          {!userId ? (
            <p>Loading your account...</p>
          ) : selectedGame === "bingo" ? (
            <BingoGame
              userId={userId}
              onLeave={() => setSelectedGame(null)}
            />
          ) : selectedGame === "skribbl" ? (
            <SkribblGame
              userId={userId}
              onLeave={() => setSelectedGame(null)}
            />
          ) : !room ? (
            <div className="online-games-container">
              <div className="game-card">
                <span>{selectedGameInfo?.icon}</span>
                <h2>Create Game</h2>
                <p>Create a room and invite your friend.</p>
                <button
                  disabled={loading}
                  onClick={() => {
                    if (selectedGame === "tic-tac-toe") createTicRoom();
                    else if (selectedGame === "memory_match") createMemoryRoom();
                    else createPartyRoom(selectedGame);
                  }}
                >
                  {loading ? "Creating..." : "Create Game Room"}
                </button>
              </div>

              <div className="game-card">
                <span>🎮</span>
                <h2>Join a Game</h2>
                <p>Enter your friend's six-character room code.</p>
                <input
                  placeholder="Enter room code"
                  value={joinCode}
                  onChange={e => setJoinCode(e.target.value.toUpperCase())}
                  maxLength={6}
                />
                <button
                  disabled={loading || joinCode.trim().length !== 6}
                  onClick={() => {
                    if (selectedGame === "tic-tac-toe") joinTicRoom();
                    else if (selectedGame === "memory_match") joinMemoryRoom();
                    else joinPartyRoom(selectedGame);
                  }}
                >
                  {loading ? "Joining..." : "Join Game"}
                </button>
              </div>
            </div>
          ) : (
            <div className="online-game-room">
              {room.status === "waiting" ? (
                <>
                  <h2>Waiting for your friend...</h2>
                  <p>Share this room code with your friend.</p>
                  <h2 className="room-code">{room.room_code}</h2>
                  <button onClick={copyCode}>
                    {copied ? "Copied! ✓" : "Copy Room Code"}
                  </button>
                </>
              ) : (
                <>
                  {selectedGame === "tic-tac-toe" && (
                    <>
                      <h2>Online Tic Tac Toe</h2>
                      <p>You are playing as <strong>{symbol}</strong>.</p>
                      <h3>
                        {state?.winner === "draw"
                          ? "It's a draw! 🤝"
                          : state?.winner
                            ? state.winner === userId
                              ? "You won! 🏆"
                              : "Your friend won!"
                            : state?.turn === userId
                              ? "Your turn!"
                              : "Opponent's turn..."}
                      </h3>

                      <div className="tic-tac-toe-board">
                        {(state?.board || Array(9).fill(null)).map((cell, index) => (
                          <button
                            key={index}
                            className="tic-cell"
                            onClick={() => makeTicMove(index)}
                            disabled={
                              moving ||
                              room.status !== "playing" ||
                              state?.turn !== userId ||
                              Boolean(cell) ||
                              Boolean(state?.winner)
                            }
                          >
                            {cell || ""}
                          </button>
                        ))}
                      </div>

                      {room.status === "finished" && room.host_id === userId && (
                        <button onClick={playTicAgain} disabled={loading}>
                          {loading ? "Restarting..." : "Play Again"}
                        </button>
                      )}
                    </>
                  )}

                  {selectedGame === "memory_match" && (
                    <>
                      {!memoryState ? (
                        <p>Loading Memory Match...</p>
                      ) : (
                        <>
                          <h2>Memory Match</h2>
                          <div className="memory-match-scores">
                            <div className="memory-score">
                              <span>You</span>
                              <strong>{myMemoryScore ?? 0}</strong>
                            </div>
                            <div className="memory-score">
                              <span>Friend</span>
                              <strong>{friendMemoryScore ?? 0}</strong>
                            </div>
                          </div>

                          <h3 className="memory-match-turn">
                            {memoryState.status === "finished"
                              ? memoryState.winner_id === null
                                ? "It's a draw! 🤝"
                                : memoryState.winner_id === userId
                                  ? "You won! 🏆"
                                  : "Your friend won!"
                              : isMemoryTurn
                                ? "Your turn — find a pair!"
                                : "Your friend's turn..."}
                          </h3>

                          <div className="memory-match-board">
                            {(memoryState.cards || Array(16).fill(null)).map((value, index) => {
                              const matched = memoryState.matched_positions.includes(index);
                              const revealed = value !== null;

                              return (
                                <button
                                  key={index}
                                  className={`memory-match-card ${revealed ? "revealed" : ""} ${matched ? "matched" : ""}`}
                                  onClick={() => flipMemoryCard(index)}
                                  disabled={
                                    moving ||
                                    memoryState.status === "finished" ||
                                    !isMemoryTurn ||
                                    revealed ||
                                    matched
                                  }
                                >
                                  {revealed ? MEMORY_SYMBOLS[value - 1] : "?"}
                                </button>
                              );
                            })}
                          </div>

                          <p className="memory-match-help">
                            Find all 8 pairs. A correct match gives you another turn.
                          </p>
                        </>
                      )}
                    </>
                  )}

                  {selectedGame === "rock_paper_scissors" && (
                    <>
                      {!partyState ? (
                        <p>Loading match...</p>
                      ) : (
                        <>
                          <h2>Rock Paper Scissors</h2>
                          <p>Round {partyState.round_number}</p>

                          <div className="memory-match-scores">
                            <div className="memory-score">
                              <span>You</span>
                              <strong>{myRpsScore ?? 0}</strong>
                            </div>
                            <div className="memory-score">
                              <span>Friend</span>
                              <strong>{friendRpsScore ?? 0}</strong>
                            </div>
                          </div>

                          {rpsRoundResolved && (
                            <div className="rps-round-result">
                              <h3>Round result</h3>
                              <p>
                                Your move: <strong>
                                  {RPS_MOVES.find(m =>
                                    m.id === (room.host_id === userId
                                      ? rpsData.player1_move
                                      : rpsData.player2_move)
                                  )?.icon}{" "}
                                  {room.host_id === userId
                                    ? rpsData.player1_move
                                    : rpsData.player2_move}
                                </strong>
                              </p>
                              <p>
                                Friend's move: <strong>
                                  {RPS_MOVES.find(m =>
                                    m.id === (room.host_id === userId
                                      ? rpsData.player2_move
                                      : rpsData.player1_move)
                                  )?.icon}{" "}
                                  {room.host_id === userId
                                    ? rpsData.player2_move
                                    : rpsData.player1_move}
                                </strong>
                              </p>
                              <h3>
                                {rpsData.round_result === "draw"
                                  ? "Round draw!"
                                  : rpsData.round_result === (room.host_id === userId ? "player1" : "player2")
                                    ? "You won this round!"
                                    : "Your friend won this round!"}
                              </h3>
                            </div>
                          )}

                          {rpsWaitingForFriend ? (
                            <h3>Your move is submitted. Waiting for your friend...</h3>
                          ) : (
                            <>
                              <h3>Choose your next move</h3>
                              <div className="rps-moves">
                                {RPS_MOVES.map(move => (
                                  <button
                                    key={move.id}
                                    className="rps-move-btn"
                                    onClick={() => submitRpsMove(move.id)}
                                    disabled={moving || Boolean(partyState.own_data?.move)}
                                  >
                                    <span>{move.icon}</span>
                                    {move.label}
                                  </button>
                                ))}
                              </div>
                            </>
                          )}
                        </>
                      )}
                    </>
                  )}

                  {selectedGame === "truth_or_dare" && (
                    <>
                      {!partyState ? (
                        <p>Loading Truth or Dare...</p>
                      ) : (
                        <div className="truth-dare-live">
                          <div className="truth-dare-live-header">
                            <span className="truth-dare-live-icon">🎭</span>
                            <h2>Truth or Dare</h2>
                            <p>Take turns, answer honestly, and have fun!</p>
                          </div>

                          <div className="truth-dare-turn-card">
                            <span className="truth-dare-turn-label">
                              CURRENT TURN
                            </span>
                            <h2>{currentTruthPlayerName}</h2>
                            <p>
                              {truthIsPending
                                ? `${getPlayerName(activeTruthChallenge?.player_id)} is completing their challenge.`
                                : isMyTruthTurn
                                  ? "It's your turn. Choose Truth or Dare!"
                                  : `Waiting for ${currentTruthPlayerName} to choose.`}
                            </p>
                          </div>

                          {truthIsPending && activeTruthChallenge && (
                            <div className="truth-dare-active-card">
                              <div className="truth-dare-active-top">
                                <span className={`truth-dare-type ${activeTruthChallenge.choice}`}>
                                  {activeTruthChallenge.choice === "truth"
                                    ? "💭 TRUTH"
                                    : "🔥 DARE"}
                                </span>
                                <span className="truth-dare-category">
                                  {activeTruthChallenge.category}
                                </span>
                              </div>

                              <p className="truth-dare-chosen-by">
                                Chosen by {getPlayerName(activeTruthChallenge.player_id)}
                              </p>

                              <h2>{activeTruthChallenge.prompt}</h2>

                              {activeTruthChallenge.choice === "truth" && (
                                <>
                                  {activeTruthChallenge.response ? (
                                    <div className="truth-dare-answer">
                                      <span>ANSWER</span>
                                      <p>{activeTruthChallenge.response}</p>
                                    </div>
                                  ) : activeTruthChallenge.player_id === userId ? (
                                    <div className="truth-dare-response-form">
                                      <textarea
                                        rows={4}
                                        placeholder="Write your honest answer..."
                                        value={truthResponse}
                                        onChange={e => setTruthResponse(e.target.value)}
                                        maxLength={2000}
                                      />
                                      <button
                                        onClick={submitTruthDareResponse}
                                        disabled={moving || !truthResponse.trim()}
                                      >
                                        {moving ? "Sending..." : "Submit Answer"}
                                      </button>
                                    </div>
                                  ) : (
                                    <div className="truth-dare-waiting">
                                      Waiting for {getPlayerName(activeTruthChallenge.player_id)} to answer...
                                    </div>
                                  )}
                                </>
                              )}

                              {activeTruthChallenge.choice === "dare" && (
                                <>
                                  {activeTruthChallenge.completed ? (
                                    <div className="truth-dare-completed">
                                      <span>✓</span>
                                      <strong>Dare completed!</strong>
                                    </div>
                                  ) : activeTruthChallenge.player_id === userId ? (
                                    <div className="truth-dare-response-form">
                                      <p>Complete the challenge and tap Done.</p>
                                      <button
                                        onClick={submitTruthDareResponse}
                                        disabled={moving}
                                      >
                                        {moving ? "Updating..." : "Done ✓"}
                                      </button>
                                    </div>
                                  ) : (
                                    <div className="truth-dare-waiting">
                                      Waiting for {getPlayerName(activeTruthChallenge.player_id)} to complete the dare...
                                    </div>
                                  )}
                                </>
                              )}
                            </div>
                          )}

                          {!truthIsPending && (
                            isMyTruthTurn ? (
                              <div className="truth-dare-choice-area">
                                <h3>Choose your challenge</h3>
                                <p>Your choice will appear instantly on both screens.</p>

                                <div className="truth-dare-choice">
                                  <button
                                    className="truth-dare-choice-card truth-card"
                                    onClick={() => chooseTruthDare("truth")}
                                    disabled={moving}
                                  >
                                    <span>💭</span>
                                    <strong>TRUTH</strong>
                                    <small>Answer honestly</small>
                                  </button>

                                  <button
                                    className="truth-dare-choice-card dare-card"
                                    onClick={() => chooseTruthDare("dare")}
                                    disabled={moving}
                                  >
                                    <span>🔥</span>
                                    <strong>DARE</strong>
                                    <small>Take the challenge</small>
                                  </button>
                                </div>

                                {moving && (
                                  <p className="truth-dare-loading">
                                    Preparing your challenge...
                                  </p>
                                )}
                              </div>
                            ) : (
                              <div className="truth-dare-waiting">
                                It's {currentTruthPlayerName}'s turn to choose.
                              </div>
                            )
                          )}

                          <div className="truth-dare-history">
                            <div className="truth-dare-history-heading">
                              <h3>Game History</h3>
                              <span>{truthHistory.length} turns</span>
                            </div>

                            {truthHistory.length === 0 ? (
                              <p className="truth-dare-empty">
                                No challenges yet. The first player can start!
                              </p>
                            ) : (
                              [...truthHistory].reverse().map((item, index) => (
                                <div
                                  className="truth-dare-history-item"
                                  key={`${item.turn || index}-${index}`}
                                >
                                  <div className="truth-dare-history-top">
                                    <strong>{getPlayerName(item.player_id)}</strong>
                                    <span className={`truth-dare-type ${item.choice}`}>
                                      {item.choice === "truth" ? "💭 Truth" : "🔥 Dare"}
                                    </span>
                                  </div>

                                  <p>{item.prompt}</p>

                                  {item.choice === "truth" && item.response && (
                                    <div className="truth-dare-history-response">
                                      <strong>Answer:</strong>
                                      <p>{item.response}</p>
                                    </div>
                                  )}

                                  {item.choice === "dare" && item.completed && (
                                    <span className="truth-dare-history-done">
                                      ✓ Completed
                                    </span>
                                  )}

                                  {item.pending && (
                                    <span className="truth-dare-history-pending">
                                      Waiting for response
                                    </span>
                                  )}
                                </div>
                              ))
                            )}
                          </div>
                        </div>
                      )}
                    </>
                  )}

                  {selectedGame === "know_me" && (
                    <>
                      {!partyState ? (
                        <p>Loading game...</p>
                      ) : (
                        <>
                          <h2>How Well Do You Know Me? 💜</h2>

                          <div className="memory-match-scores">
                            <div className="memory-score">
                              <span>You</span>
                              <strong>{partyState.player1_score ?? 0}</strong>
                            </div>
                            <div className="memory-score">
                              <span>Friend</span>
                              <strong>{partyState.player2_score ?? 0}</strong>
                            </div>
                          </div>

                          <p>Unlimited questions. Keep playing!</p>

                          {!isKnowMeGuessPhase ? (
                            <>
                              <h3>
                                {partyState.current_turn === userId
                                  ? "Set a question about yourself."
                                  : "Waiting for your friend to set a question..."}
                              </h3>

                              {partyState.current_turn === userId && (
                                <div className="know-me-form">
                                  <input
                                    placeholder="Your question (e.g. What's my favourite food?)"
                                    value={myQuestion}
                                    onChange={e => setMyQuestion(e.target.value)}
                                    maxLength={500}
                                  />

                                  <input
                                    placeholder="Correct answer (only you can see it)"
                                    value={myAnswer}
                                    onChange={e => setMyAnswer(e.target.value)}
                                    maxLength={300}
                                  />

                                  <button
                                    onClick={submitKnowMeQuestion}
                                    disabled={moving || !myQuestion.trim() || !myAnswer.trim()}
                                  >
                                    {moving ? "Submitting..." : "Send Question"}
                                  </button>
                                </div>
                              )}
                            </>
                          ) : (
                            <>
                              <p className="know-me-question">
                                {partyState.public_data?.question}
                              </p>

                              {isKnowMeSubject ? (
                                <h3>Waiting for your friend to guess...</h3>
                              ) : (
                                <div className="know-me-form">
                                  <h3>What's the answer?</h3>
                                  <input
                                    placeholder="Enter your guess"
                                    value={myGuess}
                                    onChange={e => setMyGuess(e.target.value)}
                                    maxLength={300}
                                  />

                                  <button
                                    onClick={submitKnowMeGuess}
                                    disabled={moving || !myGuess.trim()}
                                  >
                                    {moving ? "Checking..." : "Submit Guess"}
                                  </button>
                                </div>
                              )}
                            </>
                          )}

                          {partyState.public_data?.last_correct !== undefined && (
                            <div className="know-me-result">
                              <h3>
                                {partyState.public_data.last_correct
                                  ? "Correct answer! 🎉"
                                  : "Not quite! 💜"}
                              </h3>
                              <p>
                                Correct answer: {partyState.public_data.last_answer}
                              </p>
                            </div>
                          )}
                        </>
                      )}
                    </>
                  )}
                </>
              )}

              <button className="reject-btn" onClick={exitRoom}>
                Leave Game
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default Games;
