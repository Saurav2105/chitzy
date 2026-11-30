
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState
} from "react";
import { useParams, Link } from "react-router-dom";
import { supabase } from "../lib/supabase";
import { useCall } from "../components/CallProvider";

const MEDIA_PREFIX = "CHITZYY_MEDIA:";
const CALL_PREFIX = "CHITZYY_CALL:";
const FUTURE_PREFIX = "CHITZYY_FUTURE:";
const MESSAGE_LIMIT = 50;

function getMedia(content) {
  if (!content?.startsWith(MEDIA_PREFIX)) return null;

  try {
    return JSON.parse(content.slice(MEDIA_PREFIX.length));
  } catch {
    return null;
  }
}

function getCall(content) {
  if (!content?.startsWith(CALL_PREFIX)) return null;

  try {
    return JSON.parse(content.slice(CALL_PREFIX.length));
  } catch {
    return null;
  }
}

function getFutureId(content) {
  if (!content?.startsWith(FUTURE_PREFIX)) return null;

  const id = content.slice(FUTURE_PREFIX.length).trim();

  return /^[0-9a-f-]{36}$/i.test(id) ? id : null;
}

function formatDate(value) {
  if (!value) return "Date unavailable";

  return new Date(value).toLocaleString([], {
    dateStyle: "medium",
    timeStyle: "short"
  });
}

function formatDuration(seconds) {
  const minutes = Math.floor((seconds || 0) / 60);
  const remainingSeconds = (seconds || 0) % 60;

  return `${String(minutes).padStart(2, "0")}:${String(
    remainingSeconds
  ).padStart(2, "0")}`;
}

function CallMessage({ content, own }) {
  const call = getCall(content);

  if (!call) return <p>Call record unavailable.</p>;

  const isVideo = call.call_type === "video";

  let title = isVideo ? "Video call" : "Voice call";
  let subtitle = own ? "Outgoing call" : "Incoming call";
  let icon = isVideo ? "🎥" : "📞";
  let iconColor = "#16a34a";

  if (call.status === "missed") {
    title = own ? "No answer" : "Missed call";
    subtitle = isVideo ? "Video call" : "Voice call";
    icon = "📵";
    iconColor = "#dc3545";
  } else if (call.status === "rejected") {
    title = own ? "Call declined" : "Declined call";
    subtitle = isVideo ? "Video call" : "Voice call";
    icon = "📵";
    iconColor = "#dc3545";
  } else if (call.status === "cancelled") {
    title = "Call cancelled";
    subtitle = isVideo ? "Video call" : "Voice call";
    icon = "📞";
    iconColor = "#888";
  }

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 12,
        minWidth: 190
      }}
    >
      <div
        style={{
          width: 42,
          height: 42,
          borderRadius: "50%",
          background: "#f1f1f1",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          fontSize: 20,
          flexShrink: 0
        }}
      >
        <span style={{ color: iconColor }}>{icon}</span>
      </div>

      <div style={{ flex: 1 }}>
        <strong>{title}</strong>

        <p style={{ margin: "4px 0", fontSize: 12, opacity: 0.75 }}>
          {subtitle}
        </p>

        {call.status === "completed" && (
          <p style={{ margin: 0, fontSize: 12 }}>
            Duration: {formatDuration(call.duration_seconds)}
          </p>
        )}
      </div>
    </div>
  );
}

