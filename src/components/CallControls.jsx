
import { useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";

const CALL_PREFIX = "CHITZYY_CALL:";

function formatDuration(seconds) {
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;

  return `${String(minutes).padStart(2, "0")}:${String(
    remainingSeconds
  ).padStart(2, "0")}`;
}

function CallControls({ currentUserId, friendId, friendName }) {
  const [ready, setReady] = useState(false);
  const [callStatus, setCallStatus] = useState("idle");
  const [callType, setCallType] = useState("audio");
  const [incomingCall, setIncomingCall] = useState(null);
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [remoteStream, setRemoteStream] = useState(null);
  const [localStream, setLocalStream] = useState(null);
  const [callError, setCallError] = useState("");
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [soundEnabled, setSoundEnabled] = useState(false);

  const channelRef = useRef(null);
  const peerRef = useRef(null);
  const localStreamRef = useRef(null);
  const callIdRef = useRef(null);
  const pendingCandidatesRef = useRef([]);
  const callStatusRef = useRef("idle");
  const incomingCallRef = useRef(null);
  const callTypeRef = useRef("audio");
  const callInitiatorRef = useRef(false);
  const callStartedAtRef = useRef(null);
  const finalizedRef = useRef(false);
  const ringTimeoutRef = useRef(null);

  const remoteVideoRef = useRef(null);
  const localVideoRef = useRef(null);
  const remoteAudioRef = useRef(null);

  const audioContextRef = useRef(null);
  const ringtoneIntervalRef = useRef(null);

  const topic = `call:${[currentUserId, friendId].sort().join(":")}`;

  function updateCallStatus(status) {
    callStatusRef.current = status;
    setCallStatus(status);
  }

  async function unlockAudio() {
    try {
      const AudioContextClass =
        window.AudioContext || window.webkitAudioContext;

      if (!AudioContextClass) {
        throw new Error("Audio is not supported by this browser.");
      }

      if (!audioContextRef.current) {
        audioContextRef.current = new AudioContextClass();
      }

      if (audioContextRef.current.state === "suspended") {
        await audioContextRef.current.resume();
      }

      return audioContextRef.current.state === "running";
    } catch (error) {
      console.error("Audio unlock error:", error);
      setCallError("Could not enable sound. Please try again.");
      return false;
    }
  }

  function playRingtone() {
    try {
      const context = audioContextRef.current;

      if (!context || context.state !== "running") return;

      [0, 0.4].forEach((delay) => {
        const oscillator = context.createOscillator();
        const gain = context.createGain();

        oscillator.type = "sine";
        oscillator.frequency.value = 880;

        gain.gain.setValueAtTime(0, context.currentTime + delay);
        gain.gain.linearRampToValueAtTime(
          0.12,
          context.currentTime + delay + 0.05
        );
        gain.gain.setValueAtTime(
          0.12,
          context.currentTime + delay + 0.2
        );
        gain.gain.linearRampToValueAtTime(
          0,
          context.currentTime + delay + 0.3
        );

        oscillator.connect(gain);
        gain.connect(context.destination);

        oscillator.start(context.currentTime + delay);
        oscillator.stop(context.currentTime + delay + 0.35);
      });
    } catch (error) {
      console.error("Ringtone error:", error);
    }
  }

  async function enableSound() {
    const enabled = await unlockAudio();

    if (enabled) {
      setSoundEnabled(true);
      setCallError("");
      playRingtone();
    }
  }

  function stopRingtone() {
    if (ringtoneIntervalRef.current) {
      clearInterval(ringtoneIntervalRef.current);
      ringtoneIntervalRef.current = null;
    }
  }

  useEffect(() => {
    if (!incomingCall || !soundEnabled) {
      stopRingtone();
      return;
    }

    playRingtone();

    ringtoneIntervalRef.current = setInterval(() => {
      playRingtone();
    }, 1800);

    return () => {
      stopRingtone();
    };
  }, [incomingCall, soundEnabled]);

  async function sendSignal(type, extra = {}) {
    if (!channelRef.current || !callIdRef.current) return;

    const result = await channelRef.current.send({
      type: "broadcast",
      event: "signal",
      payload: {
        type,
        from: currentUserId,
        to: friendId,
        callId: callIdRef.current,
        ...extra
      }
    });

    if (result !== "ok") {
      throw new Error("Call signal could not be delivered.");
    }
  }

  function closeConnection() {
    stopRingtone();

    if (ringTimeoutRef.current) {
      clearTimeout(ringTimeoutRef.current);
      ringTimeoutRef.current = null;
    }

    if (peerRef.current) {
      peerRef.current.ontrack = null;
      peerRef.current.onicecandidate = null;
      peerRef.current.onconnectionstatechange = null;
      peerRef.current.close();
      peerRef.current = null;
    }

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
    }

    setLocalStream(null);
    setRemoteStream(null);
    setIncomingCall(null);
    setMuted(false);
    setCameraOff(false);
    setElapsedSeconds(0);

    incomingCallRef.current = null;
    callIdRef.current = null;
    callStartedAtRef.current = null;
    pendingCandidatesRef.current = [];
    callInitiatorRef.current = false;
    finalizedRef.current = false;

    updateCallStatus("idle");
  }

  async function saveCallHistory(status, durationSeconds) {
    if (!callInitiatorRef.current || finalizedRef.current) return;

    finalizedRef.current = true;

    const history = {
      type: "call",
      call_type: callTypeRef.current,
      status,
      duration_seconds: durationSeconds
    };

    const { error } = await supabase
      .from("messages")
      .insert({
        sender_id: currentUserId,
        receiver_id: friendId,
        content: CALL_PREFIX + JSON.stringify(history)
      });

    if (error) {
      console.error("Call history save error:", error);
      setCallError("Call ended, but call history could not be saved.");
    }
  }

  async function finishCall(status) {
    const durationSeconds = callStartedAtRef.current
      ? Math.floor((Date.now() - callStartedAtRef.current) / 1000)
      : 0;

    await saveCallHistory(status, durationSeconds);
    closeConnection();
  }

  function createPeerConnection() {
    const peer = new RTCPeerConnection({
      iceServers: [
        { urls: "stun:stun.l.google.com:19302" },
        { urls: "stun:stun1.l.google.com:19302" }
      ]
    });

    peerRef.current = peer;

    localStreamRef.current.getTracks().forEach((track) => {
      peer.addTrack(track, localStreamRef.current);
    });

    peer.ontrack = (event) => {
      if (event.streams[0]) {
        setRemoteStream(event.streams[0]);
      }
    };

    peer.onicecandidate = (event) => {
      if (event.candidate) {
        sendSignal("ice", {
          candidate: event.candidate
        }).catch(console.error);
      }
    };

    peer.onconnectionstatechange = () => {
      if (peer.connectionState === "connected") {
        if (!callStartedAtRef.current) {
          callStartedAtRef.current = Date.now();
          setElapsedSeconds(0);
        }

        updateCallStatus("connected");
      }

      if (
        peer.connectionState === "failed" ||
        peer.connectionState === "disconnected"
      ) {
        setCallError("Call connection lost. Please try again.");
      }
    };

    return peer;
  }

  async function addPendingCandidates(peer) {
    const callId = callIdRef.current;

    const candidates = pendingCandidatesRef.current.filter(
      (item) => item.callId === callId
    );

    pendingCandidatesRef.current = pendingCandidatesRef.current.filter(
      (item) => item.callId !== callId
    );

    for (const item of candidates) {
      try {
        await peer.addIceCandidate(
          new RTCIceCandidate(item.candidate)
        );
      } catch (error) {
        console.error("ICE candidate error:", error);
      }
    }
  }

  useEffect(() => {
    if (!currentUserId || !friendId || currentUserId === friendId) return;

    let active = true;

    const channel = supabase.channel(topic, {
      config: {
        private: true
      }
    });

    channelRef.current = channel;

    channel
      .on("broadcast", { event: "signal" }, async ({ payload }) => {
        if (!active || payload.to !== currentUserId) return;

        try {
          if (payload.type === "offer") {
            if (callStatusRef.current !== "idle") return;

            callIdRef.current = payload.callId;
            callTypeRef.current = payload.callType || "audio";
            callInitiatorRef.current = false;
            finalizedRef.current = false;

            setCallType(callTypeRef.current);

            const call = {
              callId: payload.callId,
              callType: payload.callType || "audio",
              caller: friendName || "Friend",
              sdp: payload.sdp
            };

            incomingCallRef.current = call;
            setIncomingCall(call);
            updateCallStatus("ringing");

            return;
          }

          if (payload.type === "ice") {
            if (
              callIdRef.current &&
              payload.callId !== callIdRef.current
            ) {
              return;
            }

            if (peerRef.current?.remoteDescription) {
              await peerRef.current.addIceCandidate(
                new RTCIceCandidate(payload.candidate)
              );
            } else {
              pendingCandidatesRef.current.push({
                callId: payload.callId,
                candidate: payload.candidate
              });
            }

            return;
          }

          if (payload.callId !== callIdRef.current) return;

          if (payload.type === "answer" && peerRef.current) {
            await peerRef.current.setRemoteDescription(
              new RTCSessionDescription(payload.sdp)
            );

            await addPendingCandidates(peerRef.current);
            updateCallStatus("connecting");
          }

          if (payload.type === "reject") {
            await finishCall("rejected");
          }

          if (payload.type === "cancel") {
            closeConnection();
          }

          if (payload.type === "end") {
            if (callInitiatorRef.current) {
              await finishCall(
                callStartedAtRef.current ? "completed" : "cancelled"
              );
            } else {
              closeConnection();
            }
          }
        } catch (error) {
          console.error("Call signal error:", error);
          setCallError(error.message || "Call signal error.");
        }
      })
      .subscribe((status) => {
        if (active) {
          setReady(status === "SUBSCRIBED");

          if (status === "CHANNEL_ERROR") {
            setCallError("Call connection failed. Please refresh.");
          }
        }
      });

    channelRef.current = channel;

    return () => {
      active = false;
      setReady(false);
      channelRef.current = null;
      stopRingtone();
      supabase.removeChannel(channel);
      closeConnection();

      if (audioContextRef.current) {
        audioContextRef.current.close().catch(console.error);
        audioContextRef.current = null;
      }
    };
  }, [currentUserId, friendId, topic]);

  useEffect(() => {
    if (callStatus !== "connected") return;

    const timer = setInterval(() => {
      if (callStartedAtRef.current) {
        setElapsedSeconds(
          Math.floor((Date.now() - callStartedAtRef.current) / 1000)
        );
      }
    }, 1000);

    return () => clearInterval(timer);
  }, [callStatus]);

  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
    }

    if (remoteVideoRef.current && remoteStream) {
      remoteVideoRef.current.srcObject = remoteStream;
    }

    if (remoteAudioRef.current && remoteStream) {
      remoteAudioRef.current.srcObject = remoteStream;
    }
  }, [localStream, remoteStream]);

  async function startCall(type) {
    if (!ready || callStatusRef.current !== "idle") return;

    await unlockAudio();

    setCallError("");
    callIdRef.current = crypto.randomUUID();
    callTypeRef.current = type;
    callInitiatorRef.current = true;
    finalizedRef.current = false;

    setCallType(type);
    updateCallStatus("calling");

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: type === "video"
      });

      localStreamRef.current = stream;
      setLocalStream(stream);

      const peer = createPeerConnection();

      const offer = await peer.createOffer();
      await peer.setLocalDescription(offer);

      await sendSignal("offer", {
        callType: type,
        sdp: offer
      });

      ringTimeoutRef.current = setTimeout(async () => {
        if (callStatusRef.current === "calling") {
          try {
            await sendSignal("cancel");
          } catch (error) {
            console.error(error);
          }

          await finishCall("missed");
        }
      }, 30000);
    } catch (error) {
      console.error("Call start error:", error);
      setCallError(error.message || "Could not start the call.");
      closeConnection();
    }
  }

  async function acceptCall() {
    const call = incomingCallRef.current;
    if (!call) return;

    stopRingtone();
    await unlockAudio();

    setCallError("");

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: call.callType === "video"
      });

      localStreamRef.current = stream;
      setLocalStream(stream);

      const peer = createPeerConnection();

      await peer.setRemoteDescription(
        new RTCSessionDescription(call.sdp)
      );

      await addPendingCandidates(peer);

      const answer = await peer.createAnswer();
      await peer.setLocalDescription(answer);

      await sendSignal("answer", {
        sdp: answer
      });

      incomingCallRef.current = null;
      setIncomingCall(null);
      updateCallStatus("connecting");
    } catch (error) {
      console.error("Accept call error:", error);
      setCallError(error.message || "Could not accept call.");
      closeConnection();
    }
  }

  async function rejectCall() {
    stopRingtone();

    try {
      await sendSignal("reject");
    } catch (error) {
      console.error(error);
    }

    closeConnection();
  }

  async function endCall() {
    const wasConnected = !!callStartedAtRef.current;

    stopRingtone();

    try {
      await sendSignal("end");
    } catch (error) {
      console.error(error);
    }

    if (callInitiatorRef.current) {
      await finishCall(wasConnected ? "completed" : "cancelled");
    } else {
      closeConnection();
    }
  }

  function toggleMute() {
    if (!localStreamRef.current) return;

    const next = !muted;

    localStreamRef.current.getAudioTracks().forEach((track) => {
      track.enabled = !next;
    });

    setMuted(next);
  }

  function toggleCamera() {
    if (!localStreamRef.current) return;

    const next = !cameraOff;

    localStreamRef.current.getVideoTracks().forEach((track) => {
      track.enabled = !next;
    });

    setCameraOff(next);
  }

  const buttonStyle = {
    padding: "9px 13px",
    border: "1px solid #ddd",
    borderRadius: "9px",
    background: "#fff",
    cursor: "pointer",
    fontSize: "14px"
  };

  return (
    <>
      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
        <button
          type="button"
          style={{
            ...buttonStyle,
            background: soundEnabled ? "#e8f8ee" : "#fff3cd"
          }}
          onClick={enableSound}
        >
          {soundEnabled ? "🔊 Sound Enabled" : "🔔 Enable Sound"}
        </button>

        <button
          type="button"
          style={buttonStyle}
          onClick={() => startCall("audio")}
          disabled={!ready || callStatus !== "idle"}
          title="Voice call"
        >
          📞
        </button>

        <button
          type="button"
          style={buttonStyle}
          onClick={() => startCall("video")}
          disabled={!ready || callStatus !== "idle"}
          title="Video call"
        >
          🎥
        </button>
      </div>

      {callError && (
        <p style={{ color: "crimson", fontSize: "13px" }}>
          {callError}
        </p>
      )}

      {incomingCall && (
        <div style={overlayStyle}>
          <div style={panelStyle}>
            <h3>Incoming {incomingCall.callType} call</h3>
            <p>{incomingCall.caller} is calling you</p>

            <button onClick={acceptCall} style={buttonStyle}>
              Accept
            </button>

            <button onClick={rejectCall} style={buttonStyle}>
              Reject
            </button>
          </div>
        </div>
      )}

      {callStatus !== "idle" && !incomingCall && (
        <div style={overlayStyle}>
          <div style={panelStyle}>
            <h3>
              {callStatus === "calling" && "Calling..."}
              {callStatus === "connecting" && "Connecting..."}
              {callStatus === "connected" && "Call connected"}
            </h3>

            {callStatus === "connected" && (
              <h2 style={{ fontVariantNumeric: "tabular-nums" }}>
                {formatDuration(elapsedSeconds)}
              </h2>
            )}

            {callType === "video" && (
              <div style={{ display: "grid", gap: "10px" }}>
                <video
                  ref={remoteVideoRef}
                  autoPlay
                  playsInline
                  style={videoStyle}
                />

                <video
                  ref={localVideoRef}
                  autoPlay
                  muted
                  playsInline
                  style={{ ...videoStyle, width: "120px" }}
                />
              </div>
            )}

            {callType === "audio" && (
              <audio ref={remoteAudioRef} autoPlay />
            )}

            <div style={{ display: "flex", gap: "8px", marginTop: "15px" }}>
              <button onClick={toggleMute} style={buttonStyle}>
                {muted ? "Unmute" : "Mute"}
              </button>

              {callType === "video" && (
                <button onClick={toggleCamera} style={buttonStyle}>
                  {cameraOff ? "Camera On" : "Camera Off"}
                </button>
              )}

              <button
                onClick={endCall}
                style={{
                  ...buttonStyle,
                  background: "#dc3545",
                  color: "#fff"
                }}
              >
                End call
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

const overlayStyle = {
  position: "fixed",
  inset: 0,
  zIndex: 9999,
  background: "rgba(0,0,0,0.65)",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  padding: "20px"
};

const panelStyle = {
  background: "#fff",
  color: "#222",
  borderRadius: "16px",
  padding: "24px",
  width: "min(420px, 100%)",
  textAlign: "center"
};

const videoStyle = {
  width: "100%",
  maxHeight: "300px",
  background: "#222",
  borderRadius: "10px"
};

export default CallControls;
