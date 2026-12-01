const $=id=>document.getElementById(id);
const icon=n=>`<svg><use href="#i-${n}"/></svg>`;
const screens=["home","map","quiz","result","multiplayer"];
function show(id){document.querySelectorAll("main > .screen").forEach(s=>s.classList.toggle("active",s.id===id))}
const SAVE_KEY="puzzleAdventureSave";
const PROGRESS_VERSION=3;
let state=JSON.parse(localStorage.getItem(SAVE_KEY)||"null");
if(!state || state.progressVersion!==PROGRESS_VERSION){
  const retainedName=state && state.playerName ? state.playerName : "";
  state={xp:0,coins:0,stars:0,level:1,stage:1,playerName:retainedName,completedStages:[],progressVersion:PROGRESS_VERSION};
  localStorage.setItem(SAVE_KEY,JSON.stringify(state));
}
function save(){localStorage.setItem(SAVE_KEY,JSON.stringify(state));$("xp").textContent=state.xp;$("coins").textContent=state.coins;$("stars").textContent=state.stars;$("level").textContent=state.level}
save();
const questionBank=window.QUESTION_BANK||[];
const TOTAL_STAGES=1000;
const STAGES_PER_ISLAND=50;
const TOTAL_ISLANDS=20;
const MAX_AUTHORED_STAGES=1000;
const WORLD_DATA=[
["جزر الغموض","غابات كثيفة وشلالات وبوابة قديمة","حارس الغابة","🌿"],["صحراء الأسرار","كثبان ذهبية وأهرامات ومعابد منسية","حارس الرمال","🏜️"],["مملكة الجليد","قمم متجمدة وقلاع من الثلج","ملكة الصقيع","❄️"],["أرض النار","براكين متوهجة وطرق من الحمم","سيد اللهب","🔥"],["الغابة المسحورة","أشجار عملاقة وكريستالات مضيئة","روح الغابة","🌳"],["مدينة الظلال","أبراج مظلمة وأزقة غامضة","فارس الظلال","🌑"],["مملكة الأعماق","مدن بحرية وشعاب زاهية","حارس الأعماق","🌊"],["السماء المفقودة","جزر سحابية وجسور معلقة","حارس الرياح","☁️"],["وادي العمالقة","تماثيل صخرية وآثار هائلة","العملاق الحجري","🗿"],["مملكة الكريستال","بلورات عملاقة وممرات متلألئة","تنين الكريستال","💎"],["أطلال الحضارة","قصور مهدمة وأسرار أثرية","حارس الأطلال","🏛️"],["جزيرة العواصف","برق ورياح وبحار هائجة","سيد العاصفة","⛈️"],["مملكة الرمال السوداء","صحارى داكنة وكهوف عميقة","ظل الرمال","🌘"],["غابة العمالقة","أشجار شاهقة وجذور متشابكة","حارس الجذور","🌲"],["مدينة الذهب","قصور ذهبية وممرات ملكية","الملك الذهبي","👑"],["جزيرة الأشباح","قلاع ضبابية وأضواء غامضة","شبح القلعة","👻"],["مملكة التنين","جبال شاهقة وأعشاش تنانين","التنين الأعظم","🐉"],["عالم الزمن","ساعات ضخمة وأبواب زمنية","حارس الزمن","⏳"],["بوابة المجرات","فضاء عميق وكواكب وبوابات","حارس المجرات","🌌"],["الجزيرة الأخيرة","قلعة الزعيم وسط عاصفة كونية","الزعيم الأعظم","🏰"]];
let selectedIsland=1,isBossFight=false,bossIsland=0;

let stageQuestions=[], currentStage=1, selectedStage=1;
let qi=0,lives=3,score=0,time=30,timer=null,answered=false,correctAnswers=0,hintsUsed=0;
const USED_KEY="puzzleUsedQuestionIdsV4";
let usedQuestionIds=[...new Set([...(JSON.parse(localStorage.getItem("puzzleUsedQuestionIdsV3")||"[]")),...(JSON.parse(localStorage.getItem(USED_KEY)||"[]"))])];

