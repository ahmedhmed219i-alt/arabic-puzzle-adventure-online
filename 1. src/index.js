
const ROOM_CODE = /^[A-Z0-9]{6}$/;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Handle CORS preflight requests from Android / Capacitor
    if (url.pathname.startsWith("/api/") && request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: corsHeaders()
      });
    }

    if (url.pathname === "/api/rooms" && request.method === "POST") {
      let body = {};
      try { body = await request.json(); } catch {}
      const name = cleanName(body.name);
      if (!name) return json({ error: "اكتب اسم اللاعب أولاً." }, 400);
      const category = cleanCategory(body.category);
      let code;
      for (let i = 0; i < 8; i++) {
        code = randomCode();
        const stub = env.GAME_ROOMS.get(env.GAME_ROOMS.idFromName(code));
        const r = await stub.fetch("https://room.internal/init", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ hostName: name, category })
        });
        if (r.status === 201) return json({ code });
      }
      return json({ error: "تعذر إنشاء الغرفة. حاول مرة أخرى." }, 503);
    }

    const match = url.pathname.match(/^\/api\/rooms\/([A-Z0-9]{6})(?:\/(ws))?$/);
    if (match) {
      const code = match[1];
      if (!ROOM_CODE.test(code)) return json({ error: "كود الغرفة غير صحيح." }, 400);
      const stub = env.GAME_ROOMS.get(env.GAME_ROOMS.idFromName(code));

      if (match[2] === "ws") {
        return stub.fetch(new Request("https://room.internal/ws" + url.search, request));
      }

      if (request.method === "GET") {
        const response = await stub.fetch("https://room.internal/state");
        return withCors(response);
      }
    }

    // Keep all private answer-key shards and their manifest inaccessible to browsers.
    // Durable Objects read category shards through the ASSETS binding directly.
    if (
      url.pathname === "/data/questions.json" ||
      url.pathname.startsWith("/data/questions/") ||
      url.pathname === "/data/question-bank-manifest.json"
    ) {
      return new Response("Not found", { status: 404 });
    }

    return env.ASSETS.fetch(request);
  }
};