function FutureMessageCard({ content, own }) {
  const [futureData, setFutureData] = useState(null);
  const [loading, setLoading] = useState(true);

  const futureId = getFutureId(content);

  const loadFutureData = useCallback(async () => {
    if (!futureId) {
      setLoading(false);
      return;
    }

    const { data: messageData } = await supabase
      .from("future_messages")
      .select("content,unlock_at")
      .eq("id", futureId)
      .maybeSingle();

    if (messageData) {
      setFutureData({
        unlock_at: messageData.unlock_at,
        content: messageData.content,
        unlocked:
          own || new Date(messageData.unlock_at) <= new Date()
      });

      setLoading(false);
      return;
    }

    const { data: notification } = await supabase
      .from("future_message_notifications")
      .select("unlock_at")
      .eq("future_message_id", futureId)
      .maybeSingle();

    setFutureData(
      notification
        ? {
            unlock_at: notification.unlock_at,
            content: null,
            unlocked: new Date(notification.unlock_at) <= new Date()
          }
        : null
    );

    setLoading(false);
  }, [futureId, own]);

  useEffect(() => {
    let active = true;

    async function run() {
      if (!active) return;
      await loadFutureData();
    }

    run();

    const interval = setInterval(run, 15000);

    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [loadFutureData]);

  const unlocked = futureData?.unlocked && futureData?.content;

  return (
    <div
      style={{
        minWidth: 210,
        maxWidth: 300,
        padding: 14,
        borderRadius: 14,
        background: "linear-gradient(135deg, #f3e8ff, #fff1f2)",
        color: "#45205f",
        border: "1px solid #e5c8fa"
      }}
    >
      <strong style={{ fontSize: 15 }}>💌 Future Message</strong>

      <p style={{ margin: "8px 0", fontSize: 13 }}>
        {own
          ? "You sent a message for the future."
          : "You have received a Future Message!"}
      </p>

      {loading ? (
        <small>Loading message details...</small>
      ) : futureData?.unlock_at ? (
        <>
          <p style={{ margin: "8px 0", fontSize: 12 }}>
            🕒 Unlocks: {formatDate(futureData.unlock_at)}
          </p>

          {unlocked ? (
            <div
              style={{
                marginTop: 10,
                padding: 10,
                borderRadius: 10,
                background: "rgba(255,255,255,0.8)",
                whiteSpace: "pre-wrap",
                overflowWrap: "anywhere"
              }}
            >
              {futureData.content}
            </div>
          ) : (
            <div
              style={{
                marginTop: 8,
                fontSize: 12,
                fontWeight: 600
              }}
            >
              🔒 Message locked until unlock time
            </div>
          )}
        </>
      ) : (
        <small>Message details are temporarily unavailable.</small>
      )}

      <Link
        to="/future"
        style={{
          display: "inline-block",
          marginTop: 10,
          color: "#7136a0",
          fontSize: 12,
          fontWeight: 700,
          textDecoration: "none"
        }}
      >
        Open Future Me →
      </Link>
    </div>
  );
}

function MediaMessage({ content }) {
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");

  const media = getMedia(content);

  useEffect(() => {
    let active = true;

    async function loadMedia() {
      if (!media?.path) return;

      const { data, error } = await supabase.storage
        .from("chat-media")
        .createSignedUrl(media.path, 3600);

      if (!active) return;

      if (error) {
        setError("Media could not be loaded.");
        return;
      }

      setUrl(data.signedUrl);
    }

    loadMedia();

    return () => {
      active = false;
    };
  }, [media?.path]);

  if (!media) return <p>Unsupported media message.</p>;
  if (error) return <p>{error}</p>;
  if (!url) return <p>Loading media...</p>;

  if (media.type?.startsWith("image/")) {
    return (
      <div className="chat-media">
        <a href={url} target="_blank" rel="noreferrer">
          <img
            src={url}
            alt={media.name || "Shared image"}
            loading="lazy"
            decoding="async"
          />
        </a>

        <small>{media.name}</small>
      </div>
    );
  }

  if (media.type?.startsWith("video/")) {
    return (
      <div className="chat-media">
        <video src={url} controls preload="metadata" />
        <small>{media.name}</small>
      </div>
    );
  }

  return (
    <div className="chat-file">
      <span>📄</span>

      <div>
        <p>{media.name}</p>
        <a href={url} download={media.name}>
          Download file
        </a>
      </div>
    </div>
  );
}

function ChatRoom() {
  const { id } = useParams();

  const { startCall, ready, callStatus, callError } = useCall();

  const [currentUser, setCurrentUser] = useState(null);
  const [friend, setFriend] = useState(null);
  const [messages, setMessages] = useState([]);
  const [message, setMessage] = useState("");

  const [loading, setLoading] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasMoreMessages, setHasMoreMessages] = useState(false);

  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [friendshipStatus, setFriendshipStatus] = useState(null);

  const messagesContainerRef = useRef(null);
  const fileInputRef = useRef(null);

  const hasInitialScroll = useRef(false);
  const previousScrollHeight = useRef(null);

  const loadMessages = useCallback(async (userId) => {
    const { data, error } = await supabase
      .from("messages")
      .select("id,sender_id,receiver_id,content,created_at,read_at")
      .or(
        `and(sender_id.eq.${userId},receiver_id.eq.${id}),and(sender_id.eq.${id},receiver_id.eq.${userId})`
      )
      .order("created_at", { ascending: false })
      .limit(MESSAGE_LIMIT);

    if (error) {
      return { data: null, error };
    }

    return {
      data: (data || []).reverse(),
      error: null
    };
  }, [id]);

  const markMessagesRead = useCallback(async (userId) => {
    if (!userId || !id) return;

    const { error } = await supabase
      .from("messages")
      .update({ read_at: new Date().toISOString() })
      .eq("sender_id", id)
      .eq("receiver_id", userId)
      .is("read_at", null);

    if (error) {
      console.error("Could not mark messages as read:", error.message);
    }
  }, [id]);

  useEffect(() => {
    let active = true;
    let channel = null;

    hasInitialScroll.current = false;
    previousScrollHeight.current = null;

    setMessages([]);
    setFriend(null);
    setCurrentUser(null);
    setFriendshipStatus(null);
    setLoading(true);
    setLoadingMessages(true);

    async function initialize() {
      setError("");

      const {
        data: { user },
        error: authError
      } = await supabase.auth.getUser();

      if (!active) return;

      if (authError || !user) {
        setError(authError?.message || "Please login first.");
        setLoading(false);
        setLoadingMessages(false);
        return;
      }

      setCurrentUser(user);

      channel = supabase
        .channel(`chat-${user.id}-${id}`)
        .on(
          "postgres_changes",
          {
            event: "INSERT",
            schema: "public",
            table: "messages"
          },
          (payload) => {
            const newMessage = payload.new;

            const belongsToConversation =
              (newMessage.sender_id === user.id &&
                newMessage.receiver_id === id) ||
              (newMessage.sender_id === id &&
                newMessage.receiver_id === user.id);

            if (!belongsToConversation) return;

            setMessages((previous) => {
              if (previous.some((item) => item.id === newMessage.id)) {
                return previous;
              }

              return [...previous, newMessage].sort(
                (a, b) =>
                  new Date(a.created_at).getTime() -
                  new Date(b.created_at).getTime()
              );
            });

            if (newMessage.sender_id === id) {
              markMessagesRead(user.id);
            }
          }
        )
        .subscribe();

      const profilePromise = supabase
        .from("profiles")
        .select("id,username,full_name,avatar_url")
        .eq("id", id)
        .maybeSingle();

      const friendshipPromise = supabase.rpc("are_friends", {
        user_one: user.id,
        user_two: id
      });

      const messagesPromise = loadMessages(user.id);

      const profileResult = await profilePromise;

      if (!active) return;

      if (profileResult.error || !profileResult.data) {
        setError(profileResult.error?.message || "User not found.");
        setLoading(false);
        setLoadingMessages(false);
        return;
      }

      setFriend(profileResult.data);
      setLoading(false);

      const [friendshipResult, messagesResult] = await Promise.all([
        friendshipPromise,
        messagesPromise
      ]);

      if (!active) return;

      if (friendshipResult.error) {
        console.error(
          "Friendship check error:",
          friendshipResult.error.message
        );
        setFriendshipStatus(false);
      } else {
        setFriendshipStatus(friendshipResult.data === true);
      }

      if (messagesResult.error) {
        setError(messagesResult.error.message);
      } else {
        setMessages(messagesResult.data || []);
        setHasMoreMessages(
          (messagesResult.data || []).length === MESSAGE_LIMIT
        );
      }

      setLoadingMessages(false);
      markMessagesRead(user.id);
    }

    initialize().catch((err) => {
      if (!active) return;

      console.error("Chat initialization error:", err);
      setError(err.message || "Could not load conversation.");
      setLoading(false);
      setLoadingMessages(false);
    });

    return () => {
      active = false;

      if (channel) {
        supabase.removeChannel(channel);
      }
    };
  }, [id, loadMessages, markMessagesRead]);

  useLayoutEffect(() => {
    const container = messagesContainerRef.current;

    if (!container || loading) return;

    if (previousScrollHeight.current !== null) {
      const heightDifference =
        container.scrollHeight - previousScrollHeight.current;

      container.scrollTop += heightDifference;
      previousScrollHeight.current = null;
      return;
    }

    if (!hasInitialScroll.current && !loadingMessages) {
      container.scrollTop = container.scrollHeight;
      hasInitialScroll.current = true;
      return;
    }

    if (hasInitialScroll.current) {
      container.scrollTo({
        top: container.scrollHeight,
        behavior: "smooth"
      });
    }
  }, [messages, loading, loadingMessages]);

  async function loadOlderMessages() {
    if (
      loadingOlder ||
      !hasMoreMessages ||
      messages.length === 0
    ) {
      return;
    }

    const container = messagesContainerRef.current;
    const oldestMessage = messages[0];

    if (!container || !oldestMessage || !currentUser) return;

    setLoadingOlder(true);
    setError("");

    previousScrollHeight.current = container.scrollHeight;

    const { data, error } = await supabase
      .from("messages")
      .select("id,sender_id,receiver_id,content,created_at,read_at")
      .or(
        `and(sender_id.eq.${currentUser.id},receiver_id.eq.${id}),and(sender_id.eq.${id},receiver_id.eq.${currentUser.id})`
      )
      .lt("created_at", oldestMessage.created_at)
      .order("created_at", { ascending: false })
      .limit(MESSAGE_LIMIT);

    if (error) {
      previousScrollHeight.current = null;
      setError(error.message);
      setLoadingOlder(false);
      return;
    }

    const olderMessages = (data || []).reverse();

    setMessages((previous) => {
      const existingIds = new Set(previous.map((item) => item.id));

      const uniqueOlderMessages = olderMessages.filter(
        (item) => !existingIds.has(item.id)
      );

      return [...uniqueOlderMessages, ...previous];
    });

    setHasMoreMessages(data.length === MESSAGE_LIMIT);
    setLoadingOlder(false);
  }

  async function sendMessage(e) {
    e.preventDefault();

    const content = message.trim();

    if (
      !content ||
      !currentUser ||
      sending ||
      friendshipStatus !== true
    ) {
      return;
    }

    setSending(true);
    setError("");

    try {
      const { data, error } = await supabase
        .from("messages")
        .insert({
          sender_id: currentUser.id,
          receiver_id: id,
          content
        })
        .select()
        .single();

      if (error) throw error;

      setMessage("");

      setMessages((previous) => {
        if (previous.some((item) => item.id === data.id)) {
          return previous;
        }

        return [...previous, data];
      });
    } catch (err) {
      setError(err.message || "Message could not be sent.");
    } finally {
      setSending(false);
    }
  }

  async function uploadMedia(e) {
    const file = e.target.files?.[0];

    e.target.value = "";

    if (!file || !currentUser || uploading) return;

    if (friendshipStatus !== true) {
      setError("You can share files only with accepted friends.");
      return;
    }

    if (file.size > 50 * 1024 * 1024) {
      setError("Maximum file size is 50 MB.");
      return;
    }

    const allowed =
      file.type.startsWith("image/") ||
      file.type.startsWith("video/") ||
      [
        "application/pdf",
        "text/plain",
        "application/msword",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "application/vnd.ms-excel",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
      ].includes(file.type);

    if (!allowed) {
      setError("This file type is not supported.");
      return;
    }

    setUploading(true);
    setError("");

    let uploadedPath = null;

    try {
      const safeName = file.name.replace(
        /[^a-zA-Z0-9._-]/g,
        "_"
      );

      const path = `${currentUser.id}/${id}/${Date.now()}-${safeName}`;

      const { error: uploadError } = await supabase.storage
        .from("chat-media")
        .upload(path, file, {
          contentType: file.type,
          upsert: false
        });

      if (uploadError) throw uploadError;

      uploadedPath = path;

      const mediaData = {
        type: file.type,
        name: file.name,
        path,
        size: file.size
      };

      const { data, error: messageError } = await supabase
        .from("messages")
        .insert({
          sender_id: currentUser.id,
          receiver_id: id,
          content: MEDIA_PREFIX + JSON.stringify(mediaData)
        })
        .select()
        .single();

      if (messageError) throw messageError;

      uploadedPath = null;

      setMessages((previous) => {
        if (previous.some((item) => item.id === data.id)) {
          return previous;
        }

        return [...previous, data];
      });
    } catch (err) {
      console.error("Media upload error:", err);

      if (uploadedPath) {
        const { error: cleanupError } = await supabase.storage
          .from("chat-media")
          .remove([uploadedPath]);

        if (cleanupError) {
          console.error(
            "Uploaded file cleanup failed:",
            cleanupError.message
          );
        }
      }

      setError(err.message || "File could not be shared.");
    } finally {
      setUploading(false);
    }
  }

  const friendName =
    friend?.full_name || friend?.username || "Friend";

  const callDisabled =
    !ready ||
    callStatus !== "idle" ||
    friendshipStatus !== true;

  if (loading) {
    return (
      <div className="chat-room">
        <p>Loading conversation...</p>
      </div>
    );
  }

  if (!friend) {
    return (
      <div className="chat-room">
        <p>{error || "User not found."}</p>
        <Link to="/chats">Back to Chats</Link>
      </div>
    );
  }

  return (
    <div className="chat-room">
      <div className="chat-room-header">
        <Link to="/chats">← Back</Link>

        <div>
          <h2>{friendName}</h2>
          <p>@{friend.username || "user"}</p>
        </div>

        {currentUser && friendshipStatus === true && (
          <div className="chat-call-actions">
            <button
              type="button"
              disabled={callDisabled}
              onClick={() => startCall(id, friendName, "audio")}
              title={
                !ready
                  ? "Connecting to call service..."
                  : "Voice call"
              }
            >
              📞
            </button>

            <button
              type="button"
              disabled={callDisabled}
              onClick={() => startCall(id, friendName, "video")}
              title={
                !ready
                  ? "Connecting to call service..."
                  : "Video call"
              }
            >
              🎥
            </button>
          </div>
        )}
      </div>

      {!ready && friendshipStatus === true && (
        <p>Connecting to call service...</p>
      )}

      {callError && (
        <p className="auth-error">{callError}</p>
      )}

      {error && (
        <p className="auth-error">{error}</p>
      )}

      {friendshipStatus === false && (
        <p className="auth-error">
          You are not accepted friends yet.
        </p>
      )}

      <div
        className="messages-container"
        ref={messagesContainerRef}
      >
        {hasMoreMessages && (
          <button
            type="button"
            className="load-older-messages"
            onClick={loadOlderMessages}
            disabled={loadingOlder}
          >
            {loadingOlder
              ? "Loading older messages..."
              : "Load older messages"}
          </button>
        )}

        {loadingMessages && messages.length === 0 ? (
          <p className="empty-chat">Loading messages...</p>
        ) : messages.length === 0 ? (
          <p className="empty-chat">
            No messages yet. Say hello! 👋
          </p>
        ) : null}

        {messages.map((item) => {
          const own = item.sender_id === currentUser?.id;
          const media = getMedia(item.content);
          const call = getCall(item.content);
          const futureId = getFutureId(item.content);

          return (
            <div
              className={`message ${
                own ? "my-message" : "received-message"
              }`}
              key={item.id}
            >
              {call ? (
                <CallMessage content={item.content} own={own} />
              ) : media ? (
                <MediaMessage content={item.content} />
              ) : futureId ? (
                <FutureMessageCard
                  content={item.content}
                  own={own}
                />
              ) : (
                <p>{item.content}</p>
              )}

              <small>
                {own ? "You · " : ""}
                {new Date(item.created_at).toLocaleTimeString(
                  [],
                  {
                    hour: "2-digit",
                    minute: "2-digit"
                  }
                )}
              </small>
            </div>
          );
        })}
      </div>

      <form className="message-form" onSubmit={sendMessage}>
        <input
          type="file"
          ref={fileInputRef}
          hidden
          accept="image/*,video/*,.pdf,.txt,.doc,.docx,.xls,.xlsx"
          onChange={uploadMedia}
        />

        <button
          type="button"
          className="attachment-btn"
          title="Share image, video or document"
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading || friendshipStatus !== true}
        >
          {uploading ? "Uploading..." : "📎"}
        </button>

        <input
          type="text"
          placeholder="Write a message..."
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          maxLength={5000}
          disabled={friendshipStatus !== true}
        />

        <button
          type="submit"
          disabled={
            sending ||
            !message.trim() ||
            friendshipStatus !== true
          }
        >
          {sending ? "Sending..." : "Send"}
        </button>
      </form>
    </div>
  );
}

export default ChatRoom;
