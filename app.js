import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, signInWithEmailAndPassword, onAuthStateChanged, signOut }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFirestore, collection, addDoc, onSnapshot, doc, runTransaction,
  query, orderBy, serverTimestamp, setDoc, deleteDoc }
  from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

const endpoint = "https://ehes-vagyok-push.balaazskiss2.workers.dev/notify";
const vapidKey = "BE3Im-R6ZubxLfFUSpKA8nNvKZtzZ3ysRxhHgyD5SRsnTYYEr8LU8NuFsz5IL7WeOakM57yVLyEOX1RJhiFnQ38";
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const orders = collection(db, "orders");
const $ = id => document.getElementById(id);
const foods = [
  ["🍳","Rántotta"], ["🥞","Palacsinta"], ["🍕","Pizza"],
  ["🍔","Hamburger"], ["🥪","Szendvics"], ["🍝","Tészta"],
  ["🥓","Sült bacon"], ["🍗","Rántott hús"]
];
const labels = {
  pending:"⏳ Válaszra vár", accepted:"✅ Elfogadva",
  rejected:"❌ Elutasítva", ready:"🎉 Elkészült"
};
let selected = foods[0][1];
let stopOrders;
const busy = new Set();

function button(label, cls, click) {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = label;
  b.className = cls;
  b.onclick = click;
  return b;
}

for (const [emoji,name] of foods) {
  const b = button(name, "food", () => {
    selected = name;
    document.querySelectorAll(".food").forEach(x => x.classList.toggle("selected", x === b));
    $("customFood").value = "";
  });
  const icon = document.createElement("span");
  icon.textContent = emoji;
  b.prepend(icon);
  b.classList.toggle("selected", selected === name);
  $("foods").append(b);
}

function tab(which) {
  for (const id of ["order","dad","gat"]) {
    $(id+"View").hidden = id !== which;
    if(id!=="gat")$(id+"Tab").classList.toggle("active", id === which);
  }
}
$("orderTab").onclick = () => tab("order");
$("dadTab").onclick = () => tab("dad");

$("loginButton").onclick = async () => {
  const email = $("email").value.trim();
  const password = $("password").value;
  $("loginMessage").textContent = "";
  if (!email || !password) {
    $("loginMessage").textContent = "Add meg az e-mail-címedet és a jelszavadat!";
    return;
  }
  $("loginButton").disabled = true;
  try {
    await signInWithEmailAndPassword(auth,email,password);
  } catch {
    $("loginMessage").textContent = "Nem sikerült belépni. Ellenőrizd az e-mail-címet és a jelszót!";
  } finally {
    $("loginButton").disabled = false;
  }
};
$("password").addEventListener("keydown", e => {
  if (e.key === "Enter") $("loginButton").click();
});

const pushButton = button("🔔 Értesítések engedélyezése","",() => enablePush(true));
pushButton.style.cssText = "background:#b94a0a;color:white;border:0;border-radius:14px;padding:14px 20px;font-size:16px;font-weight:bold;cursor:pointer;width:100%;margin:12px 0";
const notice = document.createElement("div");
notice.setAttribute("role","status");
notice.style.cssText = "white-space:pre-line;overflow-wrap:anywhere;margin-bottom:8px";
const family = [
  "yb1U4AgziBOCKKu50Bo25k3jzVi1",
  "FRzch7I6pxVfn9B4etGd3nbKNn02",
  "87E4ML1nMwWHm8z4QJdiupec0Y92",
  "5Ym1b3E0q7N0bl9ZfFTAYFHXfJs2"
];
const defaults = Object.fromEntries(family.map((uid,i)=>[uid,["Bence","Anya","Apa","Balázs"][i]]));
const known = new Map();
let activeDialog;
const dinnerButton = button("🔔 Gyertek enni!", "", () => choose());
dinnerButton.style.cssText = "display:block;width:100%;margin:4px 0 12px;padding:14px;border:0;border-radius:14px;background:#a53d12;color:white;font:bold 17px system-ui;cursor:pointer";
$("welcome").after(pushButton,dinnerButton,notice);

function displayName(uid) {
  return defaults[uid] || known.get(uid) || uid.slice(0,4);
}

function choose(id,order) {
  const user = auth.currentUser;
  if (!user || activeDialog) return;
  const dialog = document.createElement("dialog");
  activeDialog = dialog;
  dialog.style.cssText = "box-sizing:border-box;width:min(92vw,420px);max-height:88vh;overflow:auto;border:none;border-radius:22px;padding:20px;background:#fff9f0;color:#342519;font:16px system-ui;box-shadow:0 12px 70px #0005;margin:auto";
  function add(tag,text,css) {
    const el = document.createElement(tag);
    el.textContent = text;
    el.style.cssText = css || "";
    dialog.append(el);
    return el;
  }
  dialog.setAttribute("aria-label","Értesítés címzettjei");
  add("h2",order ? "🎉 Elkészült az étel!" : "🔔 Gyertek enni!","margin:0 0 8px;font-size:22px;color:inherit");
  if (order) add("p",order.food,"overflow-wrap:anywhere;margin:0 0 8px");
  add("p","Kinek küldjünk értesítést?","font-weight:600");
  function check(name,selected) {
    const row = add("label","","display:flex;align-items:center;gap:12px;padding:12px 0;border-bottom:1px solid #e8dfd4;cursor:pointer;color:inherit;overflow-wrap:anywhere");
    const box = document.createElement("input");
    box.type="checkbox";
    box.checked=selected;
    box.style.cssText="appearance:auto;display:block;width:21px;height:21px;flex:none;margin:0;accent-color:#197245";
    row.append(box,name);
    return box;
  }
  const all = check("Mindenkinek (4 fő)",false);
  const items = family.map(uid=>{
    const owner = order?.createdBy === uid;
    const me = user.uid === uid;
    const name = displayName(uid)+(me ? " (én)" : "")+(owner ? " · rendelő" : "");
    return {uid,box:check(name,order ? owner : !me)};
  });
  const selectedIds = () => items.filter(it=>it.box.checked).map(it=>it.uid);
  const send = button("","",async ()=>{
    const recipients = selectedIds();
    if (!recipients.length || send.disabled || auth.currentUser?.uid!==user.uid) return;
    send.disabled = true;
    dialog.close();
    notice.textContent = "Küldés folyamatban…";
    if (order) await change(id,"ready",recipients);
    else {
      dinnerButton.disabled = true;
      try { await notify(user,undefined,"dinner",recipients); }
      finally { dinnerButton.disabled = false; }
    }
  });
  send.style.cssText="margin-top:14px;width:100%;background:#197245;color:white;padding:14px 6px;border:0;border-radius:12px;font:bold 16px system-ui";
  const cancel = button("Mégse","",()=>dialog.close());
  cancel.style.cssText="width:100%;padding:12px;background:transparent;color:#52331c;border:none;font:16px system-ui";
  dialog.append(send,cancel);
  function refresh() {
    const n = selectedIds().length;
    all.checked = n === items.length;
    all.indeterminate = n>0 && !all.checked;
    send.disabled = !n;
    send.style.opacity = n ? "1" : ".5";
    send.textContent = (order ? "Készre jelölés és küldés" : "Értesítés küldése")+" ("+n+" fő)";
  }
  all.onchange = ()=>{ for (const {box} of items) box.checked=all.checked; refresh(); };
  for (const {box} of items) box.onchange = refresh;
  refresh();
  dialog.addEventListener("close",()=>{ activeDialog=null; dialog.remove(); });
  document.body.append(dialog);
  dialog.showModal();
}


// Az értesítés külön kérés. A mentést soha nem ismételjük meg miatta.
async function notify(user,orderId,status,recipients) {
  const prefix = status==="dinner" ? "" : "Mentve. ";
  const current = () => auth.currentUser?.uid === user.uid;
  if (!current()) return;
  try {
    const token = await user.getIdToken();
    if (!current()) return;
    const response = await fetch(endpoint,{
      method:"POST",redirect:"error",keepalive:true,
      headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},
      body:JSON.stringify({orderId,status,recipients})
    });
    const data = await response.json();
    if (!current()) return;
    if (!response.ok) {
      notice.textContent = prefix + "Az értesítésküldés hibakódja: " + (data.error || response.status);
    } else if (data.duplicate) {
      notice.textContent = prefix + "A jelzést már elküldtük.";
    } else if (data.reason === "NO_DEVICES") {
      notice.textContent = prefix + "A címzetteknél még nincs regisztrált készülék.";
    } else if (data.failed) {
      notice.textContent = prefix + "Néhány készülékre nem sikerült elküldeni az értesítést.";
    } else if (data.missing) {
      notice.textContent = prefix + "Elküldve. Regisztrált készülék nélküli címzettek száma: "+data.missing;
    } else if (data.sent > 0) {
      notice.textContent = prefix + "A Firebase átvette az értesítést. Készülékek száma: " + data.sent;
    }
  } catch {
    if (current()) notice.textContent = prefix + "Az értesítés küldését nem sikerült ellenőrizni.";
  }
}

$("sendOrder").onclick = async () => {
  const user = auth.currentUser;
  const food = $("customFood").value.trim() || selected;
  if (!user || !food || $("sendOrder").disabled) return;
  $("sendOrder").disabled = true;
  notice.textContent = "";
  try {
    const ref = await addDoc(orders,{
      food,note:$("note").value.trim(),status:"pending",
      createdBy:user.uid,createdByEmail:user.email,createdAt:serverTimestamp()
    });
    if (auth.currentUser?.uid !== user.uid) return;
    $("myStatus").textContent = "Elküldve: "+food+". A család látja a rendelést! ❤️";
    $("customFood").value = "";
    $("note").value = "";
    void notify(user,ref.id,"pending");
  } catch {
    $("myStatus").textContent = "Nem sikerült elmenteni a rendelést.";
  } finally {
    $("sendOrder").disabled = false;
  }
};

async function change(id,status,recipients) {
  const user = auth.currentUser;
  if (!user || busy.has(id)) return;
  busy.add(id);
  notice.textContent = "";
  try {
    const ref = doc(orders,id);
    const changed = await runTransaction(db,async tx => {
      const previous = await tx.get(ref);
      const expected = status === "ready" ? "accepted" : "pending";
      if (previous.data()?.status !== expected) return false;
      tx.update(ref,{status,changedBy:user.uid,changedAt:serverTimestamp(),...(status==="ready"?{served:recipients||[]}:{} )});
      return true;
    });
    if (changed) void notify(user,id,status,recipients);
    else notice.textContent = "A rendelés állapota közben megváltozott.";
  } catch {
    notice.textContent = "Nem sikerült módosítani a rendelést. Ellenőrizd az internetkapcsolatot!";
  } finally {
    busy.delete(id);
  }
}

function render(snapshot) {
  const list = $("ordersList");
  list.replaceChildren();
  snapshot.forEach(s => {
    const o = s.data();
    if (o.createdByEmail && !known.has(o.createdBy)) known.set(o.createdBy,o.createdByEmail);
    if (!o.food) return;
    const card = document.createElement("article");
    card.className = "order";
    function line(tag,text,cls="") {
      const element = document.createElement(tag);
      element.textContent = text;
      element.className = cls;
      card.append(element);
    }
    line("strong","🍽️ "+o.food);
    line("p","Rendelő: "+(defaults[o.createdBy] || o.createdByEmail || "Családtag"),"muted");
    if (o.status==="ready" && defaults[o.changedBy]) line("p","Elkészítette: "+defaults[o.changedBy],"muted");
    if (o.note) line("p",o.note);
    line("p",labels[o.status] || o.status,"muted");
    if (o.status === "pending") {
      const row = document.createElement("div");
      row.className = "actions";
      row.append(button("✅ Elfogadom","accept",()=>change(s.id,"accepted")),
        button("❌ Elutasítom","reject",()=>change(s.id,"rejected")));
      card.append(row);
    } else if (o.status === "accepted") {
      card.append(button("☑️ Elkészült!","done",()=>choose(s.id,o)));
    }
    list.append(card);
  });
}

// A meglévő GitHub Pages-almappában regisztrált service workert használjuk.
const registration = "serviceWorker" in navigator
  ? navigator.serviceWorker.register("./service-worker.js").catch(()=>null)
  : Promise.resolve(null);
let messagingPromise;
function loadMessaging() {
  if (!messagingPromise) {
    messagingPromise = import("https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging.js")
      .then(async sdk => {
        if (!(await sdk.isSupported())) throw Error("UNSUPPORTED");
        const messaging = sdk.getMessaging(app);
        sdk.onMessage(messaging,payload => {
          if (auth.currentUser) {
            alert([payload.notification?.title || "Éhes vagyok",payload.notification?.body]
              .filter(Boolean).join("\n"));
          }
        });
        return {sdk,messaging};
      }).catch(e => { messagingPromise = null; throw e; });
  }
  return messagingPromise;
}
function deviceRef(uid) {
  let id = localStorage.getItem("ehesDeviceId");
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem("ehesDeviceId",id);
  }
  return doc(db,"users",uid,"devices",id);
}
function showPush(active) {
  pushButton.textContent = active ? "✅ Értesítések bekapcsolva" : "🔔 Értesítések engedélyezése";
  pushButton.style.background = active ? "#197245" : "#b94a0a";
}
async function enablePush(manual) {
  const user = auth.currentUser;
  if (!user || pushButton.disabled) return;
  const help = "iPhone-on nyisd meg az oldalt Safariban, majd a Megosztás menüből add a főképernyőhöz. Indítsd el az ikonjával!";
  if (!("Notification" in window) || !("serviceWorker" in navigator) ||
      (navigator.standalone === false && /iPhone|iPad|iPod/.test(navigator.userAgent))) {
    if (manual) notice.textContent = help;
    return;
  }
  pushButton.disabled = $("logoutButton").disabled = true;
  let timer;
  try {
    const permission = manual ? await Notification.requestPermission() : Notification.permission;
    if (permission !== "granted") {
      showPush(false);
      notice.textContent = "Az értesítésekhez engedély szükséges. Ellenőrizd az értesítési beállításokat!";
      return;
    }
    const {sdk,messaging} = await loadMessaging();
    const reg = await registration;
    if (!reg) throw Error("SERVICE_WORKER");
    if (!reg.active) await Promise.race([navigator.serviceWorker.ready,
      new Promise((_,reject)=>{ timer = setTimeout(()=>reject(Error("SERVICE_WORKER")),15000); })]);
    const token = await sdk.getToken(messaging,{vapidKey,serviceWorkerRegistration:reg});
    if (!token || auth.currentUser?.uid !== user.uid) throw Error("TOKEN");
    await setDoc(deviceRef(user.uid),{token,updatedAt:serverTimestamp()});
    localStorage.setItem("ehesPushUser",user.uid);
    showPush(true);
    if (manual) notice.textContent = "Ezt a készüléket regisztráltuk az értesítésekhez.";
  } catch (e) {
    showPush(false);
    notice.textContent = e.message === "UNSUPPORTED" ? help :
      "Az értesítések beállítása nem sikerült. Hibakód: "+(e.code || (e.message === "SERVICE_WORKER" ? e.message : "PUSH"));
  } finally {
    clearTimeout(timer);
    pushButton.disabled = $("logoutButton").disabled = false;
  }
}

$("logoutButton").onclick = async () => {
  const user = auth.currentUser;
  if (!user) return;
  pushButton.disabled = $("logoutButton").disabled = true;
  try {
    if (localStorage.getItem("ehesPushUser") === user.uid) {
      await deleteDoc(deviceRef(user.uid));
      localStorage.removeItem("ehesPushUser");
    }
    await signOut(auth);
  } catch {
    notice.textContent = "Nem sikerült kijelentkezni. Ellenőrizd az internetkapcsolatot és próbáld újra!";
  } finally {
    pushButton.disabled = $("logoutButton").disabled = false;
  }
};

