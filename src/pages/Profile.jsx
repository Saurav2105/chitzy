
import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { supabase } from "../lib/supabase";

const avatarSeeds = [
  "Felix", "Milo", "Oliver", "Leo",
  "Max", "Charlie", "Rocky", "Luna",
  "Bella", "Coco", "Mia", "Zoe"
];

function getAvatar(seed) {
  return `https://api.dicebear.com/9.x/adventurer/svg?seed=${encodeURIComponent(seed)}`;
}

function Profile() {
  const { id } = useParams();
  const navigate = useNavigate();
  const fileInputRef = useRef(null);

  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);

  const [name, setName] = useState("");
  const [username, setUsername] = useState("");
  const [bio, setBio] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [selectedFile, setSelectedFile] = useState(null);

  const [friendCount, setFriendCount] = useState(0);
  const [friendship, setFriendship] = useState(null);

  const [privatePreview, setPrivatePreview] = useState(false);
  const [isEditing, setIsEditing] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [requestLoading, setRequestLoading] = useState(false);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const isOwnProfile = user && (!id || id === user.id);

  useEffect(() => {
    loadProfile();
  }, [id]);

  async function loadProfile() {
    setLoading(true);
    setError("");
    setSuccess("");
    setProfile(null);
    setFriendship(null);
    setPrivatePreview(false);
    setIsEditing(false);
    setSelectedFile(null);

    const {
      data: { user: currentUser },
      error: authError
    } = await supabase.auth.getUser();

    if (authError || !currentUser) {
      setError("Please login to view this profile.");
      setLoading(false);
      return;
    }

    setUser(currentUser);

    const targetId = id || currentUser.id;
    const ownProfile = targetId === currentUser.id;

    if (!ownProfile) {
      const { data: relations, error: relationError } = await supabase
        .from("friendships")
        .select("id, sender_id, receiver_id, status")
        .or(
          `sender_id.eq.${currentUser.id},receiver_id.eq.${currentUser.id}`
        );

      if (relationError) {
        setError(relationError.message);
        setLoading(false);
        return;
      }

      const relation = (relations || []).find(
        (item) =>
          (item.sender_id === targetId &&
            item.receiver_id === currentUser.id) ||
          (item.receiver_id === targetId &&
            item.sender_id === currentUser.id)
      );

      setFriendship(relation || null);
    }

    const { data, error: profileError } = await supabase
      .from("profiles")
      .select("id, username, full_name, avatar_url, bio, is_private")
      .eq("id", targetId)
      .maybeSingle();

    if (profileError) {
      setError(profileError.message);
      setLoading(false);
      return;
    }

    let profileData = data;

    if (!profileData && !ownProfile) {
      const { data: targetProfiles, error: searchError } =
        await supabase.rpc("search_users", {
          search_term: targetId
        });

      if (searchError) {
        setError(searchError.message);
        setLoading(false);
        return;
      }

      profileData = (targetProfiles || []).find(
        (item) => item.id === targetId
      ) || null;

      if (profileData) {
        setPrivatePreview(true);
      }
    }

    if (!profileData) {
      setLoading(false);
      return;
    }

    setProfile(profileData);
    setName(profileData.full_name || "");
    setUsername(profileData.username || "");
    setAvatarUrl(profileData.avatar_url || "");
    setBio(profileData.bio || "");

    if (ownProfile) {
      const { data: friendships, error: friendsError } = await supabase
        .from("friendships")
        .select("sender_id, receiver_id")
        .eq("status", "accepted")
        .or(
          `sender_id.eq.${currentUser.id},receiver_id.eq.${currentUser.id}`
        );

      if (friendsError) {
        setError(friendsError.message);
      } else {
        const uniqueFriends = new Set(
          (friendships || []).map((relation) =>
            relation.sender_id === currentUser.id
              ? relation.receiver_id
              : relation.sender_id
          )
        );

        setFriendCount(uniqueFriends.size);
      }
    }

    setLoading(false);
  }

  function handlePhotoChange(event) {
    const file = event.target.files?.[0];

    if (!file) return;

    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp"
    ];

    if (!allowedTypes.includes(file.type)) {
      setError("Please select a JPG, PNG or WEBP image.");
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      setError("Image size must be less than 2 MB.");
      return;
    }

    setError("");
    setSelectedFile(file);
    setAvatarUrl(URL.createObjectURL(file));
  }

  function chooseBitmoji(seed) {
    setSelectedFile(null);
    setAvatarUrl(getAvatar(seed));

    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  async function saveProfile() {
    if (!user || !isOwnProfile) return;

    if (!name.trim() || !username.trim()) {
      setError("Name and username cannot be empty.");
      return;
    }

    setSaving(true);
    setError("");
    setSuccess("");

    let finalAvatarUrl = avatarUrl;

    try {
      if (selectedFile) {
        const filePath = `${user.id}/${Date.now()}-${selectedFile.name}`;

        const { error: uploadError } = await supabase.storage
          .from("profile-photos")
          .upload(filePath, selectedFile, {
            contentType: selectedFile.type,
            cacheControl: "3600",
            upsert: false
          });

        if (uploadError) throw uploadError;

        const { data: publicUrlData } = supabase.storage
          .from("profile-photos")
          .getPublicUrl(filePath);

        finalAvatarUrl = publicUrlData.publicUrl;
      }

      const { data: updatedProfile, error: updateError } = await supabase
        .from("profiles")
        .update({
          full_name: name.trim(),
          username: username.trim(),
          avatar_url: finalAvatarUrl || null,
          bio: bio.trim()
        })
        .eq("id", user.id)
        .select("id")
        .maybeSingle();

      if (updateError) throw updateError;

      if (!updatedProfile) {
        throw new Error("Profile row was not found. Please contact support.");
      }

      setAvatarUrl(finalAvatarUrl);
      setSelectedFile(null);

      setProfile((previous) => ({
        ...previous,
        full_name: name.trim(),
        username: username.trim(),
        avatar_url: finalAvatarUrl,
        bio: bio.trim()
      }));

      setIsEditing(false);
      setSuccess("Profile updated successfully! 💜");
    } catch (err) {
      setError(err.message || "Could not update profile.");
    } finally {
      setSaving(false);
    }
  }

  async function sendFriendRequest() {
    if (!user || !id || requestLoading) return;

    setRequestLoading(true);
    setError("");
    setSuccess("");

    if (friendship) {
      setError("A friendship request or connection already exists.");
      setRequestLoading(false);
      return;
    }

    const { error: requestError } = await supabase
      .from("friendships")
      .insert({
        sender_id: user.id,
        receiver_id: id,
        status: "pending"
      });

    if (requestError) {
      setError(
        requestError.code === "23505"
          ? "A friend request already exists."
          : requestError.message
      );
    } else {
      setSuccess("Friend request sent! 💜");
      await loadProfile();
    }

    setRequestLoading(false);
  }

  async function respondToRequest(status) {
    if (!friendship || requestLoading) return;

    setRequestLoading(true);
    setError("");
    setSuccess("");

    const { error: updateError } = await supabase
      .from("friendships")
      .update({
        status,
        updated_at: new Date().toISOString()
      })
      .eq("id", friendship.id);

    if (updateError) {
      setError(updateError.message);
    } else {
      setSuccess(
        status === "accepted"
          ? "Friend request accepted! 💜"
          : "Friend request rejected."
      );

      await loadProfile();
    }

    setRequestLoading(false);
  }

  function renderFriendActions() {
    const isOutgoingRequest =
      friendship?.status === "pending" &&
      friendship.sender_id === user.id;

    const isIncomingRequest =
      friendship?.status === "pending" &&
      friendship.receiver_id === user.id;

    if (friendship?.status === "accepted") {
      return <span>Connected on Chitzyy 💜</span>;
    }

    if (isOutgoingRequest) {
      return (
        <button className="edit-profile-btn" disabled>
          Request Sent ✓
        </button>
      );
    }

    if (isIncomingRequest) {
      return (
        <>
          <button
            className="edit-profile-btn"
            onClick={() => respondToRequest("accepted")}
            disabled={requestLoading}
          >
            Accept Friend Request
          </button>

          <button
            className="cancel-profile-btn"
            onClick={() => respondToRequest("rejected")}
            disabled={requestLoading}
          >
            Reject Request
          </button>
        </>
      );
    }

    if (friendship?.status === "rejected") {
      return (
        <button className="edit-profile-btn" disabled>
          Request Not Accepted
        </button>
      );
    }

    return (
      <button
        className="edit-profile-btn"
        onClick={sendFriendRequest}
        disabled={requestLoading}
      >
        {requestLoading ? "Sending..." : "Add Friend +"}
      </button>
    );
  }

  if (loading) {
    return (
      <div className="profile-page">
        Loading profile...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="profile-page">
        {error || "Please login to continue."}
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="profile-page">
        <div className="profile-card">
          <h1>Profile Not Found</h1>
          <p>This profile could not be found or is unavailable.</p>

          <button
            className="cancel-profile-btn"
            onClick={() => navigate("/friends")}
          >
            Back to Friends
          </button>

          {error && <p className="auth-error">{error}</p>}
        </div>
      </div>
    );
  }

  if (privatePreview && !isOwnProfile) {
    return (
      <div className="profile-page">
        <div className="profile-card">
          <div className="profile-avatar">
            {avatarUrl ? (
              <img src={avatarUrl} alt="Profile avatar" />
            ) : (
              (name || username || "?").charAt(0).toUpperCase()
            )}
          </div>

          <h1>{name}</h1>

          <p className="profile-username">
            @{username}
          </p>

          <h2>🔒 This Account is Private</h2>

          <p>
            Send a friend request to see this person's full profile.
          </p>

          {renderFriendActions()}

          <button
            className="cancel-profile-btn"
            onClick={() => navigate("/friends")}
          >
            Back to Friends
          </button>

          {error && <p className="auth-error">{error}</p>}
          {success && <p className="profile-success">{success}</p>}
        </div>
      </div>
    );
  }

  const isAcceptedFriend = friendship?.status === "accepted";

  return (
    <div className="profile-page">
      <div className="profile-card">

        <div className="profile-avatar">
          {avatarUrl ? (
            <img src={avatarUrl} alt="Profile avatar" />
          ) : (
            (name || username || "?").charAt(0).toUpperCase()
          )}
        </div>

        {isEditing && isOwnProfile ? (
          <>
            <h1>Edit Profile ✨</h1>

            <div className="profile-photo-actions">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
              >
                Upload Photo 📷
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handlePhotoChange}
                hidden
              />
            </div>

            <h3 className="avatar-picker-title">
              Choose Your Avatar 🎨
            </h3>

            <div className="bitmoji-grid">
              {avatarSeeds.map((seed) => {
                const image = getAvatar(seed);

                return (
                  <button
                    type="button"
                    className={`bitmoji-option ${
                      avatarUrl === image ? "selected" : ""
                    }`}
                    key={seed}
                    onClick={() => chooseBitmoji(seed)}
                    title={seed}
                  >
                    <img src={image} alt={`${seed} avatar`} />
                  </button>
                );
              })}
            </div>

            <input
              type="text"
              placeholder="Your full name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />

            <input
              type="text"
              placeholder="Username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />

            <textarea
              placeholder="Write your bio..."
              value={bio}
              onChange={(e) => setBio(e.target.value)}
            />

            <button
              className="edit-profile-btn"
              onClick={saveProfile}
              disabled={saving}
            >
              {saving ? "Saving..." : "Save Changes ✓"}
            </button>

            <button
              className="cancel-profile-btn"
              onClick={() => {
                setIsEditing(false);
                setSelectedFile(null);
                loadProfile();
              }}
              disabled={saving}
            >
              Cancel
            </button>
          </>
        ) : (
          <>
            <h1>{name}</h1>

            <p className="profile-username">
              @{username}
            </p>

            <p className="profile-bio">
              {bio || "No bio added yet."}
            </p>

            {isOwnProfile ? (
              <>
                <div className="profile-stats">
                  <div>
                    <h2>{friendCount}</h2>
                    <p>Friends</p>
                  </div>
                </div>

                <button
                  className="edit-profile-btn"
                  onClick={() => {
                    setError("");
                    setSuccess("");
                    setIsEditing(true);
                  }}
                >
                  Edit Profile ✏️
                </button>
              </>
            ) : (
              <>
                <div className="profile-stats">
                  <div>
                    <h2>{isAcceptedFriend ? "✓" : "•"}</h2>
                    <p>
                      {isAcceptedFriend ? "Friends" : "Not Friends"}
                    </p>
                  </div>
                </div>

                {renderFriendActions()}
              </>
            )}
          </>
        )}

        {error && <p className="auth-error">{error}</p>}
        {success && <p className="profile-success">{success}</p>}

      </div>
    </div>
  );
}

export default Profile;