function unlockedWorld(){
 let n=Math.min(20,Math.floor(((state.stage||1)-1)/50)+1);
 while(n>1 && !(state.bossesDefeated||[]).includes(n-1)) n--;
 return n;
}
const TRAIL_STEP=76;
const trailX=i=>50+32*Math.sin(i*0.8);
function updateMapSelection(){
 const unlocked=unlockedWorld();
 selectedIsland=Math.max(1,Math.min(unlocked,selectedIsland));
 const start=(selectedIsland-1)*50+1,end=start+49,w=WORLD_DATA[selectedIsland-1];
 const highest=Math.min(state.stage||1,end);
 selectedStage=Math.max(start,Math.min(highest,selectedStage));
 const art=`assets/island${String(selectedIsland).padStart(2,"0")}.webp`;
 $("islandEyebrow").textContent=`العالم ${selectedIsland} من 20`;
 $("islandTitle").textContent=w[0];$("islandIntro").textContent=w[1];
 $("islandHead").style.setProperty("--art",`url("${art}")`);
 const completed=state.completedStages||[],skipped=state.skippedStages||[];
 const completedHere=completed.filter(n=>n>=start&&n<=end).length;
 $("islandProgressText").textContent=`${completedHere} / 50`;
 $("islandProgressBar").style.width=`${completedHere/50*100}%`;
 const done=completed.includes(end)||skipped.includes(end),defeated=(state.bossesDefeated||[]).includes(selectedIsland);
 $("bossPanel").hidden=!done||defeated;
 $("bossImage").hidden=selectedIsland!==1;
 $("bossName").textContent=w[2];
 $("bossStatus").textContent="حان وقت مواجهة زعيم الجزيرة";

 $("worldGrid").innerHTML="";
 WORLD_DATA.forEach((world,i)=>{const n=i+1,open=n<=unlocked,b=document.createElement("button");b.type="button";
  b.className="world-card"+(n===selectedIsland?" selected":"")+(open?"":" locked");b.disabled=!open;
  b.setAttribute("aria-label",open?world[0]:`${world[0]} (مقفل)`);
  b.innerHTML=`<img src="assets/island${String(n).padStart(2,"0")}.webp" alt="" loading="lazy">${open?"":icon("lock")}<b>${world[0]}</b>`;
  if(open)b.onclick=()=>{selectedIsland=n;selectedStage=Math.min(state.stage||1,n*50);$("stageAvailability").textContent="";updateMapSelection();scrollToSelected();};
  $("worldGrid").appendChild(b);});

 const trail=$("levelGrid"),height=50*TRAIL_STEP+30;
 trail.style.height=height+"px";
 const points=Array.from({length:50},(_,i)=>`${trailX(i)},${40+i*TRAIL_STEP}`);
 trail.innerHTML=`<svg viewBox="0 0 100 ${height}" preserveAspectRatio="none" style="width:100%;height:100%" aria-hidden="true"><path d="M${points.join(" L")}"/></svg>`;
 for(let i=0;i<50;i++){const n=start+i,b=document.createElement("button");b.type="button";b.className="level-node";b.textContent=i+1;
  const open=n<=(state.stage||1),complete=completed.includes(n);
  b.style.left=trailX(i)+"%";b.style.top=(40+i*TRAIL_STEP)+"px";
  if(!open){b.classList.add("locked");b.disabled=true;}else if(n===selectedStage)b.classList.add("current");else b.classList.add(complete?"done":"available");
  b.setAttribute("aria-label",`المرحلة ${n}${complete?" (مكتملة)":open?"":" (مقفلة)"}`);
  if(complete){const s=document.createElement("small");s.textContent="★";b.appendChild(s);}
  if(open)b.onclick=()=>{selectedStage=n;$("stageAvailability").textContent="";const y=$("trailScroll").scrollTop;updateMapSelection();$("trailScroll").scrollTop=y;};
  trail.appendChild(b);}
 $("play").textContent=`العب المرحلة ${selectedStage}`;
}
function scrollToSelected(){
 const box=$("trailScroll"),local=(selectedStage-1)%50;
 box.scrollTop=Math.max(0,40+local*TRAIL_STEP-box.clientHeight/2);
 const strip=$("worldGrid"),card=strip.querySelector(".selected");
 if(card)card.scrollIntoView({block:"nearest",inline:"center"});
}
function openMap(){show("map");updateMapSelection();scrollToSelected();}
function startQuiz(stage=selectedStage){
 isBossFight=false;bossIsland=0;
 currentStage=Math.max(1,Math.min(TOTAL_STAGES,Number(stage)||1));
 const highestUnlocked=Math.min(TOTAL_STAGES,Math.max(1,state.stage||1));
 if(currentStage>highestUnlocked)currentStage=highestUnlocked;
 selectedStage=currentStage;
 qi=0;lives=3;score=0;time=30;correctAnswers=0;hintsUsed=0;
 const available=questionBank.filter(q=>q.stage===currentStage && !usedQuestionIds.includes(q.id));
 if(available.length<5){
   openMap();
   $("stageAvailability").textContent="انتهت الأسئلة الجديدة لهذه المرحلة.";
   return;
 }
 stageQuestions=available.slice(0,5);
 stageQuestions.forEach(q=>usedQuestionIds.push(q.id));
 localStorage.setItem(USED_KEY,JSON.stringify(usedQuestionIds));
 results=[];show("quiz");renderQuestion();
}
const QUESTION_TIME=30;
const KEYS=["أ","ب","ج","د"];
let results=[],pending=null;
function stopQuiz(){clearInterval(timer);clearTimeout(pending);answered=true;}
function drawStatus(){
 $("lives").innerHTML=[0,1,2].map(i=>`<svg class="${i<lives?"":"lost"}"><use href="#i-heart"/></svg>`).join("");
 $("lives").setAttribute("aria-label",`${lives} محاولات`);
 $("score").textContent=score;
 $("progress").innerHTML=stageQuestions.map((_,i)=>`<i class="${results[i]===true?"ok":results[i]===false?"no":i===qi?"now":""}"></i>`).join("");
}
function drawTimer(){$("timer").textContent=time;$("timerRing").style.setProperty("--p",time/QUESTION_TIME*100);$("timerRing").classList.toggle("low",time<=10);}
function startTimer(){
 clearInterval(timer);
 timer=setInterval(()=>{
  if(!$("dialogBackdrop").hidden)return; // pause while a dialog is open
  time--;drawTimer();
  if(time<=0){clearInterval(timer);wrong("انتهى الوقت!");}
 },1000);
}
function renderQuestion(){
 if(qi>=stageQuestions.length){finish();return}
 const q=stageQuestions[qi];answered=false;$("question").textContent=q.q;
 const name=isBossFight?WORLD_DATA[bossIsland-1][2]:`المرحلة ${currentStage}`;
 $("stageLabel").textContent=`${name} · ${qi+1}/${stageQuestions.length}`;
 $("feedback").textContent="";$("next").hidden=true;$("hint").hidden=false;
 updateHintButton();drawStatus();
 $("answers").innerHTML="";
 q.a.forEach((a,i)=>{const b=document.createElement("button");b.type="button";b.className="answer";
  b.innerHTML=`<span class="key">${KEYS[i]}</span><bdi></bdi>`;
  const t=b.querySelector("bdi");t.textContent=a;
  if(/^[-+]?[\d.,]+%?$/.test(String(a).trim()))t.dir="ltr"; // keeps the minus sign on the correct side
  b.onclick=()=>answer(i,b);$("answers").appendChild(b)});
 time=QUESTION_TIME;drawTimer();startTimer();
}
function revealCorrect(){const q=stageQuestions[qi];[...$("answers").children].forEach((b,j)=>{b.disabled=true;if(j===q.c)b.classList.add("correct")});$("hint").hidden=true;}
function answer(i,btn){
 if(answered)return;
 if(i!==stageQuestions[qi].c){btn.classList.add("wrong");wrong("إجابة غير صحيحة.");return}
 answered=true;clearInterval(timer);revealCorrect();
 correctAnswers++;score+=100;state.xp+=20;state.coins+=25;results[qi]=true;
 $("feedback").textContent="إجابة صحيحة! +100 نقطة";save();drawStatus();
 pending=setTimeout(()=>{qi++;renderQuestion()},1200);
}
function wrong(msg){
 answered=true;clearInterval(timer);revealCorrect();lives--;results[qi]=false;drawStatus();
 $("feedback").textContent=`${msg} ${stageQuestions[qi].why}`;
 $("next").textContent=(lives<=0||qi===stageQuestions.length-1)?"عرض النتيجة":"التالي";
 $("next").hidden=false;$("next").scrollIntoView({block:"nearest"});
}
$("next").onclick=()=>{if(lives<=0){finish();return}qi++;renderQuestion();};
function finish(){
 clearInterval(timer);
 const passed=(qi>=stageQuestions.length && correctAnswers>=(isBossFight?2:3));
 let earned=0;
 if(isBossFight){
  if(passed){
   state.bossesDefeated=Array.from(new Set([...(state.bossesDefeated||[]),bossIsland]));
   state.stage=Math.max(state.stage||1,Math.min(TOTAL_STAGES,bossIsland*50+1));
   earned=3;state.stars+=3;state.coins+=150;state.xp+=100;state.level=(state.level||1)+1;
   $("resultTitle").textContent=bossIsland===20?"هزمت الزعيم الأعظم!":"انتصار! فُتح العالم التالي";
   $("resultText").textContent=`هزمت ${WORLD_DATA[bossIsland-1][2]} بنجاح! ${bossIsland===20?"أصبحت بطل العوالم العشرين.":`بوابة ${WORLD_DATA[bossIsland][0]} أصبحت مفتوحة.`}`;
  }else{
   $("resultTitle").textContent="الزعيم ما زال صامداً";
   $("resultText").textContent=`أجبت إجابة صحيحة عن ${correctAnswers} من 3. تحتاج إلى إجابتين صحيحتين لهزيمة ${WORLD_DATA[bossIsland-1][2]}.`;
  }
 }else if(passed){
  earned=Math.max(1,Math.min(3,Math.ceil(score/170)));
  state.stars+=earned;state.coins+=earned*50;state.xp+=earned*30;
  state.completedStages=Array.from(new Set([...(state.completedStages||[]),currentStage]));
  if(currentStage<TOTAL_STAGES && currentStage<MAX_AUTHORED_STAGES)state.stage=Math.max(state.stage||1,currentStage+1);
  else state.stage=currentStage;
  state.level=state.completedStages.length+1;
  $("resultTitle").textContent="أحسنت! اكتملت المرحلة";
  $("resultText").textContent=`أنهيت المرحلة ${currentStage} بنجاح وجمعت ${score} نقطة.`;
 }else{
  $("resultTitle").textContent="حاول مرة أخرى";
  $("resultText").textContent=`أجبت إجابة صحيحة عن ${correctAnswers} من ${isBossFight?3:5}. تحتاج إلى ${isBossFight?2:3} إجابات صحيحة.`;
 }
 save();
 [...$("resultStars").children].forEach((el,i)=>el.classList.toggle("on",i<earned));
 $("again").textContent="العودة للخريطة";
 $("earnedStars").textContent=earned;$("earnedCoins").textContent=state.coins;
 $("earnedPoints").textContent=score;$("earnedXp").textContent=(correctAnswers*20)+(passed?earned*30:0);
 const skipButton=$("payToUnlock");skipButton.hidden=isBossFight||passed||currentStage>=TOTAL_STAGES;
 skipButton.disabled=state.coins<50;
 skipButton.textContent=state.coins>=50?"فتح المرحلة التالية مقابل 50 عملة":`تحتاج ${50-state.coins} عملة إضافية لفتح المرحلة التالية`;
 show("result");
}
const enterMap=()=>{selectedIsland=unlockedWorld();selectedStage=state.stage||1;$("stageAvailability").textContent="";openMap();};
$("start").onclick=enterMap;
$("play").onclick=()=>startQuiz(selectedStage);
$("bossButton").onclick=()=>{
 const candidates=questionBank.filter(q=>q.stage===selectedIsland*50&&!usedQuestionIds.includes(q.id));
 if(candidates.length<3){$("stageAvailability").textContent="لا توجد أسئلة جديدة كافية لمواجهة الزعيم.";return;}
 isBossFight=true;bossIsland=selectedIsland;currentStage=bossIsland*50;qi=0;lives=3;score=0;correctAnswers=0;hintsUsed=0;results=[];
 stageQuestions=candidates.slice(0,3);stageQuestions.forEach(q=>usedQuestionIds.push(q.id));localStorage.setItem(USED_KEY,JSON.stringify(usedQuestionIds));
 show("quiz");renderQuestion();
};
$("backHome").onclick=()=>show("home");
$("quitQuiz").onclick=()=>openDialog("الخروج من المرحلة؟",`<p class="dialog-note">لن تظهر أسئلة هذه المحاولة مرة أخرى.</p>
 <button type="button" class="btn primary dialog-primary" data-dialog-action="resume">أكمل اللعب</button>
 <button type="button" class="btn ghost dialog-primary" data-dialog-action="quit">خروج للخريطة</button>`);
