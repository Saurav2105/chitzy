
import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

function Notifications() {
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(null);
  const [currentUser, setCurrentUser] = useState(null);
  const [error, setError] = useState("");

  async function loadNotifications(userId) {
    const { data, error } = await supabase
      .from("notifications")
      .select("*")
      .eq("recipient_id", userId)
      .order("created_at", { ascending: false });

    if (error) {
      setError(error.message);
      return;
    }

    const actorIds = [
      ...new Set(
        (data || [])
          .map((item) => item.actor_id)
          .filter(Boolean)
      )
    ];

    let profiles = [];

    if (actorIds.length > 0) {
      const { data: profileData, error: profileError } =
        await supabase
          .from("profiles")
          .select("id, username, full_name")
          .in("id", actorIds);

      if (profileError) {
        console.error(profileError.message);
      }

      profiles = profileData || [];
    }

    const formatted = (data || []).map((item) => {
      const profile = profiles.find(
        (person) => person.id === item.actor_id
      );

      return {
        ...item,
        actorName:
          profile?.full_name ||
          profile?.username ||
          "Someone"
      };
    });

    setNotifications(formatted);
    setError("");
  }

  useEffect(() => {
    let channel;

    async function initialize() {
      const { data, error } = await supabase.auth.getUser();

      if (error || !data.user) {
        setError("Please login to see your notifications.");
        setLoading(false);
        return;
      }

      const userId = data.user.id;
      setCurrentUser(userId);

      await loadNotifications(userId);

      channel = supabase
        .channel(`notifications-${userId}`)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "notifications",
            filter: `recipient_id=eq.${userId}`
          },
          () => {
            loadNotifications(userId);
          }
        )
        .subscribe();

      setLoading(false);
    }

    initialize();

    return () => {
      if (channel) {
        supabase.removeChannel(channel);
      }
    };
  }, []);

  async function handleRequest(friendshipId, status) {
    if (!currentUser) return;

    setProcessing(friendshipId);

    const { error } = await supabase
      .from("friendships")
      .update({
        status,
        updated_at: new Date().toISOString()
      })
      .eq("id", friendshipId)
      .eq("receiver_id", currentUser)
      .eq("status", "pending");

    if (error) {
      alert("Could not update request: " + error.message);
    } else {
      await loadNotifications(currentUser);
    }

    setProcessing(null);
  }

  async function deleteNotification(notificationId) {
    if (!currentUser) return;

    const { error } = await supabase
      .from("notifications")
      .delete()
      .eq("id", notificationId)
      .eq("recipient_id", currentUser);

    if (error) {
      alert("Could not delete notification: " + error.message);
    } else {
      setNotifications((previous) =>
        previous.filter((item) => item.id !== notificationId)
      );
    }
  }

  function formatTime(value) {
    return new Date(value).toLocaleString("en-IN", {
      dateStyle: "medium",
      timeStyle: "short"
    });
  }

  const unreadCount = notifications.filter(
    (item) => !item.read_at
  ).length;

  return (
    <div className="notifications-page">
      <h1>Notifications 🔔</h1>

      <p>
        You have {unreadCount} unread notifications.
      </p>

      {loading ? (
        <p>Loading notifications...</p>
      ) : error ? (
        <p>{error}</p>
      ) : notifications.length === 0 ? (
        <div className="empty-notifications">
          <span>🔕</span>
          <h2>All caught up!</h2>
          <p>You have no notifications right now.</p>
        </div>
      ) : (
        <div className="notification-list">
          {notifications.map((item) => (
            <div
              className={`notification-card ${
                item.read_at ? "read" : "unread"
              }`}
              key={item.id}
            >
              <div className="notification-icon">
                {item.notification_type === "friend_request"
                  ? "👋"
                  : "💜"}
              </div>

              <div className="notification-details">
                {item.notification_type === "friend_request" ? (
                  <>
                    <h3>New Friend Request</h3>
                    <p>
                      {item.actorName} sent you a friend request.
                    </p>
                    <small>
                      Received: {formatTime(item.created_at)}
                    </small>

                    <div className="notification-actions">
                      <button
                        disabled={processing === item.friendship_id}
                        onClick={() =>
                          handleRequest(item.friendship_id, "accepted")
                        }
                      >
                        {processing === item.friendship_id
                          ? "Please wait..."
                          : "Accept"}
                      </button>

                      <button
                        className="clear-btn"
                        disabled={processing === item.friendship_id}
                        onClick={() =>
                          handleRequest(item.friendship_id, "rejected")
                        }
                      >
                        Reject
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <h3>Friend Request Accepted 🎉</h3>
                    <p>
                      {item.actorName} accepted your friend request.
                    </p>
                    <small>
                      Accepted on: {formatTime(item.created_at)}
                    </small>
                  </>
                )}
              </div>

              <button
                className="clear-btn"
                onClick={() => deleteNotification(item.id)}
                title="Delete notification"
              >
                Delete
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default Notifications;
