
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState
} from "react";
import { supabase } from "../lib/supabase";

const CallContext = createContext(null);
const CALL_PREFIX = "CHITZYY_CALL:";

function formatDuration(seconds) {
  const minutes = Math.floor(seconds / 60);
  const remaining = seconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(remaining).padStart(2, "0")}`;
}

export function useCall() {
  const context = useContext(CallContext);
  if (!context) throw new Error("useCall must be used inside CallProvider");
  return context;
}

export function CallProvider({ children }) {
  const [userId, setUserId] = useState(null);
  const [friends, setFriends] = useState({});
  const [ready, setReady] = useState(false);

  const [callStatus, setCallStatus] = useState("idle");
  const [callType, setCallType] = useState("audio");
  const [callInfo, setCallInfo] = useState(null);
  const [incomingCall, setIncomingCall] = useState(null);

  const [localStream, setLocalStream] = useState(null);
  const [remoteStream, setRemoteStream] = useState(null);

  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [callError, setCallError] = useState("");

  const [miniSize, setMiniSize] = useState({
    width: 280,
    height: 250
  });
  const [miniPosition, setMiniPosition] = useState(null);

  const channelsRef = useRef(new Map());
  const friendsRef = useRef({});
  const peerRef = useRef(null);
  const localStreamRef = useRef(null);
  const callIdRef = useRef(null);
  const callStatusRef = useRef("idle");
  const incomingCallRef = useRef(null);
  const callTypeRef = useRef("audio");
  const callInitiatorRef = useRef(false);
  const callStartedAtRef = useRef(null);
  const pendingCandidatesRef = useRef([]);
  const finalizedRef = useRef(false);
  const ringTimeoutRef = useRef(null);
  const activeFriendRef = useRef(null);

  const remoteVideoRef = useRef(null);
  const localVideoRef = useRef(null);
  const remoteAudioRef = useRef(null);

  const miniWindowRef = useRef(null);
  const dragRef = useRef(null);
  const resizeRef = useRef(null);
  const didMoveRef = useRef(false);

  const updateStatus = useCallback((status) => {
    callStatusRef.current = status;
    setCallStatus(status);
  }, []);

  const getChannel = useCallback((friendId) => {
    return channelsRef.current.get(friendId);
  }, []);

  const sendSignal = useCallback(async (friendId, type, extra = {}) => {
    const channel = getChannel(friendId);

    if (!channel || !callIdRef.current) {
      throw new Error("Call channel is not ready.");
    }

    const result = await channel.send({
      type: "broadcast",
      event: "signal",
      payload: {
        type,
        from: userId,
        to: friendId,
        callId: callIdRef.current,
        ...extra
      }
    });

    if (result !== "ok") {
      throw new Error("Call signal could not be delivered.");
    }
  }, [getChannel, userId]);

  const closeConnection = useCallback(() => {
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
    setCallInfo(null);
    setMuted(false);
    setCameraOff(false);
    setMinimized(false);
    setElapsedSeconds(0);

    incomingCallRef.current = null;
    callIdRef.current = null;
    callStartedAtRef.current = null;
    pendingCandidatesRef.current = [];
    callInitiatorRef.current = false;
    finalizedRef.current = false;
    activeFriendRef.current = null;

    updateStatus("idle");
  }, [updateStatus]);

  const saveCallHistory = useCallback(async (status, durationSeconds) => {
    if (!callInitiatorRef.current || finalizedRef.current) return;

    finalizedRef.current = true;
    const friendId = activeFriendRef.current?.id;
    if (!friendId) return;

    const history = {
      type: "call",
      call_type: callTypeRef.current,
      status,
      duration_seconds: durationSeconds
    };

    const { error } = await supabase.from("messages").insert({
      sender_id: userId,
      receiver_id: friendId,
      content: CALL_PREFIX + JSON.stringify(history)
    });

    if (error) {
      console.error("Call history save error:", error);
      setCallError("Call ended, but call history could not be saved.");
    }
  }, [userId]);

  const finishCall = useCallback(async (status) => {
    const duration = callStartedAtRef.current
      ? Math.floor((Date.now() - callStartedAtRef.current) / 1000)
      : 0;

    await saveCallHistory(status, duration);
    closeConnection();
  }, [saveCallHistory, closeConnection]);

  const addPendingCandidates = useCallback(async (peer) => {
    const callId = callIdRef.current;

    const candidates = pendingCandidatesRef.current.filter(
      (item) => item.callId === callId
    );

    pendingCandidatesRef.current = pendingCandidatesRef.current.filter(
      (item) => item.callId !== callId
    );

    for (const item of candidates) {
      try {
        await peer.addIceCandidate(new RTCIceCandidate(item.candidate));
      } catch (error) {
        console.error("ICE candidate error:", error);
      }
    }
  }, []);

  const createPeerConnection = useCallback(() => {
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
      if (event.streams[0]) setRemoteStream(event.streams[0]);
    };

    peer.onicecandidate = (event) => {
      if (event.candidate && activeFriendRef.current) {
        sendSignal(activeFriendRef.current.id, "ice", {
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
        updateStatus("connected");
      }

      if (
        peer.connectionState === "failed" ||
        peer.connectionState === "disconnected"
      ) {
        setCallError("Call connection lost. Please try again.");
      }
    };

    return peer;
  }, [sendSignal, updateStatus]);

  const handleSignal = useCallback(async (payload, friendId) => {
    if (payload.to !== userId) return;

    try {
      if (payload.type === "offer") {
        if (callStatusRef.current !== "idle") return;

        const friend = friendsRef.current[friendId];

        callIdRef.current = payload.callId;
        callTypeRef.current = payload.callType || "audio";
        callInitiatorRef.current = false;
        finalizedRef.current = false;

        activeFriendRef.current = {
          id: friendId,
          name: friend?.full_name || friend?.username || "Friend"
        };

        setCallType(callTypeRef.current);

        const call = {
          callId: payload.callId,
          callType: callTypeRef.current,
          caller: activeFriendRef.current.name,
          friendId,
          sdp: payload.sdp
        };

        incomingCallRef.current = call;
        setIncomingCall(call);
        setCallInfo(activeFriendRef.current);
        updateStatus("ringing");
        return;
      }

      if (payload.type === "ice") {
        if (callIdRef.current && payload.callId !== callIdRef.current) return;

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
        updateStatus("connecting");
      }

      if (payload.type === "reject") await finishCall("rejected");
      if (payload.type === "cancel") closeConnection();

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
  }, [
    userId,
    updateStatus,
    addPendingCandidates,
    finishCall,
    closeConnection
  ]);

  useEffect(() => {
    let active = true;
    const channels = [];

    async function initialize() {
      const {
        data: { user }
      } = await supabase.auth.getUser();

      if (!active) return;

      if (!user) {
        setReady(false);
        return;
      }

      setUserId(user.id);

      const { data: relations, error } = await supabase
        .from("friendships")
        .select("sender_id,receiver_id")
        .eq("status", "accepted")
        .or(`sender_id.eq.${user.id},receiver_id.eq.${user.id}`);

      if (!active) return;

      if (error) {
        console.error("Friends loading error:", error);
        setCallError("Could not load friends for calling.");
        return;
      }

      const friendIds = [
        ...new Set(
          (relations || []).map((relation) =>
            relation.sender_id === user.id
              ? relation.receiver_id
              : relation.sender_id
          )
        )
      ];

      let profileMap = {};

      if (friendIds.length) {
        const { data: profiles, error: profileError } = await supabase
          .from("profiles")
          .select("id,username,full_name")
          .in("id", friendIds);

        if (profileError) console.error("Call profiles error:", profileError);

        (profiles || []).forEach((profile) => {
          profileMap[profile.id] = profile;
        });
      }

      if (!active) return;

      friendsRef.current = profileMap;
      setFriends(profileMap);

      if (friendIds.length === 0) {
        setReady(true);
        return;
      }

      const subscribedFriends = new Set();

      for (const friendId of friendIds) {
        if (!active) break;

        const topic = `call:${[user.id, friendId].sort().join(":")}`;

        const channel = supabase.channel(topic, {
          config: { private: true }
        });

        channel.on("broadcast", { event: "signal" }, ({ payload }) => {
          if (active) handleSignal(payload, friendId);
        });

        channel.subscribe((status) => {
          if (!active) return;

          if (status === "SUBSCRIBED") {
            subscribedFriends.add(friendId);
            if (subscribedFriends.size === friendIds.length) setReady(true);
          }

          if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
            console.error("Call channel error:", topic);
            setCallError("Could not connect to call service.");
          }
        });

        channelsRef.current.set(friendId, channel);
        channels.push(channel);
      }
    }

    initialize();

    return () => {
      active = false;
      setReady(false);
      channelsRef.current.clear();
      channels.forEach((channel) => supabase.removeChannel(channel));
      closeConnection();
    };
  }, [handleSignal, closeConnection]);

  useEffect(() => {
    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!session) {
        setUserId(null);
        setFriends({});
        friendsRef.current = {};
        setReady(false);
        closeConnection();
      }
    });

    return () => subscription.unsubscribe();
  }, [closeConnection]);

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
  }, [localStream, remoteStream, minimized, callStatus]);

  const startCall = useCallback(async (friendId, friendName, type) => {
    if (!ready || callStatusRef.current !== "idle") return;

    setCallError("");
    const channel = getChannel(friendId);

    if (!channel) {
      setCallError("Call channel is not available.");
      return;
    }

    callIdRef.current = crypto.randomUUID();
    callTypeRef.current = type;
    callInitiatorRef.current = true;
    finalizedRef.current = false;

    activeFriendRef.current = {
      id: friendId,
      name: friendName || "Friend"
    };

    setCallInfo(activeFriendRef.current);
    setCallType(type);
    setMinimized(false);
    updateStatus("calling");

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

      await sendSignal(friendId, "offer", {
        callType: type,
        sdp: offer
      });

      ringTimeoutRef.current = setTimeout(async () => {
        if (callStatusRef.current === "calling") {
          try {
            await sendSignal(friendId, "cancel");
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
  }, [
    ready,
    getChannel,
    updateStatus,
    createPeerConnection,
    sendSignal,
    finishCall,
    closeConnection
  ]);

  const acceptCall = useCallback(async () => {
    const call = incomingCallRef.current;
    if (!call) return;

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

      await sendSignal(call.friendId, "answer", { sdp: answer });

      incomingCallRef.current = null;
      setIncomingCall(null);
      updateStatus("connecting");
    } catch (error) {
      console.error("Accept call error:", error);
      setCallError(error.message || "Could not accept call.");
      closeConnection();
    }
  }, [
    createPeerConnection,
    addPendingCandidates,
    sendSignal,
    updateStatus,
    closeConnection
  ]);

  const rejectCall = useCallback(async () => {
    const friendId = activeFriendRef.current?.id;

    try {
      if (friendId) await sendSignal(friendId, "reject");
    } catch (error) {
      console.error(error);
    }

    closeConnection();
  }, [sendSignal, closeConnection]);

  const endCall = useCallback(async () => {
    const friendId = activeFriendRef.current?.id;
    const wasConnected = !!callStartedAtRef.current;

    try {
      if (friendId) await sendSignal(friendId, "end");
    } catch (error) {
      console.error(error);
    }

    if (callInitiatorRef.current) {
      await finishCall(wasConnected ? "completed" : "cancelled");
    } else {
      closeConnection();
    }
  }, [sendSignal, finishCall, closeConnection]);

  const toggleMute = useCallback(() => {
    if (!localStreamRef.current) return;
    const next = !muted;

    localStreamRef.current.getAudioTracks().forEach((track) => {
      track.enabled = !next;
    });

    setMuted(next);
  }, [muted]);

  const toggleCamera = useCallback(() => {
    if (!localStreamRef.current) return;
    const next = !cameraOff;

    localStreamRef.current.getVideoTracks().forEach((track) => {
      track.enabled = !next;
    });

    setCameraOff(next);
  }, [cameraOff]);

  const startDragging = (event) => {
    if (event.target.closest("button")) return;

    const rect = miniWindowRef.current?.getBoundingClientRect();
    if (!rect) return;

    event.preventDefault();
    didMoveRef.current = false;

    dragRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      left: rect.left,
      top: rect.top
    };

    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const moveFloatingWindow = (event) => {
    if (!dragRef.current) return;

    const dx = event.clientX - dragRef.current.startX;
    const dy = event.clientY - dragRef.current.startY;

    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
      didMoveRef.current = true;
    }

    const maxLeft = Math.max(0, window.innerWidth - miniSize.width);
    const maxTop = Math.max(0, window.innerHeight - miniSize.height);

    setMiniPosition({
      left: Math.max(0, Math.min(maxLeft, dragRef.current.left + dx)),
      top: Math.max(0, Math.min(maxTop, dragRef.current.top + dy))
    });
  };

  const stopDragging = () => {
    dragRef.current = null;
  };

  const startResizing = (event) => {
    event.preventDefault();
    event.stopPropagation();

    const rect = miniWindowRef.current?.getBoundingClientRect();
    if (!rect) return;

    resizeRef.current = {
      startX: event.clientX,
      startY: event.clientY,
      width: rect.width,
      height: rect.height
    };

    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const resizeFloatingWindow = (event) => {
    if (!resizeRef.current) return;

    const dx = event.clientX - resizeRef.current.startX;
    const dy = event.clientY - resizeRef.current.startY;

    const maxWidth = Math.max(240, Math.min(600, window.innerWidth - 20));
    const maxHeight = Math.max(180, Math.min(700, window.innerHeight - 20));

    const newWidth = Math.max(
      220,
      Math.min(maxWidth, resizeRef.current.width + dx)
    );

    const newHeight = Math.max(
      180,
      Math.min(maxHeight, resizeRef.current.height + dy)
    );

    setMiniSize({ width: newWidth, height: newHeight });

    if (miniPosition) {
      setMiniPosition((previous) => ({
        left: Math.max(0, Math.min(previous.left, window.innerWidth - newWidth)),
        top: Math.max(0, Math.min(previous.top, window.innerHeight - newHeight))
      }));
    }
  };

  const stopResizing = () => {
    resizeRef.current = null;
  };

  const restoreCall = (event) => {
    if (event.target.closest("button")) return;

    if (didMoveRef.current) {
      didMoveRef.current = false;
      return;
    }

    setMinimized(false);
  };

  const value = {
    userId,
    ready,
    friends,
    startCall,
    callStatus,
    callType,
    callInfo,
    incomingCall,
    localStream,
    remoteStream,
    muted,
    cameraOff,
    elapsedSeconds,
    callError,
    acceptCall,
    rejectCall,
    endCall,
    toggleMute,
    toggleCamera,
    minimized,
    setMinimized
  };

  return (
    <CallContext.Provider value={value}>
      {children}

      {incomingCall && (
        <div style={incomingPopupOverlayStyle}>
          <div style={incomingPopupStyle}>
            <div style={incomingPopupHeaderStyle}>
              <div style={incomingAvatarStyle}>
                {incomingCall.caller?.charAt(0)?.toUpperCase() || "?"}
              </div>

              <div style={{ flex: 1 }}>
                <h3 style={{ margin: 0, fontSize: "16px" }}>
                  Incoming {incomingCall.callType} call
                </h3>
                <p style={incomingSubtitleStyle}>
                  {incomingCall.caller} is calling you...
                </p>
              </div>

              <span style={incomingCallDotStyle}></span>
            </div>

            <div style={incomingActionsStyle}>
              <button onClick={acceptCall} style={incomingAcceptStyle}>
                ☎ Accept
              </button>

              <button onClick={rejectCall} style={incomingRejectStyle}>
                ✕ Reject
              </button>
            </div>
          </div>
        </div>
      )}

      {callStatus !== "idle" && !incomingCall && (
        minimized ? (
          <div
            ref={miniWindowRef}
            style={{
              ...miniOverlayStyle,
              width: `${miniSize.width}px`,
              height: `${miniSize.height}px`,
              left: miniPosition ? `${miniPosition.left}px` : "auto",
              top: miniPosition ? `${miniPosition.top}px` : "auto",
              right: miniPosition ? "auto" : "20px",
              bottom: miniPosition ? "auto" : "20px"
            }}
            onClick={restoreCall}
          >
            <div style={miniPanelStyle}>
              <div
                style={miniHeaderStyle}
                onPointerDown={startDragging}
                onPointerMove={moveFloatingWindow}
                onPointerUp={stopDragging}
                onPointerCancel={stopDragging}
              >
                <span style={{ fontWeight: "bold" }}>
                  {callInfo?.name || "Call"}
                </span>

                <button
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={() => setMinimized(false)}
                  style={buttonStyle}
                >
                  ⛶
                </button>
              </div>

              <div style={miniContentStyle}>
                <p style={{ margin: "8px 0" }}>
                  {callStatus === "calling" && "Calling..."}
                  {callStatus === "connecting" && "Connecting..."}
                  {callStatus === "connected" && "Connected"}
                </p>

                {callStatus === "connected" && (
                  <h3 style={{ margin: "5px 0" }}>
                    {formatDuration(elapsedSeconds)}
                  </h3>
                )}

                {callType === "video" && (
                  <div style={miniVideoContainerStyle}>
                    <video
                      ref={remoteVideoRef}
                      autoPlay
                      playsInline
                      style={miniRemoteVideoStyle}
                    />
                    <video
                      ref={localVideoRef}
                      autoPlay
                      muted
                      playsInline
                      style={miniLocalVideoStyle}
                    />
                  </div>
                )}

                {callType === "audio" && (
                  <audio ref={remoteAudioRef} autoPlay />
                )}

                <div style={miniControlRowStyle}>
                  <button
                    onClick={(event) => {
                      event.stopPropagation();
                      toggleMute();
                    }}
                    style={buttonStyle}
                  >
                    {muted ? "Unmute" : "Mute"}
                  </button>

                  {callType === "video" && (
                    <button
                      onClick={(event) => {
                        event.stopPropagation();
                        toggleCamera();
                      }}
                      style={buttonStyle}
                    >
                      {cameraOff ? "Camera On" : "Camera Off"}
                    </button>
                  )}

                  <button
                    onClick={(event) => {
                      event.stopPropagation();
                      endCall();
                    }}
                    style={dangerButtonStyle}
                  >
                    End
                  </button>
                </div>

                {callError && (
                  <p style={{ color: "#ff7777", fontSize: "12px" }}>
                    {callError}
                  </p>
                )}
              </div>

              <div
                style={resizeHandleStyle}
                onPointerDown={startResizing}
                onPointerMove={resizeFloatingWindow}
                onPointerUp={stopResizing}
                onPointerCancel={stopResizing}
                onClick={(event) => event.stopPropagation()}
                title="Drag to resize"
              >
                <span />
              </div>
            </div>
          </div>
        ) : (
          <div style={overlayStyle}>
            <div style={panelStyle}>
              <div style={headerRowStyle}>
                <h2 style={{ margin: 0 }}>
                  {callInfo?.name || "Call"}
                </h2>

                <button
                  onClick={() => setMinimized(true)}
                  style={buttonStyle}
                >
                  —
                </button>
              </div>

              <p>
                {callStatus === "calling" && "Calling..."}
                {callStatus === "connecting" && "Connecting..."}
                {callStatus === "connected" && "Connected"}
              </p>

              {callStatus === "connected" && (
                <h3>{formatDuration(elapsedSeconds)}</h3>
              )}

              {callType === "video" && (
                <div style={videoContainerStyle}>
                  <video
                    ref={remoteVideoRef}
                    autoPlay
                    playsInline
                    style={remoteVideoStyle}
                  />
                  <video
                    ref={localVideoRef}
                    autoPlay
                    muted
                    playsInline
                    style={localVideoStyle}
                  />
                </div>
              )}

              {callType === "audio" && (
                <audio ref={remoteAudioRef} autoPlay />
              )}

              <div style={controlRowStyle}>
                <button onClick={toggleMute} style={buttonStyle}>
                  {muted ? "Unmute" : "Mute"}
                </button>

                {callType === "video" && (
                  <button onClick={toggleCamera} style={buttonStyle}>
                    {cameraOff ? "Camera On" : "Camera Off"}
                  </button>
                )}

                <button onClick={endCall} style={dangerButtonStyle}>
                  End call
                </button>
              </div>

              {callError && (
                <p style={{ color: "crimson" }}>{callError}</p>
              )}
            </div>
          </div>
        )
      )}
    </CallContext.Provider>
  );
}

const overlayStyle = {
  position: "fixed",
  inset: 0,
  zIndex: 10000,
  background: "rgba(0,0,0,0.88)",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  padding: "20px"
};

const panelStyle = {
  width: "min(850px, 100%)",
  background: "#191526",
  color: "#fff",
  borderRadius: "20px",
  padding: "24px",
  textAlign: "center"
};

const miniOverlayStyle = {
  position: "fixed",
  zIndex: 10001,
  cursor: "pointer",
  boxSizing: "border-box"
};

const miniPanelStyle = {
  position: "relative",
  width: "100%",
  height: "100%",
  boxSizing: "border-box",
  background: "#191526",
  color: "#fff",
  borderRadius: "16px",
  padding: "10px",
  boxShadow: "0 8px 35px rgba(0,0,0,0.45)",
  overflow: "hidden",
  display: "flex",
  flexDirection: "column"
};

const miniHeaderStyle = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: "8px",
  cursor: "grab",
  touchAction: "none",
  userSelect: "none",
  flexShrink: 0
};

const miniContentStyle = {
  flex: 1,
  minHeight: 0,
  overflow: "auto",
  textAlign: "center"
};

const miniVideoContainerStyle = {
  position: "relative",
  width: "100%",
  height: "calc(100% - 75px)",
  minHeight: "50px",
  margin: "8px auto",
  background: "#080808",
  borderRadius: "10px",
  overflow: "hidden"
};

const miniRemoteVideoStyle = {
  width: "100%",
  height: "100%",
  objectFit: "cover",
  background: "#080808"
};

const miniLocalVideoStyle = {
  position: "absolute",
  right: "8px",
  bottom: "8px",
  width: "25%",
  maxHeight: "35%",
  objectFit: "cover",
  background: "#080808",
  borderRadius: "8px"
};

const miniControlRowStyle = {
  display: "flex",
  justifyContent: "center",
  flexWrap: "wrap",
  gap: "6px",
  marginTop: "8px"
};

const resizeHandleStyle = {
  position: "absolute",
  right: "2px",
  bottom: "2px",
  width: "20px",
  height: "20px",
  display: "flex",
  alignItems: "flex-end",
  justifyContent: "flex-end",
  cursor: "nwse-resize",
  touchAction: "none",
  padding: "3px",
  boxSizing: "border-box"
};

const videoContainerStyle = {
  position: "relative",
  width: "100%",
  maxWidth: "700px",
  margin: "15px auto"
};

const remoteVideoStyle = {
  width: "100%",
  maxHeight: "65vh",
  background: "#080808",
  borderRadius: "14px"
};

const localVideoStyle = {
  position: "absolute",
  right: "12px",
  bottom: "12px",
  width: "22%",
  minWidth: "100px",
  background: "#080808",
  borderRadius: "10px"
};

const buttonStyle = {
  padding: "10px 15px",
  border: "1px solid #777",
  borderRadius: "10px",
  background: "#302842",
  color: "#fff",
  cursor: "pointer"
};

const dangerButtonStyle = {
  ...buttonStyle,
  background: "#dc3545",
  borderColor: "#dc3545"
};

const controlRowStyle = {
  display: "flex",
  justifyContent: "center",
  flexWrap: "wrap",
  gap: "10px",
  marginTop: "15px"
};

const headerRowStyle = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between"
};

const incomingPopupOverlayStyle = {
  position: "fixed",
  top: "20px",
  right: "20px",
  width: "min(360px, calc(100vw - 30px))",
  zIndex: 20000,
  animation: "incomingPopupEnter 0.3s ease"
};

const incomingPopupStyle = {
  background: "#211a30",
  color: "#fff",
  border: "1px solid #55456d",
  borderRadius: "18px",
  padding: "18px",
  boxShadow: "0 12px 45px rgba(0,0,0,0.4)"
};

const incomingPopupHeaderStyle = {
  display: "flex",
  alignItems: "center",
  gap: "12px"
};

const incomingAvatarStyle = {
  width: "48px",
  height: "48px",
  minWidth: "48px",
  borderRadius: "50%",
  background: "linear-gradient(135deg, #a78bfa, #f0a6ca)",
  color: "#211a30",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  fontSize: "21px",
  fontWeight: "bold"
};

const incomingSubtitleStyle = {
  margin: "5px 0 0",
  color: "#c7bdd5",
  fontSize: "13px"
};

const incomingCallDotStyle = {
  width: "10px",
  height: "10px",
  borderRadius: "50%",
  background: "#35d07f",
  boxShadow: "0 0 10px #35d07f"
};

const incomingActionsStyle = {
  display: "flex",
  gap: "10px",
  marginTop: "18px"
};

const incomingAcceptStyle = {
  flex: 1,
  padding: "11px",
  border: "none",
  borderRadius: "10px",
  background: "#20a765",
  color: "#fff",
  fontWeight: "bold",
  cursor: "pointer"
};

const incomingRejectStyle = {
  flex: 1,
  padding: "11px",
  border: "none",
  borderRadius: "10px",
  background: "#dc3545",
  color: "#fff",
  fontWeight: "bold",
  cursor: "pointer"
};