// Gát utca – a napokat budapesti naptári napként kezeljük.
function setupGat() {
  const host=family[3], guests=family.slice(0,3), unit=86400000;
  const uid=()=>auth.currentUser?.uid;
  const mine=()=>uid()===host;
  const config=doc(db,"gatConfig","calendar");
  const bookings=collection(db,"gatVisits");
  const iso=n=>new Date(n*unit).toISOString().slice(0,10);
  const number=s=>Date.parse(s+"T00:00:00Z")/unit;
  const today=()=>number(new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Budapest"}).format(new Date()));
  const fmt=(n,opts={month:"short",day:"numeric"})=>new Date(n*unit).toLocaleDateString("hu-HU",{...opts,timeZone:"UTC"});
  const monthStart=(n,delta=0)=>{const d=new Date(n*unit);return Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+delta,1)/unit};
  const period=v=>fmt(v.start)+" "+v.time+(v.end>v.start?" – "+fmt(v.end):" · ottalvás nélkül");
  const extra=s=>s.split(",").map(x=>x.trim()).filter(Boolean);
  const active=v=>["pending","approved","proposed"].includes(v.state);
  const labels={pending:"Válaszra vár",approved:"Elfogadva",proposed:"Új javaslat",cancelled:"Lemondva",rejected:"Elutasítva"};
  const root=document.createElement("section");
  root.id="gatView";root.hidden=true;
  const nav=$("dadTab").parentElement;
  nav.classList.add("gatNav");
  $("dadView").after(root);
  root.innerHTML=`
<style>
#appView .gatNav[hidden]{display:none!important}
.gatNav{display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;gap:4px!important}
.gatNav button{font-size:clamp(12px,3.3vw,15px)!important;width:100%!important;min-width:0;padding:10px 2px!important;white-space:normal!important;margin:0!important;line-height:1.35}
#gatView[hidden],#gatView [hidden]{display:none!important}
#gatView{font:15px/1.45 system-ui;color:#442b20;text-align:left;color-scheme:light;--o:#ad430c;overflow-wrap:anywhere}
#gatView *{box-sizing:border-box;min-width:0}
#gatView :is(h2,h3,p,label){color:inherit;margin:0;text-align:left}
#gatView h2{font-size:21px}#gatView h3{font-size:17px}
#gatView .panel{border:1px solid #efdfcc;border-radius:20px;background:white;padding:14px;margin:12px 0;box-shadow:0 3px 12px #64390008}
#gatView .hero{background:linear-gradient(115deg,#ffe6c8,#fff4e3);padding:16px;border-radius:18px;margin-top:14px}
#gatView .row{display:flex;align-items:center;gap:7px;flex-wrap:wrap;justify-content:space-between}
#gatView button{font:600 14px/1.3 system-ui;cursor:pointer;background:#fff0df;color:#79350e;padding:11px;border:0;border-radius:12px;width:auto;margin:0;box-shadow:none}
#gatView button:disabled{opacity:.52;cursor:default}
#gatView .main{width:100%;background:var(--o);color:white;font-size:16px;padding:14px}
#gatView .yes{background:#197245;color:white}#gatView .no{background:#ffe5df;color:#942d24}
#gatView .week{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:4px;margin:10px 0;text-align:center}
#gatView .week button{padding:0;width:100%;aspect-ratio:1;border-radius:9px;font-weight:600;position:relative}
#gatView .free{color:#216540;background:#e4f5e8}
#gatView .approved{background:#ffdcd6;color:#982e25}
#gatView .pending,#gatView .proposed{background:#ffedbb;color:#79510b}
#gatView .blocked{background:#e8e4e0;color:#544d48;text-decoration:line-through}
#gatView .week .span{box-shadow:inset 0 0 0 2px #e39055}
#gatView .week .chosen{background:var(--o);color:white;text-decoration:none}
#gatView .week [aria-current=date]::after{content:"";position:absolute;background:currentColor;bottom:2px;left:45%;width:4px;height:4px;border-radius:50%}
#gatView .legend{display:flex;flex-wrap:wrap;gap:5px}
#gatView .legend span,#gatView .badge{display:inline-block;padding:4px 7px;border-radius:8px;font-size:12px;font-weight:600}
#gatView .legend .chosen{background:var(--o);color:white}
#gatView .muted,#gatView small{font-size:13px;color:#795d4a}
#gatView form label{display:block;font-weight:600;margin:9px 0}
#gatView .checks label{display:flex;align-items:center;gap:10px;padding:9px 0;margin:0;border-bottom:1px solid #f1e7dd}
#gatView :is(input,textarea,select){background:white;border:1px solid #ddcaba;color:#442b20;border-radius:10px;padding:9px 6px;font:16px system-ui;display:block;width:100%;max-width:100%;margin:5px 0}
#gatView input[type=checkbox]{appearance:auto;accent-color:#197245;width:21px;height:21px;margin:0;flex:none}
#gatView .pair{display:grid;grid-template-columns:1fr 1fr;gap:8px}
#gatView .pair label{font-size:13px}
#gatView .pair input{font-size:15px}
#gatView .warn{background:#fff0ce;border-radius:10px;padding:9px;color:#774207;margin:8px 0}
#gatView .actionsG{display:flex;flex-wrap:wrap;gap:5px;margin-top:10px}
#gatView .actionsG button{flex:1 1 auto}
#gatView #gMsg:not(:empty){position:sticky;bottom:12px;padding:12px;background:#423126;color:#fff;border-radius:14px;z-index:2}
</style>
<div class="hero" style="overflow:hidden;padding-top:0">
<svg viewBox="0 0 360 87" aria-hidden="true" style="display:block;width:calc(100% + 32px);margin:0 -16px 12px;background:#ffe9cd">
<circle cx="291" cy="27" r="20" fill="#ffb365"/>
<path d="M0 56Q38 13 95 39T245 38T360 42V87H0Z" fill="#eac09a"/>
<path d="M0 66Q66 27 133 59T252 52T360 57V87H0Z" fill="#c88c6a"/>
<path d="M0 73V55H24V43H40V63H64V51H87V73H265V58H290V48H314V56H338V40H360V73Z" fill="#aa6245"/>
<path d="M93 73V57H109L113 31L117 57H145V46H156V39H164Q164 22 180 19Q196 22 196 39H204V46H215V57H243L247 31L251 57H267V73Z" fill="#a34f36"/>
<path d="M162 39Q162 22 180 18Q198 22 198 39Z" fill="#803e30"/>
<path d="M180 11V23M48 18Q53 12 58 18Q63 12 68 18" fill="none" stroke="#874833" stroke-width="1.7"/>
<path d="M97 65H264M167 47H194" stroke="#ffd99b" stroke-width="7" stroke-dasharray="4 6"/>
<path d="M0 80H360" stroke="#a9c5c2" stroke-width="14"/><path d="M16 79H103M125 83H185M235 78H333" stroke="#fff1d2" stroke-width="2"/>
</svg><h2>🏠 Gát utca</h2><p>Balázs budapesti lakása</p></div>
<div class="panel">
 <div class="row"><button id="gPrev" aria-label="Előző hónap">‹</button><h3 id="gMonth"></h3><button id="gNext" aria-label="Következő hónap">›</button></div>
 <div id="gDays" class="week"></div>
 <div class="legend"><span class="free">Szabad</span><span class="approved">Foglalt</span><span class="pending">Függőben</span><span class="chosen">Kijelölve</span><span class="blocked">Lezárva</span></div>
 <div class="row" style="margin-top:12px"><button id="gToday">Ma</button><button id="gBlock" hidden></button></div>
 <div id="gSummary" style="margin-top:8px"></div>
</div>
<form id="gForm" class="panel">
 <h3 id="gHeading">📅 Új látogatás</h3>
 <p id="gOld" class="muted"></p>
 <div class="row" style="margin-top:12px"><b>Kik érkeznek?</b><b id="gCount"></b></div>
 <div class="checks" id="gChecks"><label><input id="gAll" type="checkbox"> Mindenki</label></div>
 <button type="button" id="gPlus" style="margin:9px 0">＋ Vendég hozzáadása</button>
 <label id="gExtraBox" hidden>Vendégek neve<input id="gExtra" maxlength="160" placeholder="Pl. Éva, Peti"><small>Több nevet vesszővel válassz el.</small></label>
 <div class="pair">
 <label>Érkezés<input type="date" id="gStart" required></label>
 <label>Távozás<input type="date" id="gEnd" required></label>
 <label>Érkezési idő<input type="time" id="gTime" required></label>
 <label>Ottalvás<select id="gNights"></select></label>
 </div>
 <label>Megjegyzés<textarea id="gNote" rows="2" maxlength="350" placeholder="Pl. Együtt jövünk autóval."></textarea></label>
 <p id="gWarn" class="warn" hidden></p>
 <button class="main" type="submit" id="gSave">Kérelem küldése</button>
 <button id="gBack" type="button" hidden style="margin-top:8px">Mégse</button>
</form>
<h3>Közelgő látogatások</h3><div id="gList"></div>
<details><summary>Korábbi és lezárt látogatások</summary><div id="gHistory"></div></details>
<p id="gMsg" role="status"></p>`;
  let visits=[],closed=[],stop=[],edit=null,mode="",month=monthStart(today()),busy=false,loaded=0;
  let msgTimer;
  function msg(s){
    clearTimeout(msgTimer);$("gMsg").textContent=s;
    if(s)msgTimer=setTimeout(()=>{$("gMsg").textContent=""},9000);
  }
  function line(parent,text,cls=""){
    const e=document.createElement("div");e.textContent=text;e.className=cls;parent.append(e);return e;
  }
  const opts=guests.map(id=>{
    const row=document.createElement("label"),box=document.createElement("input");
    box.type="checkbox";box.onchange=paint;row.append(box,displayName(id));$("gChecks").append(row);
    return {id,box};
  });
  const selectedPeople=()=>opts.filter(o=>o.box.checked).map(o=>o.id);
  const who=v=>[...v.people.map(displayName),...extra(v.extra)];
  const label=v=>who(v).join(", ")+" ("+who(v).length+" fő)";
  const start=()=>number($("gStart").value);
  const end=()=>number($("gEnd").value);
  const conflicts=(a,b)=>visits.filter(v=>active(v)&&v.start<=b&&v.end>=a);
  const locked=(a,b)=>closed.some(d=>d>=a&&d<=b);
  for(let n=0;n<=14;n++)$("gNights").add(new Option(n?n+" éj":"Nincs",String(n)));
  $("gAll").onchange=()=>{for(const {box} of opts)box.checked=$("gAll").checked;paint()};
  $("gPlus").onclick=()=>{$("gExtraBox").hidden=false;$("gPlus").hidden=true;$("gExtra").focus()};
  $("gExtra").oninput=paint;
  function pick(n){
    if(!Number.isFinite(n))return;
    month=monthStart(n);$("gStart").value=iso(n);$("gEnd").value=iso(n+Number($("gNights").value));paint();
  }
  $("gPrev").onclick=()=>{month=monthStart(month,-1);paint()};
  $("gNext").onclick=()=>{month=monthStart(month,1);paint()};
  $("gToday").onclick=()=>pick(today());
  $("gStart").onchange=()=>pick(start());
  $("gNights").onchange=()=>pick(start());
  $("gEnd").onchange=()=>{if(end()>=start()&&end()-start()<=14)$("gNights").value=String(end()-start());paint()};
  function form(v=null,kind=""){
    edit=v;mode=kind;
    $("gHeading").textContent=kind==="proposal"?"📅 Másik időpont javaslata":v?"✏️ Látogatás módosítása":"📅 Új látogatás";
    $("gOld").textContent=v?"Eredeti időpont: "+period(v):"";
    $("gBack").hidden=!v;
    for(const {box,id} of opts)box.checked=v?v.people.includes(id):uid()===id;
    $("gExtra").value=v?.extra || "";
    $("gExtraBox").hidden=!$("gExtra").value;$("gPlus").hidden=!$("gExtraBox").hidden;
    $("gTime").value=v?.time || "17:00";$("gNote").value=v?.note || "";
    $("gNights").value=String(v?v.end-v.start:0);
    $("gSave").textContent=kind==="proposal"?"Másik időpont javaslata":mine()?"Mentés elfogadottként":v?"Módosítás jóváhagyásra":"Időpont kérése Balázstól";
    pick(v?.start ?? today());
    if(v)$("gForm").scrollIntoView({block:"start"});
  }
  $("gBack").onclick=()=>form();
  function paint(){
    const a=start(),z=end(),now=today();
    $("gMonth").textContent=fmt(month,{year:"numeric",month:"long"});
    const grid=$("gDays");grid.replaceChildren();
    for(const s of ["H","K","Sze","Cs","P","Szo","V"])line(grid,s,"muted");
    for(let i=0;i<(new Date(month*unit).getUTCDay()+6)%7;i++)line(grid,"");
    for(let n=month;n<monthStart(month,1);n++){
      const vs=conflicts(n,n);
      let cls=closed.includes(n)?"blocked":vs.some(v=>v.state==="approved")?"approved":vs.length?"pending":"free";
      const d=button(String(n-month+1),cls+(n===a?" chosen":n>a&&n<=z?" span":""),()=>pick(n));
      d.setAttribute("aria-label",fmt(n)+" "+(cls==="blocked"?"lezárva":vs.map(label).join(" ")));
      if(n===now)d.setAttribute("aria-current","date");
      d.disabled=n<now;grid.append(d);
    }
    const selected=selectedPeople().length;
    $("gAll").checked=selected===3;$("gAll").indeterminate=selected>0&&selected<3;
    const total=selected+extra($("gExtra").value).length;$("gCount").textContent=total+" fő";
    $("gStart").min=iso(now);
    if(Number.isFinite(a)){$("gEnd").min=iso(a);$("gEnd").max=iso(a+14)}
    const summary=$("gSummary");summary.replaceChildren();
    if(Number.isFinite(a)){
      line(summary,fmt(a)+(closed.includes(a)?" · Lezárva":""),"muted");
      for(const v of conflicts(a,a))line(summary,v.time+" · "+label(v)+" · "+labels[v.state]);
    }
    $("gBlock").hidden=!mine();
    $("gBlock").textContent=closed.includes(a)?"Nap feloldása":"Nap lezárása";
    $("gBlock").disabled=busy||loaded!==3||!Number.isFinite(a)||a<now;
    let err=loaded!==3?"A naptár betöltése…":!(a>=now&&z>=a&&z<=a+14)?"Válassz érvényes dátumokat, legfeljebb 14 éjszakára.":locked(a,z)?"Ez az időszak lezárt napot tartalmaz.":!total?"Jelöld be az érkezőket vagy adj hozzá vendéget.":"";
    const overlap=conflicts(a,z).some(v=>v.id!==edit?.id);
    const warning=err||(overlap?"Más látogatás is van erre az időszakra. Ettől még foglalhatsz.":"");
    $("gWarn").hidden=!warning;$("gWarn").textContent=warning;
    $("gSave").disabled=busy||!!err;
    $("gList").replaceChildren();$("gHistory").replaceChildren();
    for(const v of visits){
      const live=active(v)&&v.end>=now;
      const card=line($(live?"gList":"gHistory"),"","panel");
      const row=line(card,"","row");line(row,label(v)).style.fontWeight="bold";
      line(row,labels[v.state],"badge "+v.state);
      line(card,period(v));line(card,"Foglaló: "+displayName(v.guest),"muted");
      if(v.previous)line(card,"Előző időpont: "+v.previous,"muted");
      if(v.note)line(card,v.note);
      if(!live||(!mine()&&uid()!==v.guest))continue;
      const actions=line(card,"","actionsG");
      function act(title,cb,cls=""){const el=button(title,cls,cb);el.disabled=busy;actions.append(el)}
      if((mine()&&v.state==="pending")||(uid()===v.guest&&v.state==="proposed")){
        act("✓ Elfogadom",()=>save(v,"approved"),"yes");
        act("Elutasítom",()=>{if(confirm("Elutasítod ezt az időpontot?"))save(v,"rejected")},"no");
      }
      act("✏️ Módosítás",()=>form(v,"edit"));
      if(mine()&&v.guest!==host)act("Másik időpont javaslata",()=>form(v,"proposal"));
      act("Lemondás",()=>{if(confirm("Lemondod az egész közös látogatást?"))save(v,"cancelled")},"no");
    }
    if(!$("gList").childElementCount)line($("gList"),"Még nincs közelgő látogatás.","panel muted");
  }
  $("gBlock").onclick=async()=>{
    if(!mine()||busy)return;
    const day=start(),unlock=closed.includes(day);
    if(!unlock&&conflicts(day,day).length){msg("Előbb módosítsd vagy mondd le az érintett látogatást.");return}
    if(!confirm(fmt(day)+(unlock?" – feloldod ezt a napot?":" – lezárod ezt a napot?")))return;
    busy=true;paint();
    try {
      await runTransaction(db,async tx=>{
        const current=(await tx.get(config)).data()?.closed || [];
        const updated=new Set(current.filter(n=>n>=today()));
        if(unlock)updated.delete(day);else updated.add(day);
        tx.set(config,{closed:[...updated]});
      });
      msg(unlock?"Nap feloldva.":"Nap lezárva.");
    } catch {msg("A nap beállítása nem sikerült.")}
    finally {busy=false;paint()}
  };
  async function pushVisit(user,id,revision){
    try{
      const token=await user.getIdToken();
      const response=await fetch(endpoint,{method:"POST",keepalive:true,redirect:"error",
        headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
        body:JSON.stringify({orderId:id,status:"visit",revision})});
      const data=await response.json();
      if(uid()!==user.uid)return;
      if(!response.ok)msg("Mentve. Értesítési hiba: "+(data.error||response.status));
      else if(data.reason==="NO_DEVICES")msg("Mentve. A címzetteknél nincs regisztrált készülék.");
      else if(data.missing||data.failed)msg("Mentve. Egyes címzettek vagy készülékek nem voltak elérhetők.");
      else if(data.sent)msg("Mentve. Értesítés átadva a Firebase-nek.");
    }catch{if(uid()===user.uid)msg("Mentve. Az értesítésküldést nem sikerült ellenőrizni.")}
  }
  async function save(v,state,fields=null){
    const user=auth.currentUser;
    if(!user||busy)return;
    busy=true;paint();
    const ref=v?doc(bookings,v.id):doc(bookings);
    const rev=(v?.rev||0)+1;
    const data={state,actor:user.uid,updated:serverTimestamp(),rev};
    if(fields)Object.assign(data,fields,{guest:v?.guest||user.uid,previous:v?period(v):""});
    try{
      await runTransaction(db,async tx=>{
        if(v && (await tx.get(ref)).data()?.rev!==v.rev)throw Error("CHANGED");
        if(!["rejected","cancelled"].includes(state)){
          const blocked=(await tx.get(config)).data()?.closed||[];
          const range=fields||v;
          if(blocked.some(n=>n>=range.start&&n<=range.end))throw Error("CLOSED");
        }
        if(v)tx.update(ref,data);else tx.set(ref,data);
      });
      if(uid()!==user.uid)return;
      if(fields||edit?.id===v?.id)form();
      msg("Látogatás mentve.");
      void pushVisit(user,ref.id,rev);
    }catch(e){
      msg(e.message==="CHANGED"?"A foglalás közben megváltozott. Nyisd meg újra a listából.":e.message==="CLOSED"?"Ez az időszak lezárt napot tartalmaz.":"Sikertelen mentés. "+(e.code||"Ellenőrizd a kapcsolatot!"));
    }finally{busy=false;paint()}
  }
  $("gForm").onsubmit=e=>{
    e.preventDefault();
    paint();if($("gSave").disabled)return;
    const state=mode==="proposal"?"proposed":mine()?"approved":"pending";
    const fields={people:selectedPeople(),extra:extra($("gExtra").value).join(","),
      start:start(),end:end(),time:$("gTime").value,note:$("gNote").value.trim()};
    if(mode==="proposal"&&edit.start===fields.start&&edit.end===fields.end&&edit.time===fields.time){
      msg("A javaslathoz válassz másik napot vagy érkezési időt.");return;
    }
    void save(edit,state,fields);
  };
  function fail(e){msg("Naptárhiba: "+e.code)}
  const sync=user=>{
    stop.forEach(fn=>fn());stop=[];visits=[];closed=[];loaded=0;msg("");form();tab("order");
    if(!user)return;
    stop.push(onSnapshot(config,s=>{closed=s.data()?.closed||[];loaded|=1;paint()},fail));
    stop.push(onSnapshot(bookings,{includeMetadataChanges:true},s=>{
      game.visits(s);
      visits=s.docs.map(d=>({...d.data(),id:d.id})).sort((a,b)=>a.start-b.start||a.time.localeCompare(b.time));
      loaded|=2;paint();
    },fail));
  };
  sync.paint=paint;return sync;
}
// Csak a már mentett eseményekből számítunk pontszámot.
const dayMs=86400000;
const budDay=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Budapest"});
const budHour=new Intl.DateTimeFormat("hu-HU",{timeZone:"Europe/Budapest",hour:"2-digit",hourCycle:"h23"});
const dayOf=t=>Math.floor(Date.parse(budDay.format(t)+"T00:00:00Z")/dayMs);
const dayText=d=>new Date(d*dayMs).toISOString().slice(0,10);
const skills=[
 ["🍳","Főzés",50,"#ff995f",[0,5,15,30,50,100],["Tojástörő","Konyhai tanonc","Szakács","Séf","Mesterszakács","Gordon Ramsay"]],
 ["🛏️","Ottalvás",30,"#baabff",[0,2,5,10,20,35,50],["Átutazó","Alkalmi vendég","Kanapélakó","Törzsvendég","Albérlőtárs","A Gát utca örököse","Tulajdoni lapon szerepel"]],
 ["🍔","Étvágy",10,"#6ee4b4"],["🏠","Vendéglátás",40,"#79bdff"],
 ["⚡","Gyorsaság",20,"#ffda79"],["🚄","Utazás",25,"#f1a4cf"],["👨‍👩‍👦","Családi séf",30,"#ff907c"],["🛒","Bevásárlás",15,"#5bd5bc"],["🧹","Segítség",40,"#eab3f3"]
];
const scale=[0,3,8,15,30,60,100];
function grade(i,n){const marks=skills[i][4]||scale;return marks.filter(x=>n>=x).length}
const rarity=["Common","Rare","Epic","Legendary","Mythic"];
const rarityColor=["#bfc9df","#81c8ff","#c2a6ff","#ffcb6e","#ff9bb5"];
const badges=[
 ["❄️","Téli segítő","Segíts decemberben.",1,x=>x.winter],
 ["🎂","Szülinapi hős","Segíts a szülinapodon.",2,x=>x.bday],
 ["💎","Presztízs","Érd el az 50. szintet.",4,x=>x.level>=50],
 ["🍳","Első vér","Készíts el egy rendelést.",0,x=>x.count[0]>=1],
 ["🐷","Fenék nélküli bendő","Legyen 50 teljesített rendelésed.",2,x=>x.count[2]>=50],
 ["🌙","Éjjeli bagoly","Rendelj éjfél és reggel 5 között.",1,x=>x.owl,true],
 ["🏨","Hotel Balázs","Tölts 20 éjszakát a Gát utcában.",2,x=>x.count[1]>=20],
 ["⚡","Villámkezű","Készülj el 10 percen belül.",1,x=>x.fast<=600000],
 ["💀","Konyhai sztrájk","Utasíts el 10 rendelést.",2,x=>x.declined>=10,true],
 ["🔥","Nem áll le","Főzz 7 egymást követő napon.",3,x=>x.streak>=7],
 ["👑","A család eltartója","Készíts el 100 rendelést.",4,x=>x.count[0]>=100],
 ["🔑","A Gát utca ura","Fogadj 5 látogatást.",1,x=>x.count[3]>=5],
 ["🥇","Mindenki kedvence","Főzz legalább 10 alkalommal többeknek.",3,x=>x.count[6]>=10],
 ["🧳","Ingázó","Látogass el 10 alkalommal a Gát utcába.",2,x=>x.count[5]>=10],
 ["💎","Éjszakai legenda","Tölts 50 éjszakát a Gát utcában.",4,x=>x.count[1]>=50]
];
function longest(set){
  let best=0;
  for(const d of set)if(!set.has(d-1)){let n=1;while(set.has(d+n))n++;best=Math.max(n,best)}
  return best;
}
const msOf=t=>t?.toMillis?.()??0;
function score(ordersData,visitData,day=dayOf(Date.now())){
  const week=day-((day+3)%7),month=day-Number(dayText(day).slice(-2))+1;
  const rows=family.map(id=>({id,fast:Infinity,declined:0,owl:false,streak:0,longStay:0,
    days:new Set(),nights:new Set(),count:skills.map(()=>0),week:skills.map(()=>0),month:skills.map(()=>0),today:skills.map(()=>0),xp:0}));
  const row=id=>rows.find(r=>r.id===id);
  function add(p,i,d){
    if(!p||d>day)return;
    p.count[i]++;p.xp+=skills[i][2];
    if(d>=month)p.month[i]++;
    if(d>=week)p.week[i]++;
    if(d===day)p.today[i]++;
  }
  for(const o of ordersData){
    const cook=row(o.changedBy),client=row(o.createdBy),from=msOf(o.createdAt),to=msOf(o.changedAt);
    if(client&&from&&Number(budHour.format(from))<5)client.owl=true;
    if(o.status==="rejected"&&cook)cook.declined++;
    if(o.status!=="ready")continue;
    const d=(to||from)?dayOf(to||from):-1;
    add(client,2,d);
    if(!cook)continue;
    add(cook,0,d);
    if(d>=0)cook.days.add(d);
    const elapsed=to-from;
    if(from&&to&&elapsed>=0){
      cook.fast=Math.min(cook.fast,elapsed);
      if(elapsed<=900000)add(cook,4,d);
    }
    if(new Set((o.served||[]).filter(id=>family.includes(id))).size>=2)add(cook,6,d);
  }
  for(const v of visitData){
    if(v.state!=="approved"||v.end>=day||v.end<v.start||v.end-v.start>14)continue;
    add(rows[3],3,v.end+1);
    for(const id of new Set(v.people)){
      const p=row(id); if(!p||p===rows[3])continue;
      add(p,5,v.end+1);
      for(let d=v.start;d<v.end;d++)p.nights.add(d);
    }
  }
  hubScore(rows,add,row,day);
  for(const p of rows){
    for(const d of p.nights)add(p,1,d+1);
    p.longStay=longest(p.nights);p.streak=longest(p.days);
    p.level=1+Math.floor(p.xp/1000);
    p.unlocked=badges.filter(b=>b[4](p));
    p.titles=["Családtag",...p.unlocked.map(b=>b[1]),...skills.slice(0,2).flatMap((s,i)=>s[5].slice(0,grade(i,p.count[i])))];
    if(p===rows[3])p.titles.push("A Gát utca házigazdája");
    if(p.level>=50)p.titles.push("💎 Családi legenda");
    const custom=owns(p.id,"title")?.detail;if(custom)p.titles.push(custom);
  }
  return rows;
}
const portraits=[["data:image/webp;base64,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", 204, 74], ["data:image/webp;base64,UklGRlxiAABXRUJQVlA4WAoAAAAgAAAAJwUAyAQASUNDUMgBAAAAAAHIAAAAAAQwAABtbnRyUkdCIFhZWiAH4AABAAEAAAAAAABhY3NwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAA9tYAAQAAAADTLQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAlkZXNjAAAA8AAAACRyWFlaAAABFAAAABRnWFlaAAABKAAAABRiWFlaAAABPAAAABR3dHB0AAABUAAAABRyVFJDAAABZAAAAChnVFJDAAABZAAAAChiVFJDAAABZAAAAChjcHJ0AAABjAAAADxtbHVjAAAAAAAAAAEAAAAMZW5VUwAAAAgAAAAcAHMAUgBHAEJYWVogAAAAAAAAb6IAADj1AAADkFhZWiAAAAAAAABimQAAt4UAABjaWFlaIAAAAAAAACSgAAAPhAAAts9YWVogAAAAAAAA9tYAAQAAAADTLXBhcmEAAAAAAAQAAAACZmYAAPKnAAANWQAAE9AAAApbAAAAAAAAAABtbHVjAAAAAAAAAAEAAAAMZW5VUwAAACAAAAAcAEcAbwBvAGcAbABlACAASQBuAGMALgAgADIAMAAxADZWUDggbmAAAJB9A50BKigFyQQ+bTaXSSQiqi6gkrlJ0A2JaW7+6mUt1zANZemudKzS2vcH5CvVfrRRf8i/ajj0rV01Cp9k5mvPP4Hyy3x/+/7Adx350v28/bv3S/N39QD+ydWT6LvTWeV5qrz0P9L4r/kHXiOrnzz9d52O4f6Aak3uD1AI4TiPAjw8/j/9lsPkz3/X+sj/y+cZ+6HUiJZyA44cG+3R7EVAqy/OmxcXVtr/9x/kYXAfS5t4bp2NVFNn4U+kS5jnmwEvHgv4EzpAVcpS5JfnU/oiSL9MWmg3o6vCdiGh6FK0tWhSe3XFUjW6DgLPJkZ2OkrKdNJ3kOlzbvgHvDOZUhhsTFEAiVbzlKyzhq/memMOy7GPovabv708zvIdLm3huoBPVvo2FEahE0vc6Y9HcHv8TbilNIdsLcUppDm4pTSF34WrLFOxtMhaURUznF4Gz0QjdYx7yHS5wwtN75AciQHJt+Q6XNvDdYx7yHbcbgYgtREWoiLURFqIi1ERaiGguFz3kOlzbw3YhrdjV3Y1d2X3eIa3Yx7yHS5t4bsQ1ykxsSIf4jDUgOQ7sY95Dpc28N2Ia3Zfd2X3eIa5SId2Me8h0ubeG6xj3kOlzbw3WMe8h0ubeG6xj3kTbgPvcQ73ETbgfS4D6XNvDdYx7yHS5t4brGPeQ6XNvDdYx7yHS5t5EreHsORIDk2/KaXAfS5t4brGPeQ6XNvDdYx7yHS5t4brGPeQ6XNvIlbw9hyJAcm35TS4D6XNvDdYx7yHRzzInokNZqh8fU+uQTAj77uUgQwFCrsiNqlCnYNfYEZ8mLuxj3kOlzbw3WMe+IzvKaXA+lxt/Ilbw3WMe8h0ubd6zOkFv/eaueQQUAr0XCmV0d2Km5Yrjqd/m/CXLVM1sUBR8Q7sY95Dpc28PYch5SIeUiJAcm35Dpc28N1jHo29od4joT/9pBXqfS5vBto8lQAChZjp0sqRe241MfS5t4brGPeQ6enYH8eB/HgmnYfxDpc28N1jGaEu7ezztbozH+TvKaaxjyPJU+xi3azCJ2K9T71o95Dpc28N1jV3YyNGMjRjV3Zfd2Me8h0ua+gfQmo0Gzd7ZUNW4gLBTJQ23+9t+9Ao2k3fcj11iJaBtFbV7eWaPmUw8Vb/Y92LZ0LsASQo4ykWq43f0+v8E86ppO8h0ubeHsOQ8pEPKREgOTb8h0ubeG2P+T2Ea4jp6aZJ7g5/u54fzzkwheli8rP/iS/9a9+q/cMy1gWHnAWEFv17vNjeXq+GUdyjWPWn2toTi2MLVr3Ock/+ar6y+VZCTX4luy8amkqd5Dpc3yXNwFzcBc3yXQfHzbw3WLcBbhE7yktMlg/QdGYe1ytFZEY4WxpP/uMf3OUuqpq5/epdt1vpNlmC1uEtGVFFDH6kkfB6p1smmA0PRWeeyFRtsVV7uGwZp/Ttt4HFBNgvPiGyo3ytnnGPLskeQ7sau7GRoxkaMau7L7uxj3kOKEOQfFAnljoHdY0sYo4YIo6VB31/460wttLghD2bJRw/m4+eskIq9rWilGWZxGEcFs1fjC2OJZCmr/D4tcs8oejhwylySFPBG3OeQfQD8Oa+rGkw1Dvz75obW0wsh3Yx9F7O+IzviM9F7TRjHvIdHVN8fEpA+IL2HSHGoGOFavlUr8WtIccdNw5a8D7Qqt9H615+Db2uLf/lHRW8sRz5HoD8zfj/1EKwDsN08OfpZqLCU7tF+QH4RhvWyAycsFkqMCb3mRihNyo3YvPoe2aI453hHQxRdOhWqZHg15Eoui/txkmAUe8h0vjwPoPj6D4/jwTTsD5t3r0+KXWyTJ0bs/pEB3K8Xs61lxoGG0smZPNf39zTuMQjq5EUaP3s57luZYhChkaJj6L5v6C7/6PrilwqHN3yfmNm5c7uuv4ApGUg0+npF0+cRaLq7jGLIJcOaSj98sJLzCiYBELOkJWAzjKh3Yx74jO8ppcD6XG38iVvDdX7MUDVlqUORn86GYYLM1PsJJ122TLXVHGqA/s9KgFpvTsCdlWbNEyfgyFC80E9XSptWmPmGjKiDSGa7p62s8hOvlBXeK0+r66NhLuyOWzS7k12d5DpfHgfQfH0Hx/HgmnYHzYnYvt+YimxPfRP5GENzphQ0BMYFr7lLopZqqHFNRmP49gTn+DKYwqp1LvSNPx/KWZRfbY2JVLn/AzAbgrAPJsHE6brXiaT52LMca4kUVlR/zUNYuPLznIzarXoc6yPVttWzOPLo8cBcxoM3XzZt+x1R1jVnizHvjjsBZ4j06u/RjhsT/sGH/L2KrzqfXrmSw+lzcBc28iVvIlcBc3yXNvDA67N4XaFedkNqfZuBmcU3dGyyEA8ctgKKsm7gUWfdQJZcDtDNv9EXifSGs9P/sJTM/vwJMy7ST7crs6Mqgi5O7vhGtl5nSzbI4+IFhP1qkXqp8uvGO+dRQZVy/Y5iuHahey0CGr9nhYeFMiF3Yx9F7O+IzviM9F7TRjHuptl6MZvZmQ2gCzHScYSMqMOnt5wiMgQ3dHQ+rXa/dZauWEY0V2nC8Fb3EHvl4R52me99uHjezdoaumBnYXGZfXxd4qQU5xFI54TBv7NwgPV66mV+mcJH9olmrmjHiHdl93Y1d2NXdl93iGt2LghdTOxuFQv21A+pHAGTFpUzlcC7z7c0Q/bbFn/qHVrNSRs1m0bRQs8iOF6TGH5vVQv3o4mD/DzlLzOAYH7mupzgwUrdT732LysnR+ZTrTW4Ps7yJtwH3uId7iJtwPpcByG91muitOy3dTQYzaQLYWP1HaduidVG2/WybyjOTB76k0G3buDP13sVXMGmRzFWqfX6kmlgcCgeKToOjRqgdnLX31XPObXYf4lA7+0FW71aftuqaTviM7ymlwPpcbfyJW8MG4EbTckr9WDbo9rt8BBG6pjQ3oziOeq06ZXQehEaKG15PXtIIpIRcUQSQaAOtqIfs0uZ7jXrvqa2/gksw69B+nc3BufCyBGDlT4YB11I5wPeQ73EOnp2Cadh/ETbgOO5KYh3RSosfs8VSlwRVir5t32Fl+eEzmDxKnQM8Kews1Vf44w27enXs2OpRZ8WeGtkHbU9eDKVu/FzYW1MGm5IoofvIdHUNFEgR8RIDkPKRDykRIDk2/ISfPtjVlCzUcaq8vHy+Mbpk8R0hoRDsIT/w3Yar343EKFQq5fcbHiUwzHCWNssi6IATk0a8auvB/Agiob/nbFh7g+CISMFYtUII2lfJX3cOVhVr0JysH76QrgmePwKndUyFly/kPYM9x8v0uRsD4bd2iJIc95TS4ENuBDbgfS42/hhMhv8YJE3Hgw7ng1P7Av/2GfrG8Px/ePHjav6VTtk3/+fMuD48vWMIw38D9frXQz0EYMa/xNhcpjC25QUOLOYwtqceuwTxcsHp24Tpnpirrr4YpVitRvxfEZEmeE0GMqsEnB1IP6/B3YuFPg834bsQ1uy+7svu8Q1ykQtBBHLzUc7KZvzrgBj9DeNeADP2FlKzR1YtSNaDgbiWcn/+tjvf/xLOyiwg9likBYgeOH/lUY/8uw+De2msQbIQbI/81CYYVsU28sX2hebnF+N9AARlnzz+H5WbXwoAreex4tv613b8A4h3iGt2X3dl93iGuUiFr9c7QXNvJQInq8H3ZsY2FXgI6BtyHvGE7XPB2PfT7KKc1uNL/9cPAh3JL/bxl1XKaMhw+S/Lzwq4RWXN5Zb5yOl06xeMYqj2VS8JkFoZ2co2lTnlxFHmsu9fbBm8D7gvYMs/TxnNRZ+7PVj+uaShaiaIdPTsD+PA/jwTTsP4hHoMcNHBmKtYbp5KVRaEEVTqxfllXXEVDB2sgZLoZ81A0ABZ6FkJGN+t+o85j+ebcAGoIF1/Du+jm4HIfdB30BCzsKcojNioEqpicGr6B6BJp+QxkEtO9o0P3xlINb9gzBauQeyYN4XLjF2ZdESJzOx4o1VP+4qM00VB3tn5Ppx+vvAOI5rGPR+xIKuBDbgPvcQ73ETbgfS3J3C6cCq6aSuGGextHAv+4RzuH1e9HYjcZp40hZrQ218murVBdYxOKMY8PAiOoyWYh3OZFq+HB6oog1fY2Qkhf/65YCMwSsG1awhL1wBlvHgHSI2J6IS0b3hNo5xJGi1koFgHpTpASTMkEaOAzOrmgV2SP6uGj1QA+1HN4K9rVkaMY+i9novaaMau6/xT2gyXx4N4JXzvtzVbdALfMsaDP4PvPYikIG2YsJdIFx2hprEghaZJ0ReUt3PpWAVXRtjRXqoHnfyP2VlGFkIf8ygx9x1NxN4Z6dWgJqDbgGFRt0d6bwDKF9JsQLYfnTpKpnijOL5QhBw5HEh1fhMjk8J9FwMUNglWY43WiUmBK3ZHkMOIGDnkGs+RIDkPKRDykRIDk2/GPk5gQ26tLxmQLq4VlokozCi78ELba1Vo8OM2CyUs2gD3B2Wu4kP0NymU8mLaw45WIwBF25vstS/la3kjRYVX7vMDc0NcwUPplBPEYBynZmNvyTribRXalpof6v2hYtALZXkkrfmZV9HnAHStijCBUN/8N4ME8irkBS3A+lwIbcCG3A+lxt+9uBdNQ7vmKWsXSOx/Hz2tJ9N4zf5PRogdbfCEx4+nQZ7rRXzeJYRwHKDgTzDB3BcGFY6FwDeW7tQlzdrqmSKSLXCjNHopEIPA5OZJocl5Rase8pqcxd5D53xGd5TS4H0uNv5ErbxiALFfg7nD57rO7CvHsLSB8jLsSLtc1UjAke5Ap7q3q/6Go6t9vafIrQ73TCRQDc7Sr+Mp1lDx8A9QzW7Y720mauafHuxE9hFZ17DkO7GPSkGzcl0Hx83yXN8l0Hx/HgW8PIP3jYCE9uKcGQePVAAMCExI0Nv/j+Xy/I8XCdKSuaUSZluhjaCYgITbxRQvqN3MOUK0ioYPAaUFlOuzhD8kBbV9PHJxtZ4qCpEJT+s8P7O+IzvKaXA+lxt/IlbeLnGuA+r2V9lb1fWCfTdTXyYPwbY/GL3AUcyLNSL896FYgqKjAAYGostYwzl0KPeOBfZpKhZZ3eKYaknCrArI4rstLwMX1rHt1LdGC/7QHzbvYEorsau7GRoxkaMau7L7ucwvDoeEfEMAPgqOQwTtdwWYAZxHqRjQ+w+YCVU+EfpomLi2DbIqMJ47cZQjg69NStOSybUY92r6ZP8W3gu2tlGGEVSilNh789mnoauL6MsSf5I9r3q823gUiyJJ6L2d8RnfEZ6L2mjFvq2gNQ0CnDc7fw/V6Yp7DAf6r7zxBWA8jyJHaeuQKAQFaAsJ30Us0IlADfYXSQIpcwgjAJDhhtsM3/9ORxnd7h9S8OXSol/NCE0OcelfvhM/vXez4ULSemCjh5DpMAMA3aJJ5+UgsAOi2TM27jrSU21HA+lwIbcCG3A+lxt+90pJv47AxEr8sMaHDic+oFQheofrJzFNyuq8IVYgjUHQFHaycBIaRBJIkSdhLMmmP/Gs4dW9a578BLyXOlix+2lZf8UREzsrKe66jL2+LULd0WU1d1MwwrBEzQpK0gduvVs75zOZ9VwpRdN3o3Afx4H0Hx9B8fx4Jp17CLHU+fYQeM45I+npp0abpq4IMxfdN+Jjzuc8Hnzph6MuTtYzB7jqSBhYCWVEngTv5RAUIOSuEEOjoDAf8u/T76NBFXjYIbq6L5T0XQnIShzf1FXdH/Z1nysuqddGIqAqhqNyhrFq1NKaMY+i9novaaMau6/onJ2wUvvets6iBX159lxmNKBpzNMqP60gQD3inFGrA80kHcmGVrRstZhUvtpLGzw+ZPy9LIcARCbXNCEI1dwezZlWIRce4NElWIU7O4bHCSRrZJ5zAt5ctTNB3Zfd2NXdjV3Zfd4hrc5mWzds6NDKopEEQ752glsw/lZy+jH6mNuhCkFbcEg5ND+TtXv8DBbIKKvHpBNK58WwE6W5d+goXUlF/SV8iLxQ2X0jHtAWjX03YBZ3SiGZlxz7xJiNyLd72Ze2nPuWt4ew5DykQ8pESA5NvyEo3FLB7qaVUvIjrIkYcQL5EFgiw6+Oxt3PcFjGuOg0UvsUoa0VXyUeRHS6fddiLIuQVDhxd3MUYCFnNn7hurVGzNLujO453BFKDVvEW7/fBzbkQVGJpgIu/hSMAUBpEUGwZDsOmMpSI8m35DvcQ73ETbgfS3/T2FjhfPV0B2GgxO9CyYvL2icZb8tEASRQGvRTqPEEkbWB/+YyZMBiQfDttq8ZFU92MB8TFTVUaLtEr6E9rx8KCwGZ8iDDt9BB++B27ConYj6KNGqAHDukwb43KcmpIc95TS4ENuBDbgfS42/htqPCHTGdBzzlJIXPOWSa8/EezPc0zupxR6jDp0X0OzqOCTT5DzKpe4KIng2nazguBsxdTE3SwcDsULxL39PU7WNmotsGD4t3r9ETRm8jZgQUkfZTMIjRgWRVJgB0ub5Lm4C5uAub5LoPj5r5ananS4Mb1kqoczaThIjivqr4QbgYd3IbTml9yVIXOkbESDnIxoHsca8i6kwIp0Zht4mGDTyXOCsCTqqCUoFP+fYzSvlT+ufLLxa/GSFKwNXVm8djHviM7ymlwPpcbfyJW8NtMHHDM9gDbs4SzHav9GP3mQGOtihh0NOt4Py5FTd4h3Yx6yvgA0nUhHHUBz842IX4vvFH5gQMnHvsWg4slO1+PMXU17gjkNpc3AXNvIlbyJXAXN8lzbvYhVik6Dx8qgOZS9DVpDGyvq4ViAOlM1d+ihK3SkmCPMo+wcA5UD/IdLlkucDmqOTrKqaTW1Hs1pkksVyCQCxWFwwQCc8MZZ6CWY22p9ldD6PH0sTrhh9Lm+S5uAubgLm+S6D4+bd7iMfW+r7OjKwjcsiWqR0y9Df/hy3hgLBiJFmc2s7YGsPBNPUd2MaMYc/uaBzxz9rzv/9jQTsuGTs49TrJp377xCFmsjr4xurQ9PqiG6xj6L2d8RnfEZ6L2mjGPeMWWKosgcePTBwrps3PRiq3l+Bm7EvImmKEP4gB6AoOr8AlHPcJqpoi5jw6/1PFNJFy4Lk+CYNLLU2P2GhJtCMhvt7E92cLdTHn4ofmkOic87CYMLgPpdB8fN8lzfJdB8fx4HzbvXf79HuMQNTtB5tM0ADZoHVHo2eHR1pjQSXT24BNQHTy4/o3tRsq9a9OC2idUapO73EuDf9O0vYK1OEoRlZ/B5EuamF8ZC+W5BDMg7AXjRh3zwQJeQ6XNvDdY1d2NXdl96aubeG6v5K24d1LBAj+3dEZE+UFoNK0krPJQgUz2zSuLLxpC/Z7rbGxaItViOv+GqGVGo+tASlSs4p7h8boOfO8wxnP4fSiopAPjRbZ90VgfcYFyHdjH0Xs78Xuxq7svu7GPeQ6XKo5gycrVwadmus9X0t1KbKEk4/pm3svotvmvWLvTra9ACaaiXu2hqFi2CzFRg5TdYODD4lCGEftOwXE+i5NoAR/hj5kybhpEau6sX9TGr/q8Bx83Nch0ubeRK3husY+i9poxj3kOlzbvdj7qZmYUSMmBdZWj1LBObgEIg/1sxve/gRKNqn5N+xdZypk/E5gNjTSx8FAIBvVmtuWsZ2kKbPeXd7nGHVaDtLYR3sVbvoTSSDmqAbeGG74/NSgJU0qkqKLdyHdjHvKaXAfS5uAub5Lm3husY95CQIhYvL6SOaKTNChYaX1JLgzN3rbqGKWSoYuz/Ls6PRGSlviIajaK3kDNb+e+j/2SR6ZeyOIsesXPYdczjuq8ccuZQNQq2CgX5C/qgt/vZx+YilY27m+9BUHlMfpavRG9QUOprqxQ2pVmnK4oAQ7sY95DvcQ6XNvD2HJt+Q6XNvDdYxnP7BPn9/OuDsqMjiCQbEs09RcBS9y3Lc/1jfDx3cOZizq6jGj9HYxEk4pVWKwM+/zMF+Xoul4soyt42Vy0bgNjLL4h0ubeG+kQ7sY95TS42/husY95Dpc6RtrXSRZrFZknSo8CPcsvAXNvEhH3uAJOfN2ELrGriPNudIMS2ntDnwhTGJtWTiHdjHvIdPTsD5t4brGRoxj3kOlzbw3WLflsk6Xifv5Qlnyg+PnJ6XQfICJBiHIQdnXdIEO7GPeQ6XNvDdYx7yHl9Q7sY95Dpc28N1jMANxPDpKZiT5yvDdZfkzZLm3fWpf/vir6+a/yuhusY95Dpc28N1jI0YyNIh/fkOlzbw3WMe8h0tHrvmFI1E2bqBNKiDppO8h0c8ycZKJpH/BhF6n3mLaxj3kOlzbw3WMe8ppcD9y/HgfNvDdYx7yHS5t4bcJfsiIno20c2oCAdAcHd6OuqN/bS6N0ZW46aqvMHs/stS1V9IXuxKt2Me8h0ubeG6xj6L2d8RnfF08pEO7GPeQ6XNvDdYx7yIIc4Ud1wpgiPId2Me8h0ubeG7ENbsvz3Jp2H8Q6XNvDdYx7yHS5t4brGPeQ6XNvDdYx7yHS5t4brGRoxj6L2ei9poxj3kOlzbw3WMe8h0ubeG6xj3kOlzbw3WMe8h0ubeHsOQ8pROxDXKREgOQ7sY95Dpc28L+ZRSy4Z/ODaZubiEpik+WEexNuKU0hy7Zvy/UEQnNwtrcxD7O8h0ubeG6xj3lNLgQ24ENuB9Ljb+G6xj3kOlzbvYIb91nv/zCKygNBaIXTNGweWL2uvCUsZQ/votmNRQ6XNvDdYx7yHT07A/jwP48E07D+IdLm3husY94xYWakYr3I7vENv8X5tBdpkJjAQzDA0HasubeG6xj3kOl0Hx83yXN8lzbw9hyHdjHvIdLm29QK+dKc7sKeg5SuOIzms/5r8WMI18vi7TPLeTHlSMfNvDdYx7yHS+PA+g+PoPj+PBNOwPm3husY95CVMt3dQlBOIhAsm9ZXmw+2s0jPs92tENcYQMiGRPkWTBzcSmEqkXNTTx+Z/oWDMUq6TJwA1psNzI8OHwShWLAgLPYeMnTMvjawDhuBhCk6iQ+mIKU5TLK27vAIa4wrgjdNodRCu7P8/N1Huyue8h0ubeG6xj6L2d8RnfEZ6L2mjGPeQ6XNvDdX99yKOfYkl3+Wef1nq8MN1cwQXz9fTAdt0+sp1gGVqK+1+dQ1Z3tRyuCNblf/dwADClwwkgym1UnQsGhqn9kxmUs5TMmkuLdfQElSn+3FnwAjAEGrYVZBiLvDIbgzOGxmxj3kOlzbw3WNXdjI0YyNGNXdl93Yx7yHS5t4bZNQUqrfeRICLGq6bzNoLiHXWFyeujw+lzbw3WMe8h3uIdPTsE07D+Im3AfS5t4brGPeMqPrgG0g2POMEcULesKCs6qsMZEnEE5qLpqG6xj3kOlzbw30iHeIa3iGuUiJAch3Yx7yHS5t5DestZUjx5JnKv83VoLWugLaxfKatRn6VHXctzqHNxSkd9A9gYmO2KFa9nXIx//ACKwuL2d5Dpc28N1jH0Xs74jO+Iz0XtNGMe8h0ubeG6xj34wGhVKNMhMdapFPwM6xj3kOlzbw3WMjRjV3Yx9F7TRjV3Yx7yHS5t4brGPeQ6XNvDdY1d2Me8h0ubeG6xj3xGuo7Gfymlxt/Ilbw3WMe8h0ubeG6xj3kOlzbw3WMe8h0ubeG6xj3xJScm31AAP79WZf9xZ1yG7//+NQ/2n/7T98RCQKs2ffWoPZZWubcXACVGkMGcyFRx8FnU8BbotFLyDXmG6VkxkvMhKCJtv+F70IIm8GArq0H4ZNRwIdpZ90jqallbbqy4OP2FY0N/IsvEwqpB7fykKM4iNDeqHywdn03ekJOS1D9ailiQ0Vr9cLB4Zo4XyWsPe+Q/tM3EJzYGIjHiu3u80HMOEWfufjfqWttnK9qSJJxdQrKIe5VMLT0ASLKweM6b0LGD9sdY8eM7sKp99QJxNzMZu2jDOC5xT4xkmaroLHSLEajWHttOAdz95im9Riee8JPKYzgQ3ORKRlQxn1AgaJK0vnQE1a45necX7KKQ+ftO/P2KXqPZ8NEQ/392TUbYj4l3VbgBAy0a/9USVlKnh5GpAY6GMZ55b48Y4pkLCzkE/hGs7tXRJ+RkJhRvDrxp92GAgwTL8XUItkmkmw2seWcjsAYMMPTgJI9moomXl69Oml4sUHwtH+eYKa+tOmBtAMKdApmz1uiBelRDaQBk0dRhnsJWFTWXDhSS/7yFUUFLqBPke4usvG20phJp3d65He3bNju64yDG7h4uYPyPWUUO8xent+BrZ96vGXXT6jzl9hxqaApDyUQ241uby22wXFMAY59eFDyWpAPWP5fsMeYBITgz2YbM9ykaUKNAP+2fqFXbU4Rnpy6l+I4eErHSwdM19d+oco1u/6iV6IpG6O7PRH8cJisXpa85/cE4dvSB0Yl9VxoPPWd3pwbpLWaslfArans1zcACpwH1SSluCG5yBdZJk/Kc4/wletBrkRH4zo8reDTFnmzvsnmdkpeh95moHomRLwBHIC/hPoXskPNaOcjAJSYcZWUJ2Yp5QBwm9+qLrWZk+W2ofBH0oMYU6xhiwY/17FvoBg0WT8XEOlGNspHR9r1JAXhrGCvdRYhB2rOAn6WpdBpdvpkACXQBpFUyLAAAAABndMAAAI/JUjgDft3QAdwlQFnIlOdULOT39CgMQAAAv32lUAAAAAAAAA9T2iYAAAAAAAFw3Mr5QAAAAAAASbKKABpzYnT11xQY9VBo5EpJdQ7vgMM8WE7qPPCkFavgvVYHgvFAMjeCeBfQCNw2raIFV/6m2lFMscGZ53eAUFP4TBBz0TRviarxkJzoJcqFBky/rM4+eMeyY0AX1R/vkf2leVhcbeHOz8FHIfGCAVu0aG+iGkCUfKfrdjAAllcqPFFI6QwN4qgwQkYLSaKbz0e+aKK7XQH87Te0XdytDY2j12+gAAAHddVAEr2IlbVI6T09xfchKkMtHw2VwMuNpmUFPWf2sDvQ68krUhO+cNEELPuo0YwMkZCRBpNZXTmztin6bt63MOLXS8y6FI1oX+iJt4gRa6iisOP+BvY9xsVLuuGN/45lVH4j4a/FrEaMaQt7XEbvOiebzW18r78bQMoVvywHknI/Qkfeo4y8sSTfpCoj2pXk+x3E7EB7yTEYjkQAAAjnCYBEPtEtREhVAv8a3sDi78z1Qth7Na66Sdon482F6PS1SS/msXRJnN3Spm+eBeGXQPv3iQx39FADnUuHDMZp/+DV3aLZ+y92MlG75iYs+L/yIf+BxuB1AD04ALPdEmXbfAXAwMB9zjLlvocP2wm/dckMYAAAjnMYCiu69KGrBC+NRIltbLF0h23xRfrNZkjTzpmCL1LF6RaSpkF6xC9oDiQxaIYnRHlCjfWx7nARTEeRcEBzFlOEIbrhO31CNFLfjz4QgDV1p3xwWokQUkhQkud5MXGMRZ50OUgMwAAAwZccK2xSvzaMorzHebC5hCQaCvetfjYVV8e/zYfQowaUf0J+ooGyOTbQ1qimSxAzwWB1Y744LKC2OTc5yms+2RjONQL5qFZhAVnts4b0p81d8ek9xL+JJGovu4bm8AA2B1LY6BelvgmGXKzqib4Ea/BgsvRDGGX1C2RSqxwuQ0vITRMM5Nh4GegsD5uCUjBMTT2VtAKo7RXUz5RZols0n1yqDKr08BZZcsR3sM1xrcRc9nv0sHEnAKqe1xXeogEDOYW2mMVS/vFVhalllXI1g6ei9SjipJKO+zgcGBEdUxFko0wbCS3jKwVKJWmAABHuEwUl3Nf5ORO175f0gzqdNwsZIh8xpqSoz4cvLM5pmYSWaREKVJ/mWOp7RdIuqJHQkz/0CxTXGpgpBml4axHM7aJedwWFPggcFW0IfXj0z3no0Y5Wt5yonYQS0d5C4TLv2IRXs987IGJtXAlPorKP/nAmvkKTiwha1xx1CHTU4tphWq9/xqBBqJUxOj2GfCbWzXgMOgaznekEJw+vRUY+5SHdLpWS4+bZBozpQSycMPxoDT36q+D0U4VzzQklCNYPVvoIfydQU+UI7XC6YoBaJZQ3ZdhP8u6kKiZZCM+eTwGGlt2lmmkz8P8biCWXSb+eG+wzV+nopgO82XajdsvaV79P40SCYDZJ/jsbcyBAi6WMvrMptHfgUXSnsATmF5LG1y8up/19EHF4YC44AB035RHfUS495MJ9w3o4iUwiYrfOvwpxr5ez5nmino+eL5bCx9YhUj0acD7ZU6ddxGchEKw+8P1G4QGfgz3Jb6oPNOTIDs+pRv4gxH4YpeHaUdFailxWejP6tmTe7xch5WVEA9aOkGsHuiT0wQHJiRBPGWyUOAL6cuwk6DI7NNgjUeucZwuPPO8C6CT0QUysUMLa1maFYyKzWTbzrM4V4ldrQbOo8ApVGg6Xdx1xLP1UoT7Xa2h9BIN5yQk2DB0p1OXb95Jc/FC7ebQxyq5fwkDJEy23B7cPo0tPG9H6jVGNciJdf7L+fyTHxo5LP2KgahS/5dABc9aLi8a4+XpPkzlyRmjYGKlAdUoBRJ9AwLQuJFZPS8+N0ZhAABKPgxsWTc/BV3Nd/pzRa226x5pqhRT9EBoHTjZiAbaVRKWf8z3MAIpqvghO9Qqt9OJnSrhOakZNs5CiJvxnjyWffhE5UrDjvvH8r464i37xujX+UyXJxVeHOZfy4ILIPgkUCGmIUS9TpLj0itys0qjAjDYftpK1C3JibA+++DPB1mnQvTOqrc7eE64nqJbwYoU6uiMV4MuSWVmgs7eMTfhY6C/E5BtRgJ0aMSrSnAyYHF6rFvERoZdB3bw+3l2Q6a43K9Rgt0TYpGPJzZy8zIGt6B7IzaoOPARWHFWJsO0VgMvGNCa6PDjnt9Viqn/15saoWrsCt05zu6IAIJhRliODGXMhYJUABHOEyu0RnZYNE8wJPAnH1VhVi4ZsZ53lJoEWwHgFfacPELj+uU14Vi+lY1T77Npdtvua9AtjjZ5z0Jw9afSS3M5OqMk/tDqkRfudiRQ7kSGP/lDiEMJt9Mz+1D9WKytpYRp7YV5Jjjjrt1qQXAWLxVNFjMPdxvFPEaq3i3ibtO8khq6xmBqC00nkd66gxRGnMWTReKw9Sm/Us/CfN24nc2Sz6S0YqMuG9Mb0xPYOqpR3nOr5fCSjtZTRzj9vCT1s8ITdUXch1LUNScwS5RPpXp53OwWqvqjMTwCTvyQ1RWUi9xnq3wq+VeRp/qhE3PCEutLA3DElW4XHYK9xY+2Vl+gDermFj3lh8YPFGJ4hRzMm26mujBz4EuV8WshalL6ulP0EAAXc+Rabv1OHABjXfNxtTGXkRju0Lk8M8GBaxS5huJdDDTa3EIlNCgfqu8zLhl9URD+Y2gaVSOz93NPomQvLXly1+7rQpHluHtsFsi2l6+VGhDYw/Kycif0EIYyLG9vpPC7S6zNIOJ9vjcwpf/Ajyt0Arjdhqs4yHCwFLKg4XKq+bl6LEaiGeGZIrbHoOvEX+MykU+1/1CmnIJtiHiaK1CXY9Omvc4hASWdOYF5SAnG/fZo99Ko/g2NMsGlUGaeYDWBPMKhjigdtTK442WYb4wg2oqTBmdgTkbyOluYgntC9CqdmmooAAB53VXnLUfmubPhtu6AFh1TYWqNpQTabIy73pmM8UoIPvsdTJJKlZbb/D4nl1hvJj8mDGV5HgE5YBiWoOLhhoiR9vqlGG6xb7bosxS8mZDK5CEET38vQrLX3Vy4xd4Ln6/YlS0ZQ9luBdHdmpIedaXq2VAnTVlyku4mOxREyxK+bdfvcAiwSSn7VKbxjxQWeQO1jNUVgSH9sQY1CfeuXwzXSDiZd29fDMQfNJSN0jHentR0e5iByyxQRulOSSpuyE5QuziInBk6wna6w4Bma9UR+BODvBKt1SxdCNPff4y14LJzxJcaQ/qgCiIk9VYs1JrpFpDR4POwG9eSAogCmv6gh+G7ndw+/IAAHTdlfuz09AbEFJtHfxnkpxoaX24/rQDrYcpHZcdUMqS1NNjbQGSDEQWbZ2aSQqqZ0+So/awE398C71/pcuNn4RmeOAZruzCwXeZ3RYrSrV7DhhllQAKHNVCium7+IS5P9Q86UgYBqK2dy1SIEnydzPJMOXgHCiaqsWOd8uvD0gWKGHNzHpKiv+G/p7BauhOvI2wiGs+r6p/e7b8G/OEYPPq3p9p3Z83+qepki7IxHjsKjM0wrJsayBNT12Fez2Hg7ihSt/Pv0DJ4VM8279TPWqBFZCyxAWf+QO70bU9rZ7ntd3KsQjzFhXnerATNGZoOOrfRZ+eNC1cM4C4FZPqDT901Bj8fny2i/INK5chF4R9/VD4wcjenTXhOdxGV+5Q2kFGxgUn4Me8NImC0VmYzOtwADpvzTcyrcM1f6TsmioTjad0F+9WMLlJNh/nY5/Maubsoe1HhJbhkVAdfqLjptgqOs1ujYxRxfBM2w801sVxvRWT/WFB04PVgn0Hp4NzouioWKRM2xY3U40hjdqhZg0ughzBp0ePW0Rp32YAy0rvF8ut2USG9PBpUkj7HQYM6pFAW0ChESdp9Qjrw+qtom7F9DMDOgJiIidKzhg3URuuzMYYiLOcLVXJXOr6s0gcqTa6+0fMbMap3F+dZIoGW/6zOXTVsxXEJpfte0wTQ8FRPb1yE+mGJx4dAIIUu/vs4ZRAOHpW3gWCqfVB522mrO/mKB2JCyE2EjFa+D/NN8Q1IiZ3/aLFVnhLBo1/3ifY1LcAAKR8H+Hv9Hbyfj+OfVtReNgt2Ch1RyAi7YamEk9GmxGWv6d3vPeBRft54WvazsiTJyghDu0Umb5MFTUtQUul2aT8j5SgBQDIJw8mnZv4A1tsL0zgb9wPv0d3J01d+rURZzMrC4YeXlohOZgEHWSYJUmRkHWuTUimvESKeM3KI3yYj5V73ICvOQeFg0jJyJF4wsfkHvw9eJb28sIDBYiQIehQMhc3BtUWJ1xvp2Bv+eGeUIMbXBhKTZRCEQTFbJwwpgLI9C+p8e9RCRv6AALebrlaTH1aXGrLtVj2opdBYfLPzc7xzqqywH9GrjeBwKoXRI00E5/DnV0gC3q3hwt3vn8Q5+FS9AERK6RvUPj1IfFH8QvAHacXAd48Yw4ZIrhFgcj9PwXoih8Gerc/BqAceZNgHX2rEuu9CMR9T8X1UbI9C1wmrLdbv80Q6wYIwq7pShNj4dEajA08VU0lzG/5mC67qGOvHFFIfjGOBXoxGd/Q77/0Zn9ynvRqi1r9Y75TTAvUq2RHQvPmAj6mnYABx357gCv3SBSlj/G77dbJ0oPYBl/Paq3S6mg58DjXlIHzh6TUN7/m0B40WCKLfBfA+jRHLBZXowNHCkk50Sdwd6O5KFGYo+ltMu0sR0AinSTzKEPIbqdcIfJxNMBhQqPSlABk1V5bU1CD+F/PB6MDH5ORZxHg6TyJCgeBihKWgo6bT2MSB/L9GBuaXw3MhbbT91WFOovhdlo8IvGs3kNbhtXAACBGxLtBtVRGoCGQaAMQABsWFmeAwG1+nV9BWWiA3ndoo9ZIG0BsfUH3YPn8wHG4FkCRU5eJrQWZFL+0gGCVWf/7eEVJCWiI0+S/0xvNPCHXUPY1pg90XD4DdjtuPDa93imgK1I8p0I+Rh4kGNfyrbDJH1AICvKz2IhGE/sS4JXvJy/wK/O2Dfgyp1SJsGIgIhLvGFTLpNj4tx9v84B0779JiyfIwRo2Cnb5x58bgFT+Sfy3S5Xe7BKL8EIQxcAAOO7QTt13YQam9tywpdjOx87F0IMMy/wEZPhD0ImaNEUZJUXn0QdJJhQrYGKck7iSCQfHNTNgXT7zAoaNQeuXYKVBZ63Wxg9Uo95XnQ0TZz059dkpilYMa3kNbrYOZOw35rTSrfznJDwAkeCooFZGqiESZJgFKg/WSZZyJjhj4yUiw990lWE1GGSkgk8E70TAXIyMS9pL4v1awbBwp8jAI+iTz/4zFczrlQKQSXrAUkI1bW92wrnyJ3ve55XaAAjnM6GbqGK/2X15jW0nqJ1OrgjcOI3/cwhKtnB4XRG6RWKQ3b651JQRtZmiYU6p11wpghPULVQFkt6ECQcVtzKS6XAW6NkUil9Txg6EQk9Arxm5sHJRykgv4BlecvKalCKCcDnt1Tkv78KiHlFEKnyT8kdw7K1j9OMVSs2WGFc0XEZG9PZaLg5mVbdgNrkeJ+65ch/WiEN/QkvzcxcoHWcF+RznP0iB1er+ruQNF/XS+9zaIC7g9hE30rHdSotMaRKGFKpPNNMyQ/GnyyHnNzNzTEoTwOcKSV+nWSPfTxZohEfCdtmDPDX3KgR2PzTDioibpElKkear3avhuN8SthU/mCxjf14ldhLpntrFbGR1JyZgmZ/4s71bSq4GLvEtOQrGOrfqNcoukU6wjZ2FeIycz6BpCFYSABvvRBWY609zxCOkOrPRdJJHAA7brm41pzryENIhNLiAZRhkuT7eF9Q1io817zkpUU7/50Hd8SGQPK7M9O/MsoiJeaogy3BjP7FTUUvsTbbdBGAQcWgv7bNwBUUUzzkcXALkZcSK7YOvF8Ch4W8gMFHGaVbVCnz4pC6ffAkPjHJQi2GuH5qRn7pzv5JdWDzhLd9uJ/uKsHiysFCY1fck7Qk5jO/0l3a85cueLIObo9ZINVVJ+Zr2C20E1+23nJUBKjXy64hxzlNGhdhBDnb5UrdEUNtI7ned/QBp0opqBFtZBEQ1OlEioowf8RDsE4vE4D8uOBbzXYfLxNxAt60etkqwgYQFQZ8PzoI8NZ9hn5wfDHzPlC5EnKSpl9QCsZsZUxfxX5LVL7h2bsGKpctCvjrbTlr0/9aHc3Xd781Nme+qxlrnhzHZMvGhqCWzmoaDrWF/pe1OWDD/+c0YCP3KWEeTtEN6IT0gcpMaCDFcbl7gkEZQNhZY65DEyfUkfWx34HG79AAdN2njV4m1EAS1DbWCC0jFPJX7XNxwHDmwrbAWbmHUPe7MDUYlg6o7IZqMTIqGE61DW6sU2M8+l9iiqB+VN+bBk/BDkMjzbc2MPX0SXaFhKCMkID7rHt3RDUq2uZUtMWOkOCpuQIDU5h4ouL7c+5jORBM4amL5v7XSCJlG1KE2Bls62ZVSsDLGwf0xoTMrGYuX01JpBnEObdpuh+6OSPkfyuFLCUJbHLNO9GcftdxwuzNxEKZDxkBjzCxox3LNE9zRral/rq26yUdOcV9ahalHG3o72Bc30VwVq91WIrbSM5PxnLIX86Jy32MGGBrCo2/rS5B7hfM3lhcGAIZMIvkQSP36vDHoZahnrei6oEOd4WqBZYTUDbQrA7AvR6UMTWiVbsbQNg+Rt7e+BrAHx+IqY9wfKCRb7JQAA4794UFzbiPweGs9OrgjbHHVtjWRFHl4909yvvMLdvHgLjRMrZUFdcKRZROfe7jESpfsffVenVT6mdw7+A0ER2o+BxvjkMeeV0s0m9orhs4IUbqbWyJ6uJgLxKtqlF6B5fN49e/LUG/746ED+V1OEcFg/AnNTaN/qT2ipL/qDpmoxcXVAJPO+Zz0QWt/djTyVNS0qKfZB3FeBRXRw1SPt7ZsAHlBp/77IrbJr2qfookEHHpAgfTpxkIEfYa+G1fE1iPqtQg7BUG23pkYHh6Uo97H3gcFVLydv3h599PVtny3nu/Fdhz1SeLtg5mzxu5MX9L+MKNll644wetDUKPZLNisEeCnwYOmNzC87hC3OLBUf5llmNAWqmlrJ2VemVikNaJUp2Guj5f2Qk40uxTCqw1lMBw3bQwYgWVAkwIosobCuGHMvE4owZBOHGmdYPHe2I/k08faXhwHWqw12dJc38LQWW4TMkijvsbmWZy+E276qTYsHWioDyeObZOO0GBhs/QHq9yDd1SOq/nCseSEf7Jfg/r0QwoWdkinmHdNRgfPFqj8XeZHrTWUsdOemyzcdrHSejYyObySMCfJ2n1c4u4tgG4PowCmwM1LTFo/Te9LD89GNWs/rmIbhOYKMWqeGOPErpV0wKWYhFoA3v6yHA2aa8PSH8zyrKgf4+5aHlcQA+RAlHxQq+7JZpntGQHQ7mh++2ofgTUeoklWR5JRv1tQFjrdVRC6eV6BYAGIfOi0LAuxaWSM9IDzvWNQwSaJntkd/opI5VtjDbSxbHIz8kik4wVadvqQEJILO+z7saabmQdHu1qQ0mOigxDIhSM88GXTiuF+dyP8IFo/inO/RCqsiVVwnbHvgZ/gURmePaT526PoMB+0EiKVORACPAFq9QLM4qyysbWgfPYZSuBAkpFUhJjHH08zUSuDuvFHpjbfE89DX7sCM3rMRd0FuXJD5YcR/8sW3W/YGptzFgtY3/Ti3VROTRv+d+a5j9g7jyBySCqsg2rAf5QwopLrm7fPHwclnajo08mYcQNXWN3/EWzL0SmR+Nhtc34X59cIVsKFtx4c7NALzEkkwzz9dLdqRyc749bY9Xyu0bcoBAK2TaboFVDNxaqCVGiT9QL4yMF1NcTelP+K0lUkFNzwVzD3VutAwIO1tO0cjIDY2xcAjGol6IvKjdvQfOW4wMIUld82477RpnlURnQ/10SQzgSdyYqwAnZ3xNC3Ns//vcIDf2JDrpEFOZ50QNLtw5eRCmOfX89/mn15ONuJBr6hLY6eQgu3irNm+yBnTfpsc2JB8+i5FapRcQ6mqsa4OQJxpepuV5s6jNYPak52BThtBBBSpjmdVJsyaKQwy7azHS33bhmtzX2Zfp79/L9UFoNhmXOQv2PMdwTO36hiipjF3Mt0SWYe/qTW67/iVRNC8dbbPE0rzVGNr2TSoZRKxNWIG7sLx2zlbNUKBP05FX36It8bTbdm5Sq5gmrGRQ0lFwh7SDI5baDfZMR9mtAh7UlQ5Nm+qJXrWVFavBCJb2evADcKw8EP0gfcvhXGbKLPL1EyM4T8CmzOEfhA4uesZh1QIDj4mPbwj95Xh63MGYNNuOVK4WcyKvb+rxrVPvT/1kyGzWR56lamlXJplrnhLPXFfQNU++U0EO//vI7PUv5HEC5m/mIIMfwJTtGHcXY+EDV9Etw6Ax8oOhWT/7RgNAzIMv35gyGwvGREinVRAfEktxXj+7IlAsPAczQ8/H2D/i0VC1XUcuSdHrpeferm7Y4/pB9s8IFXPV55n6B93suvPntI6KygahhVHaJfDSZoEb1kHloiQ+PuzEAjoS6csTAZWO5DEqbR4Ji3EOwUpKVJu4sTi5vHhxf6ByKaWftCr8q9l12XnKU3qtKuzBZ0E+bvCaklFvNBjMU3yy3DoOrrSR0ejciQeB8gWppz3i+NBtyquoa/HiJng9LvzNqQx0akJlTwSM5bAmw7OVAVqVoWfFycNq55ocEX9GVbpo7MaJDDdRCZn14xTkxni7QNjFGjB44tngTOqOJ7xzO8afJR/YmFfsvm570KWmiAOtdnJ4EpHbg2OaJ6d1qEyOjE3gueua5WnRn3srHDIlU0mFE6cHwOO4ZRR1nIz8zv/kO0aI+6FK9VN8NcJK+WQReZkqDDFKtYlKfBEUVImzmUklS8TQfxaqH6Sj4WS4YXSlf3aU71+gLX5/wuz7NKKT/mOc326zTDmqk6gJlipZDtuL1U2/NZ/YHwUm2i1NZp0dV7SgMc7pB0PFWx1lgf/xG9kE5Ui5b1EX/G3wUbMPjWSKuEvlIVbZCt+//dSU6OpxsJfQZUXPUyxCTyeX9DKTG1Yrj5+xbMho0c/k7EQor8KhbqEiW4dNS65BiSPeSXLQmAcXQ3T14glGcXXQrGHfD35xfRCFaATpmodhXgvT+p9CsrFRjbQqkMmterl92fsUS3AC5gAjnNPW3/h0N5ibHwo5lsIzvd6Sad0LE8Hn5ZgntkXsjlG0zisfI91CxoYyWSPqOlpK9NvDDUTb+v65myU9NuUD1DI8Lustr5eV4QjBhO6joslRdpp66bxqpAhyc9lkjTXkpU5yomLM9rd21tLPPf3VbLQx4ykuIpKfXEcN+hYdqOUuZXSDdYaIMAN+Tm9hPypOQJ7xYWNVLYqH2Qbrk/qu4G/HIXrVgeyWd//sUG6VJHq1jqqABmNHfN7b32xM1AIFDsZDyAaDkXXp6U7QECzAUGjIjFk2NMtOsqX18L8LRrZ2eim+zJDs9uvoYPlZykwRFy/tT3rJh6/qSGkw6+YPIjaRS7mFgKCes36fE/ePKNRh2pYmhQL/zD/Hu0h2uLTusMcahtLMxnWoEC7GKlFW6CmMfJYo02ZBq6TilzN61WXWUl5OBEUCiq3w25ccYZA0rxk0CmwdEWYo+65Vy7eBktvvYq9AY6AHlq6033MWezB2pRYNqNH5rVFVLg424cqrn6GAWjTiMc954vdGpJmKrRII5kKVCW7MPjfCPdXxqDAwKxTlB8DxofMjWtCztFnC/QZKd8lxh8LaNNfMFSuxXhu1NJvFcavoIABey6o5g/X5MXp2JU6d23K80+0VioJspGrE2Aq8gaC4kH93o98zTfzkw3y1pWxDhugSu9dfaVANcejlqZTsInup3qaQy7csGnP5c0ZawSz5ImfMZsbcWww8x6JPbaJvyQuqN6ADBBgKVlTFKy33Mt4l/OE4BHbHQQ03fzmwgkymd8GfDrjOF/eES1SJFsm5QOIVeuBfX/zf/O4K2fRwuMUirUe5rrbOdCvJ5cXpNT0H6U1HBNE8cWgC0lzg6zjrGUkV9F2VYOkugw22imAaYmhQfo2k9TVMIfhQ186cTNABeJjGahC0QMnFaekjZRmwinUGp8xlgo6o1aYDHH1qQfhidTc6HOlpxUsNs9jjPqZ0ZWvUUTaiobzvMYJlPfb9SdR2aOXj70NptzvyF+Hg3EoDpN01118zH5iLYaMHbbED0NQpwuwb8EIDhP4ZAc+OwL2Mi4XKm2rv43entQOoLldNHndZEoFYC2QAfLnuwKjvoI2UJiqeLeq+C0NFZemQFG9BTvVyebzb6P4DmxnABHOGnvXUYQmvI04CGlR4BnwLXjlZ0d7KzwCHNjhj1J4pofi5PSmshuoyKCszKn7s7AYLZpaOB1e5YhxgVq+yAkjxAF4SMfRvz5xZOoNrfsoGdc86T6R8Tq3YZNMrDlpEGImCPhXeQI8XmCyluAX5apD05MTii3hriRKQeiJ66ntM81QtPfUTg+4U3Rwm/q4JPNIrEVrZxAq1rTA0XvITkmT3LmCgGhguZu3ACaLKLQw9NDaXe/kj+kcwyqx1Jmxmvn64NHqad65643Vhq9DXvbMn5AAHTft9MBY9Le5HUiiIS9TWaKkXw7zFelO//dG7Btt8fD+LplgPSeQLFyz2DrCxwPn371ogEPVfWM74EfnwRZx+MjxI228s+DSorjp6CT9UJ7RG3qLZqXB79ZAfVRVe9yZATVzD3CsJIar14oignz9ZtZjA0xrjdrzyfwGkNja6FHVRN915k+vHd3LplKRwuIbnDpbMb14FYxPBKootycDjG0cnmBHBHfqAA7bsSjD8alwPUTpUKsYRUnImBZXhRDHugjSccjkTkocDPmgUr1TbBHhYf+OWZncb1AuSLXGjW30AiKgXVoff2vmO/WVqUZNWuVonN4a+dLwqJVwTZHNGiCK/OP+82Xgtfzli1zK0hl5x08+VIX31QmxZnL2uXTPgmaBB/Qjwe3fZMRWnrkyWn9Gmn6uVCSOzbIIFKbyYF585vGuGU/JTM6MSQvez26QMS2rhaQV0R9h9FVu+HYMJly1/i1yCC9Srri/lYTfb6YAHHdyhv4/hwMoMMzPesrPMQKJ25Gt073GUDSLyjZq1dTwiaRpi7JJqEWd7aSKQTYpB88x+2s36QU7SmcMt0NFgkrXLdru+eHWdfMhJIRsNngsbhQSd1/rwuON2TFps7rQ6c6nv4Vvj9YPwo07vDBqVBd/7EVREEsERR3C+YRQm4TD01C5Gvu9k0gA1BUOEO79srQA4T+uX/gkKIYW6/GXkkVeDMhQXEvcpEi8Pg4HATBlLQJW7qYMG7eSi1lSaAkhZFbC966uMFx3vzgjJtvFQohe/RETUeldKDTwAcd/F16ymybrC7vhbXOQL0Ar1Ac8LsRvwqFUglhXPdGDF+xbsgGgiiP2edju2l7gdz3eQjnSNyzOJoFnaHTJhMvjEMWJwDcsBMcP/VWlOUZQJQmq5g9RX5fbKLgNdohcR94eDnStM9qeVJhFSAEdO4YgEBrv3nfCfvS5MiCo/aHCCnlkjrEm28jVvffGzDWFNsaNJDncSvzAB/+3+/bs22s5tQ+BMMTHBZDVgjYLgaTVxkcRCG8tYJ+kWfcV7/cvZev++RkPgYQouogFXVZtR79YUbkEtXupMNDrEo5qjZ4v7qDdIkbHfTmiqwR+SpIdDA9h6hxzelm5A50KaqAL2XXaRRDbFqXS7pFsaCjGUySpIawx7Di+uNwlr6Zbip0u2dMskif8aCGiyHo1PreEUY7rF2K+FOvZ3DX/7uBKup6E8rc6Tz9qzgjagdi8WiOn/qkizI8+VEIkrGfJATtlfVf4fuow7bsS3QxnZwp0L7QdUJdkDY4Am7US1DE4nUnDlMr22IxXDV+uG1KbZvdsoP4wqNdUu+Cle2AAUvERfSpt39OrzJF20LDeYhPLzEUMFWc77AP3pBzJfa+669kiGg+O8Ldc9ng8kF43hqQxEO/EoC5akb7ZTCHfY7VHaGTzYgdYWnP4j4dT60ZPn46JzIgcqVUmKa5zArX7o8CxSccs5kxuAOabesqbC7FR5PigerGpI1jgf2CW5JYuMI/Fvy1Y/qesEvMCxqy3YacCzTHU/oScjuy5n8vFDgYKaYUD2DWLZj3o9tu9Xn9etOZIi0Uh4z/HC6K1MjzWHZgAjnDWhPQensRqMojPtyyxk2ZOWLbwK8MBvwk6CirHEwOfaXZOnnH7yhXCSHerM5e2I6cu5Zrddrf8/mRqC3G34sdKeic4XezGDd1+mdQDmgntgw4jvRK2AYm6ToETLsZM6vMEFpuSbn+uhwlvxRco1ARaydKFFbqHKPKqyTiP9eX4M0m9oQiVcMjTp+8j8B4cs4mEODh4gDhGwXLa2pmTmZ+Tc0LQMzmo2QskcMoZjeMt/kfjZAAwhB+CuuzywqaRi0+8U+di85WFAKymDXt5BnKSE6IboFOn20TvK1NJhLa4EJD17xIaUKJ0q5mGIfIK+PRuEohWHtPC4I2VHfdRnlytS09+1g170q7eW7rSttBBqpk4uBDUEB1Y42WF05H4EqgG0CskWSe2fDfxeNhI1RL2K6HqeBT9UkcAAHxfv+xOplM8X7kXGSF/GBJQTHdCX9KbIrWch25ZJCEOJlyU/F1PZ6GqwHl6h48yn7hBHPePFflB67u/danO1K7jVoyTGA3Dtnhvnv1JBZKpuM1EP3PqilZj0GjdhwgMJ0ZDNBY3MkMRrfB2JkDrEpCzeeg6M0CknsmPCYQ2D7CUbkdlE400HuqO5oL0WybW8l2WISx5SrnxnEYNJOm6ankNkoR3yAIR9yXIjqddNXDMPmmAPYo/3mvtyhp+Nu6k2b6MXcq7GqHLJub/f4DW+xrvOdqmqSyhnfN8Wnulz6Kp6masyiZJzd+j8YdjZeUdIC2PaLfoN4WoRrrhLmHcDQx72ZpIABKPiWRMAipkbzq3/aP3yA7LkSQmBcZTLU0ReSwTwIOB3Gtb6HA+K8tZAl/vYNW5uJb2fB/GWFJd76CFUSNFu+N3pEW8ds2umg0jG4GjYdqtf7iUdoDqLojO6FxPqn6oRiLYX8vQSOs1Zo5UOT93DkvpNMqwEceErMgvuMsL4F1LcNgcVBn3k/M2n/ETyrTUm1erw4lvZA6yVN0VzCR+3HEhXiRzkLsggSIYCdAqgLnv6mGjIHOqeK9YsUaEIXI6MKiew64XI3K2HgrX1fGxkwFallOO9lABx3bHxsQgH9tTiqc2/ygnMjDMruR/5o881DRJezkxx9fXvM2UEKoBkKtI8QLUh/Mi50aid8jqih/tWc8RBYgVO0CsGIOTCMEljMRefIKEVtKgVZsOtrTrp65WN1BGMk+j+OyYrzqdsEP+X784HB0oVPLMs+KjxRh940Ou3KG3XS6CMyuLQdWv/Al8jR9XcHrJ2BLISDhRaXHEe/bUL1nAQoMb6tggNwkLtik6Te3BSWpkUp59nhrBb5N98uUmgrL08aFm4QH7hDoId5imBmuMqD2Xtkze5FCoqjQAJZdQFTdwADjv1+EwL+S49x9t97Scsf66LCJwB0xdBQKKjr4Gsw7MvqIOk+aBevaj0ffmO9OFvFMkfruuqS6S3ugGi7Qm+N6wVXI7YTZEedV5GrXeinKIDkBSGgtAnjPqx1Pb/hBcCgG9x4rlQ767b0r6T5qVDqdcbRdUYbaMLhHjiovFFt0Akv3E6cXEe9CtxRw1Dm3dXZ9RjyUtcnBLYo7vizYjcVJYBBmCILmjKXklzhYeob66fm1Rfa/NNYudj0JBiMeDrVpE0AAAL2XPnnRAAOH42UgR4U4uE6dqtPt4djgV/0KG8ehgbgTzzrCdWmAvImzBYBNjT709TVp5k1Ai13MuEfGyC6urGIDeqy2iuJIG/mbXGeoqIKnJrkHv0lIqaGPzzlbJ0r7m7UosEmK0cnhZSPCD6x3+hBB3evNWgR7TFzqb/a8vMw4sNL3QiS4YeaRJyAphzcPqiw7g+5369iU0+GiSDrnJqsVX87F/HwbDL6k0qZX1y4RELIIt9D6B+2HSsrnlqZH3Dq8vv5/1rMSLPI8nEKODWJ/oAAZNpet66ZOMF2OyhgBeoMkQ7ixrH57UPHzLvBlB2bnKhGzGhfJpVJJjjujd80qhnF2m8rWseQ40FhpAjdUIqAvlTAPGdE/Y+zaM2UKJTh5uClnNYPXhbQtd3fHYmVwSDRqOZpZ5mVZ8bFQ4m0y8wVv1t6dXwOWsqRfbwALHpfP3nqrhA07doPx6VitgqtsAnM+3wiRwxv93N3nqDl4EKDMGrNewdoKwM+5O3oml79Ip339myrhPPZXPkQlMGq4RoyNaZ01S3qA/wLTnvtTK6GuC4PLCB4YaLhttdAQASTmPThiIuO0aC76EevzaVjuyjT6lR5M19WgCg9IK8Cg3+Rr111+zdZrIMruSUuL3hycDjCWvJywD2N2JkaVQ63yfg32Ip6cekLKKFtykijCEZ4vbTwo2nkzn8gCXfwKj4nlIIzN2Tgnl87nDrrGN6F9Ay4tQBM+6mLsH7islhrpzeHybRNA1jjR2MUkJQ1sHBv3VWb6S/gEYKkx+39dcuwHBmoAkj5yxxNk8WOIY7SP38nsmZo84AA77w82L5tgdkAwUJhbPDJi0EEUNiYH11Oal0CTrXDWcWadMkIq1AEp6mGLvf8ZsagEurG3IzHbwxBtPN8K2sQFufn/vfaAV1wg5POOhYGgbuJCxWfWYhxvWNfl0kQrOuW9OtFaQieIcD5duiIovyOXmwDh1L7xHcpBQP/a5WY80vWDSRC1whp9CPX1QAI48AIDXIdzqMtLqEXeke6RhgZkxvImEDFQc/9mzMmZyWefqK+EIpb6y+n2O3JG+y5mNfbafm7RQSTOME+XqQO79zfiZLyNsz/IQ5UgRiqmlE8LFRtzXiP/8DX0mDUZ19tMbl/ah0duscntJ/K3o37hHuK4Fsaa72D5c43nnDOwoFF6LEjv0Zx2MKNWt2NXVneYAA42DtgGATE1+0BXatntS8ubR6To2nm58eWuV9DMtH64RKEGt2/CRzK/3n6+PLivGNcUt168gBtvmYAn78QbN3eednnbfG1Yjeol+0OKHXY6bA+zUmGPXm4FGftylyOS0mXJg7yr9NuFqeOYkaCHr0b/pboFUwmvHgslUeptTwbQXsUJP82Xxbff2eEC4GqpmwYuj8ObnvSREarVD+wtD3nxE6+KJ0osQSJu+5rTU5mtPJka9YipqCwcTjWGV9uiYV+q+wACUQ1VyG+NcurSd9SBQOfYEjwafyxBkN3yPwqKsCnTZAxZLT1PeNktpuorLwM/yQcu5xRKjcmGmCUQ86l0srA9ZSl1VurRrGeUNgliMFA6zpBcDgUIrTShIIsR4qsBJqz93++TB38VqgVUu6r2LMGgbFkfRGRrjHb9HNfTQlD4p3ISIHMjOag58WhJoKCG2JSg/rmHlvlJAv9Y5bJZRJQE1QCaoS1rZ8tur2lyKZFhYuHF0hcfze4FGPvKBSQpcADPYa9bJ4VtIJSqvaYZQpLngTtFTJT9S7aHVWXxfl7EAgeVCkM/BWgdKqcawNJ6nAY5WEQun2RB+CAyIotNMIUzEWP8T7sRFd1OL1kl7xOCviaPZ8j7TAVL2wlHXAUzluoYrodOwXgfi5gblnaGco4Q3GQIUIizN1mgUt+4iQGAObiEwdBJjxxXuJw7nBpW0AaNkfKqu4x31+sIdx4TcAZX8bDQjyT4wH09H5weW6SG3l691qkW8Kdih5JbFmyGuMWl/hl46q5ziENWxXq+qYozu7hNkqjxdfjG0DfsJQqOLBJ7VnEOSEAAL99mCL9KDMjSMUkqhGaZO9uqIJfK2Dv9mwvXRBCXYHeZbIJTlmCfDJjenjAEeakcGZY9urupjEXdKbulUXEIxe3ilwgS/rx61ABNkne8tcQFo7O41HfE3IKJfN9Ic2iS0O3NlQVtzjBbaOX5aoXrNac5E4sQ2IaqR0Bi8XRta707QcnJ8TFdjRIs/xl5b1+npTJemFBWOsIHH4DJjio+fDlhce60oraYL1138b9NRQ2rxEuVFY50AXkD3vUpPPbEhX/7DGc17Rv3kWiwUAAACCDINuXGiiEUNVgFXotUXIdyEVoh9RHEz35zu2Kg0hYzvZk3R2aqot1sMU+X3E2Hl49OCwdWvu4ANpgJfS3MEiOXibv/xnt7zeW3yVaZ68V5Wt+nhzNHICb24jJtS0Q1p1HkHpS7DXWUMkooNPU2bXtHmDFQRdCe4FYGK0LYuSpFAspf9akXR96WsCizXQ7MFnT6iwLqLV03b8e7Gl7+UqWXRps9jFP3QfXBd5ZdYAMBI2Q/+d+K0c4PD38g5vKO0vMMH5IhkZ74IHvRUdM4gTjPRdsK27/A43c7uqJXXDv60+/Z7zHZMpT0ZEx2Dsgk/TvyglNFJj5qf7wbf1H6x84W9LMAiYv2sm6FoHbNWFwVJeWgyPO5K7rYxqq0ndUrf+pa36vXbsc+NVXgRjwkMIwvXPw1gAAAIVq+ePk0XkB2znki3TfVD8kmJEdo1UqwO+v+yJeSpD36+8VerVLM+AWyXby4YVvXKLnkuuxnNoQ8JG/NQWHKVv3DyWvhE1JLCC5+6Gv5BWHesr48eSfO742f3t5PYevgg3eff5Kn9lHUxCRcR3aobe+PFGuEmDAAbs0PT7hhQe96aQvLgqJusdnN+2FX+rrJ5pqfuxj4MhYYU+ABxNLnxFuN8G31HjtKsGb4TwRkBFyRHsBL/ayzH5rXw0mpZzD5RJKTEgZsfMd8U5kO9cQ3QT/cu4B8M2giHcwFszXtxnbnKaboC0MR9UihWWTCtcMZI5J0wzoABsNFLq5e4Mq57uKTKYGGMF5uL3cMjAUYWeMTNZSI1zKkdRDdODo3MC/+7UPv39eXrrRlsPv+7rxlSe76GHRvmQSqRQAAAAbiVnIIwHxYTc9ZZvWyRP/D8xdNYNpsz4xXQslmLImWJCJaPS3nzHgeNKzp9uyRflKcDCI+G2I9N27kkDtk96sgibBqgNG+A48ebVzxBcdGyh+Hs2EooVzd/2c85iGsKNP6QKk01BgY5BQyTvcyByMcqxVVIW4jugHi1JNfdM3i+bne73phRUEN5fhoglLqxjVI4e7taqrPbTua8BcB4wyTeijnAnlLdY+/yV4tLTVdjWlUux3qti4RS4D7BmPotzTT3HpugZpbAh5SKimSocfKadv6OCuYsUWePGX1l/OZNJSAatDTZh2lQiKlbpX/xplSkx8xStPg36dQxR2u3Llqy/pIIqiYRHsxM2dhniFatkW0HweuRCGerwWk0mKkT3Na2VuPTsl0/Y/6adM66eV1YGiB/Furzp3RNYjcwlqfSPG30etmN3pMX3hwSlX6rXBhVKfiLtWfC1xly6lt2iIJhc8axYi9SayYwjEMHw2hijOOACu372WEXEYdPb6ivhNyf8q2qVMXcoiifjoD3K2tTfht+r3hAAAADaRzve19ka0yo/QSkovr5RZXUmYFVAJMHadAayKoYXoybneA3luooZ+MIXaxLUufefaVIa9NS3CKA0lXJ8lxenU5ryW/dkP44qvzdexnePH7rsngIGXySwduDlwvBjEtt52amgn5vq8XBNWdPeBXdvIsRyBkzxE1DgGmCE7sxP93uzpJT9D1JfaOkNHI4vKO1Y/TYvdcJrHoBtfWyi4MpjIl679RzfGoUM0WxpiklM/2RCHUm1uf79vG89aX2KYu6z0tU93mnxU+IWXZ/SD8WutRKY3RTMng+mVOgCxGIzf1mgnc7MQfaiwPDlKc/Xbo7a1R8rnI+oyZne8AA5f0AAUGlggLi466BiqCHhuJBHQjIcs+KM9PoiU7LFhjZdgMzKjjqKKGHjdnzsWugG+J1RGqDxTQTuMjL883MCS0hxTdSBei6ODmh9PIUhqXgnLP9v7oj7A+SqrnH/6S3OSGAwpt8jm2ePOUfQqYJY9lKS6XhzQBhjVja41xTFGT5oWS1MrXDm+svwY32TOsQLtAVKyNnrUFjo6wAF/uYAAKs0OPBYiQlMZPO0zi6aAPuni4F6DACGwpBjlwX1kRMOF8fXlXhIPS0ugUHEN1tDXi3ojc7jed+3GXqOpSKhIUJDOmXOEPuDHku/h9D1WATJJFIY5ulLHgYgABcyMHmkH2gdThxUqTvBy1C2jkCedJjUILVhAhYXTmtxnqkDUsICBpShHe3a7v6nQEq7v55XZMHvs/Fr7WTyFjY9Imuy9eTb0qTBq8MsXgdE42MbqXWUAySgg2nwCQAFMEmFNZUwwJsqkNYxW/nN1zLkCMr7zq1dK2sUwtYSTY65tvboiB3FFax8cyZbcyUJ/Bq+wk+BRDmdvGg7ooGATYrHP0EJDlRj+P8cOWjNF4oMuUGeFlu1u+WnyREVRciJRDW2shTk20NWtpm9BeiOmNg1AAZ3Y2OxFDNSAAAgIYLgnjf2EjzRua7ru/T11kbUQiherTtdBme8dJnwj4bJEkN+RmXffjKylq1ASVy+RVsUtthtF08GwZdfJ3pFI1AuiGtS2atKVwuPTilUDRrgeEQ4X7a2Pi3jHx1xLGC7Kr/msKECcWNKr0XeNw6n1mspePTgJiMOq8fwzryagCkjXziQMVdI2GXIfh2HdQfchIGlOHtWjKLIkAAAAFZ21H2AAAAAAAABlTpAAAAAAAAJjtqPsAAAAAAABhTpFPagAFY3JJ/QLzwDC1Kd9QvEtai5uATi/S8YrGg2HH6hxoHVFkqZ6jAoCDqdueLNb0hmEqE9di2phJQW7rQaRw3jcFei/coxS0jFA6IdpQBcLHDR4acwgmF61f3gc6MrzyGwVm+e3vMNpZzdLnpw0iDrM6NDhk2gVfwoc0aQAAMua6MAAA9748KnR9RLFNnFbOaHdH/I6A4tLvdahepPlPV/INhGdPQZ6fPVHZ9W/9NqspdgmaJx0AbJL/zN4j7NVKABSNYEfdVzlNzwHNjnBXD1EEaL+hZQY3axJIs3tyKQ27nHejGQQAMOa6MAACtlqNzy3Ch8ZpXiedDCzdzl8IPhzGyqVwU8sTMczuT+PdMFdrSAAClTq4p6CefEGmA1peA93KA+JOZaAAAbtsgAuxrVGI/A3xR3TXqW4SpBoyn6KaI7hSaBPizCJcN+TxxAaOsKJYjrMrgp12KbrRZxpX5AJaIDY7nqSK1pvoosAunsoB8GpNvcwXyWWNYzerZOKKRX2rTQ1ky5TCzBn8ASXoBPzvMdWz8DvZnMfA2U7hI+qtAd/0abt9+35njXoVUcsGrX+3y9JRFdpQNbpLsmQFWDAhHFejUJlM3+Mk4r+MhwR2m9EWvGTWxw3XIn1Qo5+eTeCm7AEgbK+Z8qMR56rCN84IIUyR48lSTb6MyJVanqhFKHIyb2jVZaLaE2IZvdXAAAAAAjOT/Fol72ypeML1y+mANi093IuWuzNbNkK8k4kkO23zyaB3PNa+BqMOYgcVHLMrOva8YO8PBfihMtQ02MYC5x3V090/HJbNK/BjsBKPBEpFuA0iGtO8MPqwGrrGTljU+vgMomWgNS+Q9+cfvDPyOeR941JZ/kk2rtHMM+ABrZ2Jro0rO0ErR+AsnFl5TsdnIWO/k+Px3trpoTBPb8Ml0edZuypXIs7VLBVB2eGaezFNSJ9MxOKjUsWCx//p2t1mtR/uQyXkJEEx/oG2+L46UzuEOKwBdTVzY/Ed61W9VtXqolP0K3gaDxak3DrsJM0j/xQcY4qm25Iz93mmu+0xaauENhll1TIxnQN7mxXh63u+cRMz+8afaGbIDgt4qQ9M3LtvmrKSlpECnLeaWDs8tnPK36IwD7GXpc7H2lxfHJY2ThUbiQm9gEKO0Vugjkh/b5ci9kYQMJoL0QEbHSL80seqABTTtWmKrYNpTVPrJzEu+F1thiZqMcn2K2tM2IYUhdtfIgAcfjtuhaByPh0UAny9bwmRB+jr5NnHz/Rfm78IPjLWBjYqiXjeHWR3rrwZDvdhVkuAy/O8YJoUToBW7iKPPYQ8ZOkpRXtV/NJfCtaGNTjVxtBSZ3XqGmG8fN/zomCj7cz/bVhebedS1owAfmXd3b2afR4ZKF3GKHCXQd5Cci7OKztwWzIO4oMgpjf1XsZlN/wO4qiY9hrhickbKp4XGStHjxULD4/tUEnf6ueQBb380xE0U/2BPGzKMfb0BF8cTN5tFNlC3ToxSNT21pNAF74vCY55Vo8DjhixtjHEIugoWdgPHH1C5eqAhs4cYZahKsNT0/CTcW9Z1y5A187fxbb/3a/dpR4pTJ1fskl4gCtjydbYKj83JuG5u+Nz7jWLeRr/KAojspEBsXXN5xtidHfJ2Ni0R99uxCqKjpe+w6hbpoRqXgIaP7qBvIujh9/ZTGH/UoUPjAg8MsLJSiTqglfPE1Q4A1YSsGGcpZkRlACEY9yETTsZniCsk8QYYO/hc2ktWxBEnjc945avLdOSZt1dwtmv5I0DDhrYPY3KdGrXETTzAUWCWA0poHs68BtDLOhUJP/8z0AkQFmoLXnaMpJlHcCmmzLG0eXlmcWH8dUuXTDUSD+uOJBKCpeAwUxg41uLV6y61d6aNP43c889K4LvtfqB3LXIcFUQqR11onrV42hdKT6iXkKrcXjXa+gYrTreA7wR1TpYJf3zhLS/5WvZn6I/07R5rf2hLrXYpIHJzA8tJKoFcN0x1h6jgcc75uu222C14+qp8QiCLMV0f2E0nVCGxmOoZth/MyPiKkAAAAAQsY77m1vvBa+gICaBypMLFc3G+GraBl1sL2XyUDF3EOPzPH163ThzEzQ/0fJJF+SbIE0WiWMSZkqL7lJgxP/pxsd+d4hEqZa//UHNa6Xnf4u+aXJy121Qr4zqEJ5Tq0yjd0fsrzVwLrEvVTfeedl9Iv0hq4nzjLPEeDt9EtxrLeeYB+WX8f4P/Oz0cOtv7+x83bVs5N3IHvGj8cxGPxGYKqyj9TVGFfZZu0wz0YYtX6V/BfViir7W7LSEOJKDiQ8lKSqTfi4WmKoMPp8S/xSmsrx55HFWCJigw8UtQ2/zZrm6wtq6X7a4WIFgc/cQKaAnHyEftuw0m0Vfs++/+es7f97WZdSwMQjXF7WcjouvybIyDYhrismmhI6B/i4Flf+470fDrGl5BLe+vF1586vyORQU7eJ3fI357VGqitSCakUu+8XG1sljdPVGIdVuNVvFq/dZiian9uZ8PlDTWoGAwSrq2p5BnMZC9AG7ICKK7LUPmT6S7hEMukrKW7g0Kzk/en6P0z+quf8hcfWf+JbNwX5O8zsySaxDH8/J+Pv/Xqj/pMAnXhMXN4Bke4VirNBCbqwtzrI/138/20aZ8UzUYaj9f8LDgBfpzcB2JsQfNLY02do+oZ/+pJ97woV7REpiRkoIqrVwv2SJVMk0NEFuRYZ43Cem5sJOwVqzFAfQZb2VezlczSvaJLnxoT/Q9DWs5YN4GSTiIF6Hyu/sJJZIGoejGvPEgJOxDN0a4DghbinQgMXIO3bvkvAXtdXaO4TMgskhHa1eNLcGRuI4MWN/D72e+8QcqE8wZwFXa0knUp27Qx8OLb+QD/vtc6pfUjqUUfKAZ8kKPAUlyUzgGd/i/xxknetOLCbY87sVHr584GVr5wL95kQmucl9J6Zhih3SlzbA94fWg5Ez0SGF6x52UvSwOf3LBHXLUTz83kOQScRfZoq0CXb2J0VPac73WMmhXM4wIjKNRaSVbV1/j7Fsyo6Qg2Z4JMabzTGMGh8d1uUYi6Ji1484E4325onJur0COeu4Qor0CujN/r1G5mk+jccN/lv4vo9DbOxaYRmRGBcFAmeTEcKq4B4QsL98WCORt6BB1ajdm/LmqcGqN5dm41syRbEzjypxqEOv0H+YaBnFjgh7dQ4dXknnlUUSQDYuVpp16doH7IZ/uOjyAAAAAALWUx0K0ucCghhHKTY0swYrT0GH9lwsiVQAAAAAEqlePHddMJg4DNf0lgpqua+gdeLSBoT7YjxIQAAAAAHfJbabiDv+bG5H6Gff4EqLu3Gd4fDkW6Tiec8d2xF/TV0oYNQu3xKZsaSzeRipjBx0MjNgVhoIXRp0d++3qJDdzXaVO3AKbfXKAA+0QPgAAM6HncOrtIwgaooggYw1QWrIuj2nkce447JFBEgv6A/dABjKlABOARaOX8yt7lh11DPou2PAU0rt68lpur8O2JID2sUBA1l2YMbzDtJHsqMDUWmXpC0y9IWmXpCh/G7NJygziJsB9ktSUfb+3H4V1bcFMsDngdEy6COYpeDp/xv6U4JTFYl0+1QStgKfEuJ8YuVDHQPhLQet9O+WJmTer1BflD6iePU2GELGhjAATOPaoAABPR1ZuUugr0hpFXQAAdREJpRkKy8wAGCNVOAgAAJry6tWB6CEUZ8ZQAA3if2AAAAAAAAA+0QPgAAAA", 182, 37], ["data:image/webp;base64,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", 181, 48], null];
function setupGame(){
  let data=null,stays=null,accounts={},rows=[],me,view,off,period="count",sort="xp",page="Skillek",lastDay,seen,announcing=false;
  const get=k=>{try{return localStorage.getItem(k)}catch{return null}};
  const put=(k,v)=>{try{localStorage.setItem(k,v)}catch{}};
  const sheet=document.createElement("dialog");
  sheet.id="levelSheet";sheet.setAttribute("aria-label","Családi játékosprofil");
  const toast=document.createElement("aside");toast.id="levelToast";toast.hidden=true;toast.setAttribute("role","status");
  const trigger=button("","",()=>{view=me;page="Skillek";draw();sheet.showModal()});
  trigger.id="levelButton";trigger.hidden=true;trigger.setAttribute("aria-label","Játékosprofil");

  const css=document.createElement("style");
  css.textContent=`
main header:has(#levelButton:not([hidden])){display:flex;align-items:center;gap:8px}main header:has(#levelButton:not([hidden]))>div{min-width:0}main header:has(#levelButton:not([hidden])) h1{font-size:clamp(20px,5.5vw,29px)}
#levelButton[hidden],#levelToast[hidden]{display:none!important}
#levelButton{flex:none;padding:0;display:grid;place-items:center;gap:0;margin:0 0 0 auto;background:transparent;width:66px;box-shadow:none;border:0;cursor:pointer}
#levelButton strong{display:block;font:800 11px system-ui;letter-spacing:1px;color:#ffe4a3;background:#202333;padding:2px 6px;border:1px solid #e6ad46;border-radius:20px;margin-top:-8px;z-index:1}
.evPic{box-sizing:border-box;display:grid;place-items:center;flex:none;border-radius:50%;padding:3px;background:conic-gradient(#ffbf46 var(--fill),#545973 0);font:bold 20px system-ui}
.evPic>span{display:grid;place-items:center;width:100%;height:100%;border-radius:50%;background:#343552 center no-repeat;box-shadow:0 0 0 2px #202333;color:#ffe9ac}
#levelSheet,#levelSheet *{box-sizing:border-box;min-width:0}
#levelSheet{width:min(94vw,465px);max-width:96vw;max-height:91dvh;overflow:auto;overscroll-behavior:contain;color-scheme:dark;background:#161a29;color:#f6f7ff;margin:auto;border:1px solid #45475e;border-radius:24px;padding:0;box-shadow:0 16px 75px #10091866;font:15px/1.35 system-ui}
#levelSheet::backdrop{background:#12101db0;backdrop-filter:blur(4px)}
#levelSheet .pbody{padding:0 15px 20px}
#levelSheet .phead{display:flex;align-items:center;justify-content:space-between;font:750 11px system-ui;color:#b9c7de;letter-spacing:2px;position:sticky;top:0;background:#161a29;z-index:2;padding:10px 15px}
#levelSheet :is(button,select){width:auto;background:#30374d;color:white;font:600 14px system-ui;box-shadow:none;border:none;border-radius:10px;padding:10px;margin:0;cursor:pointer;text-align:center;white-space:normal}
#levelSheet button.on{background:#ffcf74;color:#291e0c}
#levelSheet .prow{display:flex;align-items:center;gap:10px;margin:7px 0}
#levelSheet .grow{flex:1}
#levelSheet .gold{color:#ffd47c;font-weight:700}
#levelSheet .dim{font-size:13px;font-weight:450;color:#bec9df;line-height:1.55}
#levelSheet .big{font-size:21px;font-weight:800}
#levelSheet .box{background:#242a3d;border:1px solid #343c54;padding:12px;border-radius:16px;margin:10px 0;overflow-wrap:anywhere}
#levelSheet .bar{background:#40485f;height:7px;overflow:hidden;border-radius:10px;margin:8px 0}
#levelSheet .bar>div{height:100%;border-radius:10px}
#levelSheet .tabs{display:grid;grid-template-columns:repeat(4,1fr);gap:4px;margin:16px 0}
#levelSheet .tabs button{padding:10px 1px;font-size:clamp(11px,3vw,14px)}
#levelSheet .shelf{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
#levelSheet .shelf .box{margin:0;text-align:center}
#levelSheet select{max-width:100%;width:100%;text-align:left;margin-bottom:8px;font-size:16px}
#levelSheet .small{font-size:12px;margin:3px 0}
#levelSheet .wide{width:100%;text-align:left}
#levelToast{position:fixed;z-index:99999;top:12%;left:50%;transform:translateX(-50%);background:radial-gradient(ellipse at top,#50402c,#171b2c 80%);border:2px solid #edbc62;color:#ffe2a2;font:bold 20px/1.4 system-ui;width:min(88vw,380px);padding:24px;text-align:center;border-radius:24px;box-shadow:0 15px 60px #19142055;pointer-events:none}
#levelToast i{position:absolute;width:6px;height:10px;top:0;animation:evFall 1.7s ease-out both}
@keyframes evFall{from{transform:translateY(-28px) rotate(0)}to{transform:translateY(200px) rotate(510deg);opacity:0}}
@media(prefers-reduced-motion:reduce){#levelToast i{display:none}}
`;
  document.head.append(css);document.body.append(sheet,toast);
  const el=(parent,cls="",text="",tag="div")=>{
    const n=document.createElement(tag);n.className=cls;n.textContent=text;parent.append(n);return n;
  };
  function avatar(parent,p,size){
    const i=family.indexOf(p.id),pic=el(parent,"evPic");
    pic.style.cssText="width:"+size+"px;height:"+size+"px;--fill:"+(p.xp%1000)/10+"%";
    if(p.level>=50||owns(p.id,"gold"))pic.style.boxShadow=p.level>=50?"0 0 0 4px #73d5ff,0 0 0 6px gold":"0 0 0 4px #f7bd33";
    const inside=el(pic,"","","span"),choice=accounts[p.id]?.portrait||"default";
    const asset=portraits[i];
    if(choice==="default"&&asset){
      inside.style.backgroundImage="url("+asset[0]+")";
      inside.style.backgroundSize=asset[1]+"% auto";
      inside.style.backgroundPosition="50% "+asset[2]+"%";
    }else{
      inside.style.fontSize=Math.round(size*.37)+"px";
      inside.textContent=({chef:"👨‍🍳",crown:"👑",cat:"🐱"})[choice]||["BE","A","A","BA"][i];
    }
  }
  function bar(parent,n,total,color){
    const inner=el(el(parent,"bar"));
    inner.style.cssText="width:"+Math.min(100,n/total*100)+"%;background:"+color;
  }
  function select(parent,items,value,fn,aria){
    const s=el(parent,"","","select");s.setAttribute("aria-label",aria);
    items.forEach(([key,name])=>s.add(new Option(name,key)));
    s.value=value;s.onchange=()=>fn(s.value);return s;
  }
  function title(p){
    const saved=accounts[p.id]?.title;
    return saved&&p.titles.includes(saved)?saved:p.titles.at(-1);
  }
  const timeStr=ms=>Number.isFinite(ms)?Math.floor(ms/60000)+" p "+Math.floor(ms/1000)%60+" mp":"–";
  const progress=(par,name,n,total,color)=>{
    const box=el(par,"box"),r=el(box,"prow");
    el(r,"grow",name);el(r,"gold",n>=total?"✓ Teljesítve":n+" / "+total);
    bar(box,n,total,color);
  };
  function draw(){
    const p=rows.find(x=>x.id===view);
    if(!p){
      sheet.replaceChildren();
      const h=el(sheet,"phead","SAJÁT PROFIL");
      h.append(button("✕","",()=>sheet.close()));
      const box=el(sheet,"pbody");el(box,"big",displayName(me));
      el(box,"dim","A pontok és a jelvények betöltésére várunk.");
      box.append(button("Fiókbeállítások","",()=>{sheet.close();hub.account()}));
      return
    }
    const pos=sheet.scrollTop;
    sheet.replaceChildren();
    const h=el(sheet,"phead","CSALÁDI PROFIL");
    const close=button("✕","",()=>sheet.close());close.setAttribute("aria-label","Bezárás");h.append(close);
    const body=el(sheet,"pbody"),r=el(body,"prow");
    avatar(r,p,72);
    const txt=el(r,"grow");
    el(txt,"big",displayName(view)+" · LVL "+p.level);
    el(txt,"gold",title(p)+" · "+(findHub("pet_"+p.id)?.name||"🐣"));el(txt,"dim",p.xp+" XP összesen");
    bar(body,p.xp%1000,1000,"#ffca65");
    el(body,"dim",(1000-p.xp%1000)+" XP a következő szintig");
    if(me!==view)body.append(button("← Saját profil","",()=>{view=me;draw()}));
    const tabs=el(body,"tabs");
    for(const t of ["Skillek","Jelvények","Ranglista","Profil"]){
      tabs.append(button(t,t===page?"on":"",()=>{page=t;draw();sheet.scrollTop=0}));
    }
    if(page==="Skillek"){
      for(const [i,s] of skills.entries()){
        const n=p.count[i],g=grade(i,n),marks=s[4]||scale,next=marks[g],card=el(body,"box");
        const line=el(card,"prow");
        el(line,"grow",s[0]+" "+s[1]);el(line,"gold","LVL "+g).style.color=s[3];
        el(card,"dim",(s[5]?.[g-1]||rarity[Math.min(4,g-1)])+" · "+n+(next?" / "+next:" · maximum")+" · "+n*s[2]+" XP");
        bar(card,n-marks[g-1],next?next-marks[g-1]:1,s[3]);
        if(!next)card.lastChild.firstChild.style.width="100%";
        el(card,"dim",["Elkészített rendelés","Lezárult látogatás éjszakája","Elkészült saját rendelés","Lezárult foglalás Balázsnál","Elkészítés 15 percen belül","Lezárult látogatás","Készre jelölés több címzettel","Megvett tétel","Kész feladat"][i]+" · +"+s[2]+" XP");
        if(s[5]){
          const detail=el(card,"dim","","details");
          el(detail,"gold","Rangok megtekintése","summary");
          s[5].forEach((t,j)=>el(detail,"",marks[j]+"+ · "+t));
        }
      }
      el(body,"dim","A Gát utcai XP a távozás utáni napon jár. Az átfedő éjszakák egyszer számítanak.");
    } else if(page==="Jelvények"){
      el(body,"gold",p.unlocked.length+" / "+badges.length+" jelvény");
      const shelf=el(body,"shelf");
      for(const badge of badges){
        const [icon,name,hint,tier,,secret]=badge,open=p.unlocked.includes(badge);
        const box=el(shelf,"box");
        if(open)box.style.borderColor=rarityColor[tier];
        el(box,"big",open?icon:"🔒");el(box,"",!open&&secret?"Titkos jelvény":name);
        el(box,"small",rarity[tier]).style.color=rarityColor[tier];
        el(box,"dim",!open&&secret?"A feltétel feloldáskor derül ki.":hint);
      }
    } else if(page==="Ranglista"){
      const line=el(body,"prow");
      select(line,[["count","Összesített"],["week","Ezen a héten"],["month","Ebben a hónapban"]],period,x=>{period=x;draw()},"Időszak");
      select(line,[["xp","Összes XP"],...skills.map((s,i)=>[String(i),s[1]])],sort,x=>{sort=x;draw()},"Képesség");
      const value=x=>sort==="xp"?x[period].reduce((a,c,i)=>a+c*skills[i][2],0):x[period][Number(sort)];
      const list=[...rows].sort((a,b)=>value(b)-value(a));
      for(const x of list){
        const rank=list.findIndex(y=>value(y)===value(x));
        const n=button("","box wide",()=>{view=x.id;page="Skillek";draw();sheet.scrollTop=0});
        body.append(n);const l=el(n,"prow");
        el(l,"",["🥇","🥈","🥉","4."][rank]);avatar(l,x,38);
        const mid=el(l,"grow");el(mid,"",displayName(x.id));el(mid,"dim",title(x));
        el(l,"gold",value(x)+(sort==="xp"?" XP":""));
        bar(n,value(x),Math.max(1,value(list[0])),"#ffcb71");
      }
      el(body,"dim","Koppints egy családtagra a profiljához. A hét hétfőn kezdődik.");
    } else {
      el(body,"gold","Küldetések");
      progress(body,"Ma · Teljesüljön egy rendelésed",p.today[2],1,"#69dcb2");
      progress(body,"Heti · Készíts el 3 ételt",p.week[0],3,"#ffcb71");
      progress(body,"Heti · Egy gyors főzés",p.week[4],1,"#baabff");
      const stats=el(body,"box");
      el(stats,"gold","Személyes rekordok");
      el(stats,"dim","Leggyorsabb főzés · "+timeStr(p.fast));
      el(stats,"dim","Leghosszabb tartózkodás · "+p.longStay+" éj");
      el(stats,"dim","Folyamatos főzés · "+p.streak+" nap");
      if(view===me){
        el(body,"gold","Megjelenő cím");
        const a=select(body,p.titles.map(t=>[t,t]),title(p),()=>{},"Cím");
        const c=select(body,[["default","Saját avatár"],["initial","Monogram"],["chef","👨‍🍳 Szakács"],["cat","🐱 Macska"],["crown","👑 Korona"]],accounts[me]?.portrait||"default",()=>{},"Profilkép");
        let snd=get("evAudio")!=="off";
        const sound=button("Hangeffekt · "+(snd?"be":"ki"),"",()=>{snd=!snd;put("evAudio",snd?"on":"off");sound.textContent="Hangeffekt · "+(snd?"be":"ki");if(snd)chime()});
        const footer=el(body,"prow");
        const feedback=el(body,"dim");
        footer.append(sound,button("Mentés","on",async()=>{
          try{await setDoc(doc(db,"gameProfiles",me),{title:a.value,portrait:c.value});sheet.close()}
          catch{feedback.textContent="Nem sikerült menteni a profilt."}
        }));
      }
    }
    sheet.scrollTop=pos;
  }
  let context,timer;
  function enableAudio(){
    if(get("evAudio")==="off")return;
    try{context??=new AudioContext();if(context.state==="suspended")context.resume().catch(()=>{})}catch{}
  }
  function chime(){
    enableAudio();
    if(!context||context.state!=="running"||get("evAudio")==="off")return;
    const osc=context.createOscillator(),gain=context.createGain(),t=context.currentTime;
    osc.frequency.setValueAtTime(420,t);osc.frequency.exponentialRampToValueAtTime(1450,t+.21);
    gain.gain.setValueAtTime(.035,t);gain.gain.exponentialRampToValueAtTime(.0001,t+.35);
    osc.connect(gain);gain.connect(context.destination);osc.start(t);osc.stop(t+.36);
  }
  document.addEventListener("pointerdown",enableAudio,{once:true});
  function celebrate(p){
    toast.replaceChildren();
    (sheet.open?sheet:document.body).append(toast);
    el(toast,"","🏆 LEVEL UP!");el(toast,"",p.level+". szint · "+p.xp+" XP");
    for(let i=0;i<28;i++){
      const bit=el(toast,"","","i");bit.style.cssText="left:"+Math.random()*99+"%;background:"+rarityColor[i%5]+";animation-delay:"+Math.random()*.35+"s";
    }
    toast.hidden=false;chime();clearTimeout(timer);timer=setTimeout(()=>toast.hidden=true,3200);
  }
  async function legend(p){
    if(announcing||p.count[0]<100||get("evLegend:"+me))return;
    const user=auth.currentUser,order=data.find(o=>o.changedBy===me&&o.status==="ready");
    if(!user||!order)return;
    announcing=true;
    try{
      const ref=doc(db,"gameLegends",user.uid);
      const first=await runTransaction(db,async tx=>{
        if((await tx.get(ref)).exists())return false;
        tx.set(ref,{at:serverTimestamp(),orderId:order.id});return true;
      });
      put("evLegend:"+user.uid,"1");
      if(first&&user.uid===auth.currentUser?.uid)await fetch(endpoint,{method:"POST",redirect:"error",keepalive:true,
        headers:{Authorization:"Bearer "+await user.getIdToken(),"Content-Type":"application/json"},
        body:JSON.stringify({orderId:order.id,status:"legend"})});
    }catch{console.warn("A legendás rang jelzése nem sikerült.")}finally{announcing=false}
  }
  function update(){
    if(!me||data===null||stays===null)return;
    lastDay=dayOf(Date.now());
    rows=score(data,stays,lastDay);trigger.hidden=!me;hub.feed(data,stays,rows);
    const p=rows.find(x=>x.id===me);if(!p)return;
    trigger.hidden=false;trigger.replaceChildren();avatar(trigger,p,54);el(trigger,"","LVL "+p.level,"strong");
    $("welcome").textContent="Szia, "+displayName(me)+"! · "+title(p);
    if(sheet.open)draw();
    const key="evLevel:"+me;
    const previous=seen||Number(get(key))||p.level;
    if(p.level>previous)celebrate(p);
    seen=Math.max(p.level,previous);put(key,String(seen));
    void legend(p);
  }
  document.addEventListener("visibilitychange",()=>{if(!document.hidden&&lastDay!==dayOf(Date.now()))update()});
  setInterval(()=>{if(me&&lastDay!==dayOf(Date.now()))update()},60000);
  return {
    trigger,refresh:update,session(user){
      off?.();off=null;data=null;stays=null;accounts={};seen=0;rows=[];me=user?.uid;view=me;trigger.hidden=true;toast.hidden=true;
      if(sheet.open)sheet.close();
      trigger.replaceChildren();
      if(me){trigger.hidden=false;el(trigger,"waiting51",displayName(me).slice(0,1),"span")}
      if(me)off=onSnapshot(collection(db,"gameProfiles"),snap=>{
        accounts=Object.fromEntries(snap.docs.map(d=>[d.id,d.data()]));update()
      },()=>console.warn("Profilbeállítások nem elérhetők."));
    },
    orders(s){if(!s.metadata?.hasPendingWrites){data=s.docs.map(d=>({...d.data(),id:d.id}));update()}},
    visits(s){if(!s.metadata?.hasPendingWrites){stays=s.docs.map(d=>({...d.data(),id:d.id}));update()}}
  };
}

