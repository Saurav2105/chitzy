
import { useCallback, useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";

function BingoGame({ userId, onLeave }) {
  const [room, setRoom] = useState(null);
  const [roomCode, setRoomCode] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [privateCard, setPrivateCard] = useState([]);
  const [players, setPlayers] = useState([]);
  const [profiles, setProfiles] = useState({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const state = room?.game_state || {};
  const calledNumbers = state.called_numbers || [];
  const latestNumber = calledNumbers[calledNumbers.length - 1];

  const isHost = room?.host_id === userId;
  const isPlaying = room?.status === "playing";
  const isFinished = room?.status === "finished";

  const getError = (err) => {
    setError(err?.message || "Something went wrong.");
  };

  const loadPlayers = useCallback(async (roomId) => {
    const { data, error } = await supabase
      .from("game_players")
      .select("user_id, score, is_active, joined_at")
      .eq("room_id", roomId)
      .eq("is_active", true)
      .order("joined_at");

    if (error) {
      getError(error);
      return;
    }

    setPlayers(data || []);

    const ids = (data || []).map((player) => player.user_id);

    if (!ids.length) {
      setProfiles({});
      return;
    }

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

  const loadPrivateCard = useCallback(async (roomId) => {
    const { data, error } = await supabase.rpc(
      "get_my_game_private_state",
      { p_room_id: roomId }
    );

    if (error) {
      getError(error);
      return;
    }

    const privateState = data?.private_state || data || {};
    setPrivateCard(privateState.card || []);
  }, []);

  const refreshRoom = useCallback(async (roomId) => {
    const { data, error } = await supabase
      .from("game_rooms")
      .select("*")
      .eq("id", roomId)
      .single();

    if (error) {
      getError(error);
      return;
    }

    setRoom(data);
  }, []);

  useEffect(() => {
    if (!room?.id) return;

    loadPlayers(room.id);

    if (room.status === "playing" || room.status === "finished") {
      loadPrivateCard(room.id);
    }
  }, [
    room?.id,
    room?.status,
    loadPlayers,
    loadPrivateCard
  ]);

  useEffect(() => {
    if (!room?.id) return;

    const channel = supabase
      .channel(`bingo-room-${room.id}`)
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
        () => loadPlayers(room.id)
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [room?.id, loadPlayers]);

  useEffect(() => {
    if (!room?.id) return;

    const interval = setInterval(() => {
      refreshRoom(room.id);
      loadPlayers(room.id);
    }, 5000);

    return () => clearInterval(interval);
  }, [room?.id, refreshRoom, loadPlayers]);

  async function createRoom() {
    if (!userId || loading) return;

    setLoading(true);
    setError("");
    setNotice("");

    const { data, error } = await supabase.rpc(
      "create_multiplayer_game_room",
      { p_game_type: "bingo" }
    );

    if (error) {
      getError(error);
    } else {
      const newRoom = data?.room || data;
      setRoom(newRoom);
      setRoomCode(newRoom.room_code);
    }

    setLoading(false);
  }

  async function joinRoom() {
    if (!userId || !joinCode.trim() || loading) return;

    setLoading(true);
    setError("");
    setNotice("");

    const { data, error } = await supabase.rpc(
      "join_multiplayer_game_room",
      {
        p_room_code: joinCode.trim().toUpperCase(),
        p_game_type: "bingo"
      }
    );

    if (error) {
      getError(error);
    } else {
      const joinedRoom = data?.room || data;
      setRoom(joinedRoom);
      setRoomCode(joinedRoom.room_code);
      setJoinCode("");
    }

    setLoading(false);
  }

  async function startGame() {
    if (!room || !isHost || loading) return;

    setLoading(true);
    setError("");

    const { data, error } = await supabase.rpc(
      "start_bingo_game",
      { p_room_id: room.id }
    );

    if (error) {
      getError(error);
    } else {
      const updatedRoom = data?.room || data;
      setRoom(updatedRoom);
      await loadPrivateCard(room.id);
      await loadPlayers(room.id);
    }

    setLoading(false);
  }

  async function callNextNumber() {
    if (!room || !isHost || loading || !isPlaying) return;

    const remaining = Array.from(
      { length: 75 },
      (_, index) => index + 1
    ).filter((number) => !calledNumbers.includes(number));

    if (!remaining.length) {
      setNotice("All numbers have been called.");
      return;
    }

    const number = remaining[
      Math.floor(Math.random() * remaining.length)
    ];

    setLoading(true);
    setError("");

    const { error } = await supabase.rpc(
      "call_bingo_number",
      {
        p_room_id: room.id,
        p_number: number
      }
    );

    if (error) {
      getError(error);
    } else {
      setNotice(`Number ${number} called!`);
      await refreshRoom(room.id);
    }

    setLoading(false);
  }

  async function claimWin() {
    if (!room || loading || !isPlaying) return;

    setLoading(true);
    setError("");
    setNotice("");

    const { data, error } = await supabase.rpc(
      "claim_bingo_win",
      { p_room_id: room.id }
    );

    if (error) {
      getError(error);
    } else if (data === true) {
      setNotice("BINGO! You won! 🎉");
      await refreshRoom(room.id);
    } else {
      setNotice("Not a winning pattern yet. Keep playing!");
    }

    setLoading(false);
  }

  async function copyRoomCode() {
    try {
      await navigator.clipboard.writeText(roomCode);
      setNotice("Room code copied!");
    } catch {
      setError("Copy failed. Please copy the code manually.");
    }
  }

  function leaveRoom() {
    setRoom(null);
    setRoomCode("");
    setJoinCode("");
    setPrivateCard([]);
    setPlayers([]);
    setProfiles({});
    setError("");
    setNotice("");
    onLeave?.();
  }

  function getPlayerName(id) {
    if (id === userId) return "You";
    return profiles[id] || "Player";
  }

  function getNumberLabel(number) {
    if (number === "FREE") return "FREE";
    if (number <= 15) return `B-${number}`;
    if (number <= 30) return `I-${number}`;
    if (number <= 45) return `N-${number}`;
    if (number <= 60) return `G-${number}`;
    return `O-${number}`;
  }

  return (
    <div className="bingo-game">
      {!room ? (
        <div className="bingo-lobby">
          <div className="bingo-intro">
            <span className="bingo-icon">🎱</span>
            <h2>Online Bingo</h2>
            <p>Create a room or join your friend's room with a code.</p>
          </div>

          <div className="bingo-lobby-grid">
            <div className="bingo-panel">
              <h3>Create a Room</h3>
              <p>Become the host and invite unlimited players.</p>
              <button onClick={createRoom} disabled={loading || !userId}>
                {loading ? "Creating..." : "Create Bingo Room"}
              </button>
            </div>

            <div className="bingo-panel">
              <h3>Join a Room</h3>
              <p>Enter the six-character room code.</p>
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
                {loading ? "Joining..." : "Join Bingo"}
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="bingo-room">

          <header className="bingo-top-bar">
            <div className="bingo-stat-group">
              <div className="bingo-stat-item">
                <span className="bingo-stat-label">Numbers Called</span>
                <strong className="bingo-stat-value">
                  {calledNumbers.length} / 75
                </strong>
              </div>

              <div className="bingo-stat-item">
                <span className="bingo-stat-label">Your Status</span>
                <span className="bingo-status-badge">
                  {state.winner
                    ? state.winner === userId
                      ? "Winner 🏆"
                      : "Game Over"
                    : isFinished
                    ? "Finished"
                    : isPlaying
                    ? "Playing"
                    : "Waiting"}
                </span>
              </div>
            </div>

            <div className="bingo-room-code-area">
              <div className="bingo-stat-item">
                <span className="bingo-stat-label">Room Code</span>
                <strong className="bingo-stat-value bingo-room-code">
                  {room.room_code}
                </strong>
              </div>
              <button
                className="bingo-copy-btn"
                onClick={copyRoomCode}
              >
                Copy
              </button>
            </div>
          </header>

          <section className="bingo-players">
            <div className="bingo-players-heading">
              <h3>Players</h3>
              <span>{players.length} joined</span>
            </div>

            <div className="bingo-player-list">
              {players.map((player) => (
                <div className="bingo-player" key={player.user_id}>
                  <span className="bingo-player-avatar">👤</span>
                  <span className="bingo-player-name">
                    {getPlayerName(player.user_id)}
                  </span>
                  {player.user_id === room.host_id && (
                    <small>HOST</small>
                  )}
                </div>
              ))}
            </div>
          </section>

          {room.status === "waiting" && (
            <div className="bingo-waiting">
              <span className="bingo-waiting-icon">⏳</span>
              <h3>Waiting for players</h3>
              <p>Share your room code. At least two players are needed.</p>

              {isHost && (
                <button
                  onClick={startGame}
                  disabled={loading || players.length < 2}
                >
                  {loading
                    ? "Starting..."
                    : `Start Bingo (${players.length} players)`}
                </button>
              )}

              {!isHost && (
                <p>Waiting for the host to start the game...</p>
              )}
            </div>
          )}

          {(isPlaying || isFinished) && (
            <main className="bingo-arena">

              <section className="bingo-panel bingo-card-panel">
                <div className="bingo-panel-header">
                  <h2>Your Bingo Card</h2>
                  <p>Match the called numbers on your card.</p>
                </div>

                {privateCard.length === 25 ? (
                  <>
                    <div className="bingo-letters">
                      {["B", "I", "N", "G", "O"].map((letter) => (
                        <div className="bingo-letter-box" key={letter}>
                          {letter}
                        </div>
                      ))}
                    </div>

                    <div className="bingo-grid">
                      {privateCard.map((number, index) => {
                        const marked =
                          number === "FREE" ||
                          calledNumbers.includes(number);

                        return (
                          <div
                            key={index}
                            className={`bingo-cell ${marked ? "marked" : ""} ${
                              number === "FREE" ? "free" : ""
                            }`}
                          >
                            {number === "FREE" ? "FREE" : number}
                          </div>
                        );
                      })}
                    </div>
                  </>
                ) : (
                  <p className="bingo-loading-card">
                    Loading your private Bingo card...
                  </p>
                )}

                {isPlaying && (
                  <div className="bingo-actions">
                    {isHost && (
                      <button
                        className="bingo-call-btn"
                        onClick={callNextNumber}
                        disabled={loading || calledNumbers.length >= 75}
                      >
                        {loading ? "Please wait..." : "Call Next Number"}
                      </button>
                    )}

                    <button
                      className="bingo-claim-btn"
                      onClick={claimWin}
                      disabled={loading || privateCard.length !== 25}
                    >
                      Claim BINGO!
                    </button>
                  </div>
                )}

                {isFinished && (
                  <div className="bingo-winner">
                    <span>🏆</span>
                    <h2>
                      {state.winner === userId
                        ? "You Won Bingo!"
                        : `${getPlayerName(state.winner)} Won Bingo!`}
                    </h2>
                    <p>Congratulations!</p>
                  </div>
                )}
              </section>

              <aside className="bingo-panel bingo-history-panel">
                <div className="bingo-panel-header">
                  <h2>Called Numbers</h2>
                  <p>Live draw history</p>
                </div>

                <div className="bingo-latest-ball">
                  <span className="bingo-latest-label">Current Ball</span>
                  <div className="bingo-ball">
                    <div className="bingo-ball-inner">
                      {latestNumber ? getNumberLabel(latestNumber) : "--"}
                    </div>
                  </div>
                  <span className="bingo-latest-number">
                    {latestNumber ? `Number ${latestNumber}` : "Waiting for draw"}
                  </span>
                </div>

                <div className="bingo-history-heading">
                  <h3>Number History</h3>
                  <span>{calledNumbers.length} called</span>
                </div>

                <div className="bingo-called-list">
                  {calledNumbers.length ? (
                    [...calledNumbers].reverse().map((number, index) => (
                      <span
                        className={`bingo-called-chip ${
                          index === 0 ? "latest" : ""
                        }`}
                        key={`${number}-${index}`}
                      >
                        {getNumberLabel(number)}
                      </span>
                    ))
                  ) : (
                    <p className="bingo-empty-text">
                      No numbers called yet...
                    </p>
                  )}
                </div>
              </aside>
            </main>
          )}

          <button className="bingo-leave-btn" onClick={leaveRoom}>
            Leave Room
          </button>
        </div>
      )}

      {error && <p className="bingo-error">{error}</p>}
      {notice && <p className="bingo-notice">{notice}</p>}
    </div>
  );
}

export default BingoGame;
