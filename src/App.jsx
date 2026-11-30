
import { useEffect, useRef, useState, lazy, Suspense } from "react";
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
} from "react-router-dom";

import { supabase } from "./lib/supabase";
import { CallProvider } from "./components/CallProvider";
import Navbar from "./components/Navbar";

const Home = lazy(() => import("./pages/Home"));
const Chats = lazy(() => import("./pages/Chats"));
const FutureMessage = lazy(() => import("./pages/FutureMessage"));
const Games = lazy(() => import("./pages/Games"));
const Profile = lazy(() => import("./pages/Profile"));
const ChatRoom = lazy(() => import("./pages/ChatRoom"));
const Friends = lazy(() => import("./pages/Friends"));
const Settings = lazy(() => import("./pages/Settings"));
const Notifications = lazy(() => import("./pages/Notifications"));
const Login = lazy(() => import("./pages/Login"));
const Register = lazy(() => import("./pages/Register"));

function ProtectedRoute({ session, children }) {
  if (!session) {
    return <Navigate to="/login" replace />;
  }

  return children;
}

function PageLoader() {
  return (
    <div className="app-loading">
      <div className="app-loading-spinner"></div>
      <p>Loading Chitzyy...</p>
    </div>
  );
}

function App() {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(true);
  const authEventReceived = useRef(false);

  useEffect(() => {
    let active = true;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      authEventReceived.current = true;

      if (!active) return;

      setSession(nextSession);
      setLoading(false);
    });

    supabase.auth.getSession()
      .then(({ data, error }) => {
        if (!active || authEventReceived.current) return;

        if (error) {
          console.error("Session Error:", error.message);
        }

        setSession(data?.session ?? null);
        setLoading(false);
      })
      .catch((error) => {
        if (!active || authEventReceived.current) return;

        console.error("Session Error:", error);

        setSession(null);
        setLoading(false);
      });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, []);

  if (loading) {
    return <PageLoader />;
  }

  return (
    <BrowserRouter>
      <CallProvider>
        {session && <Navbar />}

        <Suspense fallback={<PageLoader />}>
          <Routes>
            <Route
              path="/login"
              element={
                session ? <Navigate to="/home" replace /> : <Login />
              }
            />

            <Route
              path="/register"
              element={
                session ? <Navigate to="/home" replace /> : <Register />
              }
            />

            <Route
              path="/"
              element={
                <Navigate to={session ? "/home" : "/login"} replace />
              }
            />

            <Route
              path="/home"
              element={
                <ProtectedRoute session={session}>
                  <Home />
                </ProtectedRoute>
              }
            />

            <Route
              path="/chats"
              element={
                <ProtectedRoute session={session}>
                  <Chats />
                </ProtectedRoute>
              }
            />

            <Route
              path="/future"
              element={
                <ProtectedRoute session={session}>
                  <FutureMessage />
                </ProtectedRoute>
              }
            />

            <Route
              path="/games"
              element={
                <ProtectedRoute session={session}>
                  <Games />
                </ProtectedRoute>
              }
            />

            <Route
              path="/profile"
              element={
                <ProtectedRoute session={session}>
                  <Profile />
                </ProtectedRoute>
              }
            />

            <Route
              path="/profile/:id"
              element={
                <ProtectedRoute session={session}>
                  <Profile />
                </ProtectedRoute>
              }
            />

            <Route
              path="/settings"
              element={
                <ProtectedRoute session={session}>
                  <Settings />
                </ProtectedRoute>
              }
            />

            <Route
              path="/chat/:id"
              element={
                <ProtectedRoute session={session}>
                  <ChatRoom />
                </ProtectedRoute>
              }
            />

            <Route
              path="/friends"
              element={
                <ProtectedRoute session={session}>
                  <Friends />
                </ProtectedRoute>
              }
            />

            <Route
              path="/notifications"
              element={
                <ProtectedRoute session={session}>
                  <Notifications />
                </ProtectedRoute>
              }
            />

            <Route
              path="*"
              element={<Navigate to="/" replace />}
            />
          </Routes>
        </Suspense>
      </CallProvider>
    </BrowserRouter>
  );
}

export default App;
