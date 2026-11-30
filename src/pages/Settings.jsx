
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";

function Settings() {
  const navigate = useNavigate();

  const [darkMode, setDarkMode] = useState(
    () => localStorage.getItem("chitzy-dark-mode") === "true"
  );

  const [notifications, setNotifications] = useState(
    () => localStorage.getItem("chitzy-notifications") !== "false"
  );

  const [profileOpen, setProfileOpen] = useState(false);
  const [profile, setProfile] = useState(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState("");
  const [loggingOut, setLoggingOut] = useState(false);
  const [error, setError] = useState("");

  const [privateAccount, setPrivateAccount] = useState(false);
  const [privacyLoading, setPrivacyLoading] = useState(true);
  const [privacySaving, setPrivacySaving] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle("dark-theme", darkMode);
    localStorage.setItem("chitzy-dark-mode", String(darkMode));
  }, [darkMode]);

  useEffect(() => {
    localStorage.setItem("chitzy-notifications", String(notifications));

    window.dispatchEvent(
      new CustomEvent("chitzy-notifications-changed", {
        detail: { enabled: notifications }
      })
    );
  }, [notifications]);

  useEffect(() => {
    async function loadPrivacy() {
      const { data: { user }, error: authError } =
        await supabase.auth.getUser();

      if (authError || !user) {
        setError("Could not verify your account.");
        setPrivacyLoading(false);
        return;
      }

      const { data, error: dbError } = await supabase
        .from("profiles")
        .select("is_private")
        .eq("id", user.id)
        .maybeSingle();

      if (dbError) {
        setError(dbError.message);
      } else {
        setPrivateAccount(data?.is_private ?? false);
      }

      setPrivacyLoading(false);
    }

    loadPrivacy();
  }, []);

  async function togglePrivacy() {
    if (privacySaving || privacyLoading) return;

    const nextValue = !privateAccount;
    setPrivacySaving(true);
    setError("");

    const { data: { user }, error: authError } =
      await supabase.auth.getUser();

    if (authError || !user) {
      setError("Please login again.");
      setPrivacySaving(false);
      return;
    }

    const { error: updateError } = await supabase
      .from("profiles")
      .update({ is_private: nextValue })
      .eq("id", user.id);

    if (updateError) {
      setError(updateError.message);
    } else {
      setPrivateAccount(nextValue);
    }

    setPrivacySaving(false);
  }

  async function loadProfile() {
    setProfileLoading(true);
    setProfileError("");

    const { data: { user }, error: userError } =
      await supabase.auth.getUser();

    if (userError || !user) {
      setProfileError("Could not load your account details.");
      setProfileLoading(false);
      return;
    }

    const { data, error: dbError } = await supabase
      .from("profiles")
      .select("id, username, full_name, avatar_url, created_at")
      .eq("id", user.id)
      .maybeSingle();

    if (dbError) {
      setProfileError(dbError.message);
      setProfileLoading(false);
      return;
    }

    setProfile({
      id: user.id,
      email: user.email || "Not available",
      full_name:
        data?.full_name ||
        user.user_metadata?.full_name ||
        "Not added",
      username:
        data?.username ||
        user.user_metadata?.username ||
        "Not added",
      avatar_url: data?.avatar_url || null,
      created_at: data?.created_at || user.created_at
    });

    setProfileLoading(false);
  }

  async function toggleProfile() {
    const nextState = !profileOpen;
    setProfileOpen(nextState);

    if (nextState && !profile) {
      await loadProfile();
    }
  }

  async function logout() {
    const confirmed = window.confirm("Are you sure you want to logout?");
    if (!confirmed) return;

    setLoggingOut(true);
    setError("");

    const { error } = await supabase.auth.signOut();

    if (error) {
      setError(error.message);
      setLoggingOut(false);
      return;
    }

    navigate("/login", { replace: true });
  }

  return (
    <div className="settings-page">
      <h1>Settings ⚙️</h1>
      <p>Manage your CHITZY experience.</p>

      <div className="settings-container">

        <div className="settings-section">
          <h2>About My Profile 👤</h2>

          <div className="setting-item">
            <div>
              <h3>My Profile Details</h3>
              <p>View your account information.</p>
            </div>

            <button
              type="button"
              onClick={toggleProfile}
              aria-expanded={profileOpen}
            >
              {profileOpen ? "Hide Details" : "View Details"}
            </button>
          </div>

          {profileOpen && (
            <div className="about-profile-details">
              {profileLoading ? (
                <p>Loading profile details...</p>
              ) : profileError ? (
                <p className="auth-error">{profileError}</p>
              ) : profile ? (
                <>
                  <div className="about-profile-avatar">
                    {profile.avatar_url ? (
                      <img src={profile.avatar_url} alt="Profile" />
                    ) : (
                      profile.full_name.charAt(0).toUpperCase()
                    )}
                  </div>

                  <div className="profile-detail-row">
                    <span>Full Name</span>
                    <strong>{profile.full_name}</strong>
                  </div>

                  <div className="profile-detail-row">
                    <span>Username</span>
                    <strong>@{profile.username}</strong>
                  </div>

                  <div className="profile-detail-row">
                    <span>Email Address</span>
                    <strong>{profile.email}</strong>
                  </div>

                  <div className="profile-detail-row">
                    <span>User ID</span>
                    <strong className="profile-user-id">{profile.id}</strong>
                  </div>

                  <div className="profile-detail-row">
                    <span>Account Created</span>
                    <strong>
                      {profile.created_at
                        ? new Date(profile.created_at).toLocaleDateString()
                        : "Not available"}
                    </strong>
                  </div>

                  <button
                    type="button"
                    onClick={() => navigate("/profile")}
                  >
                    Edit My Profile
                  </button>
                </>
              ) : null}
            </div>
          )}
        </div>

        <div className="settings-section">
          <h2>Appearance 🎨</h2>

          <div className="setting-item">
            <div>
              <h3>Dark Mode</h3>
              <p>Change your app appearance.</p>
            </div>

            <input
              type="checkbox"
              checked={darkMode}
              onChange={(e) => setDarkMode(e.target.checked)}
            />
          </div>
        </div>

        <div className="settings-section">
          <h2>Notifications 🔔</h2>

          <div className="setting-item">
            <div>
              <h3>Notifications</h3>
              <p>Save your notification preference.</p>
            </div>

            <input
              type="checkbox"
              checked={notifications}
              onChange={(e) => setNotifications(e.target.checked)}
            />
          </div>
        </div>

        <div className="settings-section">
          <h2>Privacy 🔒</h2>

          <div className="setting-item">
            <div>
              <h3>Private Account</h3>
              <p>
                {privateAccount
                  ? "Only accepted friends can view your full profile."
                  : "Everyone can view your public profile."}
              </p>
              {privacySaving && <small>Saving privacy settings...</small>}
            </div>

            <input
              type="checkbox"
              checked={privateAccount}
              disabled={privacyLoading || privacySaving}
              onChange={togglePrivacy}
            />
          </div>

          {privacyLoading && <p>Loading privacy settings...</p>}
        </div>

        <div className="settings-section account-section">
          <h2>Account 👤</h2>

          <div className="setting-item">
            <div>
              <h3>Logout</h3>
              <p>Sign out of your account.</p>
            </div>

            <button onClick={logout} disabled={loggingOut}>
              {loggingOut ? "Logging out..." : "Logout"}
            </button>
          </div>
        </div>

        {error && <p className="auth-error">{error}</p>}
      </div>
    </div>
  );
}

export default Settings;
