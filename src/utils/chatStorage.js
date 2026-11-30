
const STORAGE_KEY = "chitzyy_chats";

export function getChats() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
  } catch {
    return {};
  }
}

export function saveMessage(friendId, message) {
  const chats = getChats();

  if (!chats[friendId]) {
    chats[friendId] = [];
  }

  chats[friendId].push(message);

  localStorage.setItem(STORAGE_KEY, JSON.stringify(chats));
}

export function getMessages(friendId) {
  const chats = getChats();
  return chats[friendId] || [];
}

export function getLastMessage(friendId) {
  const messages = getMessages(friendId);
  return messages.length > 0 ? messages[messages.length - 1] : null;
}