export class GameRoom {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.sockets = new Set();
  }

  async fetch(request) {
    const url = new URL(request.url);

    if (url.pathname === "/init" && request.method === "POST") {
      const old = await this.ctx.storage.get("room");
      if (old) return new Response("exists", { status: 409 });

      const { hostName, category } = await request.json();

      const room = {
        phase: "lobby",
        hostId: null,
        players: [],
        questions: [],
        questionIndex: 0,
        questionEndsAt: 0,
        firstCorrect: null,
        category: cleanCategory(category),
        roundEligible: [],
        createdAt: Date.now()
      };

      await this.ctx.storage.put("room", room);
      await this.ctx.storage.put("hostName", cleanName(hostName));

      return new Response("created", { status: 201 });
    }

    if (url.pathname === "/state") {
      return json(await this.publicState());
    }

    if (url.pathname === "/ws") {
      if (request.headers.get("Upgrade") !== "websocket") {
        return new Response("WebSocket required", { status: 426 });
      }

      const room = await this.ctx.storage.get("room");
      if (!room) return json({ error: "الغرفة غير موجودة." }, 404);
      if (room.phase !== "lobby") return json({ error: "المباراة بدأت بالفعل." }, 409);

      if (room.players.filter(p => p.connected).length >= 10) {
        return json({ error: "الغرفة مكتملة (10 لاعبين)." }, 409);
      }

      const name = cleanName(url.searchParams.get("name"));
      if (!name) return json({ error: "اسم اللاعب غير صالح." }, 400);

      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);

      const player = {
        id: crypto.randomUUID(),
        name,
        score: 0,
        connected: true,
        answered: false,
        active: true,
        continueChoice: null,
        host: room.players.length === 0
      };

      if (!room.hostId) room.hostId = player.id;
      player.host = room.hostId === player.id;

      room.players.push(player);

      server.accept();
      this.sockets.add(server);
      server.serializeAttachment({ playerId: player.id });

      server.addEventListener("message", e => this.onMessage(server, e.data));
      server.addEventListener("close", () => this.onClose(server));
      server.addEventListener("error", () => this.onClose(server));

      await this.ctx.storage.put("room", room);

      this.broadcast({
        type: "state",
        state: await this.publicState()
      });

      server.send(JSON.stringify({
        type: "joined",
        playerId: player.id,
        host: player.host,
        state: await this.publicState()
      }));

      return new Response(null, { status: 101, webSocket: client });
    }

    return new Response("Not found", { status: 404 });
  }

  async onMessage(ws, raw) {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }

    const attachment = ws.deserializeAttachment();
    if (!attachment) return;

    const room = await this.ctx.storage.get("room");
    if (!room) return;

    const player = room.players.find(
      p => p.id === attachment.playerId && p.connected
    );
    if (!player) return;

    if (msg.type === "start") {
      if (player.id !== room.hostId || room.phase !== "lobby") return;

      const active = room.players.filter(p => p.connected);

      if (active.length < 2) {
        ws.send(JSON.stringify({
          type: "error",
          message: "تحتاج الغرفة إلى لاعبين على الأقل."
        }));
        return;
      }

      const bankStub = this.env.QUESTION_BANK.get(
        this.env.QUESTION_BANK.idFromName("global-question-bank")
      );

      const reserve = await bankStub.fetch(
        "https://question-bank.internal/reserve",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            category: room.category,
            count: 60
          })
        }
      );

      const reservation = await reserve.json().catch(() => ({}));

      if (
        !reserve.ok ||
        !Array.isArray(reservation.questions) ||
        reservation.questions.length !== 60
      ) {
        ws.send(JSON.stringify({
          type: "error",
          message: reservation.error ||
            "تعذر تجهيز 60 سؤالًا من بنك الأسئلة. حاول مرة أخرى."
        }));
        return;
      }

      room.questions = reservation.questions.map(q => ({
        id: q.id,
        type: q.type,
        q: q.q,
        a: q.a,
        c: q.c,
        why: q.why || ""
      }));

      room.phase = "question";
      room.questionIndex = 0;

      for (const p of room.players) {
        p.score = 0;
        p.answered = false;
        p.active = true;
        p.continueChoice = null;
      }

      await this.ctx.storage.put("room", room);
      await this.sendQuestion(room);
      return;
    }

    if (msg.type === "roundVote" && room.phase === "roundBreak") {
      if (!room.roundEligible.includes(player.id) || player.continueChoice !== null) {
        return;
      }

      if (typeof msg.continue !== "boolean") return;

      player.continueChoice = !!msg.continue;
      if (!player.continueChoice) player.active = false;

      await this.ctx.storage.put("room", room);

      this.broadcast({
        type: "roundBreak",
        round: room.questionIndex / 20 + 1,
        players: room.players.map(publicPlayer),
        ownChoices: true
      });

      await this.resolveRoundBreak(room);
      return;
    }

    if (msg.type === "answer" && room.phase === "question") {
      const q = room.questions[room.questionIndex];

      if (!q || !player.active || player.answered || Date.now() > room.questionEndsAt) {
        return;
      }

      const choice = msg.choice;
      if (!Number.isInteger(choice) || choice < 0 || choice > 3) return;

      player.answered = true;

      const correct = choice === q.c;
      let bonus = 0;

      if (correct) {
        bonus = room.firstCorrect ? 0 : 10;
        if (!room.firstCorrect) room.firstCorrect = player.id;
        player.score += 100 + bonus;
      }

      await this.ctx.storage.put("room", room);

      ws.send(JSON.stringify({
        type: "answerResult",
        correct,
        bonus,
        explanation: q.why || (correct ? "إجابة صحيحة!" : "إجابة غير صحيحة."),
        correctIndex: q.c
      }));

      this.broadcast({
        type: "scores",
        players: room.players.filter(p => p.connected).map(publicPlayer)
      });

      const active = room.players.filter(
        p => p.connected && p.active !== false
      );

      if (active.length && active.every(p => p.answered)) {
        await this.ctx.storage.setAlarm(Date.now() + 1300);
      }
    }
  }

  async sendQuestion(room) {
    room.firstCorrect = null;
    room.questionEndsAt = Date.now() + 30000;

    for (const p of room.players) p.answered = false;

    await this.ctx.storage.put("room", room);

    const q = room.questions[room.questionIndex];

    this.broadcastActive({
      type: "question",
      index: room.questionIndex,
      total: room.questions.length,
      round: Math.floor(room.questionIndex / 20) + 1,
      category: q.type,
      question: {
        q: q.q,
        a: q.a
      },
      endsAt: room.questionEndsAt,
      players: room.players.filter(p => p.connected).map(publicPlayer)
    }, room);

    await this.ctx.storage.setAlarm(room.questionEndsAt);
  }

  async alarm() {
    const room = await this.ctx.storage.get("room");

    if (!room || room.phase === "finished" || room.phase === "lobby") {
      return;
    }

    if (room.phase === "roundBreak") {
      for (const id of room.roundEligible || []) {
        const p = room.players.find(x => x.id === id);

        if (p && p.connected && p.continueChoice === null) {
          p.continueChoice = false;
          p.active = false;
        }
      }

      await this.ctx.storage.put("room", room);
      await this.resolveRoundBreak(room);
      return;
    }

    if (room.phase === "question") {
      room.phase = "intermission";
      await this.ctx.storage.put("room", room);

      this.broadcast({
        type: "questionEnd",
        players: room.players.filter(p => p.connected).map(publicPlayer)
      });

      await this.ctx.storage.setAlarm(Date.now() + 1600);
      return;
    }

    if (room.phase === "intermission") {
      room.questionIndex++;

      if (room.questionIndex >= room.questions.length) {
        await this.finishRoom(room);
      } else if (room.questionIndex % 20 === 0) {
        room.phase = "roundBreak";

        room.roundEligible = room.players
          .filter(p => p.connected && p.active !== false)
          .map(p => p.id);

        for (const p of room.players) {
          if (room.roundEligible.includes(p.id)) {
            p.continueChoice = null;
          }
        }

        await this.ctx.storage.put("room", room);

        this.broadcast({
          type: "roundBreak",
          round: room.questionIndex / 20 + 1,
          players: room.players.map(publicPlayer)
        });

        await this.ctx.storage.setAlarm(Date.now() + 60000);
        await this.resolveRoundBreak(room);
      } else {
        room.phase = "question";
        await this.sendQuestion(room);
      }
    }
  }

  async onClose(ws) {
    this.sockets.delete(ws);

    const a = ws.deserializeAttachment();
    if (!a) return;

    const room = await this.ctx.storage.get("room");
    if (!room) return;

    const p = room.players.find(x => x.id === a.playerId);
    if (!p) return;

    p.connected = false;

    if (room.hostId === p.id) {
      const next = room.players.find(x => x.connected);
      room.hostId = next ? next.id : null;
      if (next) next.host = true;
    }

    await this.ctx.storage.put("room", room);

    this.broadcast({
      type: "state",
      state: await this.publicState()
    });

    if (room.phase === "roundBreak") {
      await this.resolveRoundBreak(room);
    }

    if (room.phase === "question") {
      const active = room.players.filter(
        x => x.connected && x.active !== false
      );

      if (active.length && active.every(x => x.answered)) {
        await this.ctx.storage.setAlarm(Date.now() + 300);
      }
    }
  }

  async resolveRoundBreak(room) {
    const eligible = (room.roundEligible || [])
      .map(id => room.players.find(p => p.id === id))
      .filter(Boolean);

    const allDecided = eligible.every(
      p => !p.connected || p.continueChoice !== null
    );

    if (!allDecided) return;

    const continuing = eligible.filter(
      p => p.connected && p.continueChoice === true && p.active !== false
    );

    if (continuing.length) {
      room.phase = "question";
      room.roundEligible = [];

      await this.ctx.storage.put("room", room);
      await this.sendQuestion(room);
    } else {
      await this.finishRoom(room);
    }
  }

  async finishRoom(room) {
    room.phase = "finished";
    await this.ctx.storage.put("room", room);

    const players = [...room.players]
      .sort((a, b) => b.score - a.score)
      .map(publicPlayer);

    this.broadcast({
      type: "finished",
      players
    });
  }

  broadcastActive(payload, room) {
    const data = JSON.stringify(payload);

    const activeIds = new Set(
      room.players
        .filter(p => p.connected && p.active !== false)
        .map(p => p.id)
    );

    for (const ws of this.sockets) {
      try {
        const a = ws.deserializeAttachment();
        if (a && activeIds.has(a.playerId)) ws.send(data);
      } catch {}
    }
  }

  broadcast(payload) {
    const data = JSON.stringify(payload);

    for (const ws of this.sockets) {
      try {
        ws.send(data);
      } catch {}
    }
  }

  async publicState() {
    const room = await this.ctx.storage.get("room");
    if (!room) return null;

    return {
      phase: room.phase,
      hostId: room.hostId,
      category: room.category,
      players: room.players.filter(p => p.connected).map(publicPlayer),
      questionIndex: room.questionIndex
    };
  }
}

