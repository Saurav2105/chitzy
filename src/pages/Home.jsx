
import { Link } from "react-router-dom";

function Home() {
  return (
    <div className="dashboard">
      <section className="welcome">
        <div>
          <span className="welcome-tag">YOUR HAPPY SPACE ✨</span>
          <h1>Hey there! 👋</h1>
          <p>Ready for a little fun today?</p>
        </div>

        <div className="welcome-emoji">💜</div>
      </section>

      <section className="features">
        <Link to="/chats" className="feature-card purple">
          <span>💬</span>
          <h2>My Chats</h2>
          <p>Talk to your friends</p>
          <small>Start a conversation →</small>
        </Link>

        <Link to="/future" className="feature-card peach">
          <span>⏳</span>
          <h2>Future Me</h2>
          <p>Send messages to the future</p>
          <small>Write a memory →</small>
        </Link>

        <Link to="/games" className="feature-card green">
          <span>🎮</span>
          <h2>Let's Play</h2>
          <p>Fun games with friends</p>
          <small>Explore games →</small>
        </Link>
      </section>
    </div>
  );
}

export default Home;
