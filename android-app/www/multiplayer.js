(() => {
  const $ = id => document.getElementById(id);
  // Online rooms always connect to the published Cloudflare Worker, including inside the Android APK.
  const API_ORIGIN = "https://arabic-puzzle-adventure-online.ahmadmohamadg1268.workers.dev";
  const els = ["mpLobby","mpRoom","mpGame","mpBreak","mpFinal"];
  let socket = null, roomCode = "", isHost = false, playerId = "", localAnswered = false, clockTimer = null, currentEndsAt = 0, breakPollTimer = null, showingBreak = false;
  const showPanel = id => els.forEach(x => $(x).hidden = x !== id);
  const setError = message => { $("mpError").textContent = message || ""; };
  const nameValue = () => {
    let savedName = "";
    try {
      const saved = JSON.parse(localStorage.getItem("puzzleAdventureSave") || "{}");
      if (typeof saved?.playerName === "string") savedName = saved.playerName;
    } catch {}
    return ($("mpName").value || savedName || "المغامر").trim().slice(0,18);
  };
  const categoryValue = () => $("mpCategory").value || "متنوع من كل التصنيفات";
  const api = async (path, options={}) => {
    const response = await fetch(new URL(path, API_ORIGIN), { ...options, headers: { "content-type":"application/json", ...(options.headers||{}) } });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "حدث خطأ في الاتصال.");
    return data;
  };
  function openScreen() {
    document.querySelectorAll("main > .screen").forEach(s => s.classList.toggle("active", s.id === "multiplayer"));
    $("mpName").value = nameValue(); setError(""); showPanel("mpLobby");
  }
  function connect(code, name) {
    return new Promise((resolve,reject) => {
      socket = new WebSocket(`wss://arabic-puzzle-adventure-online.ahmadmohamadg1268.workers.dev/api/rooms/${code}/ws?name=${encodeURIComponent(name)}`);
      let settled = false;
      socket.onmessage = event => {
        let msg; try { msg = JSON.parse(event.data); } catch { return; }
        if (msg.type === "joined") { playerId = msg.playerId; isHost = msg.host; roomCode = code; settled = true; resolve(); renderPlayers(msg.state.players); }
        handleMessage(msg);
        if (msg.type === "error" && !settled) { settled = true; reject(new Error(msg.message)); }
      };
      socket.onerror = () => { if (!settled) { settled = true; reject(new Error("تعذر الاتصال بالسيرفر. تأكد من نشر اللعبة على Cloudflare.")); } };
      socket.onclose = () => { clearInterval(clockTimer); if (roomCode && !$("mpFinal").hidden) return; if (roomCode && !$("mpLobby").hidden) setError("انقطع الاتصال بالغرفة."); };
    });
  }
  function send(data) { if (!socket || socket.readyState !== WebSocket.OPEN) { setError("الاتصال غير متاح حالياً."); return; } socket.send(JSON.stringify(data)); }
  function renderPlayers(players=[]) {
    const html = players.map((p,i)=>`<div class="mp-player"><b>${i+1}. ${escapeHtml(p.name)} ${p.host?"👑":""} ${p.answered?"✓":""}</b><span>${p.score} نقطة</span></div>`).join("");
    $("mpPlayers").innerHTML = html; $("mpScores").innerHTML = html;
    $("mpStart").hidden = !isHost;
    $("mpStatus").textContent = `${players.filter(p=>p.active!==false).length}/10 لاعبين نشطين في الغرفة`;
  }
  function renderRoundBreak(players, round) {
    clearInterval(clockTimer);
    clearInterval(breakPollTimer);
    breakPollTimer = null;
    showingBreak = true;
    showPanel("mpBreak");
    const currentRound = Number(round) || 2;
    $("mpBreakTitle").textContent = `انتهت الجولة ${currentRound-1} · 20 سؤالًا`;
    const me = (players || []).find(p => p.id === playerId);
    const chosen = !!me && me.continueChoice != null;
    $("mpBreakStatus").textContent = me && me.active===false ? "أنهيت مشاركتك. يمكنك متابعة ترتيبك حتى نهاية المباراة." : chosen ? "تم تسجيل اختيارك. انتظر بقية اللاعبين." : "هل تريد استكمال الجولة التالية؟ القرار لك.";
    $("mpContinue").hidden = chosen || (me && me.active===false);
    $("mpFinishRound").hidden = chosen || (me && me.active===false);
    $("mpBreakPlayers").innerHTML = (players || []).map((p,i)=>`<div class="mp-player"><b>${i+1}. ${escapeHtml(p.name)}</b><span>${p.score} نقطة · ${p.active===false?"أنهى":"مشارك"} ${p.continueChoice===true?"✓ سيكمل":p.continueChoice===false?"· لن يكمل":""}</span></div>`).join("");
  }
  function pollForRoundBreak() {
    clearInterval(breakPollTimer);
    showingBreak = false;
    let attempts = 0;
    breakPollTimer = setInterval(async () => {
      attempts++;
      if (!roomCode || showingBreak || !socket || socket.readyState !== WebSocket.OPEN) { if (attempts >= 90) clearInterval(breakPollTimer); return; }
      try {
        const state = await api(`/api/rooms/${roomCode}`);
        if (state.phase === "roundBreak") renderRoundBreak(state.players || [], Math.floor(state.questionIndex / 20) + 1);
        else if (state.phase === "finished" || (state.phase === "question" && state.questionIndex > 0 && state.questionIndex % 20 === 0)) clearInterval(breakPollTimer);
      } catch {}
      if (attempts >= 90) clearInterval(breakPollTimer);
    }, 700);
  }
  function handleMessage(msg) {
    if (msg.type === "error") { $("mpFeedback").textContent = msg.message; setError(msg.message); return; }
    if (msg.type === "state") { if (msg.state) { isHost = msg.state.hostId === playerId; renderPlayers(msg.state.players); } }
    if (msg.type === "question") {
      showPanel("mpGame"); localAnswered = false; currentEndsAt = msg.endsAt;
      $("mpRoundLabel").textContent = `السؤال ${msg.index+1} من ${msg.total} · الجولة ${msg.round || Math.floor(msg.index/20)+1}`;
      if ($("mpQuestionCategory")) $("mpQuestionCategory").textContent = msg.category || "أسئلة متنوعة";
      $("mpQuestion").textContent = msg.question.q; $("mpFeedback").textContent = "";
      $("mpAnswers").innerHTML = "";
      msg.question.a.forEach((answer,index)=>{const b=document.createElement("button");b.className="mp-answer";b.type="button";b.textContent=`${["أ","ب","ج","د"][index]} ـ ${answer}`;b.onclick=()=>{if(localAnswered)return;localAnswered=true;[...$("mpAnswers").children].forEach(x=>x.disabled=true);b.classList.add("selected");send({type:"answer",choice:index});};$("mpAnswers").appendChild(b);});
      renderPlayers(msg.players); startClock();
    }
    if (msg.type === "roundBreak") renderRoundBreak(msg.players || [], msg.round);
    if (msg.type === "answerResult") {
      const resultText = msg.correct ? `إجابة صحيحة! +${100+msg.bonus} نقطة${msg.bonus?" (ومنها 10 نقاط للأسرع)":""}` : "إجابة غير صحيحة. حاول في السؤال التالي.";
      $("mpFeedback").textContent = msg.explanation ? `${resultText} ${msg.explanation}` : resultText;
      const buttons=[...$("mpAnswers").children]; if(buttons[msg.correctIndex])buttons[msg.correctIndex].classList.add("correct");
    }
    if (msg.type === "scores") renderPlayers(msg.players);
    if (msg.type === "questionEnd") { clearInterval(clockTimer); $("mpFeedback").textContent="انتهى السؤال. استعد للسؤال التالي."; renderPlayers(msg.players); [...$("mpAnswers").children].forEach(b=>b.disabled=true); if ((Number($("mpRoundLabel").textContent.match(/السؤال (\d+)/)?.[1]) || 0) % 20 === 0) pollForRoundBreak(); }
    if (msg.type === "finished") { clearInterval(clockTimer); showPanel("mpFinal"); $("mpFinalScores").innerHTML=msg.players.map((p,i)=>`<div class="mp-player"><b>${i===0?"🏆 ":""}${i+1}. ${escapeHtml(p.name)}</b><span>${p.score} نقطة</span></div>`).join(""); }
  }
  function startClock(){ clearInterval(clockTimer); const tick=()=>{const left=Math.max(0,Math.ceil((currentEndsAt-Date.now())/1000));$("mpClock").textContent=left;if(left===0)clearInterval(clockTimer);};tick();clockTimer=setInterval(tick,250); }
  function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
  async function leave() { if(socket){socket.close();socket=null;} roomCode="";isHost=false;playerId="";clearInterval(clockTimer);clearInterval(breakPollTimer);breakPollTimer=null;showingBreak=false;showPanel("mpLobby"); }
  $("multiplayerOpen").addEventListener("click",openScreen);
  // One shared exit path: close the live room and reset every multiplayer panel
  // before returning to the main screen. This is also called by the main menu.
  window.returnToHomeFromMultiplayer = function() {
    leave();
    document.querySelectorAll("main > .screen").forEach(s => s.classList.toggle("active", s.id === "home"));
    const backdrop = document.getElementById("dialogBackdrop");
    if (backdrop) backdrop.hidden = true;
    showPanel("mpLobby");
  };
  $("mpBack").addEventListener("click", window.returnToHomeFromMultiplayer);
  $("mpCreate").addEventListener("click",async()=>{try{setError("");const name=nameValue();if(!name)throw new Error("اكتب اسمك أولاً.");const category=categoryValue();const data=await api("/api/rooms",{method:"POST",body:JSON.stringify({name,category})});await connect(data.code,name);$("mpRoomCode").textContent=data.code;$("mpRoomCategory").textContent=category;showPanel("mpRoom");}catch(e){setError(e.message);}});
  $("mpJoin").addEventListener("click",async()=>{try{setError("");const name=nameValue(),code=$("mpCode").value.trim().toUpperCase();if(!name)throw new Error("اكتب اسمك أولاً.");if(!/^[A-Z0-9]{6}$/.test(code))throw new Error("اكتب كوداً صحيحاً من 6 أحرف أو أرقام.");await connect(code,name);$("mpRoomCode").textContent=code;$("mpRoomCategory").textContent=(await api(`/api/rooms/${code}`)).category || "متنوع من كل التصنيفات";showPanel("mpRoom");}catch(e){setError(e.message);}});
  $("mpStart").addEventListener("click",()=>send({type:"start"}));
  $("mpContinue").addEventListener("click",()=>{ $("mpContinue").hidden=true; $("mpFinishRound").hidden=true; $("mpBreakStatus").textContent="تم اختيار الاستكمال. انتظر بقية اللاعبين."; send({type:"roundVote",continue:true}); });
  $("mpFinishRound").addEventListener("click",()=>{ $("mpContinue").hidden=true; $("mpFinishRound").hidden=true; $("mpBreakStatus").textContent="أنهيت مشاركتك. انتظر نتيجة المباراة."; send({type:"roundVote",continue:false}); });
  $("mpLeave").addEventListener("click",leave);
  $("mpCopyCode").addEventListener("click",async()=>{try{await navigator.clipboard.writeText(roomCode);$("mpCopyCode").textContent="تم النسخ";}catch{$("mpCopyCode").textContent=roomCode;}});
  $("mpReturn").addEventListener("click",leave);
  $("mpCode").addEventListener("input",e=>e.target.value=e.target.value.toUpperCase().replace(/[^A-Z0-9]/g,"").slice(0,6));
})();
