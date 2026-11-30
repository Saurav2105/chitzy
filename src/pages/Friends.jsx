
import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { supabase } from "../lib/supabase";

function Friends() {
  const [userId, setUserId] = useState(null);
  const [search, setSearch] = useState("");
  const [users, setUsers] = useState([]);
  const [requests, setRequests] = useState([]);
  const [friends, setFriends] = useState([]);
  const [sent, setSent] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadData = useCallback(async (uid) => {
    if (!uid) return;

    setError("");

    const { data: relations, error: relationError } = await supabase
      .from("friendships")
      .select("*")
      .or(`sender_id.eq.${uid},receiver_id.eq.${uid}`);

    if (relationError) {
      setError(relationError.message);
      setLoading(false);
      return;
    }

    const acceptedRelations = (relations || []).filter(
      (relation) => relation.status === "accepted"
    );

    const acceptedIds = [
      ...new Set(
        acceptedRelations.map((relation) =>
          relation.sender_id === uid
            ? relation.receiver_id
            : relation.sender_id
        )
      )
    ];

    const profileMap = {};

    if (acceptedIds.length) {
      const { data: profiles, error: profileError } = await supabase
        .from("profiles")
        .select("id, username, full_name, avatar_url")
        .in("id", acceptedIds);

      if (profileError) {
        setError(profileError.message);
      }

      (profiles || []).forEach((profile) => {
        profileMap[profile.id] = profile;
      });
    }

    const { data: pendingProfiles, error: pendingError } =
      await supabase.rpc("get_pending_friend_profiles");

    if (pendingError) {
      setError(pendingError.message);
    } else {
      (pendingProfiles || []).forEach((profile) => {
        profileMap[profile.user_id] = {
          id: profile.user_id,
          username: profile.username,
          full_name: profile.full_name,
          avatar_url: profile.avatar_url
        };
      });
    }

    const incoming = [];
    const outgoing = [];
    const accepted = [];

    (relations || []).forEach((relation) => {
      const otherId =
        relation.sender_id === uid
          ? relation.receiver_id
          : relation.sender_id;

      const profile = profileMap[otherId];
      if (!profile) return;

      const item = {
        ...profile,
        friendshipId: relation.id
      };

      if (relation.status === "accepted") {
        accepted.push(item);
      } else if (relation.status === "pending") {
        if (relation.receiver_id === uid) {
          incoming.push(item);
        } else {
          outgoing.push(item);
        }
      }
    });

    setRequests(incoming);
    setSent(outgoing);
    setFriends(accepted);
    setLoading(false);
  }, []);

  useEffect(() => {
    let channel;
    let active = true;

    async function initialize() {
      const {
        data: { user }
      } = await supabase.auth.getUser();

      if (!active) return;

      if (!user) {
        setLoading(false);
        return;
      }

      setUserId(user.id);
      await loadData(user.id);

      if (!active) return;

      channel = supabase
        .channel("friendships-live-" + user.id)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "friendships"
          },
          () => loadData(user.id)
        )
        .subscribe();
    }

    initialize();

    return () => {
      active = false;

      if (channel) {
        supabase.removeChannel(channel);
      }
    };
  }, [loadData]);

  async function searchUsers() {
    if (!userId) return;

    const term = search.trim();

    if (!term) {
      setUsers([]);
      return;
    }

    setError("");

    const { data, error } = await supabase.rpc("search_users", {
      search_term: term
    });

    if (error) {
      setError(error.message);
      return;
    }

    setUsers(data || []);
  }

  async function sendRequest(id) {
    setError("");

    const { error } = await supabase.from("friendships").insert({
      sender_id: userId,
      receiver_id: id,
      status: "pending"
    });

    if (error) {
      setError(
        error.code === "23505"
          ? "A request already exists."
          : error.message
      );
      return;
    }

    await loadData(userId);
    await searchUsers();
  }

  async function respondToRequest(id, status) {
    setError("");

    const { error } = await supabase
      .from("friendships")
      .update({
        status,
        updated_at: new Date().toISOString()
      })
      .eq("id", id);

    if (error) {
      setError(error.message);
      return;
    }

    await loadData(userId);
  }

  async function removeFriend(id) {
    const friend = friends.find((item) => item.id === id);

    if (!friend) return;

    const confirmed = window.confirm(
      `Remove ${friend.full_name || friend.username} from your friends?`
    );

    if (!confirmed) return;

    const { error } = await supabase
      .from("friendships")
      .delete()
      .eq("id", friend.friendshipId);

    if (error) {
      setError(error.message);
      return;
    }

    await loadData(userId);
  }

  function UserCard({ user, children }) {
    return (
      <div className="friend-card" key={user.id}>
        <Link
          to={`/profile/${user.id}`}
          className="friend-profile-link"
        >
          <div className="friend-avatar">
            {user.avatar_url ? (
              <img src={user.avatar_url} alt="" />
            ) : (
              (user.full_name || user.username || "?")
                .charAt(0)
                .toUpperCase()
            )}
          </div>

          <h3>{user.full_name || user.username}</h3>
          <p>@{user.username || "user"}</p>
        </Link>

        {children}
      </div>
    );
  }

  return (
    <div className="friends-page">
      <h1>Discover Friends 💜</h1>
      <p>Find real people and make new memories!</p>

      <div className="friends-search-row">
        <input
          className="friends-search"
          placeholder="Search by name or username..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") searchUsers();
          }}
        />

        <button onClick={searchUsers}>Search</button>
      </div>

      {error && <p className="auth-error">{error}</p>}

      {search.trim() && (
        <>
          <h2>Search Results</h2>

          <div className="friends-grid">
            {users.map((user) => {
              const isFriend = friends.some(
                (friend) => friend.id === user.id
              );

              const isSent = sent.some(
                (friend) => friend.id === user.id
              );

              const isIncoming = requests.some(
                (friend) => friend.id === user.id
              );

              return (
                <UserCard user={user} key={user.id}>
                  {isFriend ? (
                    <span>Friends ✓</span>
                  ) : isIncoming ? (
                    <span>Request received</span>
                  ) : (
                    <button
                      disabled={isSent}
                      onClick={() => sendRequest(user.id)}
                    >
                      {isSent ? "Request Sent ✓" : "Add Friend +"}
                    </button>
                  )}
                </UserCard>
              );
            })}

            {users.length === 0 && (
              <p>No users found. Search for a registered username.</p>
            )}
          </div>
        </>
      )}

      <h2 className="requests-heading">
        Incoming Requests ({requests.length})
      </h2>

      <div className="friends-grid">
        {requests.map((user) => (
          <UserCard user={user} key={user.id}>
            <button
              onClick={() =>
                respondToRequest(user.friendshipId, "accepted")
              }
            >
              Accept
            </button>

            <button
              className="reject-btn"
              onClick={() =>
                respondToRequest(user.friendshipId, "rejected")
              }
            >
              Reject
            </button>
          </UserCard>
        ))}

        {!loading && requests.length === 0 && (
          <p>No pending requests.</p>
        )}
      </div>

      <h2 className="requests-heading">
        My Friends ({friends.length})
      </h2>

      <div className="friends-grid">
        {friends.map((user) => (
          <UserCard user={user} key={user.id}>
            <Link to={`/chat/${user.id}`}>Message</Link>

            <button
              className="reject-btn"
              onClick={() => removeFriend(user.id)}
            >
              Remove Friend
            </button>
          </UserCard>
        ))}

        {!loading && friends.length === 0 && (
          <p>You haven't connected with anyone yet.</p>
        )}
      </div>

      {loading && <p>Loading friends...</p>}
    </div>
  );
}

export default Friends;
