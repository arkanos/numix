# 🔢 Numix

**A proof of concept** — a quick, playful duel of secret numbers. Think “I know your code better than you know mine.”

Not a finished product (yet). It’s here to see if the idea **feels fun** in the browser with a friend. Expect rough edges, quirks, and the occasional surprise. That’s the point of a PoC. ✨

---

## 🎯 What you’re doing

Two players. Two secret numbers. One winner.

You each hide a number. Then you take turns guessing the other person’s number, digit by digit, until someone gets it exactly right — or runs out of tries.

Simple rules. Tense moments. 😈

---

## 🕹️ How a match flows

### 1. Say hi 👋

Pick a name and hop into the **lobby**. Create a room or join one with a code and password.

In the lobby, **Join with code** and **Create room** work like an accordion: opening one collapses the other so you only fuss with one form at a time.

When you **create** a room, you set:

| Setting | What it does |
|--------|----------------|
| **Digits** | Length of each secret (2–8) |
| **Max attempts** | Guesses per player (`0` = unlimited ∞) |
| **Turn time (s)** | Seconds for the secret-pick phase |
| **Difficulty** | How guess feedback works (see below) |

### 2. Find your rival 🤝

Two players in the room? Both hit **Ready!** and the setup begins.

### 3. Lock in your secret 🤫

Choose your number (length depends on the room). Mess up? **Change it** before the other player is done.

### 4. Guess time 🧠

On your turn, fire a guess. Feedback depends on the room **difficulty** (default is **Medium**).

#### 🟡 Easy (Wordle-style)

Each digit in **that guess** can be:

- 🟢 **Green** — right digit, right spot  
- 🟠 **Orange** — digit is in their secret, but in a different position  
- ⚫ **Gray** — digit is not in their secret (at least not in a slot you haven’t already matched)

You still get **one row per guess**, like Medium.

#### ⚖️ Medium (default)

Classic Numix — no “present but wrong place” hint:

- 🟢 **Green** — right digit, right spot  
- ⚫ **Gray** — anything else (even if that digit appears elsewhere in the secret)

One row per guess on **your** board only.

#### 🔒 Hard

Same scoring rules as Medium, but you **don’t** get a guess history. You only see **one row**: digits you’ve **unlocked** (greens from any of your guesses so far), with `*` everywhere else — e.g. `1**8` after you’ve nailed the first and last positions. Each new green fills in that single row; old guesses aren’t listed.

---

You only see **your** feedback (no peeking at theirs). Your own secret stays handy with a 👁️ show/hide toggle — for when panic makes you forget what you picked.

### 5. Win, lose, or run out of room ⏳

- Nail the full number → **you win** 🏆  
- Use all your attempts without solving it → **they win**  
- Set **0 max attempts** in the room for an endless duel (∞ chaos)

After the game: see the number that beat you, then either wait **10 seconds** for an automatic trip back to the room ⏱️ or tap **Back to room** now. Ready up again and play another round — same room, same friends, no starting over from scratch. 🔁

---

## 🌍 Languages

🇪🇸 Español · 🇬🇧 English — switch anytime in the header.

---

## ⚠️ Remember

Numix is a **lab experiment**, not a battle-tested game service. Rooms vanish when the server restarts. No accounts, no rankings — just you, a link, and someone willing to play.

If it makes you smile (or rage-quit once), the PoC did its job. 🎲

**Play. Bluff. Guess. Repeat.**