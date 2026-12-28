import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";

import {
getAuth,
signInWithEmailAndPassword,
onAuthStateChanged,
signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

import {
getFirestore,
collection,
addDoc,
onSnapshot,
doc,
updateDoc,
query,
orderBy,
serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

import { firebaseConfig } from "./firebase-config.js";

const foods = [
["🍳","Rántotta"],
["🥞","Palacsinta"],
["🍕","Pizza"],
["🍔","Hamburger"],
["🥪","Szendvics"],
["🍝","Tészta"],
["🥓","Sült bacon"],
["🍗","Rántott hús"]
];

let selected = "Rántotta";
let currentUser = null;
let unsubscribeOrders = null;

const $ = id => document.getElementById(id);

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);
const ordersRef = collection(db, "orders");

// Ételválasztó
foods.forEach(([emoji, name]) => {
const b = document.createElement("button");
b.className = "food" + (name === selected ? " selected" : "");
b.innerHTML = `<span>${emoji}</span>${name}`;

b.onclick = () => {
selected = name;
document.querySelectorAll(".food").forEach(x =>
x.classList.remove("selected")
);
b.classList.add("selected");
$("customFood").value = "";
};

$("foods").append(b);
});

// Lapváltás
function tab(which) {
$("orderView").hidden = which !== "order";
$("dadView").hidden = which !== "dad";
$("orderTab").classList.toggle("active", which === "order");
$("dadTab").classList.toggle("active", which === "dad");
}

$("orderTab").onclick = () => tab("order");
$("dadTab").onclick = () => tab("dad");

// Bejelentkezés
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
await signInWithEmailAndPassword(auth, email, password);
} catch (error) {
console.error(error);
$("loginMessage").textContent =
"Nem sikerült belépni. Ellenőrizd az e-mail-címet és a jelszót!";
} finally {
$("loginButton").disabled = false;
}
};

// Enter billentyűvel is lehessen belépni
$("password").addEventListener("keydown", event => {
if (event.key === "Enter") $("loginButton").click();
});

// Kijelentkezés
$("logoutButton").onclick = async () => {
await signOut(auth);
};

// Bejelentkezési állapot figyelése
onAuthStateChanged(auth, user => {
currentUser = user;

if (unsubscribeOrders) {
unsubscribeOrders();
unsubscribeOrders = null;
}

$("loginView").hidden = !!user;
$("appView").hidden = !user;

if (!user) {
$("password").value = "";
$("loginMessage").textContent = "";
return;
}

$("welcome").textContent =
`Szia! ${user.email} ❤️`;

startOrders();
});

// Rendelés küldése
$("sendOrder").onclick = async () => {
if (!currentUser) return;

const food = $("customFood").value.trim() || selected;

if (!food) return;

$("sendOrder").disabled = true;

try {
await addDoc(ordersRef, {
food,
note: $("note").value.trim(),
status: "pending",
createdBy: currentUser.uid,
createdByEmail: currentUser.email,
createdAt: serverTimestamp()
});

$("myStatus").textContent =
`Elküldve: ${food}. A család látja a rendelést! ❤️`;

$("customFood").value = "";
$("note").value = "";
} catch (error) {
console.error(error);
$("myStatus").textContent =
"Nem sikerült elküldeni. Ellenőrizd a Firebase beállításait!";
} finally {
$("sendOrder").disabled = false;
}
};

// Rendelések figyelése
function startOrders() {
const q = query(ordersRef, orderBy("createdAt", "desc"));

unsubscribeOrders = onSnapshot(q, snapshot => {
$("ordersList").innerHTML = "";

snapshot.forEach(s => {
const o = s.data();
if (!o.food) return;

const card = document.createElement("article");
card.className = "order";

const title = document.createElement("strong");
title.textContent = "🍽️ " + o.food;
card.append(title);

const sender = document.createElement("p");
sender.className = "muted";
sender.textContent = "Rendelő: " + (o.createdByEmail || "Családtag");
card.append(sender);

if (o.note) {
const note = document.createElement("p");
note.textContent = o.note;
card.append(note);
}

const status = document.createElement("p");
status.className = "muted";
status.textContent = ({
pending: "⏳ Válaszra vár",
accepted: "✅ Elfogadva",
rejected: "❌ Elutasítva",
ready: "🎉 Elkészült"
})[o.status] || o.status;

card.append(status);

if (o.status === "pending") {
const row = document.createElement("div");
row.className = "actions";

row.append(
action("✅ Elfogadom", "accept", () =>
change(s.id, "accepted")
),
action("❌ Elutasítom", "reject", () =>
change(s.id, "rejected")
)
);

card.append(row);
} else if (o.status === "accepted") {
card.append(
action("☑️ Elkészült!", "done", () =>
change(s.id, "ready")
)
);
}

$("ordersList").append(card);
});
}, error => {
console.error(error);
$("ordersList").textContent =
"Nem sikerült betölteni a rendeléseket. Ellenőrizd a jogosultságokat!";
});
}

// Műveleti gomb
function action(label, cls, fn) {
const b = document.createElement("button");
b.textContent = label;
b.className = cls;
b.onclick = fn;
return b;
}

// Rendelés állapotának módosítása
async function change(id, status) {
try {
await updateDoc(doc(db, "orders", id), { status });
} catch (error) {
console.error(error);
alert("Nem sikerült módosítani a rendelést.");
}
}

// Service worker
if ("serviceWorker" in navigator) {
navigator.serviceWorker
.register("./service-worker.js")
.catch(console.error);
}