const prizes={pizza:["🍕 Ingyen pizza",500],bed:["🥞 Reggeli az ágyban",800],free:["🫧 Mosogatásmentesség",350],gold:["👑 Arany profilkeret",1500],cake:["🍰 Extra desszert",250],title:["✨ Egyedi profilcím",1000]};
let records=[];
const findHub=id=>records.find(x=>x.id===id);
const owns=(id,k)=>records.find(x=>x.t==="reward"&&x.by===id&&x.name===k);
const utcDay=()=>Math.floor(Date.now()/dayMs);
function hubScore(rows,add,row,day){
  for(const x of records)if(x.done&&msOf(x.updated)&&["task","gat","home"].includes(x.t)){
    const d=dayOf(msOf(x.updated)),p=row(x.actor);if(!p)continue;
    add(p,x.t==="task"?8:7,d);
    if(dayText(d).slice(5,7)==="12")p.winter=true;
    if(dayText(d).slice(5)===findHub("birthday_"+p.id)?.date)p.bday=true;
  }
}
function setupHub(){
  const ref=collection(db,"familyHub"),address=id=>doc(ref,id);
  const root=document.createElement("div");root.id="familyCenter";
  $("appView").prepend(root);
  root.setAttribute("data-version","5.1");
  const nav=$("dadTab").parentElement;
  let me,off,page="Kezdőlap",rows=[],ordersData=[],stays=[],scope="home",year=new Date().getFullYear(),busy=false;
  const name=id=>defaults[id]||"Bárki";
  const all=t=>records.filter(r=>r.t===t);
  const open=t=>all(t).filter(x=>!x.done);
  const today=()=>dayText(dayOf(Date.now()));
  const wallet=()=>findHub("wallet_"+me)||{balance:0,day:-1,streak:0};
  const style=document.createElement("style");
  style.textContent=`
#appView.hubPage>:is(nav,#orderView,#dadView,#gatView,#logoutButton,#welcome){display:none!important}
#appView [hidden]{display:none!important}
#familyCenter,#hubForm{font:15px/1.45 system-ui;color:#382d26;overflow-wrap:anywhere;text-align:left}
#familyCenter *,#hubForm *{box-sizing:border-box}
#familyCenter button,#hubForm button{font:650 15px/1.3 system-ui;cursor:pointer;background:#fff;border:1px solid #e8dfd4;border-radius:15px;color:#47342a;width:auto;padding:12px;margin:0;min-height:44px}
#familyCenter .bar4,#hubForm .bar4{display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin:9px 0}
#familyCenter .panel4{padding:15px;background:#fff;border:1px solid #ecdfcf;border-radius:20px;margin:10px 0;white-space:pre-line}
#familyCenter .hero4{background:#293e39;color:#fff4da;padding:19px;border-radius:22px;margin:12px 0}
#familyCenter .track4{height:8px;margin:9px 0;border-radius:10px;background:#ffffff30;overflow:hidden}
#familyCenter .track4 div{height:100%;background:#ffcb78}
#familyCenter .tiles4{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;margin:14px 0}
#familyCenter .tiles4 button{text-align:left;min-height:114px;padding:14px;border:0;border-radius:20px}
#familyCenter small{display:block;font:500 13px/1.5 system-ui;opacity:.85}
#familyCenter strong{display:block;font-size:17px}
#familyCenter .emoji4{font-size:26px;margin-bottom:8px}
#familyCenter .main4,#hubForm .main4{background:#a83e18;color:white;border:0}
#familyCenter button:disabled{opacity:.55}
#familyCenter .warn4,#hubForm .warn4{color:#a53610;font-weight:600}
#hubForm{box-sizing:border-box;border:0;padding:20px;border-radius:22px;width:min(92vw,440px);max-height:88dvh;background:#fff9f1;margin:auto}
#hubForm::backdrop{background:#211b16a6}
#hubForm :is(input,textarea,select){width:100%;min-width:0;padding:12px;font:16px system-ui;border:1px solid #dacbb8;border-radius:12px;background:white;color:#35291d;margin:5px 0 12px}
#hubForm input[type=checkbox]{width:22px;height:22px;vertical-align:middle;margin:7px}
#hubForm label{display:block;font-weight:600}
`;
  document.head.append(style);
  function put(parent,text="",tag="div",cls=""){
    const e=document.createElement(tag);e.className=cls;e.textContent=text;parent.append(e);return e;
  }
  const msg=put(root,"","div","warn4");msg.style.cssText="position:sticky;top:72px;background:var(--bg);z-index:5";msg.setAttribute("role","status");
  const body=put(root),dlg=put(document.body,"","dialog");dlg.id="hubForm";
  const bar=p=>put(p,"","div","bar4");
  function act(p,s,fn,on=false){const b=button(s,on?"main4":"",fn);p.append(b);return b}
  function panel(title,subtitle=""){
    const p=put(body,"","div","panel4");put(p,title,"strong");if(subtitle)put(p,subtitle,"small");return p;
  }
  const themes={light:"Világos",dark:"Sötét",cat:"Cicás",dog:"Kutyás"};
  function face(kind){
    const dog=kind==="dog";
    const e=document.createElement("span");
    e.className="face5";e.setAttribute("role","img");e.setAttribute("aria-label",dog?"Zsemleszínű labrador":"Cirmos cica");
    e.innerHTML=`<svg viewBox="0 0 100 90" width="100%" aria-hidden="true">
    ${dog?'<path fill="#cb8539" d="M25 14Q-2 17 3 62Q13 75 28 51M75 14Q102 17 97 62Q87 75 72 51"/>':'<path fill="#977caa" d="M13 44L9 3Q22 3 40 19H60Q78 3 91 3L87 44"/><path fill="#ffc5ce" d="M17 33L15 12L33 24M83 33L85 12L67 24"/>'}
    <rect x="14" y="${dog?6:15}" width="72" height="${dog?75:66}" rx="32" fill="${dog?'#f4c679':'#d7c3e6'}"/>
    ${dog?'':'<path stroke="#977caa" stroke-linecap="round" stroke-width="5" d="M40 19l2 7M50 18v10M60 19l-2 7"/><path stroke="#573f60" stroke-width="2" d="M25 55L3 51M25 61L4 65M75 55L97 51M75 61L96 65"/>'}
    <g fill="#382537"><circle cx="33" cy="42" r="5"/><circle cx="67" cy="42" r="5"/></g>
    <g fill="white"><circle cx="32" cy="40" r="1.6"/><circle cx="66" cy="40" r="1.6"/></g>
    <ellipse cx="50" cy="63" rx="22" ry="17" fill="${dog?'#ffebc5':'#fff4fa'}"/>
    ${dog?'<rect x="44" y="65" width="12" height="19" rx="6" fill="#ed8182"/>':''}
    <path d="M41 54Q50 49 59 54Q58 60 50 62Q42 60 41 54" fill="#382537"/>
    <path d="M50 60V65Q44 72 38 65M50 65Q56 72 62 65" fill="none" stroke="#382537" stroke-width="2.6" stroke-linecap="round"/></svg>`;
    return e
  }
  style.textContent+=`
  html[data-look]{--bg:#fff8ef;--paper:#fff;--ink:#392d28;--line:#eaded2;--accent:#934018;--soft:#ffe6cc;--hero:#293e39}
  html[data-look=dark]{color-scheme:dark;--bg:#101520;--paper:#1c2332;--ink:#f2f4ff;--line:#394459;--accent:#5144aa;--soft:#303957;--hero:#35305f}
  html[data-look=cat]{--bg:#f7effc;--paper:#fffbff;--ink:#44284f;--line:#ead5ef;--accent:#78428d;--soft:#edddf8;--hero:#593b70}
  html[data-look=dog]{--bg:#fff1d8;--paper:#fffbf2;--ink:#4e321c;--line:#ebd5ac;--accent:#874013;--soft:#ffdfaa;--hero:#674227}
  .face5{display:inline-block;width:1em;line-height:0;vertical-align:middle}
  body:has(#drawer5[open]){overflow:hidden}
  #drawer5{position:fixed;inset:0 auto 0 0;margin:0;width:min(335px,92vw);height:100dvh;max-height:none;max-width:none;box-sizing:border-box;padding: max(16px,env(safe-area-inset-top)) 16px max(24px,env(safe-area-inset-bottom));border:0;border-radius:0 24px 24px 0;background:var(--bg);color:var(--ink);font:15px system-ui;text-align:left;overflow:auto;overscroll-behavior:contain}
  #drawer5::backdrop{background:#12102288;backdrop-filter:blur(3px)}
  #drawer5 button,#familyCenter .rail5 button{display:flex;align-items:center;text-align:left;gap:11px;width:100%;margin:1px 0;padding:10px 12px;min-height:44px;background:transparent;color:inherit;font:600 15px system-ui;border:0;border-radius:13px;cursor:pointer;box-shadow:none}
  #drawer5 button:hover,#drawer5 button[aria-current=page]{background:var(--soft)}
  #drawer5 .top5,#familyCenter .rail5{display:flex;align-items:center;justify-content:space-between;gap:6px}
  #drawer5 .top5{font-size:20px;font-weight:750}
  #drawer5 .top5 button,#familyCenter .rail5 button{width:auto;background:var(--paper);border:1px solid var(--line)}
  #drawer5 h3{margin:18px 0 7px;font:700 12px system-ui;letter-spacing:1.4px;text-transform:uppercase;color:inherit}
  #drawer5 .looks5{display:grid;grid-template-columns:1fr 1fr;gap:6px}
  #drawer5 .looks5 button{background:var(--paper);padding:8px;gap:6px;font-size:14px}
  #drawer5 .looks5 button[aria-pressed=true]{background:var(--soft);box-shadow:inset 0 0 0 2px currentColor}
  #drawer5 .looks5 span,.rail5 .face5{font-size:28px}
  #familyCenter .hero4 .face5{float:right;font-size:clamp(50px,16vw,78px);margin-left:6px}
  #familyCenter .rail5{position:sticky;top:0;z-index:6;background:var(--bg);padding:5px 0}
  html[data-look]:not([data-look=light]) :is(body,main,#appView,#familyCenter,#hubForm,#gatView){background:var(--bg)!important;color:var(--ink)!important}
  html[data-look]:not([data-look=light]) :is(#familyCenter .panel4,#familyCenter button,#hubForm button,#gatView .panel,#gatView .hero,#appView .order,#appView .food,#appView .gatNav button,main header,#appView :is(input,textarea,select),#hubForm :is(input,textarea,select)){background:var(--paper)!important;color:var(--ink)!important;border-color:var(--line)!important}
  html[data-look]:not([data-look=light]) #familyCenter .hero4{background:var(--hero);color:white}
  html[data-look]:not([data-look=light]) :is(#familyCenter .tiles4 button:nth-child(4n+1),#familyCenter .tiles4 button:nth-child(4n),#gatView .hero){background:var(--soft)!important}
  html[data-look]:not([data-look=light]) :is(#familyCenter .main4,#hubForm .main4,#appView .food.selected,#appView .gatNav button.active){background:var(--accent)!important;color:white!important}
  html[data-look=dark] :is(#gatView,#appView,#hubForm){color-scheme:dark}
  html[data-look=dark] :is(#appView .muted,#gatView small,#appView h1,#appView h2,#appView h3,#welcome,#orderView label){color:var(--ink)!important}
  html[data-look=dark] :is(#familyCenter .warn4,#hubForm .warn4,#gMsg,#myStatus){color:#ffb798!important;background:var(--bg)!important}
  html[data-look=dark] :is(#orderView,#dadView,#appView .gatNav,body>dialog:not(#levelSheet,#drawer5,#hubForm)){background:var(--paper)!important;color:var(--ink)!important}
  `;
  style.textContent+=`  html[data-look]{overscroll-behavior-x:none}
  html[data-look=light]{--bg:#f4f6f5;--paper:#fff;--line:#dce5e1;--ink:#183832;--hero:#184c42;--accent:#146250;--soft:#deeee7}
  html[data-look] body,html[data-look] main,html[data-look] #appView{background:var(--bg)!important;color:var(--ink)!important;box-shadow:none!important}
  html[data-look] #appView{padding:0!important}
  html[data-look] main>header{display:none!important}
  #familyCenter{color:var(--ink);font:16px/1.45 system-ui}
  #familyCenter .rail5{padding:10px 0;gap:12px}
  #familyCenter .rail5 button,#drawer5 .top5 button{min-height:52px;font-size:17px;border-radius:16px;padding:10px 17px}
  html[data-look] #appView #familyCenter .rail5 button:first-child{background:var(--accent)!important;color:white!important;border:none}
  #familyCenter .hero4{background:var(--hero);color:white;margin:4px 0 16px;padding:18px 20px}
  #familyCenter .hero4 strong{font-size:23px;margin-bottom:4px}
  #familyCenter .hero4 .bar4{margin:14px 0 0}
  #familyCenter .hero4 button{flex:1;min-height:48px;color:var(--ink)}
  #familyCenter .tiles4{gap:12px;grid-template-columns:repeat(auto-fit,minmax(min(150px,100%),1fr))}
  html[data-look] #appView #familyCenter .tiles4 button{box-sizing:border-box;display:flex;flex-direction:column;justify-content:center;align-items:flex-start;gap:5px;min-height:144px;width:100%;padding:16px;background:var(--paper)!important;border:1px solid var(--line);box-shadow:0 3px 8px #132f2506;color:var(--ink)!important}
  #familyCenter .tiles4 strong{font-size:18px;line-height:1.2}
  #familyCenter .tiles4 small{font-size:14px;opacity:.8}
  #familyCenter .tiles4 .emoji4{font-size:26px;line-height:44px;width:46px;background:var(--soft);border-radius:14px;text-align:center;margin:0 0 4px}
  #familyCenter .tiles4.more43 button{min-height:112px!important}
  #familyCenter .bar4 button,#hubForm button{min-height:50px;font-size:16px}
  #drawer5{width:min(365px,92vw);height:100vh;height:100dvh;padding-inline:16px;touch-action:pan-y pinch-zoom}
  #drawer5>button{padding:14px 16px;min-height:58px;font-size:18px;background:var(--paper);margin:5px 0;border:1px solid var(--line);border-radius:16px}
  #drawer5>button[aria-current=page]{background:var(--accent);color:white}
  #drawer5>button:after{content:"›";margin-left:auto;font-size:22px;opacity:.65}
  #drawer5 h3{margin:22px 4px 8px;font-size:13px}
  #drawer5 .looks5 button{min-height:54px;font-size:16px}
  #appView .gatNav:not([hidden]) button{min-height:58px;font-size:16px!important;border-radius:16px}
  #appView .gatNav[hidden],#appView #gatView[hidden],#appView #orderView[hidden],#appView #dadView[hidden]{display:none!important}
  #appView .food{min-height:112px;font-size:17px}
  #appView button,#drawer5 button{touch-action:manipulation;-webkit-tap-highlight-color:transparent;cursor:pointer}
  #appView button:active,#drawer5 button:active{transform:scale(.97)}
  @media(max-width:365px){#familyCenter .tiles4{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}html[data-look] #appView #familyCenter .tiles4 button{padding:11px}#familyCenter .tiles4 strong{font-size:16px}}
  @media(prefers-reduced-motion:no-preference){#drawer5[open]{animation:slide43 .2s ease-out}@keyframes slide43{from{transform:translateX(-100%)}to{transform:translateX(0)}}}
`;
  style.textContent+=`html[data-look=light]{--bg:#f3f6fa;--ink:#172846;--accent:#265bc1;--hero:#163666;--line:#dfe6f2;--soft:#e5edfe}
html[data-look] #appView{padding:0 0 calc(96px + env(safe-area-inset-bottom))!important}
body>#familyDock51{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));position:fixed;inset:auto 0 0;margin:auto;max-width:640px;z-index:25;box-sizing:border-box;background:var(--paper);border:1px solid var(--line);border-bottom:0;border-radius:22px 22px 0 0;padding:7px 4px calc(7px + env(safe-area-inset-bottom));box-shadow:0 -6px 24px #112c5410}
body>#familyDock51 button{min-width:0;width:100%;margin:0;display:grid;place-items:center;gap:4px;padding:8px 0;color:var(--ink);background:transparent;box-shadow:none;border:0;border-radius:16px;font:600 clamp(9px,2.7vw,12px)/1.3 system-ui;position:relative}
body>#familyDock51 button[aria-current=page]{background:var(--soft);font-weight:800}
.dock50 b{position:absolute;top:2px;right:9%;font:700 11px system-ui;background:#ba2046;color:white;border:2px solid var(--paper);border-radius:16px;padding:2px 5px}
#familyCenter img{display:block;width:100%;max-height:58vh;object-fit:contain;border-radius:16px;margin:12px auto}
#familyCenter .panel4>.face5{font-size:60px;float:right}
#familyCenter .panel4{display:flow-root;padding:18px;border:1px solid var(--line);border-radius:22px;margin:14px 0}
#familyCenter .meter50{margin:9px 0;height:7px;background:var(--soft);border-radius:9px;overflow:hidden}
#familyCenter .meter50 div{height:100%;border-radius:9px;background:var(--accent)}
#familyCenter .buddy50{background:var(--soft);text-align:center;border-radius:20px;margin-top:12px;padding:14px}
#familyCenter .buddy50>span:not(.face5){font-size:30px}
#familyCenter .event50{width:100%;display:block;text-align:left;padding:17px;margin:8px 0;border-radius:18px;line-height:1.55}
#familyCenter .rail5{border-bottom:1px solid var(--line);margin-bottom:14px}
#familyCenter .hero4{border-radius:25px;padding:20px;background:linear-gradient(125deg,var(--hero),var(--accent));box-shadow:0 8px 18px #18325b16}
#familyCenter .hero4 strong{font-size:26px;letter-spacing:-.7px}
#familyCenter h3{margin:23px 0 10px;font-size:19px;letter-spacing:-.35px}
html[data-look] #appView #familyCenter .tiles4{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
html[data-look] #appView #familyCenter .tiles4 button{min-height:130px;border-radius:22px;padding:14px;position:relative}
#familyCenter .tiles4 button:after{content:"↗";position:absolute;right:15px;top:14px;opacity:.5}
#familyCenter .tiles4 strong{font-size:17px}
#familyCenter .tiles4 .emoji4{font-size:23px}
#familyCenter .tiles4 small{font-size:13px}
#familyCenter .rail5 strong{font-size:14px;text-align:center}
@media(max-width:390px){#familyCenter .rail5 strong{display:none}#familyCenter .tiles4 strong{font-size:16px}}
@media(min-width:740px){html[data-look] #appView #familyCenter .tiles4{grid-template-columns:repeat(auto-fit,minmax(155px,1fr))}}
#familyCenter .hero4 .bar4 button{min-width:104px}
#familyCenter .bar4 button{overflow-wrap:anywhere}
`;
  style.textContent+=`
body>#familyDock51[hidden],body>#familyDock51 [hidden]{display:none!important}
body>#familyDock51:not([hidden]){position:fixed!important;display:grid!important;left:0!important;right:0!important;top:auto!important;bottom:0!important;width:100%!important;max-width:640px;margin:0 auto!important;z-index:10000!important;visibility:visible!important;opacity:1!important;transform:none!important;pointer-events:auto!important;padding-bottom:calc(9px + env(safe-area-inset-bottom,0px));isolation:isolate}
body>#familyDock51 button{height:auto;min-height:56px;box-sizing:border-box;cursor:pointer;touch-action:manipulation;white-space:normal;line-height:1.25}
body>#familyDock51 button>span{display:block;font:inherit;color:inherit;margin:0;letter-spacing:-.2px}
body>#familyDock51 svg{display:block;width:24px;height:24px}
html[data-look]{scroll-padding-bottom:calc(100px + env(safe-area-inset-bottom,0px))}
html[data-look] #appView #familyCenter .rail5{gap:7px;display:flex;align-items:center;justify-content:space-between}
html[data-look] #appView #familyCenter .rail5 button{padding:9px 12px;font-size:16px;flex-shrink:0}
html[data-look] #appView #familyCenter .rail5 #levelButton:not([hidden]){display:grid!important;place-items:center;gap:0;flex:0 0 58px;padding:0!important;width:58px;min-height:58px;height:auto;margin:0;background:transparent!important;box-shadow:none;border:0!important}
html[data-look] #appView #familyCenter #levelButton strong{display:block!important;background:#202333;color:#ffe4a3;font-size:10px;line-height:1.3;white-space:nowrap;margin-top:-9px;position:relative}
#levelButton .waiting51{display:grid;place-items:center;width:48px;height:48px;border-radius:50%;background:var(--hero);color:white;font:bold 20px system-ui}
@media(max-width:500px){#familyCenter .rail5>strong{display:none}}
@media(max-width:365px){html[data-look] #appView #familyCenter .rail5 button:nth-of-type(2){font-size:0;gap:0;min-width:48px;justify-content:center;padding:6px}}
`;
  let look="light";
  const rail=put(root,"","div","rail5");root.prepend(rail);
  const drawer=put(document.body,"","dialog");drawer.id="drawer5";drawer.setAttribute("aria-label","Oldalsó menü");
  const top=put(drawer,"Családi központ","div","top5");
  act(top,"✕",()=>drawer.close()).setAttribute("aria-label","Bezárás");
  drawer.onclick=e=>{if(e.target===drawer&&e.clientX>=drawer.getBoundingClientRect().right)drawer.close()};
  function reveal(theme){
    if(drawer.open)return;
    drawer.showModal();drawer.scrollTop=0;
    if(theme){choices[look].scrollIntoView({block:"center"});choices[look].focus({preventScroll:true})}
  }
  act(rail,"☰  Menü",()=>reveal(false)).setAttribute("aria-haspopup","dialog");
  put(rail,"Család · 5.1","strong");
  const picker=act(rail,"",()=>reveal(true));picker.setAttribute("aria-label","Téma kiválasztása");
  rail.append(game.trigger);
  const lookTitle=put(drawer,"Megjelenés","h3");
  const looks=put(drawer,"","div","looks5"),choices={},links5=[];
  function applyLook(k){
    look=Object.prototype.hasOwnProperty.call(themes,k)?k:"light";
    document.documentElement.dataset.look=look;
    for(const [id,b] of Object.entries(choices))b.setAttribute("aria-pressed",String(id===look));
    picker.replaceChildren(...Array.from(choices[look].childNodes,n=>n.cloneNode(true)));
  }
  for(const [id,label] of Object.entries(themes)){
    const b=choices[id]=act(looks,label,()=>{
      applyLook(id);try{localStorage.setItem("familyLook:"+me,id)}catch{msg.textContent="A téma csak most marad aktív."}
      drawer.close();draw()
    });
    if(id==="cat"||id==="dog")b.prepend(face(id));
    else {const icon=put(b,id==="dark"?"🌙":"☀️","span");b.prepend(icon)}
  }
  for(const [group,items] of [
    ["Család",["🏡 Kezdőlap","💬 Üzenőfal","🐾 Kedvencek","🗳️ Parlament","🔔 Értesítések","🗓️ Családi naptár","🏠 Gát utca","📌 Feladatok","🔔 Jelzések"]],
    ["Konyha",["🍳 Étkezés","🛒 Bevásárlás","🥗 Heti menü","📖 Receptek"]],
    ["Programok",["🚙 Utazás","🎬 Filmest","🍇 Szüret","🍷 Borok"]],
    ["Saját",["🏆 Küldetések","🎁 Jutalmak","✨ Évem","👤 Profil","⚙️ Fiók"]]
  ]){
    put(drawer,group,"h3");
    for(const item of items){
      const dest=item.slice(item.indexOf(" ")+1);
      const b=act(drawer,item,()=>{drawer.close();if(dest==="Profil")$("levelButton").click();else go(dest)});
      links5.push([b,dest])
    }
  }
  drawer.append(lookTitle,looks);put(drawer,"Családi központ · 5.1","small");
  let meal="order",depth=0,sessionKey,swipe;
  const homePage="Kezdőlap";
  function markRoute(push){
    const route={sessionKey,page,meal,depth};
    try{history[push?"pushState":"replaceState"]({...history.state,familyRoute:route},"")}catch{depth=0}
  }
  function visit(target,sub){
    swipe=null;
    page=target;meal=sub;
    if(page==="Gát utca")syncGat.paint();
    msg.textContent="";draw();root.scrollIntoView({block:"start"});
  }
  function go(target,sub="order"){
    if(target===page&&(target!=="Étkezés"||sub===meal))return;
    if(target===homePage){depth=0;visit(homePage,"order");markRoute(false);return}
    visit(target,sub);depth++;markRoute(true);
  }
  window.addEventListener("popstate",e=>{
    if(!me)return;
    const r=e.state?.familyRoute;
    for(const popup of document.querySelectorAll("dialog[open]"))popup.close();
    if(r?.sessionKey!==sessionKey){
      depth=0;visit(homePage,"order");markRoute(false);return
    }
    depth=r.depth;visit(r.page,r.meal);
  });
  // A menü megnyitása nem függ az előzményektől vagy az aktuális oldaltól.
  document.addEventListener("touchstart",e=>{
    swipe=null;
    if(!me||e.touches.length!==1||e.target.closest?.("input,textarea,select,[contenteditable=true]"))return;
    if(!drawer.open&&document.querySelector("dialog[open]"))return;
    const {clientX:x,clientY:y}=e.touches[0];
    if(drawer.open||x<=window.innerWidth*.55)swipe={x,y,closing:!!drawer.open};
  },{passive:true,capture:true});
  document.addEventListener("touchcancel",()=>{swipe=null},{passive:true,capture:true});
  document.addEventListener("touchend",e=>{
    const start=swipe;swipe=null;
    if(!start||e.touches.length||!me||start.closing!==!!drawer.open)return;
    const dx=e.changedTouches[0].clientX-start.x,dy=e.changedTouches[0].clientY-start.y;
    if(Math.abs(dx)<55||Math.abs(dx)<1.65*Math.abs(dy))return;
    if(start.closing?dx>0:dx<0)return;
    if(e.cancelable)e.preventDefault();
    if(start.closing)drawer.close();else reveal(false);
  },{passive:false,capture:true});
  const err=e=>e.code==="permission-denied"?"Nincs írási jogosultság. Ellenőrizd az 5.0-s szabályokat vagy frissítsd az oldalt.":e.code?"Sikertelen mentés · "+e.code:e.message||"Nem sikerült menteni.";
  async function run(fn,ok="Mentve ✓"){
    if(busy)return;busy=true;msg.textContent="Mentés…";
    try{const result=await fn();msg.textContent=typeof result==="string"?result:ok}
    catch(e){msg.textContent=err(e)}finally{busy=false;draw()}
  }
  function form(title,fields,save,label="Mentés"){
    dlg.replaceChildren();const f=put(dlg,"","form");put(f,title,"h3");
    const inputs={};
    for(const [key,caption,type="text",value="",max=80] of fields){
      const l=put(f,caption,"label");
      if(type==="people"){
        inputs[key]=family.filter(x=>x!==me).map(id=>{
          const row=put(f,"","label"),e=put(row,"","input");e.type="checkbox";e.value=id;e.checked=true;put(row,name(id),"span");return e
        });continue
      }
      const e=put(l,"",Array.isArray(type)?"select":type==="long"?"textarea":"input");
      inputs[key]=e;
      if(Array.isArray(type))type.forEach(([k,v])=>e.add(new Option(v,k)));
      else if(type==="long")e.rows=5;else e.type=type;
      e.value=value;e.required=key!=="who";e.maxLength=max;
      if(type==="number"){e.min=key==="eta"?0:1;e.max=max;e.step=1}
    }
    const error=put(f,"","div","warn4"),r=bar(f);act(r,"Mégse",()=>dlg.close());
    const submit=act(r,label,()=>{},true);submit.type="submit";
    const user=me;
    f.onsubmit=async ev=>{
      ev.preventDefault();if(busy||me!==user)return;
      const data={};
      for(const [k,e] of Object.entries(inputs)){
        data[k]=Array.isArray(e)?e.filter(i=>i.checked).map(i=>i.value):e.value.trim();
        if(!data[k].length&&k!=="who"){error.textContent="Tölts ki minden mezőt és válassz címzettet.";return}
      }
      busy=true;submit.disabled=true;
      try{const result=await save(data);if(me===user){dlg.close();msg.textContent=typeof result==="string"?result:"Mentve ✓"}}
      catch(e){error.textContent=err(e)}finally{busy=false;submit.disabled=false;draw()}
    };
    dlg.showModal()
  }
  function item(t,data={}){
    return {t,name:"",detail:"",date:"",who:"",n:0,votes:{},done:false,by:me,actor:me,at:serverTimestamp(),updated:serverTimestamp(),...data}
  }
  const fixed=(id,t,data)=>setDoc(address(id),item(t,data));
  const add=(t,data)=>addDoc(ref,item(t,data));
  async function modify(x,change){
    const target=address(x.id),actor=me;
    await runTransaction(db,async tx=>{
      const a=(await tx.get(target)).data();
      if(!a||a.done)throw Error("Ez a tétel már lezárult vagy törölték.");
      tx.update(target,{...change(a),actor,updated:serverTimestamp()})
    })
  }
  function remove(p,x){if(x.by===me)act(p,"Törlés",()=>{if(confirm("Biztosan törlöd?"))run(()=>deleteDoc(address(x.id)),"Törölve.")})}
  async function push(data){
    try{
      const token=await auth.currentUser.getIdToken();
      const r=await fetch(endpoint,{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(data)});
      const x=await r.json();
      return x.quiet?"Balázs most nem kér jelzést.":x.duplicate?"Már elküldted.":!r.ok?"Értesítési hiba · "+(x.error||r.status):!x.sent?"Nincs elérhető készülék.":"Elküldve "+x.sent+" készülékre."+(x.failed||x.missing?" Néhány címzett kimaradt.":"")
    }catch{return "Az értesítés nem sikerült."}
  }
  function quick(p,code,title){
    const road=code==="road",gat=road||code==="here";
    act(p,title,()=>form(title,road?[["eta","Hány perc múlva érkezel?","number","30",720]]:gat?[]:[["ids","Kinek küldöd?","people"]],
      d=>push({status:"signal",code,minutes:Number(d.eta||0),recipients:d.ids||[family[3]]}),gat?"Küldés Balázsnak":"Küldés"))
  }
  async function chest(){
    const target=address("wallet_"+me),day=utcDay(),base=50+Math.floor(Math.random()*101);
    return runTransaction(db,async tx=>{
      const a=(await tx.get(target)).data()||{day:-1,balance:0,streak:0};
      if(a.day>=day)throw Error("Ma már kinyitottad a ládát.");
      const streak=a.day===day-1?a.streak+1:1,amount=base+(streak%7===0?150:0);
      tx.set(target,{t:"wallet",day,streak,balance:a.balance+amount,last:"",updated:serverTimestamp()});
      return "🎁 +"+amount+" Kajacoin · "+streak+" nap zsinórban!"
    })
  }
  async function buy(k,detail=""){
    const target=address("wallet_"+me),ticket=doc(ref),n=prizes[k][1],cosmetic=["gold","title"].includes(k);
    if(cosmetic&&owns(me,k))throw Error("Már a tiéd.");
    const receipt=item("reward",{name:k,n,detail});
    await runTransaction(db,async tx=>{
      const w=(await tx.get(target)).data();
      if(!w||w.balance<n)throw Error("Kevés a Kajacoinod.");
      tx.update(target,{balance:w.balance-n,last:ticket.id,updated:serverTimestamp()});tx.set(ticket,receipt)
    });
    return cosmetic?"Feloldva! A profilodon láthatod.":"Beváltva. "+await push({status:"reward",orderId:ticket.id})
  }
  function shop(){
    const w=wallet(),p=panel("🪙 "+w.balance+" Kajacoin","Csak játékpénz · napi 50–150 érme, minden 7. egymást követő napon +150. Új nap éjfélkor UTC szerint.");
    act(bar(p),w.day===utcDay()?"Kinyitva · "+w.streak+" nap":"🎁 Napi láda",()=>run(chest),true).disabled=w.day>=utcDay();
    for(const x of open("reward").filter(x=>!["gold","title"].includes(x.name))){
      const c=panel(prizes[x.name]?.[0],name(x.by)+" várja a jutalmát");
      if(x.by!==me)act(bar(c),"Teljesítettem",()=>run(async()=>{await modify(x,()=>({done:true}));return "Teljesítve. "+await push({status:"reward",orderId:x.id})}))
    }
    for(const [k,[label,n]] of Object.entries(prizes)){
      const taken=["gold","title"].includes(k)&&owns(me,k);
      const c=panel(label,n+" Kajacoin");
      act(bar(c),taken?"Már a tiéd":w.balance<n?"Még "+(n-w.balance)+" érme kell":"Beváltom",()=>{
        if(k==="title")form(label,[["title","Új cím","text","",32]],d=>buy(k,d.title),"Beváltom · "+n);
        else if(confirm(label+" · "+n+" érméért?"))run(()=>buy(k))
      }).disabled=!!taken||w.balance<n
    }
    all("reward").filter(x=>x.done).slice(0,5).forEach(x=>panel("✓ "+prizes[x.name][0],name(x.actor)+" teljesítette · "+name(x.by)))
  }
  const people=family.map(id=>[id,name(id)]);
  function list(task=false){
    const t=task?"task":scope;
    const r=bar(body);
    if(!task){
      for(const [k,s] of [["home","Otthon"],["gat","Gát utca"]])act(r,s,()=>{scope=k;draw()},scope===k);
      quick(bar(body),"shop","🛒 Elindultam a boltba, kell valami?")
    }
    const fields=task?[["name","Feladat"],["date","Határidő","date",today()],["who","Felelős",[["","Bárki vállalhatja"],...people]]]:[["name","Mi fogyott el?"],["detail","Mennyiség","text","1 db",50]];
    act(bar(body),task?"＋ Feladat":"＋ Tétel",()=>form(task?"Új családi feladat":"Bevásárlólista",fields,d=>add(t,d)),true);
    if(!open(t).length)panel(task?"Nincs nyitott feladat.":"A lista üres.");
    for(const x of open(t).sort((a,b)=>a.date.localeCompare(b.date))){
      const p=panel(x.name+(task?"":" · "+x.detail),name(x.by)+(task?" adta fel · "+x.date+" · "+name(x.who):" kéri"));
      if(task&&x.date<today())put(p,"Lejárt a határidő","small","warn4");
      const b=bar(p);
      if(task&&(!x.who||x.who===me))act(b,x.who?"Átadom":"Vállalom",()=>run(()=>modify(x,a=>{
        if(a.who!==x.who)throw Error("Időközben változott a felelős.");
        return {who:a.who?"":me}
      })));
      if(!task||x.who===me)act(b,task?"Kész · +40 XP":"Megvettem · +15 XP",()=>run(()=>modify(x,()=>({done:true}))),true);
      remove(b,x)
    }
    const past=all(t).filter(x=>x.done).slice(0,8);
    if(past.length){put(body,"Legutóbb teljesítve","h3");for(const x of past)panel("✓ "+x.name,name(x.actor)+" · "+dayText(dayOf(msOf(x.updated))))}
  }
  function plans(t){
    const menu=t==="menu",ride=t==="ride",movie=t==="movie",poll=menu||movie;
    const fields=[["name",menu?"Étel":ride?"Útvonal":movie?"Film":"Esemény",ride?[["Budapest → Sárospatak","Budapest → Sárospatak"],["Sárospatak → Budapest","Sárospatak → Budapest"]]: "text",ride?"Budapest → Sárospatak":""],
      ["date","Nap","date",dayText(dayOf(Date.now())+1)]];
    if(!menu)fields.push(["detail","Kezdés","time","18:00"]);
    const title={menu:"Ételjavaslat",ride:"Utazás",movie:"Filmötlet",harvest:"Szüreti program"}[t];
    act(bar(body),"＋ "+title,()=>form(title,fields,d=>add(t,d)),true);
    const entries=open(t).sort((a,b)=>(a.date+a.detail).localeCompare(b.date+b.detail));
    if(menu){
      const monday=dayOf(Date.now())-(dayOf(Date.now())+3)%7+weekShift*7;
      const r=bar(body);act(r,"‹ Előző",()=>{weekShift--;draw()});act(r,"Ma",()=>{weekShift=0;draw()});act(r,"Következő ›",()=>{weekShift++;draw()});
      for(let i=0;i<7;i++){
        const d=dayText(monday+i);put(body,["Hétfő","Kedd","Szerda","Csütörtök","Péntek","Szombat","Vasárnap"][i]+" · "+d,"h3");
        const items=entries.filter(x=>x.date===d);
        if(!items.length)act(bar(body),"＋ Javaslat",()=>form(title,[fields[0]],v=>add(t,{...v,date:d})));
        items.sort((a,b)=>votes(b).length-votes(a).length).forEach(card)
      }
    }else{
      if(!entries.length)panel("Még nincs bejegyzés.");
      entries.forEach(card)
    }
    function votes(x){return family.filter(id=>x.votes[id])}
    function card(x){
      const p=panel(x.name,x.date+" "+x.detail+" · "+name(x.by));
      put(p,(poll?"Szavazatok":"Jelentkezők")+" ("+votes(x).length+") "+votes(x).map(name).join(", "));
      const b=bar(p);
      act(b,x.votes[me]?"Visszavonom":poll?"Szavazok":"Megyek",()=>run(()=>modify(x,a=>({votes:{...a.votes,[me]:!a.votes[me]}}))),!x.votes[me]);
      remove(b,x)
    }
  }
  let weekShift=0;
  function book(wine){
    const t=wine?"wine":"recipe",title=wine?"Új bor":"Új recept";
    act(bar(body),"＋ "+title,()=>form(title,wine?[["name","Címke / bornév"],["detail","Évjárat"],["n","Palackok","number","1",9999]]:[["name","Recept neve"],["detail","Hozzávalók és elkészítés","long","",1500]],d=>add(t,wine?{...d,n:Number(d.n)}:d)),true);
    for(const x of open(t)){
      const p=panel(x.name+(wine?" · "+x.detail:""),name(x.by));
      if(!wine)put(p,x.detail);else put(p,x.n+" palack");
      const b=bar(p);
      if(wine)for(const d of [-1,1])act(b,d>0?"＋ 1":"− 1",()=>run(()=>modify(x,a=>({n:a.n+d})))).disabled=x.n+d<0||x.n+d>9999;
      remove(b,x)
    }
  }
  function calendar(){
    const b=bar(body);
    for(const s of ["Szüret","Utazás","Filmest","Heti menü"])act(b,s,()=>go(s));
    const own=findHub("birthday_"+me);
    act(bar(body),"🎂 Születésnapom",()=>form("Évszám nélkül mentjük",[["date","Hónap és nap · az évet figyelmen kívül hagyjuk","date","2000-"+(own?.date||"01-01")]],d=>fixed("birthday_"+me,"birthday",{date:d.date.slice(5)})));
    for(const x of all("birthday").sort((a,b)=>a.date.localeCompare(b.date))){
      const p=panel("🎂 "+name(x.by),x.date.replace("-",". ")+".");remove(p,x)
    }
    put(body,"Következő programok","h3");
    const events=records.filter(x=>["harvest","ride","movie","menu","task"].includes(x.t)&&!x.done&&x.date>=today())
      .concat(entries("care").filter(x=>x.date>=today()).map(x=>({date:x.date,name:(x.animal==="dog"?"Labrador":"Cica")+" · "+x.text,detail:""})))
      .concat(stays.filter(x=>x.state==="approved"&&dayText(x.end)>=today()).map(x=>({date:dayText(x.start),name:"Gát utca · "+(x.people||[x.guest]).map(name).join(", "),detail:x.time})));
    if(!events.length)panel("Nincs közelgő program.");
    for(const e of events.sort((a,b)=>(a.date+a.detail).localeCompare(b.date+b.detail)))panel(e.name,e.date+" "+e.detail)
  }
  function gate(){
    const key=findHub("key"),q=findHub("quiet"),muted=q&&q.date>=today();
    if(muted)panel("🔴 Balázs most nem kér érkezési jelzést",q.date+" nap végéig · "+q.name);
    const b=bar(body);
    if(me!==family[3]){
      quick(b,"road","🚗 Úton vagyok!");quick(b,"here","📍 Megérkeztem!")
    }else if(muted)act(b,"Jelzések vissza",()=>run(()=>deleteDoc(address("quiet"))));
    else act(b,"🔴 Ne zavarj",()=>form("Érkezési jelzések szüneteltetése",[["name","Üzenet","text","Tanulok"],["date","Eddig a napig","date",today()]],d=>fixed("quiet","quiet",d)));
    act(b,"🔑 Pótkulcs · "+(key?name(key.who):"nincs megadva"),()=>form("Kinél van a pótkulcs?",[["who","Családtag",people,key?.who||me]],d=>fixed("key","key",d)));
    act(b,"🧻 Mi fogyott el?",()=>{scope="gat";go("Bevásárlás")});
    const sorted=rows.slice(0,3).sort((a,b)=>b.count[5]-a.count[5]);
    const p=put(body,"","details");put(p,"📊 Lezárult látogatások","summary");
    for(const x of sorted)put(p,(x.count[5]&&x.count[5]===sorted[0].count[5]?"🏆 ":"")+name(x.id)+" · "+x.count[5]+" látogatás · "+x.count[1]+" éj")
  }
  const socialRef=collection(db,"familySocial"),socialDoc=id=>doc(socialRef,id);
  let stream=[],stopStream,animal="dog",onlyNew=false,seen5=new Set(),online5=true;
  const stamp=t=>new Date(t).toLocaleString("hu-HU",{timeZone:"Europe/Budapest",month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"});
  const entries=k=>stream.filter(x=>x.kind===k);
  function fresh5(kind,fields){
    return {kind,by:me,actor:me,at:serverTimestamp(),updated:serverTimestamp(),text:"",photo:"",date:"",animal:"",options:[],votes:{},readers:{},pin:false,closed:false,...fields}
  }
  function change5(x,op,v){
    const target=socialDoc(x.id),uid=me;
    return runTransaction(db,async tx=>{
      const a=(await tx.get(target)).data();
      if(!a||a.closed)throw Error("Ez a bejegyzés már nem módosítható.");
      if(op==="read"){tx.update(target,{readers:{...a.readers,[uid]:true}});return}
      const change=op==="vote"?{votes:{...a.votes,[uid]:v}}:op==="pin"?{pin:!a.pin}:{closed:true};
      tx.update(target,{...change,updated:serverTimestamp(),actor:uid})
    })
  }
  function erase5(p,x){
    if(x.by===me)act(p,"Törlés",()=>{if(confirm("Törlöd a család minden tagjánál?"))run(()=>deleteDoc(socialDoc(x.id)),"Törölve.")})
  }
  async function compress5(file){
    const u=URL.createObjectURL(file);
    try{
      const img=new Image();img.src=u;await img.decode();
      const c=document.createElement("canvas");
      for(const size of [960,720,540,360,240]){
        const scale=Math.min(1,size/Math.max(img.naturalWidth,img.naturalHeight));
        c.width=Math.max(1,Math.round(img.naturalWidth*scale));c.height=Math.max(1,Math.round(img.naturalHeight*scale));
        c.getContext("2d").drawImage(img,0,0,c.width,c.height);
        const pic=c.toDataURL("image/jpeg",.74);if(pic.length<=90000)return pic;
      }
    }finally{URL.revokeObjectURL(u)}
    throw Error("Válassz kisebb képet.")
  }
  function postForm(){
    const uid=me;
    form("Új üzenet",[["text","Üzenet a családnak","long","",1200]],async d=>{
      const photo=file.files?.[0]?await compress5(file.files[0]):"";
      if(me!==uid)throw Error("A fiók megváltozott.");
      await addDoc(socialRef,fresh5("post",{...d,photo}))
    },"Közzététel");
    const f=dlg.firstChild,label=put(f,"Fénykép (opcionális)","label"),file=put(label,"","input");
    file.type="file";file.accept="image/*";f.insertBefore(label,f.children[2])
  }
  function wall(){
    act(bar(body),"＋ Új üzenet",postForm,true);
    const posts=entries("post").sort((a,b)=>Number(b.pin)-Number(a.pin)||msOf(b.at)-msOf(a.at));
    if(!posts.length)panel("Itt indul a beszélgetés","Írj a családnak, vagy ossz meg egy fényképet.");
    for(const x of posts){
      const p=panel((x.pin?"📌 ":"")+name(x.by),stamp(msOf(x.at)));
      put(p,x.text,"p");
      if(x.photo){const img=put(p,"","img");img.alt="Csatolt fénykép";img.loading="lazy";img.src=x.photo}
      const r=bar(p);
      for(const emoji of ["❤️","👍","😂"]){
        const mine=x.votes[me]===emoji;
        act(r,emoji+" "+Object.values(x.votes).filter(v=>v===emoji).length,()=>run(()=>change5(x,"vote",mine?"":emoji)),mine)
      }
      const readers=family.filter(id=>x.readers[id]&&id!==x.by).map(name);
      put(p,readers.length?"Olvasta: "+readers.join(", "):"Még nincs olvasási visszajelzés.","small");
      if(x.by===me)act(r,x.pin?"Kitűzés levétele":"Kitűzés",()=>run(()=>change5(x,"pin")));
      else if(!x.readers[me])act(r,"Elolvastam",()=>run(()=>change5(x,"read")));
      erase5(r,x)
    }
  }
  function pollForm(){
    form("Új szavazás",[["text","Kérdés","text","",150],["answers","2–4 válasz, soronként egy","long","Igen\nNem",250]],d=>{
      const options=d.answers.split("\n").map(v=>v.trim()).filter(Boolean);
      if(options.length<2||options.length>4||options.some(v=>v.length>60)||new Set(options).size!==options.length)throw Error("Adj meg 2–4 különböző, legfeljebb 60 karakteres választ.");
      return addDoc(socialRef,fresh5("poll",{text:d.text,options}))
    },"Szavazás indítása")
  }
  function polls(){
    act(bar(body),"＋ Új szavazás",pollForm,true);
    put(body,"A szavazatok névvel láthatók. Lezárásig módosíthatod a választásodat.","small");
    const list=entries("poll").sort((a,b)=>Number(a.closed)-Number(b.closed));
    if(!list.length)panel("Még nincs szavazás","Döntsetek közösen például a hétvégi programról.");
    for(const x of list){
      const total=Object.keys(x.votes).length;
      const p=panel(x.text,name(x.by)+" · "+(x.closed?"Lezárva":"Nyitva")+" · "+total+"/"+family.length+" szavazat");
      x.options.forEach((v,i)=>{
        const ids=family.filter(id=>x.votes[id]===i),mine=x.votes[me]===i;
        const b=act(p,(mine?"✓ ":"")+v+" · "+ids.length,()=>run(()=>change5(x,"vote",i)),mine);
        b.disabled=x.closed;b.style.width="100%";b.style.marginTop="12px";
        meter(p,ids.length,total||1);if(ids.length)put(p,ids.map(name).join(", "),"small")
      });
      const r=bar(p);
      if(!x.closed&&x.by===me)act(r,"Lezárás",()=>{if(confirm("Lezárod a szavazást?"))run(()=>change5(x,"close"))});
      erase5(r,x)
    }
  }
  function meter(p,n,total){const t=put(p,"","div","meter50");put(t).style.width=Math.min(100,n*100/total)+"%"}
  function care(){
    const r=bar(body);
    for(const [k,l] of [["dog","Labrador"],["cat","Cica"],["play","Virtuális társ"]])act(r,l,()=>{animal=k;draw()},animal===k);
    if(animal==="play"){buddy();return}
    const dog=animal==="dog",items=entries("care").filter(x=>x.animal===animal),kind=animal;
    const h=panel(dog?"Zsemleszínű labrador":"Cica","Közös gondozási napló");
    h.prepend(face(kind));
    for(const text of ["Etetés",dog?"Séta":"Alomtakarítás","Friss víz"]){
      const x=items.find(a=>a.text===text&&a.date<=today());
      const box=panel(text,x?name(x.by)+" · "+stamp(msOf(x.at)):"Még nincs bejegyzés.");
      act(bar(box),"✓ Most végeztem",()=>{if(confirm(text+" rögzítése most?"))run(()=>addDoc(socialRef,fresh5("care",{animal:kind,date:today(),text})))})
    }
    act(bar(body),"＋ Oltás, állatorvos vagy jegyzet",()=>form("Naplóbejegyzés",[["date","Dátum","date",today()],["text","Esemény","long","",300]],d=>addDoc(socialRef,fresh5("care",{animal:kind,...d}))),true);
    for(const future of [true,false]){
      put(body,future?"Közelgő időpontok":"Napló","h3");
      const data=items.filter(x=>(x.date>today())===future).sort((a,b)=>(future?1:-1)*a.date.localeCompare(b.date));
      if(!data.length)put(body,"Nincs bejegyzés.","small");
      for(const x of data){const p=panel(x.text,x.date+" · "+name(x.by)+" · rögzítve "+stamp(msOf(x.at)));erase5(bar(p),x)}
    }
  }
  function buddy(){
    const pet=findHub("pet_"+me),icon=pet?.name||"🐣",logs=entries("play").filter(x=>x.by===me),xp=logs.length*10;
    const level=1+Math.floor(xp/50),stage=level>=7?"Őrző":level>=3?"Kalandor":"Kölyök";
    const p=panel((pet?.detail||"Kis társam")+" · "+stage,level+". szint · "+xp+" pont");
    const pic=put(p,"","div","buddy50");pic.style.fontSize=Math.min(110,62+level*5)+"px";
    if(icon==="🐶"||icon==="🐱")pic.append(face(icon==="🐶"?"dog":"cat"));else pic.textContent=icon;
    if(level>=3)put(pic,level>=7?"👑":"⭐","span");
    meter(p,xp%50,50);put(p,(50-xp%50)+" pont a következő szintig. A társad a 3. és 7. szinten átalakul.","small");
    act(bar(p),"Név és állat",()=>form("Virtuális társ",[["detail","Becenév","text",pet?.detail||"",24],["name","Állat",["🐣","🐶","🐱","🐼","🦊","🐉"].map(v=>[v,v==="🐶"?"Zsemleszínű labrador":v]),icon]],d=>fixed("pet_"+me,"pet",d)));
    const b=panel("Mai gondoskodás","Mindegyikért naponta egyszer 10 pont jár.");
    for(const [text,label] of [["feed","Etetés"],["game","Játék"],["hug","Simogatás"]]){
      const date=today(),done=logs.some(x=>x.date===date&&x.text===text);
      act(bar(b),label+(done?" ✓":" +10"),()=>run(()=>setDoc(socialDoc(me+"_"+date+"_"+text),fresh5("play",{text,date})),"+10 pont a társadnak!"),!done).disabled=done
    }
  }
  function feed5(){
    const out=[];
    function addEvent(key,t,label,to,pet){
      if(t)out.push({key:key+"-"+t,t,label,to,pet})
    }
    for(const x of stream){
      if(x.kind==="play")continue;
      const to={post:"Üzenőfal",poll:"Parlament",care:"Kedvencek"}[x.kind];
      if(!to)continue;
      const what=x.kind==="care"?(x.animal==="dog"?"Labrador":"Cica")+" · "+x.date:x.kind==="poll"?(x.closed?"Lezárt szavazás":"Szavazás"):"Üzenőfal";
      addEvent(x.id,msOf(x.updated),name(x.actor)+" · "+what+" · "+x.text.slice(0,95),to,x.animal);
      if(x.kind==="care"&&x.date===today()&&msOf(x.at)&&dayOf(msOf(x.at))<dayOf(Date.now()))addEvent("due"+x.id,dayOf(Date.now())*dayMs-3600000,"Mai program · "+x.text,to,x.animal)
    }
    const dest={task:"Feladatok",home:"Bevásárlás",gat:"Bevásárlás",movie:"Filmest",ride:"Utazás",menu:"Heti menü",harvest:"Szüret",reward:"Jutalmak",recipe:"Receptek"};
    for(const x of records)if(dest[x.t])addEvent(x.id,msOf(x.updated),name(x.actor)+" · "+dest[x.t]+" · "+(x.done?"✓ ":"")+x.name,dest[x.t]);
    for(const x of ordersData)addEvent("order"+x.id,msOf(x.changedAt||x.createdAt),x.food+" · "+labels[x.status],"Étkezés");
    for(const x of stays)addEvent("gat"+x.id,msOf(x.updated),"Gát utca · "+dayText(x.start)+" · "+({pending:"Kérés",approved:"Elfogadva",cancelled:"Lemondva",proposed:"Új időpont",rejected:"Elutasítva"}[x.state]||x.state),"Gát utca");
    return out.sort((a,b)=>b.t-a.t)
  }
  function mark5(list){
    for(const e of list)seen5.add(e.key);
    try{localStorage.setItem("seen50:"+me,JSON.stringify([...seen5].slice(-3000)))}catch{msg.textContent="Az olvasottság csak most marad meg."}
  }
  function inbox(){
    const list=feed5(),b=bar(body);
    act(b,onlyNew?"Összes":"Csak olvasatlan",()=>{onlyNew=!onlyNew;draw()});
    act(b,"Mind olvasott",()=>{mark5(list);draw()});
    const shown=list.filter(e=>!onlyNew||!seen5.has(e.key));
    if(!shown.length)panel("Nincs új értesítés","Itt jelennek meg a családi változások.");
    for(const e of shown){
      const a=act(body,"",()=>{mark5([e]);if(e.pet)animal=e.pet;go(e.to,e.to==="Étkezés"?"dad":"order")});
      a.className="event50";put(a,(seen5.has(e.key)?"":"● ")+stamp(e.t),"small");put(a,e.label,"div")
    }
  }
  const dock=put(document.body,"","div","dock50");dock.id="familyDock51";dock.hidden=true;dock.setAttribute("role","navigation");dock.setAttribute("aria-label","Gyorsmenü");
  const shortcuts=[];
  for(const [to,label,path] of [
    ["Kezdőlap","Kezdőlap","M3 10L12 3L21 10V21H15V14H9V21H3Z"],
    ["Üzenőfal","Üzenőfal","M3 4H21V17H10L4 21V17H3ZM7 9H17M7 13H13"],
    ["Kedvencek","Kedvencek","M12 11C9 11 4 17 6 20Q7 22 12 20Q17 22 18 20C20 17 15 11 12 11ZM5 9a1.6 2 0 1 1-3 0a1.6 2 0 1 1 3 0M11 5a1.6 2 0 1 1-3 0a1.6 2 0 1 1 3 0M17 5a1.6 2 0 1 1-3 0a1.6 2 0 1 1 3 0M22 9a1.6 2 0 1 1-3 0a1.6 2 0 1 1 3 0"],
    ["Parlament","Szavazás","M5 4H19V15H5ZM9 9L11 11L15 7M5 12L2 17V21H22V17L19 12"],
    ["Értesítések","Értesítések","M4 17Q6 14 6 10A6 6 0 0 1 18 10Q18 14 20 17ZM10 20Q12 23 14 20"]
  ]){
    const b=act(dock,"",()=>{if(to==="Kedvencek")animal="dog";if(page===to){draw();root.scrollIntoView()}else go(to)});
    b.innerHTML='<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+path+'"/></svg>';
    put(b,label,"span");shortcuts.push([to,b])
  }
  const dot=put(shortcuts[4][1],"","b");
  function paintDock(){
    for(const [to,b] of shortcuts)b.setAttribute("aria-current",page===to?"page":"false");
    const count=feed5().filter(e=>!seen5.has(e.key)).length;
    dot.hidden=!count;dot.textContent=count>99?"99+":String(count)
  }

  function quests(){
    const p=rows.find(x=>x.id===me);if(!p)return;
    act(bar(body),"🐾 Virtuális társam",()=>{animal="play";go("Kedvencek")},true);
    panel(p.level>=50?"💎 Presztízs · családi legenda":"💎 Presztízs a 50. szinten","Különleges keret és cím · "+p.level+"/50");
    for(const i of [0,8]){
      const box=panel("Heti verseny · "+skills[i][1],"Hétfőtől vasárnapig");
      const rank=[...rows].sort((a,b)=>b.week[i]-a.week[i]);
      for(const r of rank)put(box,(r.week[i]&&r.week[i]===rank[0].week[i]?"🏅 ":"")+name(r.id)+" · "+r.week[i])
    }
    panel("❄️ Téli segítő · "+(p.winter?"✓":"0/1"),"Decemberben intézz egy bevásárlást vagy feladatot.");
    panel("🎂 Szülinapi hős · "+(p.bday?"✓":"0/1"),"A születésnapodon teljesíts egy feladatot vagy bevásárlást.");
    act(bar(body),"Feladatok",()=>go("Feladatok"))
  }
  function wrap(){
    const b=bar(body);act(b,"‹",()=>{year--;draw()});put(b,String(year),"strong");act(b,"›",()=>{year++;draw()}).disabled=year>=Number(today().slice(0,4));
    const inYear=d=>Number(dayText(d).slice(0,4))===year;
    const mine=ordersData.filter(x=>x.status==="ready"&&msOf(x.changedAt||x.createdAt)&&inYear(dayOf(msOf(x.changedAt||x.createdAt))));
    const freq=new Map();
    for(const x of mine.filter(x=>x.createdBy===me))freq.set(x.food,(freq.get(x.food)||0)+1);
    const top=[...freq].sort((a,b)=>b[1]-a[1])[0];
    panel("🍽️ "+name(me)+" éve",mine.filter(x=>x.changedBy===me).length+" elkészített rendelés · "+mine.filter(x=>x.createdBy===me).length+" saját teljesült rendelés");
    if(top)panel("❤️ "+top[0],top[1]+" alkalommal kérted");
    const visits=stays.filter(x=>x.state==="approved"&&x.end<dayOf(Date.now())&&(me===family[3]||x.people.includes(me)));
    const nights=new Set();for(const x of visits)for(let d=x.start;d<x.end;d++)if(inYear(d))nights.add(d);
    panel("🏠 Gát utca",visits.filter(x=>inYear(x.start)).length+" látogatás · "+nights.size+" éjszaka"+(me===family[3]?" vendégekkel":""));
    panel("🤝 Segítség",records.filter(x=>x.done&&x.actor===me&&["task","home","gat"].includes(x.t)&&inYear(dayOf(msOf(x.updated)))).length+" teljesített tétel")
  }
  function home(){
    const p=rows.find(x=>x.id===me),w=wallet();
    const hero=put(body,"","div","hero4");
    if(look==="dog"||look==="cat")hero.append(face(look));
    put(hero,"Szia, "+name(me)+"!","strong");
    if(p){
      put(hero,"LVL "+p.level+"   ·   Ma +"+p.today.reduce((a,n,i)=>a+n*skills[i][2],0)+" XP   ·   🪙 "+w.balance);
      put(put(hero,"","div","track4")).style.width=p.xp%1000/10+"%";
      put(hero,(1000-p.xp%1000)+" XP a következő szintig","small")
    }
    const r=bar(hero);act(r,"Profil",()=>$("levelButton").click()).disabled=!p;
    act(r,w.day>=utcDay()?"🎁 Bolt":"🎁 Napi láda",()=>go("Jutalmak"));
    const latest=entries("post").sort((a,b)=>Number(b.pin)-Number(a.pin)||msOf(b.at)-msOf(a.at))[0];
    const flash=act(body,"",()=>go("Üzenőfal"));flash.className="event50";
    put(flash,latest?(latest.pin?"📌 ":"")+name(latest.by)+" · Üzenőfal":"Üzenőfal","small");
    put(flash,latest?latest.text.slice(0,100)+(latest.text.length>100?"…":""):"Írj a családnak  →","strong");
    put(body,"Mindennapok","h3");
    const grid=put(body,"","div","tiles4");
    const tiles=[
      ["🍳","Étkezés",ordersData.filter(x=>["pending","accepted"].includes(x.status)).length+" aktív rendelés","#ffe4cb"],
      ["🏠","Gát utca",stays.filter(x=>x.end>=dayOf(Date.now())&&x.state==="approved").length+" foglalás","#e6e2fc"],
      ["🛒","Bevásárlás",open("home").length+open("gat").length+" hiányzó tétel","#dcefe1"],
      ["🗓️","Családi naptár","Programok és szülinapok","#ffebc1"],
      ["🐾","Kedvencek",entries("care").filter(x=>x.date===today()).length+" mai bejegyzés"],
      ["🗳️","Parlament",entries("poll").filter(x=>!x.closed).length+" nyitott kérdés"],
      ["📌","Feladatok",open("task").length+" teendő","#ffdeda"],
      ["🏆","Küldetések","Heti versenyek","#daecf8"],
      ["🎁","Jutalmak",w.balance+" Kajacoin","#fce9ba"],
      ["🥗","Heti menü","Javaslat és szavazás","#e0efcf"]
    ];
    for(const [icon,s,hint,color] of tiles){
      const b=act(grid,"",()=>go(s));if(color)b.style.background=color;put(b,icon,"div","emoji4");put(b,s,"strong");put(b,hint,"small")
    }
    put(body,"További lehetőségek","h3");
    const links=put(body,"","div","tiles4 more43");
    for(const s of ["🚙 Utazás","🎬 Filmest","📖 Receptek","🍇 Szüret","🍷 Borok","✨ Évem","🔔 Jelzések","⚙️ Fiók"]){
      const [icon,dest]=s.split(" "),b=act(links,"",()=>go(dest));put(b,icon,"div","emoji4");put(b,dest,"strong");
    }
    put(body,"Családi események","h3");
    const events=records.filter(x=>["home","gat","task","menu","movie","reward","ride","harvest","recipe"].includes(x.t)).map(x=>[msOf(x.updated),name(x.actor)+" · "+(x.done?"✓ ":"")+(x.t==="reward"?prizes[x.name]?.[0]:x.name)]);
    for(const o of ordersData)events.push([msOf(o.changedAt||o.createdAt),o.food+" · "+labels[o.status]]);
    for(const [time,s] of events.filter(x=>x[0]).sort((a,b)=>b[0]-a[0]).slice(0,5))panel(s,new Date(time).toLocaleString("hu-HU",{timeZone:"Europe/Budapest",month:"short",day:"numeric",hour:"2-digit",minute:"2-digit"}))
  }
  function draw(){
    if(!me)return;
    paintDock();
    for(const [b,d] of links5){b.setAttribute("aria-current",page===d?"page":"false");if(d==="Profil")b.disabled=$("levelButton").hidden}
    const legacy=["Étkezés","Gát utca","Fiók"].includes(page);
    $("logoutButton").hidden=page!=="Fiók";
    $("welcome").hidden=page!=="Fiók";
    nav.hidden=page!=="Étkezés";
    tab(page==="Étkezés"?meal:page==="Gát utca"?"gat":"none");
    $("appView").classList.toggle("hubPage",!legacy);
    for(const e of [pushButton,dinnerButton]){const show=e===pushButton?page==="Fiók":page==="Étkezés";e.hidden=!show;e.style.display=show?"block":"none"}
    body.replaceChildren();
    if(!online5)panel("A közös funkciók nem érhetők el","Ellenőrizd a kapcsolatot és az 5.0-s Firestore-szabályokat.");
    if(page==="Kezdőlap"){home();return}
    const b=bar(body);act(b,"‹ Főoldal",()=>go("Kezdőlap"));put(b,page==="Parlament"?"Családi parlament":page,"strong");
    if(legacy){if(page==="Gát utca")gate();return}
    const pages={"Üzenőfal":wall,"Parlament":polls,"Kedvencek":care,"Értesítések":inbox,"Bevásárlás":()=>list(),"Feladatok":()=>list(true),"Családi naptár":calendar,"Heti menü":()=>plans("menu"),"Filmest":()=>plans("movie"),"Utazás":()=>plans("ride"),"Szüret":()=>plans("harvest"),"Receptek":()=>book(false),"Borok":()=>book(true),"Küldetések":quests,"Jutalmak":shop,"Évem":wrap,"Jelzések":()=>{
      for(const [code,label] of [["call","📞 Hívj fel!"],["go","🚙 Indulunk!"],["home","🏡 Hazaértem!"]])quick(bar(body),code,label)
    }};
    pages[page]?.()
  }
  let lastUTC=today();
  function checkDay(){if(lastUTC!==today()){lastUTC=today();draw()}}
  document.addEventListener("visibilitychange",checkDay);setInterval(checkDay,60000);
  for(const id of ["order","dad"])$(id+"Tab").onclick=()=>go("Étkezés",id);
  return {
    account(){go("Fiók")},
    feed(a,v,p){ordersData=a;stays=v;rows=p;draw()},
    session(user){
      dock.hidden=!user;
      off?.();off=null;records=[];rows=[];ordersData=[];stays=[];page="Kezdőlap";weekShift=0;me=user?.uid;msg.textContent="";body.replaceChildren();if(dlg.open)dlg.close();
      if(drawer.open)drawer.close();
      stopStream?.();stopStream=null;stream=[];onlyNew=false;animal="dog";online5=true;seen5=new Set();
      if(me)try{seen5=new Set(JSON.parse(localStorage.getItem("seen50:"+me)||"[]"))}catch{}
      swipe=null;meal="order";depth=0;sessionKey=Date.now()+"-"+Math.random();
      if(me)markRoute(false);
      if(!me){delete document.documentElement.dataset.look;return}
      try{applyLook(localStorage.getItem("familyLook:"+me))}catch{applyLook("light")}
      draw();
      const key=sessionKey;
      stopStream=onSnapshot(socialRef,{includeMetadataChanges:true},snap=>{
        if(key!==sessionKey||snap.metadata?.hasPendingWrites)return;
        stream=snap.docs.map(d=>({...d.data(),id:d.id})).sort((a,b)=>msOf(b.updated)-msOf(a.updated));
        online5=true;draw()
      },()=>{if(key===sessionKey){online5=false;draw()}});
      off=onSnapshot(ref,{includeMetadataChanges:true},snap=>{
        if(snap.metadata?.hasPendingWrites||me!==user.uid)return;
        records=snap.docs.map(d=>({...d.data(),id:d.id})).sort((a,b)=>msOf(b.updated)-msOf(a.updated));
        game.refresh();draw()
      },()=>{msg.textContent="A közös adatok nem elérhetők. Ellenőrizd a 5.0-s szabályokat."})
    }
  }
}

const game=setupGame();
const syncGat=setupGat();
const hub=setupHub();

onAuthStateChanged(auth,user => {
  game.session(user);
  syncGat(user);
  stopOrders?.();
  stopOrders = null;
  $("loginView").hidden = !!user;
  $("appView").hidden = !user;
  $("ordersList").replaceChildren();
  $("password").value = "";
  $("myStatus").textContent = $("loginMessage").textContent = notice.textContent = "";
  $("welcome").textContent = user ? "Szia! "+user.email+" ❤️" : "";
  activeDialog?.close();
  known.clear();
  if (user) known.set(user.uid,user.email);
  dinnerButton.hidden = !user;
  dinnerButton.style.display = user ? "block" : "none";
  pushButton.hidden = !user;
  showPush(false);
  hub.session(user);
  if (!user) return;
  stopOrders = onSnapshot(query(orders,orderBy("createdAt","desc")),{includeMetadataChanges:true},s=>{render(s);game.orders(s)},()=>{
    $("ordersList").textContent = "Nem sikerült betölteni a rendeléseket. Ellenőrizd a jogosultságokat!";
  });
  try {
    if (localStorage.getItem("ehesPushUser") === user.uid) void enablePush(false);
  } catch { notice.textContent = "A böngésző nem engedi a helyi adattárolást."; }
});