$("payToUnlock").onclick=()=>{
 const cost=50;
 if(state.coins<cost || currentStage>=TOTAL_STAGES)return;
 state.coins-=cost;
 state.stage=Math.max(state.stage||1,currentStage+1);
 state.skippedStages=Array.from(new Set([...(state.skippedStages||[]),currentStage]));
 save();
 $("earnedCoins").textContent=state.coins;
 $("payToUnlock").hidden=true;
 $("resultTitle").textContent="تم فتح المرحلة التالية";
 $("resultText").textContent=`تم خصم 50 عملة وفتح المرحلة ${currentStage+1}.`;
};
$("again").onclick=()=>{isBossFight=false;enterMap();};
function updateHintButton(){
 const remaining=Math.max(0,2-hintsUsed);
 $("hintText").textContent=`تلميح (${remaining}/2)`;
 $("hint").disabled=remaining===0;
}
$("hint").onclick=()=>{
 if(answered || !stageQuestions[qi] || hintsUsed>=2)return;
 hintsUsed++;
 $("feedback").textContent=stageQuestions[qi].h;
 updateHintButton();$("hint").disabled=true; // one hint per question
};
selectedStage=Math.max(1,state.stage||1);
updateMapSelection();

// Menu, player profile and settings
const backdrop=$("dialogBackdrop"), dialogTitle=$("dialogTitle"), dialogContent=$("dialogContent");
function openDialog(title, html){dialogTitle.textContent=title;dialogContent.innerHTML=html;backdrop.hidden=false;}
function closeDialog(){backdrop.hidden=true;}
const SETTINGS_KEY="puzzleAdventureSettings";
function readSettings(){return {font:"16",brightness:100,reduceMotion:false,...JSON.parse(localStorage.getItem(SETTINGS_KEY)||"{}")};}
function applySettings(){
 const s=readSettings();
 document.body.style.zoom=Number(s.font)/16;
 $("app").style.height=`calc(100dvh / ${Number(s.font)/16})`;
 $("app").style.filter=Number(s.brightness)===100?"":`brightness(${s.brightness/100})`;
 document.body.classList.toggle("reduce-motion",!!s.reduceMotion);
}
const action=(name,label)=>`<button type="button" class="btn" data-dialog-action="${name}">${label}</button>`;
$("menuButton").onclick=()=>openDialog("القائمة",`<div class="dialog-actions">${action("profile","الملف الشخصي")}${action("settings","الإعدادات")}${action("home","الرئيسية")}</div>`);
$("profileButton").onclick=()=>showProfile();
$("closeDialog").onclick=closeDialog;
backdrop.addEventListener("click",e=>{if(e.target===backdrop)closeDialog();});
addEventListener("keydown",e=>{if(e.key==="Escape")closeDialog();});
dialogContent.addEventListener("click",e=>{
 const act=e.target.closest("[data-dialog-action]")?.dataset.dialogAction;
 if(act==="profile")showProfile();
 if(act==="settings")showSettings();
 if(act==="resume")closeDialog();
 if(act==="home"){stopQuiz();closeDialog();if(typeof window.returnToHomeFromMultiplayer==="function")window.returnToHomeFromMultiplayer();else show("home");}
 if(act==="quit"){stopQuiz();closeDialog();enterMap();}
 if(act==="save-settings"){
   localStorage.setItem(SETTINGS_KEY,JSON.stringify({font:$("fontSetting").value,brightness:Number($("brightnessSetting").value),reduceMotion:$("motionSetting").checked}));
   applySettings();closeDialog();
 }
 if(act==="rename"){
   const name=($("renameInput").value||"").trim().slice(0,18);
   if(name){state.playerName=name;save();showName();showProfile();}
 }
});
function showName(){const n=state.playerName||"المغامر";$("playerName").textContent=n;$("avatar").textContent=state.playerName?[...n][0]:"م";}
function showProfile(){
 const name=state.playerName||"المغامر";
 openDialog("الملف الشخصي",`<div class="profile-summary"><div class="avatar">${escapeText(state.playerName?[...name][0]:"م")}</div><h3>${escapeText(name)}</h3><p class="dialog-note">المستوى ${state.level||1}</p></div>
 <dl class="stats"><div><dt>النجوم</dt><dd>${state.stars||0}</dd></div><div><dt>العملات</dt><dd>${state.coins||0}</dd></div><div><dt>XP</dt><dd>${state.xp||0}</dd></div><div><dt>مراحل مكتملة</dt><dd>${(state.completedStages||[]).length}</dd></div></dl>
 <div class="setting-row"><label for="renameInput">اسم المغامر</label><input type="text" id="renameInput" maxlength="18" value="${escapeText(name)}"></div>
 <button type="button" class="btn primary dialog-primary" data-dialog-action="rename">حفظ الاسم</button>`);
}
function showSettings(){
 const s=readSettings(),opt=(v,l)=>`<option value="${v}" ${String(s.font)===v?"selected":""}>${l}</option>`;
 openDialog("الإعدادات",`<div class="setting-row"><label for="fontSetting">حجم العرض</label><select id="fontSetting">${opt("14","صغير")}${opt("16","متوسط")}${opt("18","كبير")}${opt("20","كبير جداً")}</select></div>
 <div class="setting-row"><label for="brightnessSetting">السطوع</label><input id="brightnessSetting" type="range" min="60" max="120" value="${Number(s.brightness)}"></div>
 <div class="setting-row"><label for="motionSetting">تقليل الحركة</label><input id="motionSetting" type="checkbox" ${s.reduceMotion?"checked":""}></div>
 <button type="button" class="btn primary dialog-primary" data-dialog-action="save-settings">حفظ الإعدادات</button>`);
}
function escapeText(value){return String(value).replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));}
showName();applySettings();
