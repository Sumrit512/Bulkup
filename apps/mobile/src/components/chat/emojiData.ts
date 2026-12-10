export interface EmojiCategory {
  id: string;
  label: string;
  /** Tab glyph */
  icon: string;
  emojis: string[];
}

const split = (s: string) => Array.from(s.replace(/\s+/g, ' ').trim().split(' '));

export const EMOJI_CATEGORIES: EmojiCategory[] = [
  {
    id: 'smileys',
    label: 'Smileys',
    icon: '😀',
    emojis: split(`😀 😃 😄 😁 😆 😅 😂 🤣 🙂 🙃 😉 😊 😇 🥰 😍 🤩 😘 😗 😚 😙 😋 😛 😜 🤪 😝 🤑 🤗 🤭 🤫 🤔 🤐 😐 😑 😶 😏 😒 🙄 😬 😌 😔 😪 😴 😷 🤒 🤕 🤢 🤮 🥵 🥶 🥴 😵 🤯 🤠 🥳 😎 🤓 🧐 😕 😟 🙁 😮 😯 😲 😳 🥺 😦 😧 😨 😰 😥 😢 😭 😱 😖 😣 😞 😓 😩 😫 🥱 😤 😡 😠`),
  },
  {
    id: 'gestures',
    label: 'Gestures',
    icon: '👍',
    emojis: split(`👍 👎 👌 ✌️ 🤞 🤟 🤘 🤙 👈 👉 👆 👇 ☝️ ✋ 🤚 🖐️ 🖖 👋 🤝 🙏 ✍️ 💪 👏 🙌 👐 🤲 🫶 🫡 🙋 🙇 🤷 🤦 💁 🙆 🙅 🤳 💅 👀 👁️ 🧠 🦾 👂 👃 👄 👶 🧑 👨 👩 🧓 🚶 🏃 💃 🕺`),
  },
  {
    id: 'food',
    label: 'Food',
    icon: '🍕',
    emojis: split(`🍎 🍐 🍊 🍋 🍌 🍉 🍇 🍓 🫐 🍒 🍑 🥭 🍍 🥥 🥝 🍅 🥑 🥦 🥬 🥕 🌽 🌶️ 🥔 🍠 🥐 🍞 🥖 🧀 🥚 🍳 🥞 🥓 🥩 🍗 🍖 🌭 🍔 🍟 🍕 🥪 🌮 🌯 🥗 🍝 🍜 🍲 🍛 🍣 🍱 🥟 🍤 🍙 🍚 🍘 🍦 🍩 🍪 🎂 🍰 🍫 🍬 🍿 ☕ 🍵 🥛 🍺 🥤 🧃 💧`),
  },
  {
    id: 'objects',
    label: 'Objects',
    icon: '🛒',
    emojis: split(`🛒 🛍️ 📦 🎁 🏷️ 💰 💵 💳 🧾 📱 💻 ⌚ 📷 🎧 🔋 🔌 💡 🔦 🧴 🧼 🧻 🪥 🧹 🧺 🛏️ 🚪 🔑 🔒 📍 🗺️ 🧭 🏠 🏢 🛵 🚲 🚗 🚚 ⏰ ⏳ 📅 📝 📌 ✂️ 🔧 🪛 🎈 🎉 🎊 🏆 ⚽ 🏏 🎮 🎵 📚 ☂️ 🌧️ ☀️ ⭐ 🔥`),
  },
  {
    id: 'symbols',
    label: 'Symbols',
    icon: '❤️',
    emojis: split(`❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 💔 ❣️ 💕 💞 💓 💗 💖 💘 💝 💯 ✅ ❌ ❎ ✔️ ➕ ➖ ➗ ✖️ ❓ ❗ ‼️ ⚠️ 🚫 ⭕ 🔴 🟠 🟡 🟢 🔵 🟣 ⚫ ⚪ ⬆️ ⬇️ ⬅️ ➡️ 🔄 🔁 ➰ 🆗 🆕 🆓 🔝 🔜 ♻️ 💲 ™️ ©️ ®️ 🔔 🔕`),
  },
];
