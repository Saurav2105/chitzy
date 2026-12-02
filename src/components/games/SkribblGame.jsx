
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../../lib/supabase";

const ROUND_TIME = 45;
const RESULT_TIME = 4;

function SkribblGame({ userId, onLeave }) {
  const [room, setRoom] = useState(null);
  const [joinCode, setJoinCode] = useState("");
  const [players, setPlayers] = useState([]);
  const [profiles, setProfiles] = useState({});
  const [choices, setChoices] = useState([]);
  const [privateState, setPrivateState] = useState({});
  const [chat, setChat] = useState([]);
  const [guess, setGuess] = useState("");
  const [leaderboard, setLeaderboard] = useState([]);
  const [color, setColor] = useState("#222222");
  const [brushSize, setBrushSize] = useState(5);
  const [activeTool, setActiveTool] = useState("brush");
  const [remaining, setRemaining] = useState(ROUND_TIME);
  const [resultRemaining, setResultRemaining] = useState(RESULT_TIME);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [currentStroke, setCurrentStroke] = useState(null);
  const [liveStrokes, setLiveStrokes] = useState({});

  const canvasRef = useRef(null);
  const drawingRef = useRef(null);
  const channelRef = useRef(null);
  const advancingRef = useRef(false);
  const resultAdvancingRef = useRef(false);
  const choiceRoundRef = useRef(null);

  const state = room?.game_state || {};
  const isHost = room?.host_id === userId;
  const isDrawer = state.drawer_id === userId;
  const isWaiting = room?.status === "waiting";

  const isDrawing =
    room?.status === "playing" && state.phase === "drawing";

  const isChoosing =
    room?.status === "playing" && state.phase === "word_selection";

  const isRoundResult =
    room?.status === "playing" && state.phase === "round_result";

  const isFinished = room?.status === "finished";
  const strokes = state.strokes || [];

  const showError = (err) => {
    setError(err?.message || "Something went wrong.");
  };

  const getPlayerName = (id) => {
    if (id === userId) return "You";
    return profiles[id] || "Player";
  };

  const loadPlayers = useCallback(async (roomId) => {
    const { data, error } = await supabase
      .from("game_players")
      .select("user_id, score, is_active, joined_at")
      .eq("room_id", roomId)
      .eq("is_active", true)
      .order("joined_at");

    if (error) {
      showError(error);
      return;
    }

    setPlayers(data || []);

    const ids = (data || []).map((player) => player.user_id);

    if (!ids.length) return;

    const { data: profileData, error: profileError } = await supabase
      .from("profiles")
      .select("id, username, full_name")
      .in("id", ids);

    if (profileError) {
      console.error(profileError.message);
      return;
    }

    const map = {};

    (profileData || []).forEach((profile) => {
      map[profile.id] =
        profile.full_name || profile.username || "Player";
    });

    setProfiles(map);
  }, []);

  const loadPrivateState = useCallback(async (roomId) => {
    const { data, error } = await supabase.rpc(
      "get_my_game_private_state",
      { p_room_id: roomId }
    );

    if (error) {
      showError(error);
      return;
    }

    setPrivateState(data || {});
  }, []);

  const loadChat = useCallback(async (roomId) => {
    const { data, error } = await supabase
      .from("game_chat_messages")
      .select("id, sender_id, message, message_type, created_at")
      .eq("room_id", roomId)
      .order("created_at", { ascending: true })
      .limit(100);

    if (error) {
      showError(error);
      return;
    }

    setChat(data || []);
  }, []);

  const loadLeaderboard = useCallback(async (roomId) => {
    const { data, error } = await supabase.rpc(
      "get_game_leaderboard",
      { p_room_id: roomId }
    );

    if (error) {
      showError(error);
      return;
    }

    setLeaderboard(Array.isArray(data) ? data : []);
  }, []);

  const refreshRoom = useCallback(async (roomId) => {
    const { data, error } = await supabase
      .from("game_rooms")
      .select("*")
      .eq("id", roomId)
      .single();

    if (error) {
      showError(error);
      return;
    }

    setRoom(data);
  }, []);

  useEffect(() => {
    if (!room?.id) return;

    loadPlayers(room.id);
    loadChat(room.id);
    loadLeaderboard(room.id);
  }, [room?.id, loadPlayers, loadChat, loadLeaderboard]);

  useEffect(() => {
    if (!room?.id) return;

    const channel = supabase
      .channel(`skribbl-${room.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "game_rooms",
          filter: `id=eq.${room.id}`
        },
        (payload) => {
          if (payload.new?.id) {
            setRoom(payload.new);
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "game_players",
          filter: `room_id=eq.${room.id}`
        },
        () => {
          loadPlayers(room.id);
          loadLeaderboard(room.id);
        }
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "game_chat_messages",
          filter: `room_id=eq.${room.id}`
        },
        (payload) => {
          setChat((previous) => {
            if (previous.some((item) => item.id === payload.new.id)) {
              return previous;
            }

            return [...previous, payload.new].slice(-100);
          });
        }
      )
      .on(
        "broadcast",
        { event: "stroke-progress" },
        ({ payload }) => {
          if (!payload?.stroke) return;

          setLiveStrokes((previous) => ({
            ...previous,
            [payload.stroke.id]: payload.stroke
          }));
        }
      )
      .subscribe();

    channelRef.current = channel;

    return () => {
      supabase.removeChannel(channel);
      channelRef.current = null;
    };
  }, [room?.id, loadPlayers, loadLeaderboard]);

  useEffect(() => {
    if (!room?.id) return;

    const interval = setInterval(() => {
      refreshRoom(room.id);
      loadPlayers(room.id);
      loadLeaderboard(room.id);
    }, 5000);

    return () => clearInterval(interval);
  }, [room?.id, refreshRoom, loadPlayers, loadLeaderboard]);

  useEffect(() => {
    if (!room?.id || !isChoosing) {
      setChoices([]);
      return;
    }

    loadPrivateState(room.id);

    if (!isDrawer || choiceRoundRef.current === state.turn_number) {
      return;
    }

    choiceRoundRef.current = state.turn_number;

    async function getChoices() {
      const { data, error } = await supabase.rpc(
        "get_skribbl_word_choices",
        { p_room_id: room.id }
      );

      if (error) {
        showError(error);
        choiceRoundRef.current = null;
        return;
      }

      setChoices(Array.isArray(data) ? data : []);
    }

    getChoices();
  }, [
    room?.id,
    isChoosing,
    isDrawer,
    state.turn_number,
    loadPrivateState
  ]);

  useEffect(() => {
    if (!room?.id || !isDrawing) return;

    loadPrivateState(room.id);

    if (isDrawer) return;

    const interval = setInterval(() => {
      loadPrivateState(room.id);
    }, 1000);

    return () => clearInterval(interval);
  }, [
    room?.id,
    isDrawing,
    isDrawer,
    state.turn_number,
    state.round_started_at,
    loadPrivateState
  ]);

  useEffect(() => {
    if (!room?.id || !isDrawing || !state.round_started_at) {
      setRemaining(ROUND_TIME);
      return;
    }

    const updateTimer = async () => {
      const startedAt = new Date(state.round_started_at).getTime();

      if (!Number.isFinite(startedAt)) return;

      const seconds = Math.max(
        0,
        ROUND_TIME - Math.floor((Date.now() - startedAt) / 1000)
      );

      setRemaining(seconds);

      if (seconds === 0 && !advancingRef.current) {
        advancingRef.current = true;

        const { error } = await supabase.rpc(
          "advance_skribbl_round",
          { p_room_id: room.id }
        );

        if (error) {
          advancingRef.current = false;
        }

        await loadLeaderboard(room.id);
        await refreshRoom(room.id);
      }
    };

    updateTimer();

    const interval = setInterval(updateTimer, 500);

    return () => clearInterval(interval);
  }, [
    room?.id,
    isDrawing,
    state.round_started_at,
    state.turn_number,
    refreshRoom,
    loadLeaderboard
  ]);

  useEffect(() => {
    if (!room?.id || !isRoundResult || !state.round_result_at) {
      setResultRemaining(RESULT_TIME);
      return;
    }

    const updateResultTimer = async () => {
      const resultStartedAt = new Date(state.round_result_at).getTime();

      if (!Number.isFinite(resultStartedAt)) return;

      const seconds = Math.max(
        0,
        RESULT_TIME - Math.floor((Date.now() - resultStartedAt) / 1000)
      );

      setResultRemaining(seconds);

      if (seconds === 0 && !resultAdvancingRef.current) {
        resultAdvancingRef.current = true;

        const { error } = await supabase.rpc(
          "advance_skribbl_round",
          { p_room_id: room.id }
        );

        if (error) {
          resultAdvancingRef.current = false;
        }

        await loadLeaderboard(room.id);
        await refreshRoom(room.id);
      }
    };

    updateResultTimer();

    const interval = setInterval(updateResultTimer, 300);

    return () => clearInterval(interval);
  }, [
    room?.id,
    isRoundResult,
    state.round_result_at,
    state.turn_number,
    refreshRoom,
    loadLeaderboard
  ]);

  useEffect(() => {
    advancingRef.current = false;
    resultAdvancingRef.current = false;
    setLiveStrokes({});
    setCurrentStroke(null);
    setGuess("");
    setRemaining(ROUND_TIME);
    setResultRemaining(RESULT_TIME);
    setActiveTool("brush");
  }, [state.turn_number, state.phase]);

  useEffect(() => {
    const canvas = canvasRef.current;

    if (!canvas) return;

    const resizeCanvas = () => {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      const ratio = window.devicePixelRatio || 1;

      canvas.width = width * ratio;
      canvas.height = height * ratio;

      const context = canvas.getContext("2d");

      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.lineCap = "round";
      context.lineJoin = "round";

      const saved = strokes;

      const live = Object.values(liveStrokes).filter(
        (stroke) => !saved.some((item) => item.id === stroke.id)
      );

      const allStrokes = [
        ...saved,
        ...live,
        ...(currentStroke ? [currentStroke] : [])
      ];

      context.clearRect(0, 0, width, height);

      allStrokes.forEach((stroke) => {
        if (stroke.tool === "clear" || stroke.type === "clear") {
          context.globalCompositeOperation = "source-over";
          context.clearRect(0, 0, width, height);
          return;
        }

        if (!stroke.points?.length) return;

        context.beginPath();

        context.globalCompositeOperation =
          stroke.tool === "eraser" ? "destination-out" : "source-over";

        context.strokeStyle = stroke.color || "#222222";
        context.lineWidth = stroke.width || 5;

        const first = stroke.points[0];

        context.moveTo(first.x * width, first.y * height);

        stroke.points.slice(1).forEach((point) => {
          context.lineTo(point.x * width, point.y * height);
        });

        if (stroke.points.length === 1) {
          context.lineTo(
            first.x * width + 0.1,
            first.y * height + 0.1
          );
        }

        context.stroke();
      });

      context.globalCompositeOperation = "source-over";
    };

    resizeCanvas();

    const observer = new ResizeObserver(resizeCanvas);
    observer.observe(canvas);

    return () => observer.disconnect();
  }, [strokes, liveStrokes, currentStroke]);

  async function createRoom() {
    if (!userId || loading) return;

    setLoading(true);
    setError("");

    const { data, error } = await supabase.rpc(
      "create_multiplayer_game_room",
      { p_game_type: "skribbl" }
    );

    if (error) {
      showError(error);
    } else {
      const newRoom = data?.room || data;
      setRoom(newRoom);
    }

    setLoading(false);
  }

  async function joinRoom() {
    if (!userId || !joinCode.trim() || loading) return;

    setLoading(true);
    setError("");

    const { data, error } = await supabase.rpc(
      "join_multiplayer_game_room",
      {
        p_room_code: joinCode.trim().toUpperCase(),
        p_game_type: "skribbl"
      }
    );

    if (error) {
      showError(error);
    } else {
      const joinedRoom = data?.room || data;
      setRoom(joinedRoom);
      setJoinCode("");
    }

    setLoading(false);
  }

  async function startGame() {
    if (!room || !isHost || loading) return;

    setLoading(true);
    setError("");

    const { data, error } = await supabase.rpc(
      "start_skribbl_game",
      { p_room_id: room.id }
    );

    if (error) {
      showError(error);
    } else {
      setRoom(data?.room || data);
      setNotice("Game started! First drawer is choosing a word.");
    }

    setLoading(false);
  }

  async function chooseWord(word) {
    if (!room || !isDrawer || loading) return;

    setLoading(true);
    setError("");

    const { error } = await supabase.rpc(
      "select_skribbl_word",
      {
        p_room_id: room.id,
        p_word: word
      }
    );

    if (error) {
      showError(error);
    } else {
      setChoices([]);
      await refreshRoom(room.id);
      await loadPrivateState(room.id);
    }

    setLoading(false);
  }

  function getCanvasPoint(event) {
    const rect = canvasRef.current.getBoundingClientRect();

    return {
      x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height))
    };
  }

  async function broadcastStroke(stroke) {
    const channel = channelRef.current;

    if (!channel) return;

    await channel.send({
      type: "broadcast",
      event: "stroke-progress",
      payload: { stroke }
    });
  }

  function startDrawing(event) {
    if (!isDrawing || !isDrawer || !canvasRef.current) return;

    event.preventDefault();
    canvasRef.current.setPointerCapture(event.pointerId);

    const stroke = {
      id: `${userId}-${Date.now()}-${Math.random()}`,
      tool: activeTool,
      color,
      width: brushSize,
      points: [getCanvasPoint(event)]
    };

    drawingRef.current = stroke;
    setCurrentStroke(stroke);
    broadcastStroke(stroke);
  }

  function continueDrawing(event) {
    if (!drawingRef.current) return;

    event.preventDefault();

    const updatedStroke = {
      ...drawingRef.current,
      points: [
        ...drawingRef.current.points,
        getCanvasPoint(event)
      ]
    };

    drawingRef.current = updatedStroke;
    setCurrentStroke(updatedStroke);
    broadcastStroke(updatedStroke);
  }

  async function finishDrawing(event) {
    if (!drawingRef.current) return;

    event.preventDefault();

    const completedStroke = drawingRef.current;

    drawingRef.current = null;
    setCurrentStroke(null);

    setLiveStrokes((previous) => ({
      ...previous,
      [completedStroke.id]: completedStroke
    }));

    const { error } = await supabase.rpc(
      "save_skribbl_strokes",
      {
        p_room_id: room.id,
        p_strokes: [completedStroke]
      }
    );

    if (error) {
      showError(error);
    } else {
      await refreshRoom(room.id);
    }
  }

  async function clearCanvas() {
    if (!room || !isDrawer || !isDrawing || loading) return;

    drawingRef.current = null;
    setCurrentStroke(null);

    const clearStroke = {
      id: `${userId}-clear-${Date.now()}`,
      tool: "clear",
      points: []
    };

    setLiveStrokes((previous) => ({
      ...previous,
      [clearStroke.id]: clearStroke
    }));

    await broadcastStroke(clearStroke);

    const { error } = await supabase.rpc(
      "save_skribbl_strokes",
      {
        p_room_id: room.id,
        p_strokes: [clearStroke]
      }
    );

    if (error) {
      showError(error);
      return;
    }

    await refreshRoom(room.id);
    setNotice("Canvas cleared for everyone!");
  }

  async function submitGuess(event) {
    event?.preventDefault();

    if (!room || !guess.trim() || loading || isDrawer || !isDrawing) {
      return;
    }

    const submittedGuess = guess.trim();

    setGuess("");
    setError("");

    const { data, error } = await supabase.rpc(
      "submit_skribbl_guess",
      {
        p_room_id: room.id,
        p_guess: submittedGuess
      }
    );

    if (error) {
      showError(error);
      return;
    }

    if (data?.correct) {
      setNotice(
        `Correct guess! You earned ${data.points_earned} points! 🎉`
      );

      await loadLeaderboard(room.id);

      if (data?.round_finished) {
        await refreshRoom(room.id);
      }
    }
  }

  async function copyCode() {
    try {
      await navigator.clipboard.writeText(room.room_code);
      setNotice("Room code copied!");
    } catch {
      setError("Copy failed. Please copy the code manually.");
    }
  }

  function leaveRoom() {
    setRoom(null);
    setJoinCode("");
    setPlayers([]);
    setProfiles({});
    setChoices([]);
    setPrivateState({});
    setChat([]);
    setLeaderboard([]);
    setLiveStrokes({});
    setCurrentStroke(null);
    setGuess("");
    setError("");
    setNotice("");

    advancingRef.current = false;
    resultAdvancingRef.current = false;
    choiceRoundRef.current = null;

    onLeave?.();
  }

  const roundResults = Array.isArray(state.round_results)
    ? state.round_results
    : [];

  const resultGuessers = roundResults.filter(
    (player) => player.user_id !== state.drawer_id
  );

  const resultGuesserCount = resultGuessers.filter(
    (player) => player.has_guessed
  ).length;

  const hintPattern =
    privateState.hint ||
    "_ ".repeat(Number(state.word_length) || 0).trim();

  const currentTurn = Number(state.turn_number || state.round_number || 1);
  const totalTurns = Number(state.total_turns || players.length * 3);

  const winner = leaderboard.length ? leaderboard[0] : null;

  return (
    <div className="skribbl-game">
      {!room ? (
        <div className="skribbl-lobby">
          <div className="skribbl-intro">
            <span>🎨</span>
            <h2>Skribbl</h2>
            <p>Draw, guess, and compete with your friends!</p>
          </div>

          <div className="skribbl-lobby-grid">
            <div className="skribbl-panel">
              <h3>Create a Room</h3>
              <p>Invite as many friends as you like.</p>

              <button onClick={createRoom} disabled={loading || !userId}>
                {loading ? "Creating..." : "Create Room"}
              </button>
            </div>

            <div className="skribbl-panel">
              <h3>Join a Room</h3>
              <p>Enter your friend's six-character code.</p>

              <input
                value={joinCode}
                onChange={(event) =>
                  setJoinCode(event.target.value.toUpperCase())
                }
                placeholder="ROOM CODE"
                maxLength={6}
              />

              <button
                onClick={joinRoom}
                disabled={loading || joinCode.trim().length !== 6}
              >
                {loading ? "Joining..." : "Join Room"}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="skribbl-room">
          <div className="skribbl-room-header">
            <div>
              <span>ROOM CODE</span>
              <h2>{room.room_code}</h2>
            </div>

            <button onClick={copyCode}>Copy Code</button>
          </div>

          <div className="skribbl-players">
            <h3>Players ({players.length})</h3>

            <div className="skribbl-player-list">
              {players.map((player) => (
                <div className="skribbl-player" key={player.user_id}>
                  <span>{getPlayerName(player.user_id)}</span>

                  {player.user_id === state.drawer_id && (
                    <small>DRAWING</small>
                  )}

                  {player.user_id === room.host_id && (
                    <small>HOST</small>
                  )}
                </div>
              ))}
            </div>
          </div>

          {isWaiting && (
            <div className="skribbl-waiting">
              <h3>Waiting for players...</h3>
              <p>Share your room code with friends.</p>

              {isHost ? (
                <button
                  onClick={startGame}
                  disabled={loading || players.length < 2}
                >
                  {loading ? "Starting..." : `Start Game (${players.length})`}
                </button>
              ) : (
                <p>Waiting for the host to start.</p>
              )}
            </div>
          )}

          {isChoosing && (
            <div className="skribbl-word-selection">
              {isDrawer ? (
                <>
                  <h2>Choose a word to draw</h2>
                  <p>Only you can see these word choices.</p>

                  <div className="skribbl-word-options">
                    {choices.map((word) => (
                      <button
                        key={word}
                        onClick={() => chooseWord(word)}
                        disabled={loading}
                      >
                        {word}
                      </button>
                    ))}
                  </div>

                  {!choices.length && <p>Getting your words...</p>}
                </>
              ) : (
                <>
                  <h2>
                    {getPlayerName(state.drawer_id)} is choosing a word
                  </h2>
                  <p>Get ready to guess!</p>
                </>
              )}
            </div>
          )}

          {(isDrawing || isRoundResult || isFinished) && (
            <div className="skribbl-layout">
              <div className="skribbl-main">
                {isDrawing && (
                  <div className="skribbl-round-info">
                    <div>
                      <span>TURN</span>
                      <strong>{currentTurn}/{totalTurns}</strong>
                    </div>

                    <div>
                      <span>TIME LEFT</span>
                      <strong>{remaining}s</strong>
                    </div>

                    <div>
                      <span>WORD</span>
                      <strong>
                        {isDrawer
                          ? privateState.secret_word || "Your word"
                          : hintPattern}
                      </strong>
                    </div>
                  </div>
                )}

                {isDrawing && isDrawer && (
                  <div className="skribbl-toolbar">
                    <label>
                      Colour
                      <input
                        type="color"
                        value={color}
                        onChange={(event) => setColor(event.target.value)}
                      />
                    </label>

                    <label>
                      Brush
                      <input
                        type="range"
                        min="2"
                        max="20"
                        value={brushSize}
                        onChange={(event) =>
                          setBrushSize(Number(event.target.value))
                        }
                      />
                    </label>

                    <button
                      type="button"
                      className={activeTool === "brush" ? "active" : ""}
                      onClick={() => setActiveTool("brush")}
                    >
                      ✏️ Brush
                    </button>

                    <button
                      type="button"
                      className={activeTool === "eraser" ? "active" : ""}
                      onClick={() => setActiveTool("eraser")}
                    >
                      🧽 Eraser
                    </button>

                    <button
                      type="button"
                      onClick={clearCanvas}
                      disabled={loading}
                    >
                      🗑️ Clear Canvas
                    </button>
                  </div>
                )}

                <div className="skribbl-canvas-wrap">
                  <canvas
                    ref={canvasRef}
                    className="skribbl-canvas"
                    onPointerDown={startDrawing}
                    onPointerMove={continueDrawing}
                    onPointerUp={finishDrawing}
                    onPointerCancel={finishDrawing}
                    style={{
                      touchAction:
                        isDrawer && isDrawing ? "none" : "pan-y",
                      cursor:
                        isDrawer && isDrawing ? "crosshair" : "default"
                    }}
                  />
                </div>

                {isDrawing && !isDrawer && (
                  <form className="skribbl-guess-form" onSubmit={submitGuess}>
                    <input
                      value={guess}
                      onChange={(event) => setGuess(event.target.value)}
                      placeholder="What do you think is being drawn?"
                      maxLength={100}
                      disabled={remaining === 0}
                    />

                    <button
                      type="submit"
                      disabled={!guess.trim() || remaining === 0}
                    >
                      Guess
                    </button>
                  </form>
                )}

                {isDrawing && isDrawer && (
                  <p className="skribbl-drawer-help">
                    Draw the selected word. Other players are guessing!
                  </p>
                )}

                {isRoundResult && (
                  <div className="skribbl-round-result">
                    <h2>Turn Over! 🎉</h2>

                    <p className="skribbl-result-word">
                      Correct word:{" "}
                      <strong>{state.correct_word || "Unknown"}</strong>
                    </p>

                    <p>
                      {resultGuesserCount} of {resultGuessers.length} guessers
                      guessed correctly.
                    </p>

                    <div className="skribbl-result-players">
                      {roundResults.map((player) => {
                        const isRoundDrawer =
                          player.user_id === state.drawer_id;

                        return (
                          <div
                            className="skribbl-result-player"
                            key={player.user_id}
                          >
                            <span>
                              {getPlayerName(player.user_id)}
                              {isRoundDrawer ? " (Drawer)" : ""}
                            </span>

                            <strong>
                              {isRoundDrawer
                                ? `+${player.points_earned} pts 🎨`
                                : player.has_guessed
                                  ? `+${player.points_earned} pts ✓`
                                  : "Not guessed"}
                            </strong>
                          </div>
                        );
                      })}
                    </div>

                    <p className="skribbl-next-round">
                      Next turn starting in {resultRemaining}...
                    </p>
                  </div>
                )}

                {isFinished && (
                  <div className="skribbl-finished">
                    <h2>Game Finished! 🎉</h2>

                    {winner ? (
                      <>
                        <h3>
                          🏆 Winner:{" "}
                          {winner.username ||
                            getPlayerName(winner.user_id)}
                        </h3>
                        <p>Final score: {winner.score} points</p>
                      </>
                    ) : (
                      <p>All players have completed their drawing turns.</p>
                    )}

                    <h3>Final Leaderboard</h3>

                    {leaderboard.map((player, index) => (
                      <div
                        className="skribbl-result-player"
                        key={player.user_id}
                      >
                        <span>
                          {index + 1}.{" "}
                          {player.username ||
                            getPlayerName(player.user_id)}
                        </span>

                        <strong>{player.score} pts</strong>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <aside className="skribbl-sidebar">
                <div className="skribbl-chat">
                  <h3>Live Chat & Guesses</h3>

                  <div className="skribbl-chat-list">
                    {chat.map((message) => (
                      <div
                        className={`skribbl-chat-message ${message.message_type}`}
                        key={message.id}
                      >
                        <strong>
                          {getPlayerName(message.sender_id)}
                        </strong>

                        <p>{message.message}</p>
                      </div>
                    ))}

                    {!chat.length && (
                      <p>No guesses yet. Start guessing!</p>
                    )}
                  </div>
                </div>

                <div className="skribbl-leaderboard">
                  <h3>Leaderboard</h3>

                  {leaderboard.map((player, index) => (
                    <div
                      className="skribbl-leaderboard-row"
                      key={player.user_id}
                    >
                      <span>
                        {index + 1}.{" "}
                        {player.username ||
                          getPlayerName(player.user_id)}
                      </span>

                      <strong>{player.score} pts</strong>
                    </div>
                  ))}
                </div>
              </aside>
            </div>
          )}

          <button className="skribbl-leave-btn" onClick={leaveRoom}>
            Leave Room
          </button>
        </div>
      )}

      {error && <p className="skribbl-error">{error}</p>}
      {notice && <p className="skribbl-notice">{notice}</p>}
    </div>
  );
}

export default SkribblGame;