export class QuestionBank {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.queue = Promise.resolve();
    this.bankCache = new Map();
  }

  fetch(request) {
    const task = this.queue.then(() => this.reserve(request));
    this.queue = task.catch(() => {});
    return task;
  }

  async reserve(request) {
    if (
      new URL(request.url).pathname !== "/reserve" ||
      request.method !== "POST"
    ) {
      return new Response("Not found", { status: 404 });
    }

    let body = {};
    try {
      body = await request.json();
    } catch {}

    const category = cleanCategory(body.category);
    const count = Math.max(1, Math.min(60, Number(body.count) || 60));

    const categories = ONLINE_CATEGORIES.slice(1);
    const selectedCategories =
      category === ONLINE_CATEGORIES[0] ? categories : [category];

    if (selectedCategories.some(cat => !categories.includes(cat))) {
      return json({ error: "التصنيف المطلوب غير موجود في المكتبة." }, 400);
    }

    let banks;

    try {
      banks = await Promise.all(
        selectedCategories.map(cat => this.loadCategory(cat))
      );
    } catch {
      return json({ error: "تعذر تحميل مكتبة الأسئلة لهذا التصنيف." }, 503);
    }

    const used = new Set(
      await this.ctx.storage.get("usedQuestionIds") || []
    );

    const selected = [];
    const selectedIds = new Set();

    const pickFrom = (source, qty) => {
      const fresh = shuffle(source.filter(q => !used.has(q.id)));
      const repeats = shuffle(source.filter(q => used.has(q.id)));

      const chosen = fresh.slice(0, qty);

      if (chosen.length < qty) {
        chosen.push(...repeats.slice(0, qty - chosen.length));
      }

      for (const q of chosen) {
        used.add(q.id);
        selectedIds.add(q.id);
      }

      return chosen;
    };

    if (category === ONLINE_CATEGORIES[0]) {
      const turn = (await this.ctx.storage.get("mixedTurn") || 0) % categories.length;

      const extra = new Set(
        Array.from({ length: 4 }, (_, i) => (turn * 4 + i) % categories.length)
      );

      for (let i = 0; i < categories.length; i++) {
        const cat = categories[i];
        const qty = 8 + (extra.has(i) ? 1 : 0);
        const picked = pickFrom(banks[i], qty);
        selected.push(...picked);
      }

      await this.ctx.storage.put("mixedTurn", turn + 1);
    } else {
      const pool = banks[0];

      if (pool.length < count) {
        return json({
          error: `عدد الأسئلة غير كافٍ في تصنيف ${category}.`
        }, 503);
      }

      selected.push(...pickFrom(pool, count));
    }

    if (selected.length !== count || selectedIds.size !== count) {
      return json({
        error: "تعذر تكوين مجموعة أسئلة فريدة لهذه المباراة."
      }, 503);
    }

    await this.ctx.storage.put("usedQuestionIds", [...used]);
    shuffle(selected);

    return json({ questions: selected });
  }

  async loadCategory(category) {
    if (!this.bankCache.has(category)) {
      // The generation order groups football before logic and riddles.
      const shardOrder = [
        ONLINE_CATEGORIES[1],
        ONLINE_CATEGORIES[2],
        ONLINE_CATEGORIES[3],
        ONLINE_CATEGORIES[4],
        ONLINE_CATEGORIES[7],
        ONLINE_CATEGORIES[5],
        ONLINE_CATEGORIES[6]
      ];

      const index = shardOrder.indexOf(category) + 1;

      if (!index) throw new Error("Unknown question category");

      const filename = `cat-${String(index).padStart(2, "0")}.json`;

      const loading = (async () => {
        const asset = await this.env.ASSETS.fetch(
          `https://assets.internal/data/questions/${filename}`
        );

        if (!asset.ok) throw new Error("Question shard unavailable");

        const rows = await asset.json();

        if (!Array.isArray(rows)) throw new Error("Invalid question shard");

        return rows.filter(q =>
          q &&
          q.type === category &&
          Number.isInteger(q.id) &&
          Array.isArray(q.a) &&
          q.a.length === 4 &&
          new Set(q.a).size === 4 &&
          Number.isInteger(q.c) &&
          q.c >= 0 &&
          q.c < 4 &&
          typeof q.q === "string"
        );
      })();

      this.bankCache.set(category, loading);
      loading.catch(() => this.bankCache.delete(category));
    }

    return this.bankCache.get(category);
  }
}

