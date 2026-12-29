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
  for (const id of ["order","dad"]) {
    $(id+"View").hidden = id !== which;
    $(id+"Tab").classList.toggle("active", id === which);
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
      tx.update(ref,{status,changedBy:user.uid,changedAt:serverTimestamp()});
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
    line("p","Rendelő: "+(o.createdByEmail || "Családtag"),"muted");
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

onAuthStateChanged(auth,user => {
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
  if (!user) return;
  stopOrders = onSnapshot(query(orders,orderBy("createdAt","desc")),render,()=>{
    $("ordersList").textContent = "Nem sikerült betölteni a rendeléseket. Ellenőrizd a jogosultságokat!";
  });
  try {
    if (localStorage.getItem("ehesPushUser") === user.uid) void enablePush(false);
  } catch { notice.textContent = "A böngésző nem engedi a helyi adattárolást."; }
});
