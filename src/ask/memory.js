// Only short, first-party references belong in cookies. The model file stays
// in wllama's cache and the conversation never travels in an HTTP header.
import { model } from './config.js';

const modelKey = encodeURIComponent(model.url.split(/[?#]/)[0].split('/').slice(-2).join('/'));
const chatKey = 'timor.ask.v1';

function cookie(name) {
  try {
    return document.cookie.split(/;\s*/).find(item => item.startsWith(name + '='))?.slice(name.length + 1);
  } catch {
    // Some private browsing modes disable cookies.
  }
}

function remember(name, key) {
  try {
    const secure = location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = name + '=' + key + '; Path=/; SameSite=Lax; Max-Age=' +
      (key ? 31536000 : 0) + secure;
  } catch {
    // Storage settings should not prevent a conversation in the current tab.
  }
}

// A hint for the first paint. Only wllama can tell if the file is still valid.
export const knownModel = () => cookie('timor_model') === modelKey;
export const rememberModel = saved => remember('timor_model', saved ? modelKey : '');

export function loadHistory() {
  try {
    const key = cookie('timor_chat');
    if (key !== chatKey) return [];
    const entries = JSON.parse(localStorage.getItem(key));
    if (!Array.isArray(entries)) return [];
    return entries.filter(t => ['user', 'assistant'].includes(t?.role) &&
      typeof t.content === 'string' && t.content.length > 0).map(({ role, content, speed }) =>
        Number.isFinite(speed) && speed > 0 ? { role, content, speed } : { role, content });
  } catch {
    return [];
  }
}

export function save(turns) {
  try {
    if (turns.length) {
      localStorage.setItem(chatKey, JSON.stringify(turns));
      remember('timor_chat', chatKey);
    } else {
      remember('timor_chat', '');
      localStorage.removeItem(chatKey);
    }
  } catch {
    // Local storage may be disabled or full. Keep the live session usable.
  }
}
