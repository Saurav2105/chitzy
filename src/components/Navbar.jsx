
import { useEffect, useState } from "react";
import { NavLink, Link, useNavigate } from "react-router-dom";
import { supabase } from "../lib/supabase";

function Icon({ name }) {
  const paths = {
    home: <><path d="m3 10 9-7 9 7" /><path d="M5 9v12h14V9" /><path d="M9 21v-7h6v7" /></>,
    friends: <><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" /><circle cx="10" cy="7" r="4" /><path d="M20 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></>,
    chat: <><path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8v.5z" /></>,
    bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" /><path d="M10 21h4" /></>,
    profile: <><circle cx="12" cy="8" r="4" /><path d="M5 21a7 7 0 0 1 14 0" /></>,
    settings: <><circle cx="12" cy="12" r="3" /><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.7a8 8 0 0 1-1.5.9l-.3 1.8h-2.8l-.3-1.8a8 8 0 0 1-1.5-.9l-1.7.7-1.4-2.4 1.4-1.1a7 7 0 0 1 0-1.8l-1.4-1.1 1.4-2.4 1.7.7a8 8 0 0 1 1.5-.9l.3-1.8h2.8l.3 1.8a8 8 0 0 1 1.5.9l1.7-.7 1.4 2.4-1.4 1.1a7 7 0 0 1 0 1.8z" /></>,
    games: <><path d="M6 12h4m-2-2v4" /><path d="M15 11h.01M18 13h.01" /><path d="M6 7h12a4 4 0 0 1 3.8 5.3l-1.2 4a3 3 0 0 1-4.8 1.4L13 16h-2l-2.8 1.7a3 3 0 0 1-4.8-1.4l-1.2-4A4 4 0 0 1 6 7z" /></>
  };

  return (
    <svg
      viewBox="0 0 24 24"
      width="22"
      height="22"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}

function Navbar() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [user, setUser] = useState(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loggingOut, setLoggingOut] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    let channel;

    async function loadUnreadCount(userId) {
      const { count, error } = await supabase
        .from("messages")
        .select("id", { count: "exact", head: true })
        .eq("receiver_id", userId)
        .is("read_at", null);

      if (!active) return;

      if (error) {
        console.error("Unread messages error:", error.message);
        return;
      }

      setUnreadCount(count || 0);
    }

    async function initialize() {
      const { data: { user: currentUser } } = await supabase.auth.getUser();

      if (!active) return;

      setUser(currentUser);

      if (currentUser) {
        await loadUnreadCount(currentUser.id);

        channel = supabase
          .channel("navbar-unread-" + currentUser.id)
          .on(
            "postgres_changes",
            {
              event: "*",
              schema: "public",
              table: "messages"
            },
            () => {
              if (active) loadUnreadCount(currentUser.id);
            }
          )
          .subscribe();
      }
    }

    initialize();

    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange((_event, session) => {
      const currentUser = session?.user ?? null;
      setUser(currentUser);

      if (!currentUser) {
        setUnreadCount(0);
      } else {
        loadUnreadCount(currentUser.id);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
      if (channel) supabase.removeChannel(channel);
    };
  }, []);

  function closeMenu() {
    setMenuOpen(false);
  }

  async function handleLogout() {
    setLoggingOut(true);

    const { error } = await supabase.auth.signOut();

    if (error) {
      alert(error.message);
      setLoggingOut(false);
      return;
    }

    setUser(null);
    setUnreadCount(0);
    closeMenu();
    navigate("/login", { replace: true });
  }

  const username =
    user?.user_metadata?.username || "Chitzyy User";

  const iconLinks = [
    { path: "/home", label: "Home", icon: "home" },
    { path: "/friends", label: "Friends", icon: "friends" },
    { path: "/chats", label: "Chats", icon: "chat" },
    { path: "/notifications", label: "Notifications", icon: "bell" },
    { path: "/profile", label: "My Profile", icon: "profile" },
    { path: "/settings", label: "Settings", icon: "settings" }
  ];

  return (
    <nav className="navbar">
      <Link to="/home" className="logo" onClick={closeMenu}>
        chitzy.
      </Link>

      <div className="navbar-actions">
        {iconLinks.map((item) => (
          <NavLink
            key={item.path}
            to={item.path}
            end={item.path === "/home"}
            className={({ isActive }) =>
              `navbar-icon-link ${isActive ? "active" : ""}`
            }
            aria-label={item.label}
            title={item.label}
            onClick={closeMenu}
          >
            <Icon name={item.icon} />

            {item.icon === "chat" && unreadCount > 0 && (
              <span className="chat-notification-bubble">
                {unreadCount > 99 ? "99+" : unreadCount}
                <span className="sr-only">unread messages</span>
              </span>
            )}
          </NavLink>
        ))}

        <button
          type="button"
          className="menu-toggle"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-label={menuOpen ? "Close menu" : "Open menu"}
          aria-expanded={menuOpen}
        >
          {menuOpen ? "✕" : "☰"}
        </button>
      </div>

      <div className={`mobile-menu-panel ${menuOpen ? "active" : ""}`}>
        <div className="nav-links">
          <NavLink to="/future" onClick={closeMenu}>
            Future Me
          </NavLink>

          <NavLink to="/games" onClick={closeMenu}>
            Games
          </NavLink>
        </div>

        <div className="nav-account">
          <div className="nav-user-info">
            <strong>{username}</strong>
            <small>{user?.email || ""}</small>
          </div>

          <button
            type="button"
            className="logout-btn"
            onClick={handleLogout}
            disabled={loggingOut}
          >
            {loggingOut ? "Logging out..." : "Logout"}
          </button>
        </div>
      </div>
    </nav>
  );
}

export default Navbar;
