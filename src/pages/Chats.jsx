
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase";

const FUTURE_PREFIX = "CHITZYY_FUTURE:";
const MEDIA_PREFIX = "CHITZYY_MEDIA:";
const CALL_PREFIX = "CHITZYY_CALL:";

function getPreview(content) {
  if (content?.startsWith(FUTURE_PREFIX)) {
    return "💌 Future Message received";
  }

  if (content?.startsWith(MEDIA_PREFIX)) {
    return "📎 Media attachment";
  }

  if (content?.startsWith(CALL_PREFIX)) {
    return "📞 Call";
  }

  return content || "";
}

function Chats() {
  const [friends, setFriends] = useState([]);
  const [search, setSearch] = useState("");
  const [currentUserId, setCurrentUserId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadChats = useCallback(async (uid) => {
    const { data: relations, error: relationError } = await supabase
      .from("friendships")
      .select("sender_id,receiver_id")
      .eq("status", "accepted")
      .or(`sender_id.eq.${uid},receiver_id.eq.${uid}`);

    if (relationError) {
      setError(relationError.message);
      setLoading(false);
      return;
    }

    const ids = [...new Set((relations || []).map((r) =>
      r.sender_id === uid ? r.receiver_id : r.sender_id
    ))];

    if (!ids.length) {
      setFriends([]);
      setLoading(false);
      return;
    }

    const { data: profiles, error: profileError } = await supabase
      .from("profiles")
      .select("id,username,full_name,avatar_url")
      .in("id", ids);

    if (profileError) {
      setError(profileError.message);
      setLoading(false);
      return;
    }

    const { data: messages, error: messageError } = await supabase
      .from("messages")
      .select("id,sender_id,receiver_id,content,created_at,read_at")
      .or(`sender_id.eq.${uid},receiver_id.eq.${uid}`)
      .order("created_at", { ascending: false });

    if (messageError) {
      setError(messageError.message);
      setLoading(false);
      return;
    }

    const latest = {};
    const unread = {};

    (messages || []).forEach((msg) => {
      const otherId = msg.sender_id === uid
        ? msg.receiver_id
        : msg.sender_id;

      if (!latest[otherId]) {
        latest[otherId] = msg;
      }

      if (msg.receiver_id === uid && !msg.read_at) {
        unread[otherId] = (unread[otherId] || 0) + 1;
      }
    });

    const updatedFriends = (profiles || []).map((profile) => ({
      ...profile,
      lastMessage: latest[profile.id] || null,
      unreadCount: unread[profile.id] || 0
    }));

    updatedFriends.sort((a, b) => {
      const timeA = a.lastMessage
        ? new Date(a.lastMessage.created_at).getTime()
        : 0;
      const timeB = b.lastMessage
        ? new Date(b.lastMessage.created_at).getTime()
        : 0;
      return timeB - timeA;
    });

    setFriends(updatedFriends);
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    let channel = null;

    async function initialize() {
      setLoading(true);
      setError("");

      const {
        data: { user },
        error: authError
      } = await supabase.auth.getUser();

      if (!active) return;

      if (authError || !user) {
        setError(authError?.message || "Please login first.");
        setLoading(false);
        return;
      }

      setCurrentUserId(user.id);
      await loadChats(user.id);

      if (!active) return;

      channel = supabase
        .channel("chat-list-" + user.id)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "messages"
          },
          () => {
            if (active) loadChats(user.id);
          }
        )
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "friendships"
          },
          () => {
            if (active) loadChats(user.id);
          }
        )
        .subscribe((status) => {
          if (status === "CHANNEL_ERROR") {
            setError("Realtime connection failed. Please refresh.");
          }
        });
    }

    initialize();

    return () => {
      active = false;
      if (channel) supabase.removeChannel(channel);
    };
  }, [loadChats]);

  const filtered = friends.filter((friend) =>
    (friend.full_name || "").toLowerCase().includes(search.toLowerCase()) ||
    (friend.username || "").toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="chats-page">
      <h1>My Chats 💬</h1>
      <p>Talk to your connected friends in real time.</p>

      <input
        className="chat-search"
        placeholder="Search friends..."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />

      {error && <p className="auth-error">{error}</p>}

      <div className="chat-list">
        {filtered.map((friend) => {
          const unread = friend.unreadCount > 0;

          return (
            <Link
              to={`/chat/${friend.id}`}
              className="chat-item"
              key={friend.id}
              style={{
                textDecoration: "none",
                color: "inherit",
                borderRadius: 14,
                padding: 12,
                marginBottom: 8,
                background: unread ? "#f6edff" : undefined,
                border: unread
                  ? "1px solid #d8b4fe"
                  : "1px solid transparent",
                boxShadow: unread
                  ? "0 0 12px rgba(168,85,247,0.24)"
                  : "none",
                transition: "all 0.2s ease"
              }}
            >
              <div className="chat-avatar">
                {friend.avatar_url
                  ? <img src={friend.avatar_url} alt="" />
                  : (friend.full_name || friend.username || "?")
                      .charAt(0).toUpperCase()}
              </div>

              <div className="chat-details">
                <h3 style={{
                  fontWeight: unread ? 800 : 600,
                  marginBottom: 4
                }}>
                  {friend.full_name || friend.username}
                </h3>

                <p style={{
                  fontWeight: unread ? 700 : 400,
                  color: unread ? "#7136a0" : undefined
                }}>
                  {friend.lastMessage
                    ? `${friend.lastMessage.sender_id === currentUserId ? "You: " : ""}${getPreview(friend.lastMessage.content)}`
                    : "Start a conversation"}
                </p>
              </div>

              <div style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "flex-end",
                gap: 7
              }}>
                <span className="chat-time">
                  {friend.lastMessage
                    ? new Date(friend.lastMessage.created_at).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit"
                      })
                    : ""}
                </span>

                {unread && (
                  <span style={{
                    minWidth: 21,
                    height: 21,
                    padding: "0 6px",
                    borderRadius: 20,
                    background: "#9333ea",
                    color: "#fff",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 11,
                    fontWeight: 800
                  }}>
                    {friend.unreadCount > 99 ? "99+" : friend.unreadCount}
                  </span>
                )}
              </div>
            </Link>
          );
        })}

        {!loading && filtered.length === 0 && (
          <p>No chats yet. Add friends to start chatting.</p>
        )}

        {loading && <p>Loading chats...</p>}
      </div>
    </div>
  );
}

export default Chats;
