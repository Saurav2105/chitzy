
import { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

function FutureMessage() {
  const [user, setUser] = useState(null);
  const [friends, setFriends] = useState([]);
  const [selectedFriend, setSelectedFriend] = useState("");
  const [message, setMessage] = useState("");
  const [unlockAt, setUnlockAt] = useState("");
  const [sentMessages, setSentMessages] = useState([]);
  const [receivedMessages, setReceivedMessages] = useState([]);
  const [popupMessage, setPopupMessage] = useState(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const loadData = useCallback(async () => {
    try {
      const {
        data: { user: currentUser },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError) throw authError;

      if (!currentUser) {
        setError("Please login first.");
        setLoading(false);
        return;
      }

      setUser(currentUser);

      // Load accepted friendships
      const { data: friendshipRows, error: friendshipError } =
        await supabase
          .from("friendships")
          .select("sender_id, receiver_id")
          .eq("status", "accepted")
          .or(
            `sender_id.eq.${currentUser.id},receiver_id.eq.${currentUser.id}`
          );

      if (friendshipError) throw friendshipError;

      const friendIds = [
        ...new Set(
          (friendshipRows || []).map((friendship) =>
            friendship.sender_id === currentUser.id
              ? friendship.receiver_id
              : friendship.sender_id
          )
        ),
      ];

      let friendProfiles = [];

      if (friendIds.length > 0) {
        const { data, error: profileError } = await supabase
          .from("profiles")
          .select("id, username, full_name, avatar_url")
          .in("id", friendIds);

        if (profileError) throw profileError;
        friendProfiles = data || [];
      }

      setFriends(friendProfiles);

      // Load messages sent by the current user
      const { data: sent, error: sentError } = await supabase
        .from("future_messages")
        .select("*")
        .eq("sender_id", currentUser.id)
        .order("created_at", { ascending: false });

      if (sentError) throw sentError;

      setSentMessages(sent || []);

      // Load notification metadata for received messages
      const { data: notifications, error: notificationError } =
        await supabase
          .from("future_message_notifications")
          .select("*")
          .eq("receiver_id", currentUser.id)
          .order("created_at", { ascending: false });

      if (notificationError) throw notificationError;

      // RLS returns receiver message content only after unlock time
      const { data: unlocked, error: unlockedError } = await supabase
        .from("future_messages")
        .select("*")
        .eq("receiver_id", currentUser.id)
        .order("unlock_at", { ascending: false });

      if (unlockedError) throw unlockedError;

      const unlockedMap = new Map(
        (unlocked || []).map((item) => [item.id, item])
      );

      const received = (notifications || []).map((notification) => ({
        ...notification,
        message: unlockedMap.get(notification.future_message_id) || null,
      }));

      setReceivedMessages(received);

      // Load sender profiles for received messages
      const senderIds = [
        ...new Set(received.map((item) => item.sender_id)),
      ];

      let senderProfiles = [];

      if (senderIds.length > 0) {
        const { data, error: senderProfileError } = await supabase
          .from("profiles")
          .select("id, username, full_name, avatar_url")
          .in("id", senderIds);

        if (senderProfileError) throw senderProfileError;
        senderProfiles = data || [];
      }

      const profileMap = new Map(
        [...friendProfiles, ...senderProfiles].map((profile) => [
          profile.id,
          profile,
        ])
      );

      setFriendsWithProfiles(friendProfiles);

      setReceivedMessages(
        received.map((item) => ({
          ...item,
          senderProfile: profileMap.get(item.sender_id) || null,
        }))
      );

      // Show an unlocked message popup if it has not been dismissed
      const nextPopup = received.find((item) => {
        const isUnlocked =
          new Date(item.unlock_at).getTime() <= Date.now();

        const wasDismissed = localStorage.getItem(
          `chitzyy_future_popup_${item.future_message_id}`
        );

        return isUnlocked && item.message && !wasDismissed;
      });

      if (nextPopup) {
        setPopupMessage(nextPopup);
      }
    } catch (err) {
      console.error("Future messages error:", err);
      setError(err.message || "Unable to load future messages.");
    } finally {
      setLoading(false);
    }
  }, []);

  const [unusedFriends, setFriendsWithProfiles] = useState([]);

  useEffect(() => {
    loadData();

    const interval = setInterval(() => {
      loadData();
    }, 15000);

    return () => clearInterval(interval);
  }, [loadData]);

  function getFriendName(profile) {
    return profile?.full_name || profile?.username || "Chitzyy User";
  }

  function formatDate(date) {
    return new Date(date).toLocaleString([], {
      dateStyle: "medium",
      timeStyle: "short",
    });
  }

  async function sendMessage() {
    setError("");
    setSuccess("");

    if (!selectedFriend || !message.trim() || !unlockAt) {
      setError("Please select a friend, write a message and choose unlock time.");
      return;
    }

    const selectedDate = new Date(unlockAt);

    if (Number.isNaN(selectedDate.getTime()) || selectedDate <= new Date()) {
      setError("Please select a valid future date and time.");
      return;
    }

    setSending(true);

    try {
      const { error: sendError } = await supabase.rpc(
        "send_future_message",
        {
          p_receiver_id: selectedFriend,
          p_content: message.trim(),
          p_unlock_at: selectedDate.toISOString(),
        }
      );

      if (sendError) throw sendError;

      setMessage("");
      setUnlockAt("");
      setSelectedFriend("");
      setSuccess("Your Future Message has been sealed and sent! 💌");

      await loadData();
    } catch (err) {
      console.error("Send future message error:", err);
      setError(err.message || "Could not send your message.");
    } finally {
      setSending(false);
    }
  }

  function closePopup() {
    if (popupMessage) {
      localStorage.setItem(
        `chitzyy_future_popup_${popupMessage.future_message_id}`,
        "true"
      );
    }

    setPopupMessage(null);
  }

  function openMessage(item) {
    if (!item.message) return;
    setPopupMessage(item);
  }

  if (loading) {
    return (
      <div className="future-page">
        <div className="future-loading">Loading your time capsules...</div>
      </div>
    );
  }

  return (
    <div className="future-page">
      <div className="future-container">
        <header className="future-heading">
          <span className="future-eyebrow">A little gift for tomorrow</span>
          <h1>Message From Future 💌</h1>
          <p>
            Send a message today. Let the future reveal it.
          </p>
        </header>

        <section className="future-card">
          <h2>Create a Time Capsule ✨</h2>

          <label htmlFor="future-friend">Choose your friend</label>

          <select
            id="future-friend"
            value={selectedFriend}
            onChange={(e) => setSelectedFriend(e.target.value)}
          >
            <option value="">Select a friend</option>
            {friends.map((friend) => (
              <option key={friend.id} value={friend.id}>
                {getFriendName(friend)}
              </option>
            ))}
          </select>

          {friends.length === 0 && (
            <p className="future-hint">
              You don't have any accepted friends yet.
            </p>
          )}

          <label htmlFor="future-message">Your message</label>

          <textarea
            id="future-message"
            placeholder="Write something special for your friend..."
            value={message}
            maxLength={10000}
            onChange={(e) => setMessage(e.target.value)}
          />

          <label htmlFor="future-unlock">Choose unlock date and time</label>

          <input
            id="future-unlock"
            type="datetime-local"
            value={unlockAt}
            min={new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
              .toISOString()
              .slice(0, 16)}
            onChange={(e) => setUnlockAt(e.target.value)}
          />

          <p className="future-hint">
            Your friend will see who sent the message and when it unlocks.
            The message itself stays locked until that time.
          </p>

          {error && <div className="future-error">{error}</div>}
          {success && <div className="future-success">{success}</div>}

          <button
            className="future-send-btn"
            onClick={sendMessage}
            disabled={sending || friends.length === 0}
          >
            {sending ? "Sending..." : "Seal & Send Message 💌"}
          </button>
        </section>

        <section className="future-section">
          <h2>Messages Sent by You ✨</h2>

          {sentMessages.length === 0 ? (
            <p className="future-empty">
              Your sent time capsules will appear here.
            </p>
          ) : (
            <div className="future-message-list">
              {sentMessages.map((item) => {
                const friend = friends.find(
                  (profile) => profile.id === item.receiver_id
                );

                const isUnlocked =
                  new Date(item.unlock_at).getTime() <= Date.now();

                return (
                  <article className="future-message-item" key={item.id}>
                    <div className="future-item-top">
                      <strong>To: {getFriendName(friend)}</strong>
                      <span className={isUnlocked ? "future-unlocked" : "future-locked"}>
                        {isUnlocked ? "Unlock time reached" : "🔒 Locked for friend"}
                      </span>
                    </div>

                    <p className="future-own-message">{item.content}</p>

                    <small>
                      Unlocks: {formatDate(item.unlock_at)}
                    </small>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <section className="future-section">
          <h2>Messages Received 💜</h2>

          {receivedMessages.length === 0 ? (
            <p className="future-empty">
              Messages sent to you will appear here.
            </p>
          ) : (
            <div className="future-message-list">
              {receivedMessages.map((item) => {
                const isUnlocked = Boolean(item.message);

                return (
                  <article className="future-message-item" key={item.id}>
                    <div className="future-item-top">
                      <strong>
                        From: {getFriendName(item.senderProfile)}
                      </strong>

                      <span className={isUnlocked ? "future-unlocked" : "future-locked"}>
                        {isUnlocked ? "Unlocked ✨" : "🔒 Locked"}
                      </span>
                    </div>

                    <p className="future-hint">
                      {isUnlocked
                        ? "Your future message is ready."
                        : "Someone has sent you a message from the future."}
                    </p>

                    <small>
                      Opens: {formatDate(item.unlock_at)}
                    </small>

                    {isUnlocked && (
                      <button
                        className="future-open-btn"
                        onClick={() => openMessage(item)}
                      >
                        Read Message
                      </button>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {popupMessage && popupMessage.message && (
        <div className="future-popup-backdrop" onClick={closePopup}>
          <div
            className="future-popup"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="future-popup-close"
              onClick={closePopup}
              aria-label="Close message"
            >
              ×
            </button>

            <span className="future-popup-label">
              A message from your past 💜
            </span>

            <h2>
              {getFriendName(popupMessage.senderProfile)}
            </h2>

            <p className="future-popup-date">
              Unlocked: {formatDate(popupMessage.unlock_at)}
            </p>

            <div className="future-popup-content">
              {popupMessage.message.content}
            </div>

            <button
              className="future-open-btn"
              onClick={closePopup}
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default FutureMessage;