function publicPlayer(p) {
  return {
    id: p.id,
    name: p.name,
    score: p.score,
    host: p.host,
    connected: p.connected,
    answered: p.answered,
    active: p.active !== false,
    continueChoice: p.continueChoice
  };
}

const ONLINE_CATEGORIES = [
  "متنوع من كل التصنيفات",
  "أفلام ومسلسلات مصرية",
  "إفيهات وشخصيات من أفلام ومسلسلات مصرية",
  "أغاني ومطربين",
  "أسئلة دينية",
  "ذكاء وتفكير",
  "ألغاز وفوازير",
  "كرة القدم المصرية والعالمية"
];

function cleanCategory(v) {
  const s = String(v || ONLINE_CATEGORIES[0]);
  return ONLINE_CATEGORIES.includes(s) ? s : ONLINE_CATEGORIES[0];
}

function cleanName(v) {
  return String(v || "")
    .trim()
    .replace(/[<>\u0000-\u001f]/g, "")
    .slice(0, 18);
}

function randomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return [...bytes].map(b => chars[b % chars.length]).join("");
}

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.getRandomValues(new Uint32Array(1))[0] % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// CORS headers for Android / Capacitor and browser requests
function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin"
  };
}

// Add CORS headers to an existing response
function withCors(response) {
  const headers = new Headers(response.headers);

  for (const [key, value] of Object.entries(corsHeaders())) {
    headers.set(key, value);
  }

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      ...corsHeaders()
    }
  });
}
